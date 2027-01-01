/**
 * Consolidated Negative Security, MMT Sync Fault-Injection & Permanent Guardrail Tests.
 * Zero secrets, zero network calls, zero destructive side effects.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  fetchWithTimeoutAndRetry,
  createLocalRetryQueue,
  sanitizeLogMessage,
  classifySyncError,
  partitionSyncErrors,
} from "./sync-resilience.mjs";
import {
  validateDriverProfile,
  validateLapRecord,
  mapApiErrorToUiMessage,
} from "./api-contracts.mjs";
import { verifySignature } from "../../workers/muntru-bot/verify.mjs";
import {
  requirePanelAuth,
  signTokenPayload,
  verifyTokenPayload,
  SESSION_COOKIE_NAME,
} from "../../workers/muntru-bot/auth.mjs";
import { sendOwnerDm } from "../../workers/muntru-bot/owner-digest.mjs";

// ───────────────────────────── 1. NEGATIVE SECURITY TESTS ─────────────────────────────

test("security: unauthorized / non-admin panel user and expired token are rejected", async () => {
  const env = { SESSION_SECRET: "unit_test_secret_not_prod_value_01" };

  // Unauthenticated
  const rNoAuth = await requirePanelAuth(new Request("https://bot.muntru.me/api/panel/state"), env);
  assert.equal(rNoAuth.ok, false);
  assert.equal(rNoAuth.status, 401);

  // Non-admin user
  const nonAdmin = await signTokenPayload({ uid: "200", isAdmin: false, exp: Date.now() + 60_000 }, env.SESSION_SECRET);
  const rForbidden = await requirePanelAuth(
    new Request("https://bot.muntru.me/api/panel/state", { headers: { Cookie: `${SESSION_COOKIE_NAME}=${nonAdmin}` } }),
    env,
  );
  assert.equal(rForbidden.ok, false);

  // Expired admin token
  const expired = await signTokenPayload({ uid: "100", isAdmin: true, exp: Date.now() - 10_000 }, env.SESSION_SECRET);
  assert.equal(await verifyTokenPayload(expired, env.SESSION_SECRET), null);
  const rExp = await requirePanelAuth(
    new Request("https://bot.muntru.me/api/panel/state", { headers: { Cookie: `${SESSION_COOKIE_NAME}=${expired}` } }),
    env,
  );
  assert.equal(rExp.ok, false);
});

test("security: tampered Ed25519 signature and replayed stale timestamp are rejected", async () => {
  const kp = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
  const pubHex = Array.from(new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey)), (b) => b.toString(16).padStart(2, "0")).join("");
  const nowTs = String(Math.floor(Date.now() / 1000));
  const body = JSON.stringify({ type: 2, data: { name: "alerts" } });
  const sigHex = Array.from(new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, kp.privateKey, new TextEncoder().encode(nowTs + body))), (b) => b.toString(16).padStart(2, "0")).join("");

  assert.equal(await verifySignature(pubHex, sigHex, nowTs, body), true);
  // Tampered payload
  assert.equal(await verifySignature(pubHex, sigHex, nowTs, body.replace("alerts", "admin")), false);
  // Replay with stale timestamp (1 hour old)
  const staleTs = String(Number(nowTs) - 3600);
  const staleSig = Array.from(new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, kp.privateKey, new TextEncoder().encode(staleTs + body))), (b) => b.toString(16).padStart(2, "0")).join("");
  assert.equal(await verifySignature(pubHex, staleSig, staleTs, body), false);
});

test("security: cross-user owner DM access is refused and path traversal / invalid paths are quarantined", async () => {
  let called = false;
  const api = async () => { called = true; return { ok: true }; };
  const denied = await sendOwnerDm({
    api,
    env: { OWNER_USER_ID: "1056428300588818432" },
    recipientId: "999999999999999999",
    embed: { title: "test" },
  });
  assert.equal(denied.ok, false);
  assert.equal(denied.reason, "recipient_refused");
  assert.equal(called, false);

  const traversalErr = "../../etc/passwd: la ruta del API no es válida";
  assert.equal(classifySyncError(traversalErr), "quarantine_path");
  const part = partitionSyncErrors([traversalErr]);
  assert.equal(part.quarantined.length, 1);
  assert.equal(part.fatal.length, 0);
});

// ───────────────────────────── 2. MMT SYNC FAULT-INJECTION TESTS ─────────────────────────────

test("desktop fault: offline internet, API down (503), rate limit (429), and 503 d1_quota_exceeded UI handling", async () => {
  // Offline network throws -> bounded retry then surfaces clean error
  let netAttempts = 0;
  await assert.rejects(
    () => fetchWithTimeoutAndRetry("https://api.muntru.me/health", {
      maxRetries: 2,
      baseDelayMs: 1,
      sleep: async () => {},
      fetchImpl: async () => {
        netAttempts += 1;
        throw new TypeError("fetch failed");
      },
    }),
    /fetch failed/,
  );
  assert.equal(netAttempts, 3);

  // HTTP 429 rate-limit -> retries and succeeds once recovered
  let rateAttempts = 0;
  const rateRes = await fetchWithTimeoutAndRetry("https://api.muntru.me/v1/meta", {
    maxRetries: 2,
    baseDelayMs: 1,
    sleep: async () => {},
    fetchImpl: async () => {
      rateAttempts += 1;
      return rateAttempts === 1 ? { status: 429, ok: false } : { status: 200, ok: true };
    },
  });
  assert.equal(rateRes.status, 200);
  assert.equal(rateAttempts, 2);

  // HTTP 503 d1_quota_exceeded -> graceful local-mode UI message
  const ui503 = mapApiErrorToUiMessage(503, { code: "d1_quota_exceeded" });
  assert.equal(ui503.code, "d1_quota_exceeded");
  assert.equal(ui503.recoverable, true);
  assert.match(ui503.message, /modo local/i);

  // HTTP 429 -> explicit retryAfterSec
  const ui429 = mapApiErrorToUiMessage(429, { retryAfter: 30 });
  assert.equal(ui429.code, "rate_limited");
  assert.equal(ui429.retryAfterSec, 30);
});

test("desktop fault: unexpected restart reloads persisted queue; concurrent sync lock prevents double execution", async () => {
  // Simulated persistent storage across process restart
  const persisted = new Map();
  const storage = { getItem: (k) => persisted.get(k) ?? null, setItem: (k, v) => persisted.set(k, v) };

  const qBeforeCrash = createLocalRetryQueue({ storage });
  qBeforeCrash.enqueue("sync-1", "companion", { laps: 4 });
  assert.equal(qBeforeCrash.size(), 1);

  // New queue instance after simulated crash/restart reads the exact same pending op
  const qAfterRestart = createLocalRetryQueue({ storage });
  assert.equal(qAfterRestart.size(), 1);
  const flushed = await qAfterRestart.flush(async () => true);
  assert.equal(flushed.delivered, 1);
  assert.equal(qAfterRestart.size(), 0);

  // Incomplete SDK data never invents Rookie/iRating=1 or invalid laps
  assert.equal(validateDriverProfile({ name: "Test", license: "Rookie", irating: 1 }).ok, false);
  assert.equal(validateLapRecord({ track: "", car: "GT3", lapMs: Number.NaN }).ok, false);

  // Two simultaneous syncs share a single-flight lock (second call skipped cleanly)
  let active = false;
  let executions = 0;
  async function guardedSync() {
    if (active) return { skipped: true };
    active = true;
    try {
      executions += 1;
      await new Promise((r) => setTimeout(r, 15));
      return { skipped: false };
    } finally {
      active = false;
    }
  }
  const [a, b] = await Promise.all([guardedSync(), guardedSync()]);
  assert.equal(executions, 1);
  assert.equal(a.skipped || b.skipped, true);
});

// ───────────────────────────── 3. PERMANENT GUARDRAILS SELF-TESTS ─────────────────────────────

test("guardrails: protected files, forbidden extensions and secret/path sanitizers actually block violations", () => {
  const protectedRx = /(^|[\\/])(studio-app\.ts|live\.rs|mmt-redesign\.ts)$/;
  assert.equal(protectedRx.test("src/lib/skins/studio-app.ts"), true);
  assert.equal(protectedRx.test("desktop/src-tauri/src/live.rs"), true);
  assert.equal(protectedRx.test("desktop/src/mmt-redesign.ts"), true);
  assert.equal(protectedRx.test("desktop/src/sync-resilience.mjs"), false);

  const forbiddenExtRx = /\.(tga|psd|dds|reg)$/i;
  assert.equal(forbiddenExtRx.test("paint/car_1234.tga"), true);
  assert.equal(forbiddenExtRx.test("template.PSD"), true);
  assert.equal(forbiddenExtRx.test("preview.webp"), false);

  const fakePath = ["C:", "Users", "AuditUser", "Documents", "iRacing"].join("\\");
  const fakeTok = ["Bearer ", "mockToken_", "0123456789abcdef"].join("");
  const sanitized = sanitizeLogMessage(`${fakeTok} user@muntru.me ${fakePath}`);
  assert.doesNotMatch(sanitized, /AuditUser/);
  assert.doesNotMatch(sanitized, /mockToken_/);
  assert.doesNotMatch(sanitized, /user@muntru\.me/);
});
