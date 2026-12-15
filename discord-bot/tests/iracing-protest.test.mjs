import test from "node:test";
import assert from "node:assert/strict";
import {
  parseIracingProtestEmail,
  formatProtestDiscordMarkdown,
  resolvePrivateProtestChannel,
  verifyProtestWebhookAuth,
  processIracingProtest,
} from "../../workers/muntru-bot/iracing-protest.mjs";
import { CHANNEL_ROUTES, GENERAL_CHANNEL_ID } from "../../workers/muntru-bot/channel-policy.mjs";

const SAMPLE_PROTEST_EMAIL = {
  from: "iRacing Support <protest@iracing.com>",
  subject: "iRacing Protest Resolution [Ticket #984321]",
  text: [
    "Once again we'd like to thank you for taking the time to submit your protest.",
    "Ticket Number: 984321",
    "Session ID: 71829345",
    "Session Date: 2026-12-14 21:15 UTC",
    "Driver Protested: John Doe",
    "Sporting Code Section: 6.10.3 - Intentional Wrecking",
    "This email is to inform you that the protest has been reviewed and the member under protest has been notified of the outcome.",
    "Private replay link: https://members.iracing.com/private/download?token=secret123",
    "Contact: private-user@example.com",
  ].join("\n"),
};

test("iracing-protest: parses all key fields and strips private links/emails", () => {
  const parsed = parseIracingProtestEmail(SAMPLE_PROTEST_EMAIL);
  assert.equal(parsed.valid, true);
  assert.equal(parsed.ticketNumber, "984321");
  assert.equal(parsed.sessionId, "71829345");
  assert.equal(parsed.sessionDate, "2026-12-14 21:15 UTC");
  assert.equal(parsed.reportedDriver, "John Doe");
  assert.equal(parsed.sportingCodeSection, "6.10.3 - Intentional Wrecking");
  assert.match(parsed.resolution, /Protesta aceptada/i);

  const md = formatProtestDiscordMarkdown(parsed);
  assert.match(md, /\*\*Resolución de Protesta iRacing\*\*/);
  assert.match(md, /`984321`/);
  assert.match(md, /`71829345`/);
  assert.doesNotMatch(md, /https?:\/\//i);
  assert.doesNotMatch(md, /secret123|private-user@example\.com/i);
  assert.equal(/^[\p{Extended_Pictographic}]/u.test(md), false);
});

test("iracing-protest: detects racing incident / no action outcome and rejects unrelated emails", () => {
  const parsed = parseIracingProtestEmail({
    from: "protest@iracing.com",
    subject: "Protest Update",
    text: "Ticket #: 555001\nSubsession ID: 71829999\nReported Driver: Alex Smith\nWe did not find sufficient evidence that this was intentional; it appears to be a racing incident.",
  });
  assert.equal(parsed.valid, true);
  assert.match(parsed.resolution, /Sin sanción/i);

  const unrelated = parseIracingProtestEmail({
    from: "newsletter@example.com",
    subject: "Weekly deals",
    text: "Check out our store!",
  });
  assert.equal(unrelated.valid, false);
});

test("iracing-protest: blocks #general and public channels, allows private admin channel", () => {
  assert.equal(resolvePrivateProtestChannel({ PROTEST_CHANNEL_ID: GENERAL_CHANNEL_ID }).ok, false);
  assert.equal(resolvePrivateProtestChannel({ PROTEST_CHANNEL_ID: "1302272941643272243" }).ok, false); // #laps
  assert.equal(resolvePrivateProtestChannel({ PROTEST_CHANNEL_ID: CHANNEL_ROUTES.setups }).ok, false);
  assert.equal(resolvePrivateProtestChannel({ PROTEST_CHANNEL_ID: CHANNEL_ROUTES.series }).ok, false);
  assert.equal(resolvePrivateProtestChannel({ PROTEST_CHANNEL_ID: CHANNEL_ROUTES.raceForum }).ok, false);
  assert.equal(resolvePrivateProtestChannel({ PROTEST_CHANNEL_ID: "1581819115767599194" }).ok, false); // #bop-laps

  const okPrivate = resolvePrivateProtestChannel({ PROTEST_CHANNEL_ID: "1599999999999999999" });
  assert.equal(okPrivate.ok, true);
  assert.equal(okPrivate.channelId, "1599999999999999999");
});

test("iracing-protest: verifies webhook secret and deduplicates tickets with 0 D1 reads", async () => {
  const mkReq = (headers = {}) => new Request("https://bot.muntru.me/api/webhooks/iracing-protest", { method: "POST", headers });
  assert.equal(verifyProtestWebhookAuth(mkReq(), {}).status, 503);
  assert.equal(verifyProtestWebhookAuth(mkReq({ "X-Protest-Secret": "wrong" }), { PROTEST_WEBHOOK_SECRET: "top-secret" }).status, 401);
  assert.equal(verifyProtestWebhookAuth(mkReq({ "X-Protest-Secret": "top-secret" }), { PROTEST_WEBHOOK_SECRET: "top-secret" }).ok, true);
  assert.equal(verifyProtestWebhookAuth(mkReq({ Authorization: "Bearer top-secret" }), { PROTEST_WEBHOOK_SECRET: "top-secret" }).ok, true);

  const kv = new Map();
  const store = { get: async (k) => kv.get(k), put: async (k, v) => kv.set(k, v) };
  const posted = [];
  const api = async (method, route, body) => {
    posted.push({ method, route, body });
    return { ok: true, status: 200, data: { id: "msg-1" } };
  };

  const r1 = await processIracingProtest({
    payload: SAMPLE_PROTEST_EMAIL,
    env: { PROTEST_CHANNEL_ID: "1599999999999999999" },
    api,
    store,
  });
  assert.equal(r1.ok, true);
  assert.equal(r1.published, true);
  assert.equal(r1.d1Reads, 0);
  assert.equal(posted.length, 1);
  assert.equal(posted[0].body.flags, 4);

  // Duplicate ticket must be skipped without re-posting
  const r2 = await processIracingProtest({
    payload: SAMPLE_PROTEST_EMAIL,
    env: { PROTEST_CHANNEL_ID: "1599999999999999999" },
    api,
    store,
  });
  assert.equal(r2.ok, true);
  assert.equal(r2.skipped, true);
  assert.equal(r2.reason, "duplicate_ticket");
  assert.equal(posted.length, 1);
});
