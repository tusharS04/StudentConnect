import { Redis } from "ioredis";
import { logger } from "../shared/logger.js";

/**
 * Creates a BullMQ-compatible ioredis connection with safe error logging.
 */
export function createRedisConnection(redisUrl: string): Redis {
  const client = new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    lazyConnect: true,
  });

  client.on("error", (err) => {
    logger.warn({ err: err.message }, "Redis connection error");
  });

  return client;
}
