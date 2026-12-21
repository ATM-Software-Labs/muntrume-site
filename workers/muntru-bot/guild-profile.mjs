/**
 * Muntrume Motorsport · Multi-Guild Profile Loader with In-Memory TTL Cache (0 extra bindings, 0 D1 required).
 *
 * Ensures installing muntru-bot in a brand-new Discord server triggers ZERO spam:
 * no automatic channel creation, emoji uploads, or unsolicited messages until an explicit
 * `/setup-wizard` command is invoked.
 */
import defaults from "../../config/guild-defaults.json" with { type: "json" };

export const DEFAULT_CACHE_TTL_MS = Number(defaults.cacheTtlMs) || 30 * 60 * 1000;

export function createGuildProfileStore({ ttlMs = DEFAULT_CACHE_TTL_MS } = {}) {
  const cache = new Map();

  function cloneDefaults(guildId) {
    return {
      ...defaults,
      guildId: String(guildId || ""),
      source: "defaults",
      channels: { ...(defaults.channels || {}) },
      roles: { ...(defaults.roles || {}) },
      drivers: Array.isArray(defaults.drivers) ? [...defaults.drivers] : [],
    };
  }

  /**
   * Returns a cached guild profile or loads it once per TTL window.
   * Falls back cleanly to neutral zero-spam defaults if loader throws or returns null.
   */
  async function getGuildProfile(guildId, { loader = null, now = Date.now() } = {}) {
    const id = String(guildId || "").trim();
    if (!id) return cloneDefaults("");

    const entry = cache.get(id);
    if (entry && now - entry.loadedAt < ttlMs) {
      return { ...entry.profile, cacheHit: true };
    }

    let profile = cloneDefaults(id);
    if (typeof loader === "function") {
      try {
        const loaded = await loader(id);
        if (loaded && typeof loaded === "object") {
          profile = {
            ...cloneDefaults(id),
            ...loaded,
            guildId: id,
            source: "loader",
          };
        }
      } catch {
        profile = { ...cloneDefaults(id), source: "fallback" };
      }
    }

    cache.set(id, { profile, loadedAt: now });
    return { ...profile, cacheHit: false };
  }

  function invalidate(guildId) {
    if (guildId) cache.delete(String(guildId));
    else cache.clear();
  }

  return { getGuildProfile, invalidate, size: () => cache.size };
}

/**
 * Lazy onboarding guard: never auto-create channels, emojis or welcome messages
 * unless explicitly requested via `/setup-wizard`.
 */
export function shouldRunAutoOnboarding(profile, { explicitCommand = false } = {}) {
  if (!explicitCommand) return false;
  if (!profile || typeof profile !== "object") return false;
  return true;
}
