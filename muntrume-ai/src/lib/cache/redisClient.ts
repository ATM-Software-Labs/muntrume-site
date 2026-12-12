import { Redis } from "@upstash/redis";

/**
 * Minimal Redis surface used by the cache. Upstash is adapted to it below; tests use an in-memory mock.
 * Values are always JSON strings serialised by the cache layer itself.
 */
export interface SetOptions {
  nx?: boolean;
  px?: number;
  ex?: number;
}

export interface CacheRedis {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, opts?: SetOptions): Promise<string | null>;
  del(...keys: string[]): Promise<number>;
  eval(script: string, keys: string[], args: string[]): Promise<unknown>;
}

export function createUpstashCacheRedis(redis: Redis): CacheRedis {
  return {
    async get(key) {
      const v = await redis.get<unknown>(key);
      if (v === null || v === undefined) return null;
      return typeof v === "string" ? v : JSON.stringify(v);
    },
    async set(key, value, opts) {
      let r: unknown;
      if (opts?.nx && opts.px !== undefined) r = await redis.set(key, value, { nx: true, px: opts.px });
      else if (opts?.nx && opts.ex !== undefined) r = await redis.set(key, value, { nx: true, ex: opts.ex });
      else if (opts?.nx) r = await redis.set(key, value, { nx: true });
      else if (opts?.px !== undefined) r = await redis.set(key, value, { px: opts.px });
      else if (opts?.ex !== undefined) r = await redis.set(key, value, { ex: opts.ex });
      else r = await redis.set(key, value);
      return r === null || r === undefined ? null : String(r);
    },
    async del(...keys) {
      if (keys.length === 0) return 0;
      return redis.del(...keys);
    },
    async eval(script, keys, args) {
      return redis.eval(script, keys, args);
    },
  };
}
