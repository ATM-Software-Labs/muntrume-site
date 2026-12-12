import { createHash, randomUUID } from "node:crypto";
import type { ZodType, ZodTypeDef } from "zod";
import type { CacheRedis } from "./redisClient";

export const EXACT_TTL_SEC = 7 * 24 * 60 * 60; // weekly iRacing track rotation

/** Releases the lock only if we still own it (token compare-and-delete). */
export const RELEASE_LOCK_SCRIPT =
  "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end";
/** Extends the lock TTL only if we still own it (heartbeat). */
export const EXTEND_LOCK_SCRIPT =
  "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('pexpire', KEYS[1], ARGV[2]) else return 0 end";

export function slug(input: string): string {
  const s = input.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return s.length > 0 ? s.slice(0, 48) : "unknown";
}

export function sha256Hex(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

/** Stable JSON (sorted object keys) for hashing request contexts. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return "[" + value.map((v) => stableStringify(v)).join(",") + "]";
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).filter((k) => obj[k] !== undefined).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + stableStringify(obj[k])).join(",") + "}";
}

export interface CohortDescriptor {
  car: string;
  track: string;
  wingDeg: number | null;
  rakeMm: number | null;
}

export const cacheKeys = {
  exact: (setupHash: string, contextHash: string): string => "mmt:v1:exact:" + setupHash + ":" + contextHash,
  /** Wing bucketed to 0.5 deg, rake bucketed to 1 mm: tiny fuel/feedback changes share the aero diagnosis. */
  cohort: (d: CohortDescriptor): string => {
    const wing = d.wingDeg === null ? "na" : (Math.round(d.wingDeg * 2) / 2).toFixed(1);
    const rake = d.rakeMm === null ? "na" : String(Math.round(d.rakeMm));
    return "mmt:v1:cohort:" + slug(d.car) + ":" + slug(d.track) + ":" + wing + ":" + rake;
  },
  lock: (setupHash: string, contextHash: string): string => "mmt:v1:lock:" + setupHash + ":" + contextHash,
  failure: (setupHash: string, contextHash: string): string => "mmt:v1:fail:" + setupHash + ":" + contextHash,
};

export interface CacheManagerOptions {
  exactTtlSec?: number;
  cohortTtlSec?: number;
  lockTtlMs?: number;
  waitTimeoutMs?: number;
  pollInitialMs?: number;
  pollMaxMs?: number;
  failureTtlMs?: number;
  heartbeat?: boolean;
  onTimeout?: "throw" | "compute";
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
}

export class SingleFlightTimeoutError extends Error {
  constructor() {
    super("single-flight wait timed out");
    this.name = "SingleFlightTimeoutError";
  }
}

export class UpstreamFailedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UpstreamFailedError";
  }
}

export type SingleFlightOutcome<T> =
  | { source: "l1"; value: T; waitedMs: number }
  | { source: "leader"; value: T; waitedMs: number }
  | { source: "follower"; value: T; waitedMs: number }
  | { source: "timeout-compute"; value: T; waitedMs: number };

type Schema<T> = ZodType<T, ZodTypeDef, unknown>;

export class CacheManager {
  private readonly o: Required<CacheManagerOptions>;

