import test from "node:test";
import assert from "node:assert/strict";
import {
  isLoopOrAutomatedEmail,
  buildBotEmailReply,
  handleIncomingBotEmail,
} from "../../workers/muntru-bot/bot-email.mjs";

test("bot-email: blocks anti-loop headers, automated senders, and @muntru.me self-loops", () => {
  assert.equal(isLoopOrAutomatedEmail({ from: "no-reply@service.com" }).blocked, true);
  assert.equal(isLoopOrAutomatedEmail({ from: "noreply@github.com" }).blocked, true);
  assert.equal(isLoopOrAutomatedEmail({ from: "MAILER-DAEMON@mx.example.com" }).blocked, true);
  assert.equal(isLoopOrAutomatedEmail({ from: "postmaster@example.com" }).blocked, true);
  assert.equal(isLoopOrAutomatedEmail({ from: "bot@muntru.me" }).blocked, true);
  assert.equal(isLoopOrAutomatedEmail({ from: "alberto@muntru.me" }).blocked, true);
  assert.equal(isLoopOrAutomatedEmail({ from: "driver@gmail.com", headers: { "Auto-Submitted": "auto-replied" } }).blocked, true);
  assert.equal(isLoopOrAutomatedEmail({ from: "driver@gmail.com", headers: { "X-Auto-Response-Suppress": "All" } }).blocked, true);
  assert.equal(isLoopOrAutomatedEmail({ from: "driver@gmail.com", headers: { Precedence: "bulk" } }).blocked, true);

  // Legitimate human sender passes
  assert.equal(isLoopOrAutomatedEmail({ from: "Driver Name <driver@gmail.com>", headers: { "Auto-Submitted": "no" } }).blocked, false);
});

