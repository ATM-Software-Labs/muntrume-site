import { test } from "node:test";
import assert from "node:assert/strict";
import { classify, skipReason, parseConfig, DEFAULT_CONFIG } from "../../workers/muntru-bot/classify.mjs";
import { createSorter } from "../../workers/muntru-bot/autosort.mjs";
import { isStaffMember, AUTOSORT_COMMANDS } from "../../workers/muntru-bot/commands.mjs";

const cfg = parseConfig({});
const G = DEFAULT_CONFIG.guildId, GEN = DEFAULT_CONFIG.sources[0];
let n = 100000000000000000n;
const msg = (content, extra = {}) => ({ id: String(n++), channel_id: GEN, guild_id: G, type: 0, content, attachments: [], author: { id: "200000000000000001", username: "piloto" }, ...extra });
const att = (filename, content_type = "") => ({ filename, content_type, url: "https://cdn.example/" + filename });
const target = (m) => classify(m, cfg)?.target ?? null;

test("classifier: videos and streams -> clips", () => {
  for (const u of ["mirad mi vuelta https://www.youtube.com/watch?v=abc123", "https://youtu.be/xyz mi onboard", "directo en https://twitch.tv/atrumin ahora", "https://kick.com/pepe", "https://www.tiktok.com/@a/video/1 jaja", "https://streamable.com/abcd gran adelantamiento", "https://medal.tv/clips/abc"]) assert.equal(target(msg(u)), "clips", u);
  assert.equal(target(msg("mi onboard de ayer en Spa", { attachments: [att("onboard.mp4", "video/mp4")] })), "clips");
});
test("classifier: setups", () => {
  assert.equal(target(msg("aquí mi setup", { attachments: [att("gt3_spa.sto")] })), "setups");
  assert.equal(target(msg("setup para el GTP: brake bias 56.5 y presiones de neumáticos 26.0 psi")), "setups");
  assert.equal(target(msg("camber -3.2 y toe out 0.1 delante, caster 7")), "setups");
  assert.equal(target(msg("mi setup de Le Mans", { attachments: [att("lmu_setup.json", "application/json")] })), "setups");
  assert.equal(target(msg("este es mi setup nuevo, a ver qué os parece")), null, "the word alone is below the threshold");
});
test("classifier: races", () => {
  assert.equal(target(msg("https://members-ng.iracing.com/membersite/member/EventResult.do?subsessionid=123456")), "races");
  assert.equal(target(msg("race tonight at 21:30 CET, join the lobby")), "races");
  assert.equal(target(msg("hora de la carrera: 22:00, no lleguéis tarde")), "races");
  assert.equal(target(msg("resultados de ayer, acabé P3 y subí el irating", { attachments: [att("a.png", "image/png")] })), "races");
  assert.equal(target(msg("captura", { attachments: [att("resultados_spa.png", "image/png")] })), "races");
});
test("classifier: designs and liveries", () => {
  assert.equal(target(msg("mi nueva livery para el GT3", { attachments: [att("a.png", "image/png")] })), "designs");
  assert.equal(target(msg("skin terminada", { attachments: [att("car_decal.png", "image/png")] })), "designs");
  assert.equal(target(msg("pintura lista", { attachments: [att("car_num.tga")] })), "designs");
  assert.equal(target(msg("me gusta cambiar la livery de vez en cuando")), null, "text only is not enough");
});
test("classifier: help questions need a question mark", () => {
  assert.equal(target(msg("¿Alguien sabe cómo activo el force feedback en LMU?")), "help");
  assert.equal(target(msg("tengo un problema, no me funciona el volante, ¿alguien me ayuda?")), "help");
  assert.equal(target(msg("how do I install the skin pack?")), "help");
  assert.equal(target(msg("tengo un problema con mi coche en la vida real")), null);
});
test("classifier: chit-chat, plain text and ambiguity do nothing", () => {
  for (const t of ["hola", "jajaja vaya vuelta", "buenas noches a todos", "gg", "quién juega hoy?", "esta noche cenamos pizza"]) assert.equal(target(msg(t)), null, t);
  assert.equal(target(msg("mirad esto https://youtu.be/abc con mi setup", { attachments: [att("x.sto")] })), null, "ambiguous (clips vs setups) -> no action");
  assert.ok(classify(msg("https://youtu.be/abc mi vuelta"), cfg).confidence >= 0.7);
});
test("skip rules", () => {
  const ok = msg("https://youtu.be/abc");
  assert.equal(skipReason(ok, cfg), null);
  assert.equal(skipReason({ ...ok, author: { id: "1", bot: true } }, cfg), "bot");
  assert.equal(skipReason({ ...ok, webhook_id: "9" }, cfg), "bot");
  assert.equal(skipReason({ ...ok, channel_id: "1310645521664311328" }, cfg), "not_source");
  assert.equal(skipReason({ ...ok, guild_id: undefined }, cfg), "dm");
  assert.equal(skipReason({ ...ok, type: 19 }, cfg), "not_plain");
  assert.equal(skipReason({ ...ok, message_reference: { type: 1, message_id: "1" } }, cfg), "already_forwarded");
  assert.equal(skipReason({ ...ok, message_snapshots: [{}] }, cfg), "already_forwarded");
  assert.equal(skipReason({ ...ok, content: "!setup gt3 spa" }, cfg), "command");
});

