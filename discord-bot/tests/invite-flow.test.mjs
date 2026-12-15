import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  isOptOut, buildInviteMessage, resolveInviteLang, createInviteRegistry, guardOptOutWrite, sendInvite,
  handleOptOutMessage, detectPromoQuestion, buildPromoReply, canPromoInRole, LINKS, INVITE_REGISTRY_KEY, PROMO_TEXT,
} from "../../workers/muntru-bot/invite-flow.mjs";
import { guardDiscordWrite, resolveChannelRole, createChannelMeta } from "../../workers/muntru-bot/channel-roles.mjs";
import { GENERAL_CHANNEL_ID, CHANNEL_ROUTES } from "../../workers/muntru-bot/channel-policy.mjs";
import { AUTOSORT_COMMANDS } from "../../workers/muntru-bot/commands.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BOT_DIR = path.join(HERE, "../../workers/muntru-bot");
const SELF = "1581452035994292278";

function memStore() {
  const m = new Map();
  return { m, get: async (k) => m.get(k), put: async (k, v) => { m.set(k, structuredClone(v)); } };
}
function fakeApi() {
  const calls = [];
  const api = async (method, route, body) => {
    calls.push({ method, route, body });
    if (route === "/users/@me/channels") return { ok: true, status: 200, data: { id: "7000" + calls.length } };
    return { ok: true, status: 200, data: { id: "msg-" + calls.length } };
  };
  return { calls, api };
}

test("opt-out: ES/EN refusals and close variants are detected", () => {
  for (const t of ["No me interesa", "no me interesa, gracias", "No, gracias", "no gracias!!", "Déjalo", "dejalo tio", "No me escribas más", "no me escribáis",
    "No quiero más mensajes", "dame de baja", "no estoy interesado", "Not interested", "not interested, sorry", "No thanks", "no thank you 🙏",
    "Unsubscribe", "please stop messaging me", "don't message me", "Leave me alone", "NO ME INTERESA"]) {
    assert.equal(isOptOut(t), true, t);
  }
});

test("opt-out: a bare no / paso / stop counts only as a reply to the invitation, never as general chat", () => {
  for (const t of ["no", "No.", "paso", "Paso!", "stop", "STOP", "nope", "nah"]) {
    assert.equal(isOptOut(t, "es", { isInviteReply: true }), true, t + " as invite reply");
  }
  for (const t of ["no", "paso", "stop", "nope"]) assert.equal(isOptOut(t), false, t + " in chat");
  for (const t of ["No sé qué setup usar en Spa", "no hay carrera hoy?", "paso por boxes en la vuelta 12", "stop and go en la vuelta 3",
    "I have no idea about the setup", "No problem, see you later", "esto no para de llover en la pista", ""]) {
    assert.equal(isOptOut(t), false, t);
    assert.equal(isOptOut(t, null, { isInviteReply: true }), false, t + " (invite reply, not a refusal)");
  }
});

test("invite: short ES and EN texts with the join guide, how to ask the bot, verified links and the opt-out hint", () => {
  const es = buildInviteMessage({ lang: "es", kind: "join", name: "Carlos" });
  assert.match(es.content, /Muntrume Motorsport/);
  assert.ok(es.content.includes(LINKS.docs) && es.content.includes(LINKS.bot));
  assert.match(es.content, /Si no sabes cómo: 1\) .*2\) .*3\) /);
  assert.match(es.content, /responde "no"/);
  const en = buildInviteMessage({ lang: "en", kind: "comeback" });
  assert.match(en.content, /coming back|come back/);
  assert.ok(en.content.includes(LINKS.docs) && en.content.includes(LINKS.bot));
  assert.match(en.content, /Not sure how\? 1\)/);
  assert.match(en.content, /reply "no"/);
  assert.ok(es.content.length < 520 && en.content.length < 520, "kept short");
  assert.equal(LINKS.docs, "https://muntru.me/docs/");
  assert.equal(LINKS.bot, "https://bot.muntru.me/");
  assert.equal(resolveInviteLang({ hint: "en" }), "en");
  assert.equal(resolveInviteLang({ hint: null, locale: "en-US" }), "en");
  assert.equal(resolveInviteLang({ hint: "ca" }), "es");
  assert.equal(resolveInviteLang({}), "es");
});