test("bot-email: builds concise plain-text ES / EN / CA replies without external brands", () => {
  const es = buildBotEmailReply({ subject: "Consulta setups", text: "Hola, cómo sincronizo los setups con Garage 61?" });
  assert.equal(es.lang, "es");
  assert.equal(es.subject, "Re: Consulta setups");
  assert.match(es.text, /muntru\.me\/setups\//);

  const en = buildBotEmailReply({ subject: "BoP question", text: "Hello, where can I check the GT3 lap times and BoP?" });
  assert.equal(en.lang, "en");
  assert.match(en.text, /muntru\.me\/bop\//);

  const ca = buildBotEmailReply({ subject: "Bon dia", text: "Bon dia, gràcies pels setups de 2027 Season 1!" });
  assert.equal(ca.lang, "ca");
  assert.match(ca.text, /Gràcies|setups/);
});

test("bot-email: routes protest@iracing.com to private Discord handler without sending any email reply", async () => {
  const protestCalls = [];
  const fetchCalls = [];
  const res = await handleIncomingBotEmail({
    from: "iRacing Support <protest@iracing.com>",
    to: "bot@muntru.me",
    subject: "iRacing Protest Resolution [Ticket #112233]",
    rawText: "From: protest@iracing.com\n\nTicket Number: 112233\nSession ID: 99887766\nDriver Protested: Jane Doe\nThe member under protest has been notified of the outcome.",
    env: { RESEND_API_KEY: "test-key" },
    publishProtest: async (p) => {
      protestCalls.push(p);
      return { ok: true, published: true, d1Reads: 0 };
    },
    fetchImpl: async (...a) => {
      fetchCalls.push(a);
      return { ok: true, status: 200 };
    },
  });

  assert.equal(res.ok, true);
  assert.equal(res.routed, "iracing_protest");
  assert.equal(res.replied, false);
  assert.equal(res.d1Reads, 0);
  assert.equal(protestCalls.length, 1);
  assert.equal(fetchCalls.length, 0);
});

test("bot-email: sends ES/EN/CA reply via Resend or Brevo from bot@muntru.me with Auto-Submitted header", async () => {
  const sentResend = [];
  const r1 = await handleIncomingBotEmail({
    from: "Carlos <carlos@gmail.com>",
    to: "bot@muntru.me",
    subject: "Duda BoP",
    rawText: "Subject: Duda BoP\n\nHola, dónde veo el BoP de GT3?",
    headers: { "Message-ID": "<msg-1@gmail.com>" },
    env: { RESEND_API_KEY: "re_test", BOT_EMAIL_FROM: "Muntru Bot <bot@muntru.me>" },
    fetchImpl: async (url, init) => {
      sentResend.push({ url, body: JSON.parse(init.body) });
      return { ok: true, status: 200 };
    },
  });
  assert.equal(r1.ok, true);
  assert.equal(r1.replied, true);
  assert.equal(r1.provider, "resend");
  assert.equal(r1.lang, "es");
  assert.equal(r1.d1Reads, 0);
  assert.equal(sentResend[0].url, "https://api.resend.com/emails");
  assert.equal(sentResend[0].body.from, "Muntru Bot <bot@muntru.me>");
  assert.equal(sentResend[0].body.headers["Auto-Submitted"], "auto-replied");

  const sentBrevo = [];
  const r2 = await handleIncomingBotEmail({
    from: "Marc <marc@gmail.com>",
    to: "bot@muntru.me",
    subject: "Bon dia",
    rawText: "Subject: Bon dia\n\nBon dia, com puc baixar els setups?",
    env: { BREVO_API_KEY: "xkeysib_test" },
    fetchImpl: async (url, init) => {
      sentBrevo.push({ url, body: JSON.parse(init.body) });
      return { ok: true, status: 201 };
    },
  });
  assert.equal(r2.ok, true);
  assert.equal(r2.provider, "brevo");
  assert.equal(r2.lang, "ca");
  assert.equal(sentBrevo[0].url, "https://api.brevo.com/v3/smtp/email");
  assert.equal(sentBrevo[0].body.sender.email, "bot@muntru.me");
});

test("bot-email: detects manually forwarded Gmail protest resolution and skips email auto-reply", async () => {
  const protestCalls = [];
  const outboundCalls = [];
  const forwardedRaw = [
    "From: Alberto <alberto.personal@gmail.com>",
    "To: bot@muntru.me",
    "Subject: Fwd: Protest Resolution",
    "",
    "---------- Forwarded message ---------",
    "From: iRacing Support <protest@iracing.com>",
    "Date: Tue, Dec 15, 2026 at 12:10 PM",
    "",
    "Ticket Number: 774411",
    "Session ID: 88112233",
    "Session Date: 2026-12-14 20:00 UTC",
    "Driver Protested: Test Driver",
    "Sporting Code Section: 6.10.3 - Intentional Wrecking",
    "The member under protest has been notified of the outcome.",
  ].join("\n");

  const res = await handleIncomingBotEmail({
    from: "Alberto <alberto.personal@gmail.com>",
    to: "bot@muntru.me",
    subject: "Fwd: Protest Resolution",
    rawText: forwardedRaw,
    env: { RESEND_API_KEY: "re_test", PROTEST_CHANNEL_ID: "1599999999999999999" },
    publishProtest: async (p) => {
      protestCalls.push(p);
      return { ok: true, published: true, channelId: "1599999999999999999", d1Reads: 0 };
    },
    fetchImpl: async (...a) => {
      outboundCalls.push(a);
      return { ok: true, status: 200 };
    },
  });

  assert.equal(res.ok, true);
  assert.equal(res.routed, "iracing_protest");
  assert.equal(res.forwarded, true);
  assert.equal(res.replied, false);
  assert.equal(res.d1Reads, 0);
  assert.equal(protestCalls.length, 1);
  assert.equal(outboundCalls.length, 0);

  // Also detects forwarded body with Ticket Number + Session ID even without protest@iracing.com header
  const resNoHeader = await handleIncomingBotEmail({
    from: "Alberto <alberto.personal@gmail.com>",
    to: "bot@muntru.me",
    subject: "Fwd: resolucion",
    rawText: "From: alberto.personal@gmail.com\n\nTicket Number: 885522\nSession ID: 99223344\nDriver Protested: Rival\nWe did not find sufficient evidence; racing incident.",
    env: { RESEND_API_KEY: "re_test" },
    publishProtest: async (p) => {
      protestCalls.push(p);
      return { ok: true, published: true, d1Reads: 0 };
    },
    fetchImpl: async (...a) => {
      outboundCalls.push(a);
      return { ok: true, status: 200 };
    },
  });
  assert.equal(resNoHeader.ok, true);
  assert.equal(resNoHeader.routed, "iracing_protest");
  assert.equal(resNoHeader.replied, false);
  assert.equal(outboundCalls.length, 0);
});