function harness(env = {}) {
  const calls = []; const mem = new Map(); let clock = 1_800_000_000_000; let failForward = false;
  const api = async (method, route, body) => {
    calls.push({ method, route, body });
    if (method === "POST" && (body?.message_reference || body?.message?.message_reference) && failForward) return { ok: false, status: 403, data: null };
    if (method === "POST") return { ok: true, status: 200, data: { id: "999000000000000001" } };
    if (method === "GET") return { ok: true, status: 200, data: msg("hola a todos mira esto", { id: route.split("/").pop(), channel_id: route.split("/")[2] }) };
    return { ok: true, status: 204, data: null };
  };
  const sorter = createSorter({ env: { DISCORD_APPLICATION_ID: "300000000000000001", AUTO_SORT: "1", DRY_RUN: "1", ...env }, api, store: { get: async (k) => mem.get(k), put: async (k, v) => void mem.set(k, structuredClone(v)) }, now: () => clock });
  return { sorter, calls, mem, tick: (ms) => (clock += ms), setFail: (v) => (failForward = v) };
}
const logCalls = (h) => h.calls.filter((c) => c.route.endsWith("/messages") && c.route.includes("1581462727489232987"));

test("autosort: dry-run only logs to bot-log (no forward, no reaction)", async () => {
  const h = harness();
  assert.equal(await h.sorter.handleMessage(msg("https://youtu.be/abc mi vuelta")), "dry");
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].method, "POST"); assert.ok(h.calls[0].route.includes("1581462727489232987"));
  assert.match(h.calls[0].body.content, /^### AutoSort · Prueba · /); assert.equal(h.calls[0].body.embeds, undefined);
});
test("autosort: live forwards a copy with message_reference type 1, reacts, logs; original never deleted/edited", async () => {
  const h = harness({ DRY_RUN: "0" });
  const m = msg("https://youtu.be/abc mi vuelta");
  assert.equal(await h.sorter.handleMessage(m), "forwarded");
  const fwd = h.calls.find((c) => c.route === "/channels/1310645521664311328/messages");
  assert.deepEqual(fwd.body.message_reference, { type: 1, message_id: m.id, channel_id: GEN, guild_id: G });
  assert.ok(h.calls.some((c) => c.method === "PUT" && c.route.includes("/reactions/")));
  assert.equal(logCalls(h).length, 1);
  assert.ok(!h.calls.some((c) => ["DELETE", "PATCH"].includes(c.method)), "no DELETE/PATCH calls at all");
  assert.equal(await h.sorter.handleMessage(m), "duplicate");
});
test("autosort: forward failure falls back to an embed with jump link", async () => {
  const h = harness({ DRY_RUN: "0" }); h.setFail(true);
  const m = msg("mirad mi livery nueva", { attachments: [att("l.png", "image/png")] });
  assert.equal(await h.sorter.handleMessage(m), "forwarded");
  const thread = h.calls.filter((c) => c.route === "/channels/1310645684059504640/threads");
  assert.equal(thread.length, 2, "forum: forward attempt, then embed fallback");
  assert.ok(thread[1].body.message.embeds[0].description.includes("https://discord.com/channels/" + G + "/" + GEN + "/" + m.id));
});
test("autosort: off, rate limit and runtime mode switch", async () => {
  const h = harness({ DRY_RUN: "0", AUTOSORT: { maxPerHour: 2 } });
  assert.equal((await h.sorter.setMode({ enabled: false })).mode, "off");
  assert.equal(await h.sorter.handleMessage(msg("https://youtu.be/a1 vuelta")), "off");
  assert.equal((await h.sorter.setMode({ enabled: true, dry: false })).mode, "live");
  assert.equal(await h.sorter.handleMessage(msg("https://youtu.be/a2 vuelta")), "forwarded");
  assert.equal(await h.sorter.handleMessage(msg("https://youtu.be/a3 vuelta")), "forwarded");
  assert.equal(await h.sorter.handleMessage(msg("https://youtu.be/a4 vuelta")), "rate_limited");
  h.tick(3700000);
  assert.equal(await h.sorter.handleMessage(msg("https://youtu.be/a5 vuelta")), "forwarded");
  assert.equal(await h.sorter.handleMessage(msg("hola", {})), "no_match");
  assert.equal(await h.sorter.handleMessage(msg("https://youtu.be/a6 vuelta", { author: { id: "1", bot: true } })), "skipped");
});
test("autosort: manual forward works in any mode and never edits the original", async () => {
  const h = harness();
  const r = await h.sorter.manualForward({ channelId: GEN, messageId: "400000000000000001", target: "offtopic", by: "<@5>" });
  assert.equal(r.ok, true);
  assert.ok(h.calls.some((c) => c.route === "/channels/1581462690357051534/messages" && c.body.message_reference.type === 1));
  assert.ok(!h.calls.some((c) => ["DELETE", "PATCH"].includes(c.method)));
  assert.equal((await h.sorter.manualForward({ channelId: GEN, messageId: "4", target: "nope" })).ok, false);
});
test("staff check and command definitions", () => {
  assert.equal(isStaffMember({ permissions: "8" }), true);
  assert.equal(isStaffMember({ permissions: "8192" }), true);
  assert.equal(isStaffMember({ permissions: "1024" }), false);
  assert.equal(isStaffMember(undefined), false);
  assert.deepEqual(AUTOSORT_COMMANDS[0].options.map((o) => o.name), ["on", "off", "status", "dry", "live", "wake", "sleep"]);
  assert.equal(AUTOSORT_COMMANDS[1].type, 3);
});
