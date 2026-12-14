import fs from "node:fs";
import http, { type Server } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import type { SocketGateway } from "./infrastructure/socket.js";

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
  { createAppBundle },
  { env },
  { connectDatabase, disconnectDatabase },
  { createSocketGateway },
  { initTelemetry },
  { logger },
] = await Promise.all([
  import("./app.js"),
  import("./config/env.js"),
  import("./infrastructure/mongoose.js"),
  import("./infrastructure/socket.js"),
  import("./infrastructure/telemetry.js"),
  import("./shared/logger.js"),
]);

let server: Server | undefined;
let socketGateway: SocketGateway | undefined;
let closeCache: (() => Promise<void>) | undefined;
let shutdownTelemetry: (() => Promise<void>) | undefined;

async function start(): Promise<void> {
  const telemetry = initTelemetry({ serviceName: env.OTEL_SERVICE_NAME });
  shutdownTelemetry = () => telemetry.shutdown();
  try {
    await connectDatabase(env.MONGODB_URI);
  } catch (err) {
    if (env.NODE_ENV === "production") {
      logger.error({ err }, "Failed to connect to MongoDB on startup");
      process.exit(1);
    }
    logger.warn(
      { err },
      "Could not connect to MongoDB on startup; starting server in degraded database state",
    );
  }

  const { app, authRepo, messagingService, usersService, connectionsService, cache } =
    createAppBundle();
  closeCache = () => cache.close?.() ?? Promise.resolve();
  server = http.createServer(app);
  socketGateway = await createSocketGateway(server, {
    corsOrigin: env.CORS_ORIGIN,
    redisUrl: env.REDIS_URL,
    authRepo,
    messagingService,
    shouldShowOnlineStatus: (userId) => usersService.isShowOnlineStatusEnabled(userId),
    getPresencePeerIds: (userId) => connectionsService.getConnectedUserIds(userId),
    cache,
  });

  server.listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, "StudentConnect API server listening");
  });
}

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, "Shutting down StudentConnect API server");
  if (socketGateway) {
    await socketGateway.close();
  }
  await closeCache?.();
  if (server) {
    await new Promise<void>((resolve, reject) => {
      server?.close((err) => (err ? reject(err) : resolve()));
    });
  }
  await disconnectDatabase();
  await shutdownTelemetry?.();
  process.exit(0);
}

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});

void start();
