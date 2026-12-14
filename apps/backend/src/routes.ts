import { Router } from "express";
import swaggerUi from "swagger-ui-express";
import { env } from "./config/env.js";
import { openApiSpec } from "./config/openapi.js";
import { createDefaultCacheAdapter, type CacheAdapter } from "./infrastructure/cache.js";
import {
  BullMQJobDispatcher,
  InlineJobDispatcher,
  type JobDispatcher,
  type JobName,
  type JobPayloadMap,
} from "./infrastructure/queue.js";
import { createRedisConnection } from "./infrastructure/redis.js";
import {
  createDefaultPaymentProvider,
  type PaymentProviderAdapter,
} from "./infrastructure/payments.js";
import {
  createDefaultStorageAdapter,
  type ObjectStorageAdapter,
} from "./infrastructure/storage.js";
import {
  createAuthenticateMiddleware,
  createOptionalAuthenticateMiddleware,
} from "./middleware/authenticate.js";
import {
  createDefaultAuthMailer,
  QueuedAuthMailer,
  type AuthMailer,
} from "./modules/auth/auth.mailer.js";
import { AuthRepository } from "./modules/auth/auth.repository.js";
import { createAuthRouter } from "./modules/auth/auth.routes.js";
import { AuthService, toAuthUserSummary } from "./modules/auth/auth.service.js";
import { AccommodationRepository } from "./modules/accommodation/accommodation.repository.js";
import { createAccommodationRouter } from "./modules/accommodation/accommodation.routes.js";
import { AccommodationService } from "./modules/accommodation/accommodation.service.js";
import { ConnectionsRepository } from "./modules/connections/connections.repository.js";
import { createConnectionsRouter } from "./modules/connections/connections.routes.js";
import { ConnectionsService } from "./modules/connections/connections.service.js";
import { healthRouter, metricsRouter } from "./modules/health/health.routes.js";
import { MarketplaceRepository } from "./modules/marketplace/marketplace.repository.js";
import {
  createListingsRouter,
  createOrdersRouter,
  createPaymentsRouter,
} from "./modules/marketplace/marketplace.routes.js";
import { MarketplaceService } from "./modules/marketplace/marketplace.service.js";
import { ModerationRepository } from "./modules/moderation/moderation.repository.js";
import {
  createAdminModerationRouter,
  createBlocksRouter,
  createReportsRouter,
} from "./modules/moderation/moderation.routes.js";
import { ModerationService } from "./modules/moderation/moderation.service.js";
import { MessagingRepository } from "./modules/messaging/messaging.repository.js";
import { createMessagingRouter } from "./modules/messaging/messaging.routes.js";
import { MessagingService } from "./modules/messaging/messaging.service.js";
import { NotificationsRepository } from "./modules/notifications/notifications.repository.js";
import { createNotificationsRouter } from "./modules/notifications/notifications.routes.js";
import { NotificationsService } from "./modules/notifications/notifications.service.js";
import { createMetadataRouter } from "./modules/metadata/metadata.routes.js";
import { PostsRepository } from "./modules/posts/posts.repository.js";
import { createPostsRouter } from "./modules/posts/posts.routes.js";
import { PostsService } from "./modules/posts/posts.service.js";
import { createUploadsRouter } from "./modules/uploads/uploads.routes.js";
import { UploadsService } from "./modules/uploads/uploads.service.js";
import { UsersRepository } from "./modules/users/users.repository.js";
import {
  createAdminVerificationsRouter,
  createMeRouter,
  createStudentsRouter,
} from "./modules/users/users.routes.js";
import { UsersService } from "./modules/users/users.service.js";
import { sendSuccess } from "./shared/response.js";
import { processBackgroundJob } from "./workers/jobProcessor.js";

export interface RouterDependencies {
  authMailer?: AuthMailer;
  jobDispatcher?: JobDispatcher;
  paymentProvider?: PaymentProviderAdapter;
  storageAdapter?: ObjectStorageAdapter;
  cache?: CacheAdapter;
}

export interface ApiRouterBundle {
  router: Router;
  authRepo: AuthRepository;
  messagingService: MessagingService;
  usersService: UsersService;
  connectionsService: ConnectionsService;
  cache: CacheAdapter;
}

/**
 * Composes domain modules into the /api/v1 router and exposes internal service hooks for gateways.
 */
