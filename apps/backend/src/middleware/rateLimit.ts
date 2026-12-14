import rateLimit, {
  MemoryStore,
  type IncrementResponse,
  type Options,
  type RateLimitRequestHandler,
  type Store,
} from "express-rate-limit";
import type { Redis } from "ioredis";
import { env } from "../config/env.js";
import { createRedisConnection } from "../infrastructure/redis.js";
import { logger } from "../shared/logger.js";

/**
 * Distributed ioredis-backed store for express-rate-limit with MemoryStore fallback on Redis errors.
 */
export class RedisRateLimitStore implements Store {
  public readonly localKeys = false;
  private windowMs = 60_000;
  private readonly fallbackStore = new MemoryStore();

  constructor(
    private readonly client: Pick<Redis, "incr" | "pexpire" | "pttl" | "decr" | "del">,
    public readonly prefix: string,
  ) {}

  init(options: Options): void {
    this.windowMs = options.windowMs;
    this.fallbackStore.init(options);
  }

  private fullKey(key: string): string {
    return `${this.prefix}:${key}`;
  }

  async increment(key: string): Promise<IncrementResponse> {
    const redisKey = this.fullKey(key);
    try {
      const totalHits = await this.client.incr(redisKey);
      let ttlMs = await this.client.pttl(redisKey);
      if (totalHits === 1 || ttlMs < 0) {
        await this.client.pexpire(redisKey, this.windowMs);
        ttlMs = this.windowMs;
      }
      return {
        totalHits,
        resetTime: new Date(Date.now() + ttlMs),
      };
    } catch (err) {
      logger.warn(
        { prefix: this.prefix, err: err instanceof Error ? err.message : String(err) },
        "Redis rate-limit increment failed; falling back to MemoryStore",
      );
      return this.fallbackStore.increment(key);
    }
  }

  async decrement(key: string): Promise<void> {
    try {
      await this.client.decr(this.fullKey(key));
    } catch {
      await this.fallbackStore.decrement(key);
    }
  }

  async resetKey(key: string): Promise<void> {
    try {
      await this.client.del(this.fullKey(key));
    } catch {
      await this.fallbackStore.resetKey(key);
    }
  }
}

let sharedRateLimitRedis: Redis | undefined;

function buildStoreIfRedisConfigured(prefix: string): Store | undefined {
  if (!env.REDIS_URL || env.NODE_ENV === "test") {
    return undefined;
  }
  if (!sharedRateLimitRedis) {
    sharedRateLimitRedis = createRedisConnection(env.REDIS_URL);
  }
  return new RedisRateLimitStore(sharedRateLimitRedis, prefix);
}

interface RateLimitOptions {
  prefix: string;
  windowMs: number;
  max: number;
  message?: string;
  skipInTest?: boolean;
}

/**
 * Builds a rate limiter returning API_CONTRACT.md compliant 429 error envelopes.
 */
export function createRateLimiter(options: RateLimitOptions): RateLimitRequestHandler {
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.max,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    store: buildStoreIfRedisConfigured(options.prefix),
    skip: () => Boolean(options.skipInTest && env.NODE_ENV === "test"),
    handler: (_req, res) => {
      res.status(429).json({
        error: {
          code: "RATE_LIMITED",
          message: options.message ?? "Too many requests, please try again later",
          details: [],
        },
        meta: {
          requestId: res.locals.requestId ?? "unknown",
        },
      });
    },
  });
}

export const authRateLimiter = createRateLimiter({
  prefix: "rl:auth",
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: "Too many authentication attempts, please try again later",
  skipInTest: true,
});

export const reportRateLimiter = createRateLimiter({
  prefix: "rl:report",
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: "Too many reports submitted, please try again later",
  skipInTest: true,
});

export const searchRateLimiter = createRateLimiter({
  prefix: "rl:search",
  windowMs: 60 * 1000,
  max: 60,
  message: "Too many search requests, please slow down",
  skipInTest: true,
});

export const connectionRateLimiter = createRateLimiter({
  prefix: "rl:conn",
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: "Too many connection requests, please try again later",
  skipInTest: true,
});

export const messageRateLimiter = createRateLimiter({
  prefix: "rl:msg",
  windowMs: 60 * 1000,
  max: 60,
  message: "Too many messages sent, please slow down",
  skipInTest: true,
});
