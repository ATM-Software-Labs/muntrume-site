import { EXTEND_LOCK_SCRIPT, RELEASE_LOCK_SCRIPT } from "../../src/lib/cache/cacheManager";
import type { CacheRedis, SetOptions } from "../../src/lib/cache/redisClient";

/** In-memory Redis mock with TTLs, NX and the two Lua scripts used by the cache. */
export class MemoryRedis implements CacheRedis {
  readonly store = new Map<string, { value: string; expiresAt: number | null }>();
  commands = 0;

  constructor(public now: () => number = () => Date.now()) {}

  private live(key: string): string | null {
    const e = this.store.get(key);
    if (!e) return null;
    if (e.expiresAt !== null && e.expiresAt <= this.now()) {
      this.store.delete(key);
      return null;
    }
    return e.value;
  }

  ttlMs(key: string): number | null {
    const e = this.store.get(key);
    if (!e || this.live(key) === null) return null;
    return e.expiresAt === null ? -1 : e.expiresAt - this.now();
  }

  private async tick(): Promise<void> {
    this.commands++;
    await Promise.resolve();
  }

  async get(key: string): Promise<string | null> {
    await this.tick();
    return this.live(key);
  }

  async set(key: string, value: string, opts?: SetOptions): Promise<string | null> {
    await this.tick();
    if (opts?.nx && this.live(key) !== null) return null;
    const expiresAt = opts?.px !== undefined ? this.now() + opts.px : opts?.ex !== undefined ? this.now() + opts.ex * 1000 : null;
    this.store.set(key, { value, expiresAt });
    return "OK";
  }

  async del(...keys: string[]): Promise<number> {
    await this.tick();
    let n = 0;
    for (const k of keys) {
      if (this.live(k) !== null) n++;
      this.store.delete(k);
    }
    return n;
  }

  async eval(script: string, keys: string[], args: string[]): Promise<unknown> {
    await this.tick();
    const key = keys[0] ?? "";
    const current = this.live(key);
    if (script === RELEASE_LOCK_SCRIPT) {
      if (current !== null && current === args[0]) {
        this.store.delete(key);
        return 1;
      }
      return 0;
    }
    if (script === EXTEND_LOCK_SCRIPT) {
      if (current !== null && current === args[0]) {
        this.store.set(key, { value: current, expiresAt: this.now() + Number(args[1]) });
        return 1;
      }
      return 0;
    }
    throw new Error("unsupported script");
  }
}
