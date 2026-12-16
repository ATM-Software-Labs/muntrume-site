/**
 * Muntru Bot · Discord Marketing: 1 Promotional Setup Pack per Car with Expiration & Merit Unlock (0 D1 reads).
 *
 * Rules:
 *   - Each member can claim 1 promotional setup pack for 1 car of their choice for `trialDays` (default 14, range 7–30).
 *   - After `trialDays`, access expires and locks (`status: "expired_locked"`) unless the member has earned
 *     at least `requiredMerit` (default 2) valid team contributions (debrief, lap/telemetry, setup help, forum participation).
 *   - Once `meritPoints >= requiredMerit`, access unlocks/renews (`status: "unlocked"`).
 *   - Stored in DO cached store (`promo_setup_grants`) ONLY when state changes; 0 writes for users without a grant.
 */

export const DEFAULT_TRIAL_DAYS = 14;
export const DEFAULT_REQUIRED_MERIT = 2;
export const MERIT_COOLDOWN_MS = 12 * 60 * 60_000; // 12h per user+kind to prevent spam farming & DO writes

export const VALID_MERIT_KINDS = Object.freeze([
  "debrief",
  "lap_telemetry",
  "setup_help",
  "forum_participation",
]);

function normalizeCarKey(raw) {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 64);
}

export function evaluateGrantStatus(grant, { nowMs = Date.now(), requiredMerit = DEFAULT_REQUIRED_MERIT } = {}) {
  if (!grant) return { status: "none", hasAccess: false, daysLeft: 0, meritPoints: 0, requiredMerit };
  const meritPoints = Number(grant.meritPoints || 0);
  const req = Math.max(1, Number(grant.requiredMerit || requiredMerit));
  if (grant.unlockedAt || meritPoints >= req) {
    return {
      status: "unlocked",
      hasAccess: true,
      daysLeft: null,
      meritPoints,
      requiredMerit: req,
      car: grant.car,
      carLabel: grant.carLabel || grant.car,
    };
  }
  const expiresAtMs = Number(grant.expiresAtMs || 0);
  if (nowMs < expiresAtMs) {
    const daysLeft = Math.max(1, Math.ceil((expiresAtMs - nowMs) / 86_400_000));
    return {
      status: "active",
      hasAccess: true,
      daysLeft,
      expiresAt: new Date(expiresAtMs).toISOString().slice(0, 10),
      meritPoints,
      requiredMerit: req,
      car: grant.car,
      carLabel: grant.carLabel || grant.car,
    };
  }
  return {
    status: "expired_locked",
    hasAccess: false,
    daysLeft: 0,
    expiredAt: new Date(expiresAtMs).toISOString().slice(0, 10),
    meritPoints,
    requiredMerit: req,
    car: grant.car,
    carLabel: grant.carLabel || grant.car,
  };
}