export function createApiRouterBundle(deps: RouterDependencies = {}): ApiRouterBundle {
  const router = Router();

  const authRepo = new AuthRepository();
  const usersRepo = new UsersRepository();
  const moderationRepo = new ModerationRepository();
  const postsRepo = new PostsRepository();
  const connectionsRepo = new ConnectionsRepository();
  const notificationsRepo = new NotificationsRepository();
  const messagingRepo = new MessagingRepository();
  const marketplaceRepo = new MarketplaceRepository();
  const accommodationRepo = new AccommodationRepository();

  const notificationsService = new NotificationsService(notificationsRepo);
  const emailProvider = deps.authMailer ?? createDefaultAuthMailer();
  const cache = deps.cache ?? createDefaultCacheAdapter(env.REDIS_URL);

  const runInlineJob = async <K extends JobName>(
    name: K,
    payload: JobPayloadMap[K],
  ): Promise<void> => {
    await processBackgroundJob(name, payload, {
      authMailer: emailProvider,
      notificationsService,
      reconcileStaleOrders: (staleMinutes) => marketplaceService.reconcileStaleOrders(staleMinutes),
    });
  };

  const jobDispatcher: JobDispatcher =
    deps.jobDispatcher ??
    (env.REDIS_URL && env.NODE_ENV !== "test"
      ? new BullMQJobDispatcher(createRedisConnection(env.REDIS_URL), (name, payload) =>
          runInlineJob(name, payload),
        )
      : new InlineJobDispatcher((name, payload) => runInlineJob(name, payload)));

  const moderationService: ModerationService = new ModerationService(moderationRepo, {
    userExists: async (userId) => (await authRepo.findUserById(userId)) !== null,
    postExists: (postId) => postsRepo.existsById(postId),
    commentExists: (commentId) => postsService.commentExistsById(commentId),
    accommodationExists: (listingId) => accommodationRepo.existsById(listingId),
    setPostModerationStatus: (postId, status) => postsRepo.setModerationStatus(postId, status),
    setAccommodationModerationStatus: (listingId, status) =>
      accommodationRepo.setModerationStatus(listingId, status),
    suspendUser: async (userId) => {
      await authRepo.suspendUser(userId);
      await authRepo.revokeAllUserRefreshSessions(userId, new Date());
    },
  });
  const usersService: UsersService = new UsersService(
    usersRepo,
    async (userId) => {
      const user = await authRepo.findUserById(userId);
      return user ? toAuthUserSummary(user) : null;
    },
    {
      getBlockedPeerIds: (userId) => moderationService.getAllBlockedPeerIds(userId),
      getConnectedUserIds: (userId) => connectionsService.getConnectedUserIds(userId),
    },
    {
      onVerificationReviewed: (input) =>
        moderationService.recordVerificationAuditLog({
          actorId: input.reviewerId,
          targetUserId: input.targetUserId,
          status: input.status,
          reviewNote: input.reviewNote,
        }),
      collectUserExportStats: async (userId) => {
        const connectedUserIds = await connectionsService.getConnectedUserIds(userId);
        return {
          connectionsCount: connectedUserIds.length,
          connectedUserIds,
        };
      },
      onDeleteAccount: async (userId) => {
        await authRepo.softDeleteUser(userId);
        await authRepo.revokeAllUserRefreshSessions(userId, new Date());
      },
    },
  );
  const authService = new AuthService(authRepo, usersService, new QueuedAuthMailer(jobDispatcher));
  const connectionsService: ConnectionsService = new ConnectionsService(connectionsRepo, {
    userExistsAndActive: async (userId) => {
      const user = await authRepo.findUserById(userId);
      return user !== null && user.status === "active";
    },
    isBlockedEitherWay: (userA, userB) => moderationService.isBlockedEitherWay(userA, userB),
    getBlockedPeerIds: (userId) => moderationService.getAllBlockedPeerIds(userId),
    findProfilesByUserIds: (userIds, relMap) =>
      usersService.findPublicProfilesByUserIds(userIds, relMap),
    notifyConnectionEvent: async (event) => {
      const actorNames = await usersService.findDisplayNamesByUserIds([event.actorId]);
      const actorName = actorNames.get(event.actorId) ?? "A student";
      const isRequest = event.type === "connection_request";
      await jobDispatcher.enqueue(
        "notification:dispatch",
        {
          recipientId: event.recipientId,
          type: event.type,
          actorId: event.actorId,
          entityType: "connection_request",
          entityId: event.requestId,
          title: isRequest ? "New connection request" : "Connection request accepted",
          body: isRequest
            ? `${actorName} sent you a connection request.`
            : `${actorName} accepted your connection request.`,
          dedupeKey: event.dedupeKey,
        },
        event.dedupeKey,
      );
    },
  });
  const postsService: PostsService = new PostsService(postsRepo, {
    findAuthorNamesByIds: (userIds) => usersService.findDisplayNamesByUserIds(userIds),
    getBlockedPeerIds: (userId) => moderationService.getAllBlockedPeerIds(userId),
    isBlockedEitherWay: (userA, userB) => moderationService.isBlockedEitherWay(userA, userB),
  });
  const messagingService = new MessagingService(messagingRepo, {
    userExistsAndActive: async (userId) => {
      const user = await authRepo.findUserById(userId);
      return user !== null && user.status === "active";
    },
    isBlockedEitherWay: (userA, userB) => moderationService.isBlockedEitherWay(userA, userB),
    getBlockedPeerIds: (userId) => moderationService.getAllBlockedPeerIds(userId),
    getConnectedUserIds: (userId) => connectionsService.getConnectedUserIds(userId),
    findProfilesByUserIds: (userIds, relMap) =>
      usersService.findPublicProfilesByUserIds(userIds, relMap),
    areReadReceiptsEnabled: (userId) => usersService.isReadReceiptsEnabled(userId),
  });

  const paymentProvider = deps.paymentProvider ?? createDefaultPaymentProvider();
  const marketplaceService: MarketplaceService = new MarketplaceService(
    marketplaceRepo,
    paymentProvider,
    {
      findSellerNamesByIds: (userIds) => usersService.findDisplayNamesByUserIds(userIds),
      getBlockedPeerIds: (userId) => moderationService.getAllBlockedPeerIds(userId),
      isBlockedEitherWay: (userA, userB) => moderationService.isBlockedEitherWay(userA, userB),
    },
  );
  const uploadsService = new UploadsService(deps.storageAdapter ?? createDefaultStorageAdapter());
  const accommodationService = new AccommodationService(accommodationRepo, {
    findOwnerNamesByIds: (userIds) => usersService.findDisplayNamesByUserIds(userIds),
    getBlockedPeerIds: (userId) => moderationService.getAllBlockedPeerIds(userId),
    isBlockedEitherWay: (userA, userB) => moderationService.isBlockedEitherWay(userA, userB),
  });

  const authenticate = createAuthenticateMiddleware(authRepo);
  const optionalAuthenticate = createOptionalAuthenticateMiddleware(authRepo);

  router.use("/health", healthRouter);
  router.use("/metrics", metricsRouter);
  router.use("/metadata", createMetadataRouter(cache));
  router.get("/openapi.json", (_req, res) => {
    sendSuccess(res, openApiSpec);
  });
  router.use(
    "/docs",
    swaggerUi.serve,
    swaggerUi.setup(openApiSpec, { customSiteTitle: "StudentConnect API Docs" }),
  );
  router.use("/auth", createAuthRouter(authService));
  router.use("/me", createMeRouter(usersService, authenticate));
  router.use("/students", createStudentsRouter(usersService, authenticate));
  router.use("/connections", createConnectionsRouter(connectionsService, authenticate));
  router.use("/conversations", createMessagingRouter(messagingService, authenticate));
  router.use(
    "/listings",
    createListingsRouter(marketplaceService, authenticate, optionalAuthenticate),
  );
  router.use(
    "/accommodation",
    createAccommodationRouter(accommodationService, authenticate, optionalAuthenticate),
  );
  router.use("/orders", createOrdersRouter(marketplaceService, authenticate));
  router.use("/payments", createPaymentsRouter(marketplaceService));
  router.use("/uploads", createUploadsRouter(uploadsService, authenticate));
  router.use("/notifications", createNotificationsRouter(notificationsService, authenticate));
  router.use("/posts", createPostsRouter(postsService, authenticate, optionalAuthenticate));
  router.use("/reports", createReportsRouter(moderationService, authenticate));
  router.use("/blocks", createBlocksRouter(moderationService, authenticate));
  router.use("/admin/verifications", createAdminVerificationsRouter(usersService, authenticate));
  router.use("/admin", createAdminModerationRouter(moderationService, authenticate));

  return {
    router,
    authRepo,
    messagingService,
    usersService,
    connectionsService,
    cache,
  };
}

/**
 * Convenience factory returning only the mounted Express /api/v1 router.
 */
export function createApiRouter(deps: RouterDependencies = {}): Router {
  return createApiRouterBundle(deps).router;
}
