import test from "node:test";
import assert from "node:assert/strict";
import {
  createPromoCampaign, selectAudience, classifyCampaignReply, buildCampaignMessage,
  PROMO_CAMPAIGN_KEY, CAMPAIGN_MIN_INTERVAL_MS, CAMPAIGN_EXPIRY_MS,
} from "../../workers/muntru-bot/promo-campaign.mjs";
import { createInviteRegistry } from "../../workers/muntru-bot/invite-flow.mjs";
import { buildOwnerDigestEmbed } from "../../workers/muntru-bot/owner-digest.mjs";

const OWNER = "1056428300588818432";
const G = "1188239582865661992";
const DAY = 24 * 60 * 60_000;
function memStore() { const m = new Map(); return { m, get: async (k) => m.get(k), put: async (k, v) => { m.set(k, structuredClone(v)); } }; }
const member = (id, o = {}) => ({ user: { id, bot: o.bot || false, username: "u" + id, global_name: o.name || null }, roles: o.roles || [], nick: null });
const MEMBERS = [
  member("1000000000000000001", { name: "Ana" }), member("1000000000000000002"), member("1000000000000000003"),
  member("2000000000000000001", { bot: true }), member("3000000000000000001", { roles: ["adminrole"] }), member(OWNER),
];
function fakeApi(calls, { dmFail = new Set() } = {}) {
  return async (method, route, body) => {
    calls.push({ method, route, body });
    if (route.startsWith("/guilds/" + G + "/members")) return { ok: true, status: 200, data: MEMBERS };
    if (route === "/guilds/" + G + "/roles") return { ok: true, status: 200, data: [{ id: G, permissions: "0" }, { id: "adminrole", permissions: "8" }] };
    if (route === "/guilds/" + G) return { ok: true, status: 200, data: { owner_id: "999" } };
    if (route === "/users/@me/channels") {
      if (dmFail.has(body.recipient_id)) return { ok: false, status: 403, data: {} };
      return { ok: true, status: 200, data: { id: "dm" + body.recipient_id, recipients: [{ id: body.recipient_id }] } };
    }
    if (method === "POST" && /\/channels\/dm\d+\/messages$/.test(route) && dmFail.has("post:" + route.split("/")[2].slice(2))) return { ok: false, status: 403, data: { code: 50007 } };
    return { ok: true, status: 200, data: { id: "msg" + calls.length } };
  };
}
const campaignDms = (calls) => calls.filter((c) => c.route === "/users/@me/channels" && c.body.recipient_id !== OWNER).map((c) => c.body.recipient_id);

test("audience excludes bots, admins, owner, opted-out and already invited", async () => {
  const sel = selectAudience({
    members: [...MEMBERS, member("1000000000000000004"), member("1000000000000000005")],
    roles: [{ id: "adminrole", permissions: "8" }],
    state: { users: {} },
    registryUsers: { "1000000000000000004": { optedOut: true }, "1000000000000000005": { invitedAt: 1 } },
    ownerUserId: OWNER,
  });
  assert.deepEqual(sel.eligible.map((e) => e.id), ["1000000000000000001", "1000000000000000002", "1000000000000000003"]);
  assert.deepEqual(sel.excluded, { bots: 1, admins: 2, opted_out: 1, already_invited: 1, already_campaigned: 0 });
});

test("kill switch off and dry-run send nothing; dry-run only counts", async () => {
  const store = memStore(); const calls = [];
  let c = createPromoCampaign({ store, api: fakeApi(calls), env: { OWNER_USER_ID: OWNER } });
  assert.equal((await c.tick()).reason, "disabled");
  c = createPromoCampaign({ store, api: fakeApi(calls), env: { PROMO_CAMPAIGN_ENABLED: "1", OWNER_USER_ID: OWNER } });
  const d = await c.tick();
  assert.equal(d.action, "dry_run");
  assert.equal(d.eligible, 3);
  assert.equal(campaignDms(calls).length, 0);
  assert.equal(store.m.get(PROMO_CAMPAIGN_KEY), undefined);
});

