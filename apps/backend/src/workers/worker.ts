import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Queue } from "bullmq";
import dotenv from "dotenv";

// Load workspace-local .env first, falling back to repository root .env
const currentDir = path.dirname(fileURLToPath(import.meta.url));
const candidateEnvPaths = [
  path.resolve(process.cwd(), ".env"),
  path.resolve(currentDir, "../../../.env"),
];
for (const envPath of candidateEnvPaths) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
    break;
  }
}

const [
  { env },
  { connectDatabase, disconnectDatabase },
  { createDefaultPaymentProvider },
  { DEFAULT_JOB_OPTIONS, JOB_QUEUE_NAME },
  { createRedisConnection },
  { createDefaultAuthMailer },
  { MarketplaceRepository },
  { MarketplaceService },
  { ModerationRepository },
  { ModerationService },
  { NotificationsRepository },
  { NotificationsService },
  { UsersRepository },
  { UsersService },
  { AuthRepository },
  { toAuthUserSummary },
  { logger },
  { createBullMQWorker },
  { initTelemetry },
] = await Promise.all([
  import("../config/env.js"),
  import("../infrastructure/mongoose.js"),
  import("../infrastructure/payments.js"),
  import("../infrastructure/queue.js"),
  import("../infrastructure/redis.js"),
  import("../modules/auth/auth.mailer.js"),
  import("../modules/marketplace/marketplace.repository.js"),
  import("../modules/marketplace/marketplace.service.js"),
  import("../modules/moderation/moderation.repository.js"),
  import("../modules/moderation/moderation.service.js"),
  import("../modules/notifications/notifications.repository.js"),
  import("../modules/notifications/notifications.service.js"),
  import("../modules/users/users.repository.js"),
  import("../modules/users/users.service.js"),
  import("../modules/auth/auth.repository.js"),
  import("../modules/auth/auth.service.js"),
  import("../shared/logger.js"),
  import("./jobProcessor.js"),
  import("../infrastructure/telemetry.js"),
]);

async function startWorker(): Promise<void> {
  const telemetry = initTelemetry({ serviceName: `${env.OTEL_SERVICE_NAME}-worker` });
  if (!env.REDIS_URL) {
    logger.error("REDIS_URL is required to run the StudentConnect background worker");
    process.exit(1);
  }

  await connectDatabase(env.MONGODB_URI);
  const redis = createRedisConnection(env.REDIS_URL);

  const authRepo = new AuthRepository();
  const usersService = new UsersService(new UsersRepository(), async (userId) => {
    const user = await authRepo.findUserById(userId);
    return user ? toAuthUserSummary(user) : null;
  });
  const moderationService = new ModerationService(new ModerationRepository(), {
    userExists: async (userId) => (await authRepo.findUserById(userId)) !== null,
  });
  const marketplaceService = new MarketplaceService(
    new MarketplaceRepository(),
    createDefaultPaymentProvider(),
    {
      findSellerNamesByIds: (ids) => usersService.findDisplayNamesByUserIds(ids),
      getBlockedPeerIds: (userId) => moderationService.getAllBlockedPeerIds(userId),
      isBlockedEitherWay: (a, b) => moderationService.isBlockedEitherWay(a, b),
    },
  );
  const notificationsService = new NotificationsService(new NotificationsRepository());

  const worker = createBullMQWorker(redis, {
    authMailer: createDefaultAuthMailer(),
    notificationsService,
    reconcileStaleOrders: (staleMinutes) => marketplaceService.reconcileStaleOrders(staleMinutes),
  });

  // Register recurring 15-minute payment reconciliation schedule
  const queue = new Queue(JOB_QUEUE_NAME, { connection: redis });
  await queue.add(
    "payment:reconcile",
    { staleMinutes: 15 },
    {
      ...DEFAULT_JOB_OPTIONS,
      jobId: "scheduled_payment_reconcile",
      repeat: { every: 15 * 60 * 1000 },
    },
  );

  logger.info("StudentConnect background worker started with scheduled payment reconciliation");

  const shutdown = async (signal: string) => {
    logger.info({ signal }, "Shutting down background worker");
    await worker.close();
    await queue.close();
    await redis.quit().catch(() => undefined);
    await disconnectDatabase();
    await telemetry.shutdown();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

void startWorker();
