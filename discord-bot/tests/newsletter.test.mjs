import assert from "node:assert/strict";
import test from "node:test";
import {
  NEWSLETTER_COMMAND,
  buildNewsletterMessage,
  computeEtag,
  handleNewsletterInteraction,
  handleNewsletterSubscribe,
  handleNewsletterUnsubscribe,
  isValidEmail,
  jsonWithEtag,
  sendNewsletterBatch,
} from "../../workers/muntru-bot/newsletter.mjs";

function createFakeD1() {
  const rows = new Map();
  return {
    rows,
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async first() {
              if (sql.includes("WHERE email = ?1")) {
                return rows.get(args[0]) || null;
              }
              if (sql.includes("WHERE discord_user_id = ?1")) {
                return [...rows.values()].find((r) => r.discord_user_id === args[0]) || null;
              }
              return null;
            },
            async run() {
              if (sql.startsWith("INSERT INTO newsletter_subscribers")) {
                const hasSourceParam = sql.includes("?5");
                const [email, source, discord_user_id, unsubscribe_token, created_at] = hasSourceParam
                  ? args
                  : [args[0], "discord", args[1], args[2], args[3]];
                rows.set(email, {
                  email,
                  status: "active",
                  source,
                  discord_user_id,
                  unsubscribe_token,
                  created_at,
                  updated_at: created_at,
                });
                return { meta: { changes: 1 } };
              }
              if (sql.startsWith("UPDATE newsletter_subscribers SET status = 'active'")) {
                const [email, source, discord_user_id, updated_at] = args;
                const row = rows.get(email);
                if (!row) return { meta: { changes: 0 } };
                row.status = "active";
                row.source = source;
                if (discord_user_id) row.discord_user_id = discord_user_id;
                row.updated_at = updated_at;
                return { meta: { changes: 1 } };
              }
              if (sql.includes("WHERE unsubscribe_token = ?1")) {
                const [token, updated_at] = args;
                for (const row of rows.values()) {
                  if (row.unsubscribe_token === token) {
                    row.status = "unsubscribed";
                    row.updated_at = updated_at;
                    return { meta: { changes: 1 } };
                  }
                }
                return { meta: { changes: 0 } };
              }
              if (sql.includes("WHERE discord_user_id = ?1 AND status != 'unsubscribed'")) {
                const [uid, updated_at] = args;
                let changes = 0;
                for (const row of rows.values()) {
                  if (row.discord_user_id === uid && row.status !== "unsubscribed") {
                    row.status = "unsubscribed";
                    row.updated_at = updated_at;
                    changes += 1;
                  }
                }
                return { meta: { changes } };
              }
              return { meta: { changes: 0 } };
            },
          };
        },
      };
    },
  };
}

test("isValidEmail validates basic addresses", () => {
  assert.equal(isValidEmail("pilot@muntru.me"), true);
  assert.equal(isValidEmail("bad-email"), false);
  assert.equal(isValidEmail(""), false);
});

test("HTTP subscribe and unsubscribe flow with duplicate detection", async () => {
  const db = createFakeD1();
  const makeReq = (body, ip = "10.0.0.1") =>
    new Request("https://bot.muntru.me/api/newsletter/subscribe", {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": ip },
      body: JSON.stringify(body),
    });

  const res1 = await handleNewsletterSubscribe(makeReq({ email: "Driver@Muntru.me", consent: true }), { db });
  assert.equal(res1.status, 201);
  assert.equal((await res1.json()).status, "subscribed");

  const resDup = await handleNewsletterSubscribe(makeReq({ email: "driver@muntru.me", consent: true }), { db });
  assert.equal(resDup.status, 200);
  assert.equal((await resDup.json()).status, "already_subscribed");

  const token = db.rows.get("driver@muntru.me").unsubscribe_token;
  const unsub = await handleNewsletterUnsubscribe(
    new Request(`https://bot.muntru.me/api/newsletter/unsubscribe?token=${token}`),
    { db }
  );
  assert.equal(unsub.status, 200);
  assert.equal(db.rows.get("driver@muntru.me").status, "unsubscribed");
});

test("buildNewsletterMessage includes HTML, text, and List-Unsubscribe header", () => {
  const msg = buildNewsletterMessage({
    subject: "Boletín 27S1",
    summary: "Resumen del día",
    items: [{ title: "Spa", summary: "Nuevo setup", url: "https://muntru.me/noticias/" }],
    unsubscribeUrl: "https://bot.muntru.me/api/newsletter/unsubscribe?token=abc",
  });
  assert.equal(msg.headers["List-Unsubscribe"], "<https://bot.muntru.me/api/newsletter/unsubscribe?token=abc>");
  assert.match(msg.html, /Boletín 27S1/);
  assert.match(msg.text, /Darse de baja en 1 clic/);
});

test("Discord /newsletter commands always reply ephemerally (flags: 64)", async () => {
  assert.equal(NEWSLETTER_COMMAND.name, "newsletter");
  const db = createFakeD1();

  const subRes = await handleNewsletterInteraction(
    {
      type: 2,
      user: { id: "123456789012345678" },
      data: { name: "newsletter", options: [{ name: "subscribe", options: [{ name: "email", value: "p@muntru.me" }] }] },
    },
    { db }
  );
  assert.equal(subRes.response.data.flags, 64);

  const statusRes = await handleNewsletterInteraction(
    {
      type: 2,
      user: { id: "123456789012345678" },
      data: { name: "newsletter", options: [{ name: "status" }] },
    },
    { db }
  );
  assert.equal(statusRes.response.data.flags, 64);
  assert.match(statusRes.response.data.content, /active/);

  const unsubRes = await handleNewsletterInteraction(
    {
      type: 2,
      user: { id: "123456789012345678" },
      data: { name: "newsletter", options: [{ name: "unsubscribe" }] },
    },
    { db }
  );
  assert.equal(unsubRes.response.data.flags, 64);
  assert.match(unsubRes.response.data.content, /baja/);
});

test("jsonWithEtag returns 304 Not Modified on matching ETag", async () => {
  const payload = { ok: true, count: 4 };
  const etag = computeEtag(payload);
  const res200 = jsonWithEtag(new Request("https://bot.muntru.me/api/test"), payload);
  assert.equal(res200.status, 200);
  assert.equal(res200.headers.get("ETag"), etag);

  const res304 = jsonWithEtag(
    new Request("https://bot.muntru.me/api/test", { headers: { "if-none-match": etag } }),
    payload
  );
  assert.equal(res304.status, 304);
});

test("sendNewsletterBatch respects batchSize, dryRun, and retries 429/5xx without leaking emails", async () => {
  const subs = [
    { email: "a@muntru.me", status: "active" },
    { email: "b@muntru.me", status: "unsubscribed" },
    { email: "c@muntru.me", status: "active" },
  ];

  const dry = await sendNewsletterBatch(subs, { subject: "Test" }, { dryRun: true, batchSize: 10 });
  assert.equal(dry.targeted, 2);
  assert.equal(dry.sent, 0);

  let calls = 0;
  const res = await sendNewsletterBatch(
    subs,
    { subject: "Test" },
    {
      batchSize: 10,
      maxRetries: 1,
      sendFn: async () => {
        calls += 1;
        return calls === 1 ? { ok: false, status: 429 } : { ok: true, status: 200 };
      },
    }
  );
  assert.equal(res.sent, 2);
  assert.equal(res.failed, 0);
  assert.doesNotMatch(JSON.stringify(res), /muntru\.me/);
});