test("one message per person ever, throttled to one per 45 s", async () => {
  const store = memStore(); const calls = [];
  let t = Date.parse("2026-12-16T12:00:00Z");
  const env = { PROMO_CAMPAIGN_ENABLED: "1", PROMO_CAMPAIGN_DRY_RUN: "0", OWNER_USER_ID: OWNER };
  const c = createPromoCampaign({ store, api: fakeApi(calls), env, now: () => t });
  assert.equal((await c.tick()).action, "sent");
  assert.equal((await c.tick()).reason, "throttled");
  t += CAMPAIGN_MIN_INTERVAL_MS; assert.equal((await c.tick()).action, "sent");
  t += CAMPAIGN_MIN_INTERVAL_MS; assert.equal((await c.tick()).action, "sent");
  t += CAMPAIGN_MIN_INTERVAL_MS; assert.equal((await c.tick()).reason, "audience_exhausted");
  t += 5 * DAY; await c.tick();
  const sent = campaignDms(calls);
  assert.equal(sent.length, 3);
  assert.equal(new Set(sent).size, 3);
  const posts = calls.filter((x) => /\/channels\/dm1\d+\/messages$/.test(x.route));
  assert.ok(posts.every((p) => p.body.flags === 4 && /muntru\.me\/join\//.test(p.body.content) && /bot\.muntru\.me\//.test(p.body.content)));
});

test("failed DM is closed with no retry", async () => {
  const store = memStore(); const calls = [];
  let t = Date.parse("2026-12-16T12:00:00Z");
  const c = createPromoCampaign({ store, api: fakeApi(calls, { dmFail: new Set(["1000000000000000001"]) }), env: { PROMO_CAMPAIGN_ENABLED: "1", PROMO_CAMPAIGN_DRY_RUN: "0" }, now: () => t });
  assert.equal((await c.tick()).action, "failed");
  for (let i = 0; i < 4; i++) { t += CAMPAIGN_MIN_INTERVAL_MS; await c.tick(); }
  assert.equal(campaignDms(calls).filter((id) => id === "1000000000000000001").length, 1);
  assert.equal(store.m.get(PROMO_CAMPAIGN_KEY).users["1000000000000000001"].status, "failed");
});

async function seeded(store, uid, sentAt) {
  store.m.set(PROMO_CAMPAIGN_KEY, { users: { [uid]: { status: "sent", sentAt, dmChannelId: "dm" + uid, lang: "es" } }, lastSendAt: 0, day: null, sentToday: 0 });
}

test("«no» / opt-out reply declines permanently and marks opted out", async () => {
  const store = memStore(); const calls = [];
  const registry = createInviteRegistry({ store });
  const uid = "1000000000000000002";
  await seeded(store, uid, Date.now());
  const c = createPromoCampaign({ store, api: fakeApi(calls), registry, env: { OWNER_USER_ID: OWNER } });
  assert.equal(classifyCampaignReply("no"), "declined");
  assert.equal(classifyCampaignReply("paso"), "declined");
  assert.equal(classifyCampaignReply("stop"), "declined");
  const r = await c.onDirectMessage({ author: { id: uid }, channel_id: "dm" + uid, content: "no", id: "m1" });
  assert.equal(r.status, "declined");
  assert.equal((await registry.get(uid)).optedOut, true);
  assert.equal(calls.filter((x) => x.route === "/users/@me/channels").length, 0);
});

test("«me interesa» notifies ONLY Alberto and shows in the daily digest", async () => {
  const store = memStore(); const calls = [];
  const uid = "1000000000000000001";
  await seeded(store, uid, Date.now());
  const c = createPromoCampaign({ store, api: fakeApi(calls), env: { OWNER_USER_ID: OWNER } });
  const r = await c.onDirectMessage({ author: { id: uid, global_name: "Ana" }, channel_id: "dm" + uid, content: "me interesa", id: "m2" });
  assert.equal(r.status, "interested");
  assert.equal(r.notified, true);
  const opens = calls.filter((x) => x.route === "/users/@me/channels");
  assert.deepEqual(opens.map((x) => x.body.recipient_id), [OWNER]);
  const again = await c.onDirectMessage({ author: { id: uid }, channel_id: "dm" + uid, content: "me interesa", id: "m3" });
  assert.equal(again.status, "interested");
  assert.equal(calls.filter((x) => x.route === "/users/@me/channels").length, 1);
  const sum = await c.summary();
  const embed = buildOwnerDigestEmbed(null, { campaign: sum });
  assert.ok(embed.fields.some((f) => f.name === "Campaña: interesados" && f.value.includes("<@" + uid + ">")));
  assert.equal(classifyCampaignReply("I'm interested"), "interested");
});

test("no reply after 30 days expires and closes permanently", async () => {
  const store = memStore(); const calls = [];
  const registry = createInviteRegistry({ store });
  const uid = "1000000000000000003";
  let t = Date.parse("2026-12-16T12:00:00Z");
  await seeded(store, uid, t - CAMPAIGN_EXPIRY_MS - 1000);
  const c = createPromoCampaign({ store, api: fakeApi(calls), registry, env: { PROMO_CAMPAIGN_ENABLED: "1", PROMO_CAMPAIGN_DRY_RUN: "0", OWNER_USER_ID: OWNER }, now: () => t });
  const r = await c.tick();
  assert.equal(r.expired, 1);
  assert.equal(store.m.get(PROMO_CAMPAIGN_KEY).users[uid].status, "expired");
  assert.equal((await registry.get(uid)).optedOut, true);
  assert.ok(!campaignDms(calls).includes(uid));
  const late = await c.onDirectMessage({ author: { id: uid }, channel_id: "dm" + uid, content: "me interesa", id: "m4" });
  assert.equal(late.status, "expired");
  assert.ok(!calls.some((x) => x.route === "/users/@me/channels" && x.body.recipient_id === OWNER));
});

test("message text is honest, short, ES/EN, no external companies", () => {
  for (const lang of ["es", "en"]) {
    const m = buildCampaignMessage({ lang, name: "Ana" });
    assert.match(m.content, /Muntru Bot/);
    assert.match(m.content, /Muntrume Motorsport/);
    assert.match(m.content, /https:\/\/muntru\.me\/join\//);
    assert.match(m.content, /https:\/\/bot\.muntru\.me\//);
    assert.doesNotMatch(m.content, /hymo/i);
    assert.ok(m.content.length < 700);
  }
  assert.match(buildCampaignMessage({ lang: "es" }).content, /me interesa/);
  assert.match(buildCampaignMessage({ lang: "en" }).content, /I'm interested/);
});