  constructor(private readonly redis: CacheRedis, options: CacheManagerOptions = {}) {
    this.o = {
      exactTtlSec: options.exactTtlSec ?? EXACT_TTL_SEC,
      cohortTtlSec: options.cohortTtlSec ?? EXACT_TTL_SEC,
      lockTtlMs: options.lockTtlMs ?? 30_000,
      waitTimeoutMs: options.waitTimeoutMs ?? 45_000,
      pollInitialMs: options.pollInitialMs ?? 50,
      pollMaxMs: options.pollMaxMs ?? 1_000,
      failureTtlMs: options.failureTtlMs ?? 10_000,
      heartbeat: options.heartbeat ?? true,
      onTimeout: options.onTimeout ?? "throw",
      now: options.now ?? (() => Date.now()),
      sleep: options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms))),
      random: options.random ?? Math.random,
    };
  }

  private async readJson<T>(key: string, schema: Schema<T>): Promise<T | null> {
    const raw = await this.redis.get(key);
    if (raw === null) return null;
    try {
      const parsed = schema.safeParse(JSON.parse(raw));
      if (parsed.success) return parsed.data;
    } catch {
      // fall through: corrupted entry
    }
    await this.redis.del(key);
    return null;
  }

  getExact<T>(setupHash: string, contextHash: string, schema: Schema<T>): Promise<T | null> {
    return this.readJson(cacheKeys.exact(setupHash, contextHash), schema);
  }

  async setExact<T>(setupHash: string, contextHash: string, value: T): Promise<void> {
    await this.redis.set(cacheKeys.exact(setupHash, contextHash), JSON.stringify(value), { ex: this.o.exactTtlSec });
  }

  getCohort<T>(d: CohortDescriptor, schema: Schema<T>): Promise<T | null> {
    return this.readJson(cacheKeys.cohort(d), schema);
  }

  async setCohort<T>(d: CohortDescriptor, value: T): Promise<void> {
    await this.redis.set(cacheKeys.cohort(d), JSON.stringify(value), { ex: this.o.cohortTtlSec });
  }

  async acquireLock(key: string, ttlMs = this.o.lockTtlMs): Promise<string | null> {
    const token = randomUUID();
    const res = await this.redis.set(key, token, { nx: true, px: ttlMs });
    return res === null ? null : token;
  }

  async releaseLock(key: string, token: string): Promise<boolean> {
    const r = await this.redis.eval(RELEASE_LOCK_SCRIPT, [key], [token]);
    return Number(r) === 1;
  }

  async extendLock(key: string, token: string, ttlMs = this.o.lockTtlMs): Promise<boolean> {
    const r = await this.redis.eval(EXTEND_LOCK_SCRIPT, [key], [token, String(ttlMs)]);
    return Number(r) === 1;
  }

  /**
   * Stampede protection: only one caller per (setupHash, contextHash) runs compute(); the rest poll L1
   * with exponential backoff + jitter. If the leader crashes its lock expires (PX TTL, no heartbeat)
   * and the next poller takes over. A failing leader leaves a short failure marker so followers do
   * not retry the LLM in cascade.
   */
  async singleFlight<T>(args: { setupHash: string; contextHash: string; schema: Schema<T>; compute: () => Promise<T> }): Promise<SingleFlightOutcome<T>> {
    const { setupHash, contextHash, schema, compute } = args;
    const lockKey = cacheKeys.lock(setupHash, contextHash);
    const failKey = cacheKeys.failure(setupHash, contextHash);
    const start = this.o.now();
    const deadline = start + this.o.waitTimeoutMs;
    let delay = this.o.pollInitialMs;
    let first = true;

    for (;;) {
      const cached = await this.getExact(setupHash, contextHash, schema);
      if (cached !== null) return { source: first ? "l1" : "follower", value: cached, waitedMs: this.o.now() - start };
      if (!first) {
        const failure = await this.redis.get(failKey);
        if (failure !== null) throw new UpstreamFailedError(failure);
      }

      const token = await this.acquireLock(lockKey);
      if (token !== null) {
        const again = await this.getExact(setupHash, contextHash, schema);
        if (again !== null) {
          await this.releaseLock(lockKey, token);
          return { source: first ? "l1" : "follower", value: again, waitedMs: this.o.now() - start };
        }
        const timer = this.o.heartbeat
          ? setInterval(() => {
              void this.extendLock(lockKey, token).catch(() => undefined);
            }, Math.max(50, Math.floor(this.o.lockTtlMs / 3)))
          : null;
        try {
          await this.redis.del(failKey);
          const value = await compute();
          await this.setExact(setupHash, contextHash, value);
          return { source: "leader", value, waitedMs: this.o.now() - start };
        } catch (e) {
          const msg = e instanceof Error ? e.message.slice(0, 200) : "compute failed";
          await this.redis.set(failKey, msg, { px: this.o.failureTtlMs }).catch(() => null);
          throw e;
        } finally {
          if (timer !== null) clearInterval(timer);
          await this.releaseLock(lockKey, token).catch(() => false);
        }
      }

      first = false;
      if (this.o.now() >= deadline) {
        if (this.o.onTimeout === "compute") {
          const value = await compute();
          await this.setExact(setupHash, contextHash, value);
          return { source: "timeout-compute", value, waitedMs: this.o.now() - start };
        }
        throw new SingleFlightTimeoutError();
      }
      const jitter = Math.floor(this.o.random() * delay * 0.25);
      await this.o.sleep(Math.min(delay + jitter, Math.max(0, deadline - this.o.now())));
      delay = Math.min(delay * 2, this.o.pollMaxMs);
    }
  }
}
