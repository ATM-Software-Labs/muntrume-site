import test from "node:test";
import assert from "node:assert/strict";
import { signInvite, verifyInvite, decodeInviteUnverified, inviteUrl, parseDorsal, INVITE_TTL_MIN_SECONDS, INVITE_TTL_MAX_SECONDS } from "../../src/lib/invite-token.ts";

const SECRET = "test-secret-test-secret-test-secret-0123456789";
const OTHER = "other-secret-other-secret-other-secret-9876";
const input = { discordId: "123456789012345678", dorsal: 16, role: "GT3", perm: "pilot" };
const NOW = Date.UTC(2027, 0, 10, 12, 0, 0);

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");

test("signs and verifies a token with the mmt2.<payload>.<HMAC> shape", async () => {
  const { token, claims } = await signInvite(input, SECRET, NOW);
  assert.match(token, /^mmt2\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/);
  const r = await verifyInvite(token, SECRET, NOW + 1000);
  assert.equal(r.valid, true);
  assert.deepEqual(r.claims, claims);
  assert.equal(r.claims.dorsal, 16);
  assert.equal(r.claims.role, "GT3");
  assert.equal(r.claims.perm, "pilot");
});

test("rejects a wrong secret", async () => {
  const { token } = await signInvite(input, SECRET, NOW);
  const r = await verifyInvite(token, OTHER, NOW);
  assert.deepEqual([r.valid, r.reason], [false, "invalid_signature"]);
});

test("rejects a tampered payload (dorsal/permission escalation)", async () => {
  const { token, claims } = await signInvite(input, SECRET, NOW);
  const [, , sig] = token.split(".");
  const forged = b64({ v: 2, d: claims.discordId, n: 1, r: "GT3", p: "staff", iat: claims.iat, exp: claims.exp, j: claims.nonce });
  const r = await verifyInvite("mmt2." + forged + "." + sig, SECRET, NOW);
  assert.deepEqual([r.valid, r.reason], [false, "invalid_signature"]);
});

test("rejects a tampered or truncated signature", async () => {
  const { token } = await signInvite(input, SECRET, NOW);
  // flip the first signature char: the last base64url char carries 2 padding bits a lenient decoder ignores (flaky)
  const cut = token.lastIndexOf(".") + 1;
  const flipped = token.slice(0, cut) + (token[cut] === "A" ? "Q" : "A") + token.slice(cut + 1);
  assert.equal((await verifyInvite(flipped, SECRET, NOW)).valid, false);
  assert.equal((await verifyInvite(token.slice(0, -3), SECRET, NOW)).reason, "invalid_format");
});

test("rejects expired tokens and tokens from the future", async () => {
  const { token, claims } = await signInvite({ ...input, ttlSeconds: INVITE_TTL_MIN_SECONDS }, SECRET, NOW);
  const justBefore = await verifyInvite(token, SECRET, (claims.exp - 1) * 1000);
  assert.equal(justBefore.valid, true);
  const atExp = await verifyInvite(token, SECRET, claims.exp * 1000);
  assert.deepEqual([atExp.valid, atExp.reason], [false, "expired"]);
  const early = await verifyInvite(token, SECRET, NOW - 3600 * 1000);
  assert.deepEqual([early.valid, early.reason], [false, "not_yet_valid"]);
});

test("ttl is clamped to [15 min, 7 days] and defaults to 72 h", async () => {
  const short = await signInvite({ ...input, ttlSeconds: 1 }, SECRET, NOW);
  assert.equal(short.claims.exp - short.claims.iat, INVITE_TTL_MIN_SECONDS);
  const long = await signInvite({ ...input, ttlSeconds: 10 ** 9 }, SECRET, NOW);
  assert.equal(long.claims.exp - long.claims.iat, INVITE_TTL_MAX_SECONDS);
  const def = await signInvite(input, SECRET, NOW);
  assert.equal(def.claims.exp - def.claims.iat, 72 * 3600);
});

test("missing secret: verify answers no_secret, sign refuses short secrets", async () => {
  const { token } = await signInvite(input, SECRET, NOW);
  assert.equal((await verifyInvite(token, "", NOW)).reason, "no_secret");
  await assert.rejects(() => signInvite(input, "short", NOW), /INVITE_SIGNING_SECRET/);
  await assert.rejects(() => signInvite(input, "", NOW), /INVITE_SIGNING_SECRET/);
});

test("garbage input never throws", async () => {
  for (const bad of ["", "abc", "mmt1.aaaa.bbbb", "mmt2..", "mmt2.a.b", null, undefined, 42, "mmt2." + "A".repeat(30) + "." + "B".repeat(43)]) {
    const r = await verifyInvite(bad, SECRET, NOW);
    assert.equal(r.valid, false, String(bad));
  }
});

test("rejects invalid claims even with a correct signature shape", async () => {
  const body = b64({ v: 2, d: "abc", n: 5000, r: "Nope", p: "root", iat: 1, exp: 2, j: "x" });
  assert.equal((await verifyInvite("mmt2." + body + "." + "A".repeat(43), SECRET, NOW)).reason, "invalid_claims");
  assert.equal(decodeInviteUnverified("mmt2." + body + "." + "A".repeat(43)), null);
});

test("each signature is unique (nonce) and decodeInviteUnverified reads claims without trusting them", async () => {
  const a = await signInvite(input, SECRET, NOW);
  const b = await signInvite(input, SECRET, NOW);
  assert.notEqual(a.token, b.token);
  assert.equal(decodeInviteUnverified(a.token).discordId, input.discordId);
});

test("inviteUrl and parseDorsal", async () => {
  const { token } = await signInvite(input, SECRET, NOW);
  assert.equal(inviteUrl("https://muntru.me/", token), "https://muntru.me/join/?invite=" + encodeURIComponent(token));
  assert.deepEqual(["#16", "16", " 007 ", "999"].map(parseDorsal), [16, 16, 7, 999]);
  assert.deepEqual(["", "abc", "1000", "-1", "1.5", null].map(parseDorsal), [null, null, null, null, null, null]);
});
