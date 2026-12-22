/**
 * MMT Sync Desktop · Membership Guard & Bounded Batch Sync Planner.
 *
 * Ensures bulk .sto sync is enabled only for active, non-expired, non-revoked
 * Muntrume Motorsport members, and skips files whose sha256 is already present.
 */

export function verifyTeamMembership(claim, { nowMs = Date.now(), revokedIds = [] } = {}) {
  if (!claim || typeof claim !== "object") {
    return { allowed: false, reason: "missing_claim" };
  }
  const memberId = String(claim.memberId || "").trim();
  if (!memberId) {
    return { allowed: false, reason: "missing_member_id" };
  }
  const revokedSet = new Set((revokedIds || []).map((id) => String(id).trim()));
  if (revokedSet.has(memberId) || claim.revoked === true) {
    return { allowed: false, reason: "revoked" };
  }
  if (claim.status !== "active") {
    return { allowed: false, reason: "inactive" };
  }
  const expMs = typeof claim.expiresAt === "number" ? claim.expiresAt : Date.parse(String(claim.expiresAt || ""));
  if (!Number.isFinite(expMs) || expMs <= nowMs) {
    return { allowed: false, reason: "expired" };
  }
  return { allowed: true, reason: "ok", memberId, role: claim.role || "driver" };
}

export function planBatchSync(files = [], existingHashes = [], { batchSize = 25 } = {}) {
  const existing = new Set((existingHashes || []).map((h) => String(h).trim()).filter(Boolean));
  const toSync = [];
  const skipped = [];

  for (const file of Array.isArray(files) ? files : []) {
    if (!file || typeof file !== "object") continue;
    const hash = String(file.sha256 || "").trim();
    if (hash && existing.has(hash)) {
      skipped.push(file);
    } else {
      toSync.push(file);
    }
  }

  const size = Math.max(1, Number(batchSize) || 25);
  const batches = [];
  for (let i = 0; i < toSync.length; i += size) {
    batches.push(toSync.slice(i, i + size));
  }

  return {
    total: toSync.length + skipped.length,
    toSyncCount: toSync.length,
    skippedCount: skipped.length,
    batchCount: batches.length,
    batches,
  };
}

export function shouldRetryStatus(status, attempt = 0, maxRetries = 3) {
  if (Number(attempt) >= Number(maxRetries)) return false;
  const code = Number(status);
  return code === 429 || (code >= 500 && code < 600) || code === 0;
}

export function createSyncStatusTracker() {
  let state = {
    status: "idle",
    done: 0,
    total: 0,
    skipped: 0,
    failed: 0,
    lastSha256: null,
    lastError: null,
    updatedAt: null,
  };

  return {
    start(total, nowIso = new Date().toISOString()) {
      state = { ...state, status: "syncing", done: 0, total: Number(total) || 0, failed: 0, lastError: null, updatedAt: nowIso };
    },
    markSynced(sha256, nowIso = new Date().toISOString()) {
      state = { ...state, done: state.done + 1, lastSha256: sha256 || state.lastSha256, updatedAt: nowIso };
    },
    markSkipped(nowIso = new Date().toISOString()) {
      state = { ...state, skipped: state.skipped + 1, done: state.done + 1, updatedAt: nowIso };
    },
    markFailed(reason, nowIso = new Date().toISOString()) {
      state = { ...state, failed: state.failed + 1, lastError: String(reason || "sync_error").slice(0, 120), updatedAt: nowIso };
    },
    finish(nowIso = new Date().toISOString()) {
      state = { ...state, status: state.failed > 0 ? "partial_error" : "ok", updatedAt: nowIso };
    },
    snapshot() {
      return { ...state };
    },
  };
}

/**
 * Validates an API base URL before fetch to avoid malformed/invalid API path errors.
 */
export function validateApiBaseUrl(baseUrl) {
  try {
    const u = new URL(String(baseUrl || "").trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") {
      return { valid: false, error: "invalid_protocol" };
    }
    return { valid: true, origin: u.origin, base: u.toString().replace(/\/+$/, "") };
  } catch {
    return { valid: false, error: "invalid_base_url" };
  }
}

/**
 * Safely encodes relative setup paths containing spaces/subfolders
 * (e.g. "v8supercars holden2019/MMT by Muntrume/26S4/WEEK 12/Knockhill Racing/MMT_V8SUPE_KNC_R_W.sto").
 */
export function encodeSetupApiPath(baseUrl, relativePath) {
  const check = validateApiBaseUrl(baseUrl);
  if (!check.valid) {
    return { ok: false, code: check.error, endpoint: null, recoverable: true };
  }
  const cleanRel = String(relativePath || "")
    .replace(/\\/g, "/")
    .replace(/^\/+/, "");
  if (!cleanRel || cleanRel.includes("..")) {
    return { ok: false, code: "invalid_relative_path", endpoint: null, recoverable: true };
  }
  const encoded = cleanRel.split("/").filter(Boolean).map(encodeURIComponent).join("/");
  return {
    ok: true,
    code: null,
    endpoint: `${check.base}/${encoded}`,
    recoverable: false,
  };
}

export const SYNC_PACKAGES = Object.freeze(["27S1-Active", "MMT_Vault_Archive", "Full-Team"]);

/**
 * Resolves which setup package can be synced in 1 click, gated by active team membership.
 */
export function selectSyncPackage(packageId, claim, { nowMs = Date.now(), revokedIds = [] } = {}) {
  const membership = verifyTeamMembership(claim, { nowMs, revokedIds });
  if (!membership.allowed) {
    return { allowed: false, reason: membership.reason, packageId: null, roots: [] };
  }
  const safePkg = SYNC_PACKAGES.includes(packageId) ? packageId : "27S1-Active";
  const roots =
    safePkg === "Full-Team"
      ? ["27S1", "MMT_Vault_Archive"]
      : safePkg === "MMT_Vault_Archive"
        ? ["MMT_Vault_Archive"]
        : ["27S1"];
  return {
    allowed: true,
    reason: "ok",
    memberId: membership.memberId,
    packageId: safePkg,
    roots,
  };
}