test("invite: at most one per person ever, no follow-ups, recorded in the existing DO store", async () => {
  const store = memStore();
  const reg = createInviteRegistry({ store });
  const { calls, api } = fakeApi();
  const first = await sendInvite({ userId: "u1", api, registry: reg, kind: "join" });
  assert.equal(first.action, "sent");
  const second = await sendInvite({ userId: "u1", api, registry: reg, kind: "comeback" });
  assert.deepEqual([second.action, second.reason], ["skip", "already_invited"]);
  assert.equal((await reg.canSend("u1", "followup")).ok, false);
  assert.equal((await reg.canSend("u1", "reminder")).ok, false);
  assert.equal(calls.filter((c) => c.route.endsWith("/messages")).length, 1);
  assert.ok(store.m.get(INVITE_REGISTRY_KEY).u1.invitedAt);
  const reloaded = createInviteRegistry({ store });
  assert.equal((await sendInvite({ userId: "u1", api, registry: reloaded })).reason, "already_invited", "survives DO restarts");
  // DMs closed: the attempt counts, nothing goes to channels.
  const closed = async (method, route) => (route === "/users/@me/channels" ? { ok: false, status: 403 } : { ok: true });
  const c = await sendInvite({ userId: "u2", api: closed, registry: reg });
  assert.equal(c.reason, "dm_unavailable");
  assert.equal((await sendInvite({ userId: "u2", api, registry: reg })).reason, "already_invited");
  assert.equal((await sendInvite({ userId: "u3", api, registry: reg, env: { INVITES_ENABLED: "0" } })).reason, "disabled", "kill switch");
});

test("opt-out: replying no to the invite opts out, reacts quietly and blocks every later send", async () => {
  const store = memStore();
  const reg = createInviteRegistry({ store });
  const { calls, api } = fakeApi();
  await sendInvite({ userId: "u9", api, registry: reg });
  const inviteMsgId = (await reg.get("u9")).inviteMessageId;
  const chatNo = await handleOptOutMessage({ id: "c1", channel_id: CHANNEL_ROUTES.raceForum, author: { id: "u9" }, content: "no" }, { registry: reg, api, selfId: SELF });
  assert.equal(chatNo.optedOut, false, "a bare no in a channel is just chat");
  const dmCh = (await reg.get("u9")).dmChannelId;
  const res = await handleOptOutMessage({ id: "d1", channel_id: dmCh, author: { id: "u9" }, content: "No" }, { registry: reg, api, selfId: SELF, isDm: true });
  assert.equal(res.optedOut, true);
  assert.equal(store.m.get(INVITE_REGISTRY_KEY).u9.optedOut, true);
  const reaction = calls.find((c) => c.method === "PUT" && c.route.includes("/reactions/"));
  assert.ok(reaction, "quiet reaction instead of a message");
  assert.ok(inviteMsgId);
  for (const kind of ["invite", "followup", "promo"]) assert.deepEqual(await reg.canSend("u9", kind), { ok: false, reason: "opted_out" });
  assert.equal(guardOptOutWrite("POST", "/users/@me/channels", { recipient_id: "u9" }, reg), "opted_out_dm_blocked");
  assert.equal(guardOptOutWrite("POST", "/channels/" + dmCh + "/messages", { content: "hola" }, reg), "opted_out_dm_blocked");
  assert.equal(guardOptOutWrite("POST", "/channels/" + CHANNEL_ROUTES.raceForum + "/messages", { content: "Bienvenido <@u9>" }, reg), null, "non-numeric id ignored");
  await reg.markOptedOut("123456789012345678");
  assert.equal(guardOptOutWrite("POST", "/channels/" + CHANNEL_ROUTES.raceForum + "/messages", { content: "Bienvenido <@123456789012345678>" }, reg), "opted_out_mention_blocked");
  assert.equal(guardOptOutWrite("POST", "/channels/" + CHANNEL_ROUTES.raceForum + "/messages", { content: "ok", message_reference: { message_id: "x" } }, reg), null);
  const reloaded = createInviteRegistry({ store });
  assert.equal((await sendInvite({ userId: "u9", api, registry: reloaded })).reason, "opted_out", "opt-out persists across restarts");
  const replyToInvite = createInviteRegistry({ store: memStore() });
  await sendInvite({ userId: "u7", api, registry: replyToInvite });
  const inv = (await replyToInvite.get("u7")).inviteMessageId;
  const r2 = await handleOptOutMessage({ id: "x", channel_id: CHANNEL_ROUTES.setups, author: { id: "u7" }, content: "paso", message_reference: { message_id: inv } }, { registry: replyToInvite, selfId: SELF });
  assert.equal(r2.optedOut, true, "bare 'paso' as a reply to the invite message");
});

test("promo: detects what/how/where/start questions in ES/EN/CA, ignores normal chat", () => {
  assert.equal(detectPromoQuestion("¿Qué hace el bot?"), "bot");
  assert.equal(detectPromoQuestion("como funciona muntru bot?"), "bot");
  assert.equal(detectPromoQuestion("What does the bot do?"), "bot");
  assert.equal(detectPromoQuestion("Què fa el bot?"), "bot");
  assert.equal(detectPromoQuestion("¿Dónde veo los setups?"), "setups");
  assert.equal(detectPromoQuestion("Where can I find the guides?"), "guides");
  assert.equal(detectPromoQuestion("On puc veure les curses?"), "races");
  assert.equal(detectPromoQuestion("¿Cómo empiezo en el equipo?"), "start");
  assert.equal(detectPromoQuestion("How do I join the team?"), "start");
  assert.equal(detectPromoQuestion("Com començo?"), "start");
  assert.equal(detectPromoQuestion("Hoy he hecho P3 en Spa"), null);
  assert.equal(detectPromoQuestion("el bot me ha ayudado mucho"), null);
});

