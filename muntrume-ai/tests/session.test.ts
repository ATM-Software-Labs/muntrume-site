import { describe, expect, it } from "vitest";
import { getClientIp } from "../src/lib/api/clientIp";
import { extractSessionToken, signSessionToken, verifySessionToken } from "../src/lib/auth/session";

const SECRET = "test-secret-only-for-unit-tests-0123456789";
const now = 1_800_000_000;

describe("session tokens", () => {
  const good = signSessionToken({ sub: "user-1", role: "mmt_pilot", exp: now + 3600 }, SECRET);

  it("verifies a valid HS256 token", () => {
    expect(verifySessionToken(good, { secret: SECRET, nowSec: now })).toEqual({ role: "mmt_pilot", userId: "user-1", verified: true });
  });

  it("treats tampered, expired, wrong-secret, alg=none and short secrets as guest", () => {
    const [h, p, s] = good.split(".") as [string, string, string];
    const forged = Buffer.from(JSON.stringify({ sub: "user-1", role: "mmt_engineer", exp: now + 3600 })).toString("base64url");
    expect(verifySessionToken(h + "." + forged + "." + s, { secret: SECRET, nowSec: now }).role).toBe("guest");
    expect(verifySessionToken(good, { secret: SECRET, nowSec: now + 7200 }).role).toBe("guest");
    expect(verifySessionToken(good, { secret: SECRET.replace("t", "T"), nowSec: now }).role).toBe("guest");
    const none = Buffer.from(JSON.stringify({ alg: "none" })).toString("base64url");
    expect(verifySessionToken(none + "." + p + ".", { secret: SECRET, nowSec: now }).role).toBe("guest");
    expect(verifySessionToken(good, { secret: "short", nowSec: now }).role).toBe("guest");
    expect(verifySessionToken(null, { secret: SECRET, nowSec: now }).role).toBe("guest");
  });

  it("checks issuer / audience when configured", () => {
    const t = signSessionToken({ sub: "u", role: "mmt_engineer", exp: now + 60, iss: "muntru.me", aud: "mmt-ai" }, SECRET);
    expect(verifySessionToken(t, { secret: SECRET, nowSec: now, issuer: "muntru.me", audience: "mmt-ai" }).role).toBe("mmt_engineer");
    expect(verifySessionToken(t, { secret: SECRET, nowSec: now, issuer: "evil" }).role).toBe("guest");
  });

  it("reads bearer or cookie", () => {
    expect(extractSessionToken(new Headers({ authorization: "Bearer abc" }))).toBe("abc");
    expect(extractSessionToken(new Headers({ cookie: "a=1; mmt_session=xyz" }))).toBe("xyz");
  });
});

describe("client ip", () => {
  it("uses the trusted hop from the right, not the client-supplied left entry", () => {
    const h = new Headers({ "x-forwarded-for": "6.6.6.6, 203.0.113.9" });
    expect(getClientIp(h, { trustedProxyHops: 1, trustCfConnectingIp: false })).toBe("203.0.113.9");
    expect(getClientIp(h, { trustedProxyHops: 0, trustCfConnectingIp: false })).toBe("unknown");
    expect(getClientIp(new Headers({ "cf-connecting-ip": "198.51.100.1" }), { trustedProxyHops: 0, trustCfConnectingIp: true })).toBe("198.51.100.1");
  });
});
