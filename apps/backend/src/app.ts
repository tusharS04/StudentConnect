import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Express, type Request } from "express";
import helmet from "helmet";
import { env } from "./config/env.js";
import type { CacheAdapter } from "./infrastructure/cache.js";
import type { PaymentProviderAdapter } from "./infrastructure/payments.js";
import type { JobDispatcher } from "./infrastructure/queue.js";
import type { ObjectStorageAdapter } from "./infrastructure/storage.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { requestIdMiddleware, requestLoggerMiddleware } from "./middleware/requestContext.js";
import type { AuthMailer } from "./modules/auth/auth.mailer.js";
import type { AuthRepository } from "./modules/auth/auth.repository.js";
import type { ConnectionsService } from "./modules/connections/connections.service.js";
import type { MessagingService } from "./modules/messaging/messaging.service.js";
import type { UsersService } from "./modules/users/users.service.js";
import { createApiRouterBundle } from "./routes.js";

export interface AppOptions {
  corsOrigin?: string;
  authMailer?: AuthMailer;
  jobDispatcher?: JobDispatcher;
  paymentProvider?: PaymentProviderAdapter;
  storageAdapter?: ObjectStorageAdapter;
  cache?: CacheAdapter;
}

export interface AppBundle {
  app: Express;
  authRepo: AuthRepository;
  messagingService: MessagingService;
  usersService: UsersService;
  connectionsService: ConnectionsService;
  cache: CacheAdapter;
}

/**
 * Builds the Express application and exposes internal gateways needed to attach Socket.IO.
 */
export function createAppBundle(options: AppOptions = {}): AppBundle {
  const app = express();
  const allowedOrigin = options.corsOrigin ?? env.CORS_ORIGIN;

  app.disable("x-powered-by");
  const strictHelmet = helmet();
  const docsHelmet = helmet({ contentSecurityPolicy: false });
  app.use((req, res, next) => {
    if (req.path.startsWith("/api/v1/docs")) {
      docsHelmet(req, res, next);
      return;
    }
    strictHelmet(req, res, next);
  });
  app.use(
    cors({
      origin: allowedOrigin,
      credentials: true,
    }),
  );
  app.use(cookieParser());
  app.use(
    express.json({
      limit: "1mb",
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: Buffer }).rawBody = buf;
      },
    }),
  );
  app.use(requestIdMiddleware);
  app.use(requestLoggerMiddleware);

  const { router, authRepo, messagingService, usersService, connectionsService, cache } =
    createApiRouterBundle({
      authMailer: options.authMailer,
      jobDispatcher: options.jobDispatcher,
      paymentProvider: options.paymentProvider,
      storageAdapter: options.storageAdapter,
      cache: options.cache,
    });

  app.use("/api/v1", router);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return { app, authRepo, messagingService, usersService, connectionsService, cache };
}

/**
 * Builds and configures the Express application without binding a network port.
 */
export function createApp(options: AppOptions = {}): Express {
  return createAppBundle(options).app;
}
