/**
 * Muntrume Motorsport · Overlay Rating Profile Resolver.
 * Prohibits misleading "Rookie" or iRating = 1 fallbacks in practice/test/offline sessions.
 * Standalone, zero-dependency module (does not touch studio-app.ts, live.rs, or mmt-redesign.ts).
 */

export type RatingSource = "live" | "cache" | "manual" | "none";

export interface StoredRatingProfile {
  custId: string;
  discipline: "sports_car" | "formula" | "oval" | "dirt_road" | "dirt_oval";
  irating: number | null;
  license: string | null;
  sr: number | null;
  practiceOnly?: boolean;
  source: Exclude<RatingSource, "none">;
  updatedAt: string;
}

export interface ResolvedRatingDisplay {
  iratingDisplay: string;
  licenseDisplay: string;
  badge: "LIVE" | "CACHE" | "MANUAL" | "TEST";
  source: RatingSource;
  needsOnboarding: boolean;
}

const STORAGE_PREFIX = "mmt_rating_profile_v1_";

export function isInvalidFallbackRating(irating: number | null | undefined, license: string | null | undefined): boolean {
  if (irating === 1) return true;
  if (license && /^rookie$/i.test(String(license).trim()) && (irating === null || irating === undefined || irating <= 1)) {
    return true;
  }
  return false;
}

export function loadRatingProfile(custId: string): StoredRatingProfile | null {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + String(custId || "").trim());
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredRatingProfile;
    if (!parsed || !parsed.custId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveRatingProfile(profile: StoredRatingProfile): void {
  try {
    localStorage.setItem(STORAGE_PREFIX + String(profile.custId).trim(), JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

export function resolveOverlayRating(opts: {
  custId?: string | null;
  liveIrating?: number | null;
  liveLicense?: string | null;
  liveSr?: number | null;
}): ResolvedRatingDisplay {
  const hasValidLive =
    typeof opts.liveIrating === "number" &&
    opts.liveIrating > 1 &&
    !isInvalidFallbackRating(opts.liveIrating, opts.liveLicense);

  if (hasValidLive) {
    const srPart = typeof opts.liveSr === "number" ? " " + opts.liveSr.toFixed(2) : "";
    return {
      iratingDisplay: String(opts.liveIrating),
      licenseDisplay: (opts.liveLicense || "—") + srPart,
      badge: "LIVE",
      source: "live",
      needsOnboarding: false,
    };
  }

  const cached = opts.custId ? loadRatingProfile(opts.custId) : null;
  if (cached) {
    if (cached.practiceOnly || cached.irating === null || isInvalidFallbackRating(cached.irating, cached.license)) {
      return {
        iratingDisplay: "—",
        licenseDisplay: "TEST",
        badge: "TEST",
        source: cached.source,
        needsOnboarding: false,
      };
    }
    const srPart = typeof cached.sr === "number" ? " " + cached.sr.toFixed(2) : "";
    return {
      iratingDisplay: String(cached.irating),
      licenseDisplay: (cached.license || "—") + srPart,
      badge: cached.source === "manual" ? "MANUAL" : "CACHE",
      source: cached.source,
      needsOnboarding: false,
    };
  }

  return {
    iratingDisplay: "—",
    licenseDisplay: "TEST",
    badge: "TEST",
    source: "none",
    needsOnboarding: Boolean(opts.custId),
  };
}
