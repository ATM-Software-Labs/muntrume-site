/**
 * Muntru Bot · Durable Objects quota optimizer (0 D1 reads).
 *
 * Cuts DO storage reads/writes and active GB-s duration while keeping the bot online ("green")
 * during the active window and instantly responsive to mentions, messages, and slash commands:
 *   1. `createCachedDoStore(storage)`: per-instance in-memory read-through cache + no-op write
 *      deduplication (skips `storage.put` when the serialized value has not changed).
 *   2. `createAlarmScheduler(...)`: decouples the lightweight ~41s Discord Gateway heartbeat
 *      from heavy periodic maintenance (every 15 min), fast in-memory checks (every 2 min),
 *      and `seq` persistence (only when `seq` changed and >= 10 min elapsed, or forced on close/sleep).
 */

function stableSerialize(value) {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export function createCachedDoStore(storage) {
  const cache = new Map();
  const serialized = new Map();
  const stats = {
    reads: 0,
    cacheHits: 0,
    writes: 0,
    skippedWrites: 0,
    deletes: 0,
  };

  async function get(keyOrKeys) {
    if (Array.isArray(keyOrKeys)) {
      const out = new Map();
      const missing = [];
      for (const k of keyOrKeys) {
        if (cache.has(k)) {
          stats.cacheHits += 1;
          const v = cache.get(k);
          if (v !== undefined) out.set(k, v);
        } else {
          missing.push(k);
        }
      }
      if (missing.length > 0 && storage && typeof storage.get === "function") {
        stats.reads += 1;
        const fetched = (await storage.get(missing)) || new Map();
        for (const k of missing) {
          const val = fetched instanceof Map ? fetched.get(k) : fetched[k];
          cache.set(k, val);
          serialized.set(k, stableSerialize(val));
          if (val !== undefined) out.set(k, val);
        }
      }
      return out;
    }

    if (cache.has(keyOrKeys)) {
      stats.cacheHits += 1;
      return cache.get(keyOrKeys);
    }
    stats.reads += 1;
    const val = storage && typeof storage.get === "function" ? await storage.get(keyOrKeys) : undefined;
    cache.set(keyOrKeys, val);
    serialized.set(keyOrKeys, stableSerialize(val));
    return val;
  }

  async function put(keyOrMap, value) {
    if (keyOrMap && typeof keyOrMap === "object" && !Array.isArray(keyOrMap)) {
      const dirty = {};
      let dirtyCount = 0;
      for (const [k, v] of Object.entries(keyOrMap)) {
        const nextSer = stableSerialize(v);
        if (cache.has(k) && serialized.get(k) === nextSer) {
          stats.skippedWrites += 1;
          continue;
        }
        cache.set(k, v);
        serialized.set(k, nextSer);
        dirty[k] = v;
        dirtyCount += 1;
      }
      if (dirtyCount === 0) return false;
      stats.writes += 1;
      if (storage && typeof storage.put === "function") await storage.put(dirty);
      return true;
    }

    const nextSer = stableSerialize(value);
    if (cache.has(keyOrMap) && serialized.get(keyOrMap) === nextSer) {
      stats.skippedWrites += 1;
      return false;
    }
    cache.set(keyOrMap, value);
    serialized.set(keyOrMap, nextSer);
    stats.writes += 1;
    if (storage && typeof storage.put === "function") await storage.put(keyOrMap, value);
    return true;
  }

  async function del(keyOrKeys) {
    const keys = Array.isArray(keyOrKeys) ? keyOrKeys : [keyOrKeys];
    for (const k of keys) {
      cache.delete(k);
      serialized.delete(k);
    }
    stats.deletes += 1;
    if (storage && typeof storage.delete === "function") {
      return storage.delete(keyOrKeys);
    }
    return true;
  }

  return {
    get,
    put,
    delete: del,
    getAlarm: () => (storage && typeof storage.getAlarm === "function" ? storage.getAlarm() : null),
    setAlarm: (ms) => (storage && typeof storage.setAlarm === "function" ? storage.setAlarm(ms) : null),
    stats: () => ({ ...stats, cachedKeys: cache.size }),
    clearCache: () => {
      cache.clear();
      serialized.clear();
    },
  };
}

export function createAlarmScheduler({
  maintenanceIntervalMs = 15 * 60_000,
  fastIntervalMs = 2 * 60_000,
  seqPersistIntervalMs = 10 * 60_000,
} = {}) {
  let lastMaintenanceMs = 0;
  let lastFastMs = 0;
  let lastSeqPersistMs = 0;
  let lastPersistedSeq = null;

  return {
    shouldRunFast(nowMs = Date.now()) {
      if (lastFastMs === 0 || nowMs - lastFastMs >= fastIntervalMs) {
        lastFastMs = nowMs;
        return true;
      }
      return false;
    },
    shouldRunMaintenance(nowMs = Date.now()) {
      if (lastMaintenanceMs === 0 || nowMs - lastMaintenanceMs >= maintenanceIntervalMs) {
        lastMaintenanceMs = nowMs;
        return true;
      }
      return false;
    },
    shouldPersistSeq(seq, nowMs = Date.now(), { force = false } = {}) {
      if (seq == null) return false;
      if (seq === lastPersistedSeq) return false;
      if (force || lastSeqPersistMs === 0 || nowMs - lastSeqPersistMs >= seqPersistIntervalMs) {
        lastSeqPersistMs = nowMs;
        lastPersistedSeq = seq;
        return true;
      }
      return false;
    },
    snapshot() {
      return {
        maintenanceIntervalMs,
        fastIntervalMs,
        seqPersistIntervalMs,
        lastMaintenanceMs,
        lastFastMs,
        lastSeqPersistMs,
        lastPersistedSeq,
      };
    },
  };
}