test("promo: brief ES/EN/CA variants with the verified link and 2-3 steps, without repeating the lead", () => {
  for (const [q, lang, link] of [["¿Qué hace el bot?", "es", LINKS.bot], ["What does the bot do?", "en", LINKS.bot], ["Què fa el bot?", "ca", LINKS.bot],
    ["¿Dónde veo los setups?", "es", LINKS.setups], ["How do I join the team?", "en", LINKS.docs], ["On puc veure les guies?", "ca", LINKS.docs]]) {
    const r = buildPromoReply(q, { lang });
    assert.equal(r.lang, lang, q);
    assert.ok(r.content.includes(link), q + " -> " + link);
    const steps = r.content.split("\n").filter((l) => /^\d\) /.test(l));
    assert.ok(steps.length >= 2 && steps.length <= 3, q);
    assert.ok(r.content.length < 420, "brief");
    assert.doesNotMatch(r.content, /oferta|compra|gratis ya|buy now|limited/i, "not salesy");
  }
  for (const lang of ["es", "en", "ca"]) assert.ok(PROMO_TEXT[lang].lead.length >= 3);
  const leads = [];
  for (let i = 0; i < 9; i++) leads.push(buildPromoReply("¿Qué hace el bot?", { lang: "es", scope: "t1" }).content.split("\n")[0]);
  for (let i = 1; i < leads.length; i++) assert.notEqual(leads[i], leads[i - 1], "no back-to-back repeat");
});

test("promo: channel guard (no RACES/AUTOMATED/#general), opt-out and per-user cooldown", async () => {
  const meta = createChannelMeta();
  assert.equal(canPromoInRole(resolveChannelRole(CHANNEL_ROUTES.setups, { meta })), true);
  assert.equal(canPromoInRole(resolveChannelRole(CHANNEL_ROUTES.raceForum, { meta })), true);
  assert.equal(canPromoInRole("community"), true);
  assert.equal(canPromoInRole(resolveChannelRole(CHANNEL_ROUTES.series, { meta })), false, "RACES is non-conversational");
  assert.equal(canPromoInRole("automated"), false);
  assert.equal(canPromoInRole(resolveChannelRole(GENERAL_CHANNEL_ID, { meta })), false);
  assert.equal(guardDiscordWrite("POST", "/channels/" + GENERAL_CHANNEL_ID + "/messages", { content: "promo" }, { env: {} }), "general_channel_write_blocked");
  const reg = createInviteRegistry({ store: memStore() });
  assert.equal((await reg.canSend("p1", "promo")).ok, true);
  await reg.markPromo("p1");
  assert.equal((await reg.canSend("p1", "promo")).reason, "promo_cooldown");
  await reg.markOptedOut("p2");
  assert.equal((await reg.canSend("p2", "promo")).reason, "opted_out");
});

test("language hints come from the user's own messages (bots cannot read bios); writes only on change", async () => {
  const store = memStore();
  let puts = 0;
  const counting = { get: store.get, put: async (k, v) => { puts++; return store.put(k, v); } };
  const reg = createInviteRegistry({ store: counting });
  assert.equal(await reg.noteLang("h1", "Hey guys, what setup are you running for Spa?"), "en");
  assert.equal(await reg.noteLang("h1", "Anyone up for a practice session tonight?"), "en");
  assert.equal(puts, 1);
  assert.equal(await reg.noteLang("h1", "ok"), null, "too short to judge");
  const { api } = fakeApi();
  const res = await sendInvite({ userId: "h1", api, registry: reg });
  assert.equal(res.lang, "en");
});

test("wiring: gateway guards, admin-only /invitar, kill switches and no D1 in the new module", () => {
  const gw = fs.readFileSync(path.join(BOT_DIR, "gateway.mjs"), "utf8");
  assert.match(gw, /guardOptOutWrite\(method, route, body, reg\)/);
  assert.match(gw, /handleOptOutMessage\(m\.d/);
  assert.match(gw, /INVITES_ENABLED !== "0" && envJ\.INVITE_ON_JOIN !== "0"/);
  assert.match(gw, /PROMO_ENABLED !== "0"/);
  const cmd = AUTOSORT_COMMANDS.find((c) => c.name === "invitar");
  assert.ok(cmd);
  assert.equal(cmd.default_member_permissions, "8");
  assert.equal(cmd.options.find((o) => o.name === "usuario").type, 6, "names exactly one user");
  const src = fs.readFileSync(path.join(BOT_DIR, "invite-flow.mjs"), "utf8");
  assert.doesNotMatch(src, /\.prepare\(|\bSELECT\b|env\.DB\b|D1Database/);
  assert.doesNotMatch(src, /setInterval|setTimeout/, "no scheduled follow-ups");
});
