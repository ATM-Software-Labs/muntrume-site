/**
 * Muntrume Motorsport · iRacePlan / Pilotos Proxy Normalizer (pure ES module).
 *
 * Strictly zero secrets, zero D1 reads, and isolated from muntru-bot's 64 bindings limit.
 */

export const CACHE_CONTROL_HEADER = "public, s-maxage=60, stale-while-revalidate=300";
export const DEFAULT_IRACEPLAN_URL = "https://iraceplan.com/api/v1/team/drivers";
export const DEFAULT_TIMEOUT_MS = 4500;

/**
 * Normalizes a driver dorsal number to `#N` format (e.g. "16", 16, "#16" -> "#16").
 * Returns empty string if no numeric dorsal is present.
 */
export function normalizeDorsal(value) {
  if (value === null || value === undefined) return "";
  const raw = String(value).trim();
  if (!raw) return "";
  const match = raw.match(/(\d+)/);
  if (!match) return raw.startsWith("#") ? raw : `#${raw}`;
  return `#${Number(match[1])}`;
}

function toFiniteNumber(value, fallback = null) {
  if (value === null || value === undefined || value === "") return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Maps a raw fallback snapshot driver (from src/data/pilotos.json) into the API contract.
 */
export function normalizeFallbackDriver(driver) {
  const dorsal = normalizeDorsal(driver?.number ?? driver?.dorsal);
  return {
    slug: String(driver?.slug || "").trim(),
    custId: toFiniteNumber(driver?.custId ?? driver?.cust_id, null),
    dorsal,
    name: String(driver?.shortName || driver?.name || driver?.fullName || "").trim(),
    fullName: String(driver?.fullName || driver?.name || "").trim(),
    role: String(driver?.role || "").trim(),
    specialty: String(driver?.specialty || "").trim(),
    badge: String(driver?.badge || "DRIVER").trim(),
    country: String(driver?.country || "").trim(),
    countryCode: String(driver?.countryCode || driver?.flag_code || "").trim(),
    flag: String(driver?.flag || "").trim(),
    irating: toFiniteNumber(driver?.irating, null),
    safetyRating: toFiniteNumber(driver?.safetyRating ?? driver?.sr, null),
    lastRaceDelta: toFiniteNumber(driver?.lastRaceDelta ?? driver?.iratingDelta, null),
  };
}

/**
 * Normalizes upstream iRacePlan drivers and merges them onto the static roster snapshot.
 * Preserves roster metadata (slug, role, flag, dorsal) even when upstream only returns stats.
 */
export function normalizePilotPayload(upstreamPayload, fallbackDrivers = []) {
  const list = Array.isArray(upstreamPayload)
    ? upstreamPayload
    : Array.isArray(upstreamPayload?.drivers)
      ? upstreamPayload.drivers
      : Array.isArray(upstreamPayload?.data)
        ? upstreamPayload.data
        : Array.isArray(upstreamPayload?.data?.drivers)
          ? upstreamPayload.data.drivers
          : Array.isArray(upstreamPayload?.items)
            ? upstreamPayload.items
            : Array.isArray(upstreamPayload?.members)
              ? upstreamPayload.members
              : Array.isArray(upstreamPayload?.roster)
                ? upstreamPayload.roster
                : null;

  if (!list) return null;

  const baseDrivers = fallbackDrivers.map(normalizeFallbackDriver);
  const byCustId = new Map();
  const byDorsal = new Map();
  const bySlug = new Map();

  for (const d of list) {
    if (!d || typeof d !== "object") continue;
    const custId = toFiniteNumber(d.custId ?? d.cust_id ?? d.iracingId ?? d.iracing_id, null);
    const dorsal = normalizeDorsal(d.dorsal ?? d.number ?? d.carNumber ?? d.car_number);
    const slug = String(d.slug || "").trim().toLowerCase();
    if (custId !== null) byCustId.set(custId, d);
    if (dorsal) byDorsal.set(dorsal, d);
    if (slug) bySlug.set(slug, d);
  }

  if (baseDrivers.length === 0) {
    return list.map((d) => ({
      slug: String(d.slug || "").trim(),
      custId: toFiniteNumber(d.custId ?? d.cust_id ?? d.iracingId ?? d.iracing_id, null),
      dorsal: normalizeDorsal(d.dorsal ?? d.number ?? d.carNumber ?? d.car_number),
      name: String(d.shortName || d.name || d.fullName || "").trim(),
      fullName: String(d.fullName || d.name || "").trim(),
      role: String(d.role || "").trim(),
      specialty: String(d.specialty || "").trim(),
      badge: String(d.badge || "DRIVER").trim(),
      country: String(d.country || "").trim(),
      countryCode: String(d.countryCode || d.flag_code || "").trim(),
      flag: String(d.flag || "").trim(),
      irating: toFiniteNumber(d.irating ?? d.iRating, null),
      safetyRating: toFiniteNumber(d.safetyRating ?? d.safety_rating ?? d.sr, null),
      lastRaceDelta: toFiniteNumber(d.lastRaceDelta ?? d.last_race_delta ?? d.iratingDelta ?? d.delta, null),
    }));
  }

  return baseDrivers.map((base) => {
    const match =
      (base.custId !== null ? byCustId.get(base.custId) : undefined) ||
      (base.dorsal ? byDorsal.get(base.dorsal) : undefined) ||
      (base.slug ? bySlug.get(base.slug.toLowerCase()) : undefined);

    if (!match) {
      return {
        ...base,
        dataSource: "fallback",
        status: base.irating !== null ? "ok" : "no_data",
      };
    }

    const irating = extractDriverIrating(match) ?? base.irating;
    const safetyRating = extractDriverSafetyRating(match) ?? base.safetyRating;
    const lastRaceDelta = extractDriverDelta(match) ?? base.lastRaceDelta;
    return {
      ...base,
      dorsal: normalizeDorsal(match.dorsal ?? match.number ?? match.carNumber ?? match.car_number) || base.dorsal,
      irating,
      safetyRating,
      license: match.license ?? match.licenseClass ?? match.license_class ?? null,
      lastRaceDelta,
      dataSource: "live",
      status: irating !== null ? "ok" : "no_data",
    };
  });
}

function extractDriverIrating(d) {
  return toFiniteNumber(
    d?.irating ??
      d?.iRating ??
      d?.i_rating ??
      d?.ir ??
      d?.sportsCarIrating ??
      d?.sports_car_irating ??
      d?.roadIrating ??
      d?.road_irating ??
      d?.stats?.irating ??
      d?.stats?.iRating ??
      d?.licenses?.sports_car?.irating ??
      d?.licenses?.sportsCar?.irating ??
      d?.licenses?.road?.irating,
    null,
  );
}

function extractDriverSafetyRating(d) {
  return toFiniteNumber(
    d?.safetyRating ??
      d?.safety_rating ??
      d?.sr ??
      d?.stats?.safetyRating ??
      d?.stats?.safety_rating ??
      d?.licenses?.sports_car?.safety_rating ??
      d?.licenses?.sportsCar?.safetyRating ??
      d?.licenses?.road?.safety_rating,
    null,
  );
}

function extractDriverDelta(d) {
  return toFiniteNumber(
    d?.lastRaceDelta ??
      d?.last_race_delta ??
      d?.iratingDelta ??
      d?.irating_delta ??
      d?.delta ??
      d?.stats?.lastRaceDelta,
    null,
  );
}

function makeFallback(fallbackDrivers, reason, nowIso, updatedLabel = null) {
  return {
    ok: true,
    source: "fallback",
    reason,
    updatedAt: nowIso,
    snapshotUpdated: updatedLabel,
    drivers: fallbackDrivers.map((d) => {
      const norm = normalizeFallbackDriver(d);
      return {
        ...norm,
        dataSource: "fallback",
        status: norm.irating !== null ? "ok" : "no_data",
      };
    }),
  };
}

/**
 * Fetches live stats from iRacePlan when IRACEPLAN_API_KEY is configured,
 * falling back cleanly to the static snapshot on missing key, 401/403/429/5xx, timeout, or bad JSON.
 */
export async function buildPilotosResponse({
  env = {},
  fetchImpl = globalThis.fetch,
  fallbackDrivers = [],
  snapshotUpdated = null,
  now = () => new Date(),
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) {
  const nowIso = now().toISOString();
  const apiKey = String(env.IRACEPLAN_API_KEY || "").trim();
  const apiUrl = String(env.IRACEPLAN_API_URL || DEFAULT_IRACEPLAN_URL).trim();

  if (!apiKey) {
    return makeFallback(fallbackDrivers, "missing_api_key", nowIso, snapshotUpdated);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchImpl(apiUrl, {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${apiKey}`,
        "User-Agent": "Muntrume-Motorsport-Pilotos-Proxy/1.0",
      },
      signal: controller.signal,
    });

    if (!res || !res.ok) {
      const status = res?.status ?? 0;
      const reason =
        status === 401
          ? "http_401"
          : status === 403
            ? "http_403"
            : status === 429
              ? "http_429"
              : status >= 500
                ? "http_5xx"
                : `http_${status || "error"}`;
      return makeFallback(fallbackDrivers, reason, nowIso, snapshotUpdated);
    }

    let payload;
    try {
      payload = await res.json();
    } catch {
      return makeFallback(fallbackDrivers, "invalid_json", nowIso, snapshotUpdated);
    }

    const drivers = normalizePilotPayload(payload, fallbackDrivers);
    if (!drivers) {
      return makeFallback(fallbackDrivers, "invalid_payload", nowIso, snapshotUpdated);
    }

    return {
      ok: true,
      source: "iraceplan",
      reason: null,
      updatedAt: typeof payload?.updatedAt === "string" ? payload.updatedAt : nowIso,
      snapshotUpdated,
      drivers,
    };
  } catch (err) {
    const isAbort = err && (err.name === "AbortError" || /abort/i.test(String(err.message || "")));
    return makeFallback(fallbackDrivers, isAbort ? "timeout" : "network_error", nowIso, snapshotUpdated);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Lightweight circuit breaker for upstream iRacePlan calls.
 */
export function createCircuitBreaker({ failureThreshold = 3, cooldownMs = 60_000 } = {}) {
  let failures = 0;
  let openUntilMs = 0;

  return {
    canRequest(nowMs = Date.now()) {
      return nowMs >= openUntilMs;
    },
    recordSuccess() {
      failures = 0;
      openUntilMs = 0;
    },
    recordFailure(nowMs = Date.now()) {
      failures += 1;
      if (failures >= failureThreshold) {
        openUntilMs = nowMs + cooldownMs;
      }
    },
    state(nowMs = Date.now()) {
      return {
        open: nowMs < openUntilMs,
        failures,
        openUntilMs,
      };
    },
  };
}

/**
 * Bounded exponential backoff with jitter for retrying transient 429/5xx errors.
 */
export function retryBackoffWithJitterMs(attempt, { baseMs = 250, maxMs = 4000, rand = Math.random } = {}) {
  const exp = Math.min(maxMs, baseMs * Math.pow(2, Math.max(0, Number(attempt) || 0)));
  const jitter = Math.floor(rand() * Math.max(1, exp * 0.25));
  return Math.min(maxMs, exp + jitter);
}