export function createPromoSetupsManager({ store, env = {}, now = () => Date.now() } = {}) {
  const trialDays = Math.max(7, Math.min(30, Number(env.PROMO_SETUP_TRIAL_DAYS || DEFAULT_TRIAL_DAYS) || DEFAULT_TRIAL_DAYS));
  const requiredMerit = Math.max(1, Math.min(10, Number(env.PROMO_SETUP_REQUIRED_MERIT || DEFAULT_REQUIRED_MERIT) || DEFAULT_REQUIRED_MERIT));
  let memGrants = null;

  async function loadAll() {
    if (memGrants) return memGrants;
    const saved = store ? await store.get("promo_setup_grants").catch(() => null) : null;
    memGrants = saved && typeof saved === "object" ? { ...saved } : {};
    return memGrants;
  }

  async function saveAll(grants) {
    memGrants = grants;
    if (store) await store.put("promo_setup_grants", grants);
  }

  async function claimPack({ userId, car, nowMs = now() } = {}) {
    const uid = String(userId || "").trim();
    const carLabel = String(car || "").trim().slice(0, 64);
    const carKey = normalizeCarKey(carLabel);
    if (!uid || !carKey) {
      return { ok: false, reason: "invalid_input", d1Reads: 0 };
    }
    const grants = await loadAll();
    const existing = grants[uid];
    if (existing) {
      const st = evaluateGrantStatus(existing, { nowMs, requiredMerit });
      return {
        ok: false,
        reason: st.status === "expired_locked" ? "expired_needs_merit" : "already_claimed",
        grant: st,
        d1Reads: 0,
      };
    }

    const expiresAtMs = nowMs + trialDays * 86_400_000;
    grants[uid] = {
      userId: uid,
      car: carKey,
      carLabel,
      claimedAtMs: nowMs,
      expiresAtMs,
      trialDays,
      requiredMerit,
      meritPoints: 0,
      contributions: [],
      unlockedAt: null,
    };
    await saveAll(grants);
    return {
      ok: true,
      action: "claimed",
      grant: evaluateGrantStatus(grants[uid], { nowMs, requiredMerit }),
      d1Reads: 0,
    };
  }

  async function getStatus({ userId, nowMs = now() } = {}) {
    const uid = String(userId || "").trim();
    if (!uid) return { ok: false, status: "none", d1Reads: 0 };
    const grants = await loadAll();
    const st = evaluateGrantStatus(grants[uid] || null, { nowMs, requiredMerit });
    return { ok: true, ...st, d1Reads: 0 };
  }

  /**
   * Credits a valid team contribution ONLY for users who already have a promo grant
   * (0 DO writes for non-promo users; 12h cooldown per kind to prevent spam farming).
   */
  async function recordContribution({ userId, kind, note = "", nowMs = now() } = {}) {
    const uid = String(userId || "").trim();
    if (!uid || !VALID_MERIT_KINDS.includes(kind)) {
      return { ok: false, credited: false, reason: "invalid_contribution", d1Reads: 0 };
    }
    const grants = await loadAll();
    const g = grants[uid];
    if (!g) {
      // No promo grant -> 0 DO writes!
      return { ok: true, credited: false, reason: "no_active_grant", d1Reads: 0 };
    }
    const contribs = Array.isArray(g.contributions) ? g.contributions : [];
    const lastSame = [...contribs].reverse().find((c) => c.kind === kind);
    if (lastSame && nowMs - Number(lastSame.atMs || 0) < MERIT_COOLDOWN_MS) {
      return {
        ok: true,
        credited: false,
        reason: "cooldown",
        grant: evaluateGrantStatus(g, { nowMs, requiredMerit }),
        d1Reads: 0,
      };
    }

    contribs.push({ kind, atMs: nowMs, note: String(note || "").slice(0, 80) });
    if (contribs.length > 20) contribs.splice(0, contribs.length - 20);
    g.contributions = contribs;
    g.meritPoints = Number(g.meritPoints || 0) + 1;
    const req = Math.max(1, Number(g.requiredMerit || requiredMerit));
    let justUnlocked = false;
    if (!g.unlockedAt && g.meritPoints >= req) {
      g.unlockedAt = new Date(nowMs).toISOString();
      justUnlocked = true;
    }
    await saveAll(grants);
    return {
      ok: true,
      credited: true,
      justUnlocked,
      grant: evaluateGrantStatus(g, { nowMs, requiredMerit }),
      d1Reads: 0,
    };
  }

  async function renewOrUnlock({ userId, nowMs = now() } = {}) {
    const uid = String(userId || "").trim();
    const grants = await loadAll();
    const g = grants[uid];
    if (!g) return { ok: false, reason: "no_grant", d1Reads: 0 };
    const st = evaluateGrantStatus(g, { nowMs, requiredMerit });
    if (st.status === "unlocked") {
      return { ok: true, action: "already_unlocked", grant: st, d1Reads: 0 };
    }
    if (Number(g.meritPoints || 0) >= Number(g.requiredMerit || requiredMerit)) {
      g.unlockedAt = new Date(nowMs).toISOString();
      await saveAll(grants);
      return {
        ok: true,
        action: "unlocked",
        grant: evaluateGrantStatus(g, { nowMs, requiredMerit }),
        d1Reads: 0,
      };
    }
    return {
      ok: false,
      reason: "insufficient_merit",
      grant: st,
      missing: Math.max(1, Number(g.requiredMerit || requiredMerit) - Number(g.meritPoints || 0)),
      d1Reads: 0,
    };
  }

  function summary({ nowMs = now() } = {}) {
    const all = memGrants || {};
    let active = 0;
    let expiredLocked = 0;
    let unlocked = 0;
    for (const g of Object.values(all)) {
      const st = evaluateGrantStatus(g, { nowMs, requiredMerit });
      if (st.status === "active") active += 1;
      else if (st.status === "expired_locked") expiredLocked += 1;
      else if (st.status === "unlocked") unlocked += 1;
    }
    return { total: active + expiredLocked + unlocked, active, expiredLocked, unlocked, trialDays, requiredMerit };
  }

  return {
    claimPack,
    getStatus,
    recordContribution,
    renewOrUnlock,
    summary,
  };
}
