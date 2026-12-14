import type { Redis } from "ioredis";
import { env } from "../config/env.js";
import { logger } from "../shared/logger.js";
import { createRedisConnection } from "./redis.js";

/**
 * Cache-aside contract for short-lived response/metadata/presence caching.
 */
export interface CacheAdapter {
  getJson<T>(key: string): Promise<T | null>;
  setJson(key: string, value: unknown, ttlSeconds: number): Promise<void>;
  del(key: string): Promise<void>;
  close?(): Promise<void>;
}

/**
 * In-memory cache adapter used in tests or when REDIS_URL is not configured.
 */
export class InMemoryCacheAdapter implements CacheAdapter {
  private readonly store = new Map<string, { value: string; expiresAtMs: number }>();

  async getJson<T>(key: string): Promise<T | null> {
    const entry = this.store.get(key);
    if (!entry) {
      return null;
    }
    if (Date.now() > entry.expiresAtMs) {
      this.store.delete(key);
      return null;
    }
    try {
      return JSON.parse(entry.value) as T;
    } catch {
      return null;
    }
  }

  async setJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    const ttlMs = Math.max(1, ttlSeconds) * 1000;
    this.store.set(key, {
      value: JSON.stringify(value),
      expiresAtMs: Date.now() + ttlMs,
    });
  }

  async del(key: string): Promise<void> {
    this.store.delete(key);
  }
}

/**
 * Redis-backed cache-aside adapter with fail-open reads and writes so cache outages never break requests.
 */
export class RedisCacheAdapter implements CacheAdapter {
  private readonly client: Redis;
  private connectAttempted = false;

  constructor(redisUrl: string) {
    this.client = createRedisConnection(redisUrl);
  }

  private async ensureConnected(): Promise<boolean> {
    if (this.client.status === "ready") {
      return true;
    }
    if (this.connectAttempted && this.client.status === "end") {
      return false;
    }
    try {
      this.connectAttempted = true;
      await this.client.connect();
      return true;
    } catch (err) {
      logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        "Redis cache connection unavailable; degrading to cache miss",
      );
      return false;
    }
  }

  async getJson<T>(key: string): Promise<T | null> {
    try {
      if (!(await this.ensureConnected())) {
        return null;
      }
      const raw = await this.client.get(key);
      if (!raw) {
        return null;
      }
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async setJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    try {
      if (!(await this.ensureConnected())) {
        return;
      }
      await this.client.set(key, JSON.stringify(value), "EX", Math.max(1, Math.floor(ttlSeconds)));
    } catch {
      // Fail open on cache writes.
    }
  }

  async del(key: string): Promise<void> {
    try {
      if (!(await this.ensureConnected())) {
        return;
      }
      await this.client.del(key);
    } catch {
      // Fail open on cache deletes.
    }
  }

  async close(): Promise<void> {
    try {
      await this.client.quit();
    } catch {
      // Ignore disconnect errors during shutdown.
    }
  }
}

export function createDefaultCacheAdapter(redisUrl?: string): CacheAdapter {
  if (redisUrl && env.NODE_ENV !== "test") {
    return new RedisCacheAdapter(redisUrl);
  }
  return new InMemoryCacheAdapter();
}
