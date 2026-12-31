import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

register("data:text/javascript," + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === "cloudflare:workers") return { url: "data:text/javascript,export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }", shortCircuit: true };
    if (specifier.startsWith("virtual:")) return { url: "data:text/javascript,export default {};", shortCircuit: true };
    return next(specifier, context);
  }`), import.meta.url);

import { build } from "esbuild";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { RACES_TRANSLATE_ID } from "../../workers/muntru-bot/races-translate.mjs";
import { PHRASES } from "../../workers/muntru-bot/races-motivation.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const outFile = path.join(mkdtempSync(path.join(tmpdir(), "muntru-interactions-")), "gateway.mjs");
await build({
  entryPoints: [path.join(here, "../../workers/muntru-bot/gateway.mjs")], outfile: outFile, bundle: true, format: "esm", platform: "neutral", logLevel: "silent",
  external: ["cloudflare:*", "node:*"],
  plugins: [{ name: "stubs", setup(b) {
    b.onResolve({ filter: /^virtual:/ }, (a) => ({ path: a.path, namespace: "virt" }));
    b.onLoad({ filter: /.*/, namespace: "virt" }, (a) => ({ contents: a.path === "virtual:site-links" ? `export default { ROUTES: { home: "/", calendar: "/calendar/", setups: "/setups/", endurance: "/endurance/", skins: "/skins/", wallpapers: "/wallpapers/", recursos: "/recursos/", docs: "/docs/", api: "/api/", discord: "/discord/", join: "/join/", app: "/app/", bop: "/bop/", telemetry: "/telemetry/", overlay: "/overlay/", developers: "/developers/" }, EXTERNAL: { skinsStudio: "https://skins.muntru.me", docs: "https://docs.muntru.me", api: "https://api.muntru.me" } };` : "export default {};", loader: "js" }));
    b.onResolve({ filter: /\/node-io\.mjs$/ }, () => ({ path: path.join(here, "../../workers/muntru-bot/node-io.worker.mjs") }));
  } }],
});
const { GatewayBot } = await import(pathToFileURL(outFile).href);
globalThis.fetch = async () => new Response("{}", { status: 503 });

function makeGateway(env = {}) {
  const st = new Map();
  const storage = {
    get: async (k) => (Array.isArray(k) ? new Map(k.filter((x) => st.has(x)).map((x) => [x, st.get(x)])) : st.get(k)),
    put: async (k, v) => { if (typeof k === "object") for (const [a, b] of Object.entries(k)) st.set(a, b); else st.set(k, v); },
    delete: async (k) => { for (const x of [].concat(k)) st.delete(x); },
    getAlarm: async () => null,
    setAlarm: async () => {},
    deleteAlarm: async () => {},
  };
  const ctx = { storage, abort() {}, waitUntil() {}, blockConcurrencyWhile: (f) => f() };
  const bot = new GatewayBot(ctx, {
    DISCORD_APPLICATION_ID: "1581452035994292278",
    DISCORD_BOT_TOKEN: "test-token",
    DISCORD_STAFF_CHANNEL_ID: "100000000000000003",
    ...env,
  });
  const replies = [];
  bot._apiResponse = async () => ({ ok: true, status: 200, data: { id: "message-1" } });
  bot.api = async (method, route, body, reason) => {
    replies.push({ method, route, body, reason });
    return bot._apiResponse(method, route, body, reason);
  };
  bot.ws = { closed: null, close() {}, send() {}, addEventListener() {} };
  return { bot, replies, storage };
}

async function dispatch(bot, interaction) {
  await bot.onMessage(bot.ws, JSON.stringify({ op: 0, t: "INTERACTION_CREATE", s: 1, d: interaction }));
}

const altaInteraction = () => ({
  id: "100000000000000011",
  token: "interaction-token",
  type: 2,
  locale: "es-ES",
  member: { user: { id: "123456789012345678" } },
  data: { name: "alta", options: [
    { name: "piloto", value: "Piloto Demo" },
    { name: "dorsal", value: 16 },
    { name: "licencia_irating", value: "A 3.8" },
    { name: "categoria", value: "GT3" },
  ] },
});

test("gateway: lang:es and lang:en welcome buttons assign the language role and reply ephemerally", async () => {
  const { bot, replies } = makeGateway({ DISCORD_GUILD_ID: "1188239582865661992" });
  await dispatch(bot, {
    id: "100000000000000021", token: "lang-es-token", type: 3, locale: "es-ES",
    guild_id: "1188239582865661992", channel_id: "1310642995489538168",
    member: { user: { id: "123456789012345678" }, roles: [] },
    data: { custom_id: "lang:es" },
  });
  const esPut = replies.find((r) => r.method === "PUT" && String(r.route).endsWith("/roles/1586100222948413440"));
  const esCb = replies.find((r) => r.route === "/interactions/100000000000000021/lang-es-token/callback");
  assert.ok(esPut, "lang:es assigns the Español role");
  assert.ok(esCb, "lang:es answered via interaction callback");
  assert.equal(esCb.body.data.flags, 64);
  assert.match(JSON.stringify(esCb.body.data), /Bienvenido a Muntrume Motorsport/);
  assert.match(JSON.stringify(esCb.body.data), /1586100230473121983/);

  await dispatch(bot, {
    id: "100000000000000022", token: "lang-en-token", type: 3, locale: "en-US",
    guild_id: "1188239582865661992", channel_id: "1310642995489538168",
    member: { user: { id: "123456789012345678" }, roles: ["1586100222948413440"] },
    data: { custom_id: "lang:en" },
  });
  const enPut = replies.find((r) => r.method === "PUT" && String(r.route).endsWith("/roles/1586100226240938227"));
  const enDel = replies.find((r) => r.method === "DELETE" && String(r.route).includes("/roles/1586100222948413440"));
  const enCb = replies.find((r) => r.route === "/interactions/100000000000000022/lang-en-token/callback");
  assert.ok(enPut, "lang:en assigns the English role");
  assert.equal(enDel, undefined, "lang:en does not remove Español");
  assert.ok(enCb, "lang:en answered via interaction callback");
  assert.equal(enCb.body.data.flags, 64);
  assert.match(JSON.stringify(enCb.body.data), /Welcome to Muntrume Motorsport/);
  assert.match(JSON.stringify(enCb.body.data), /1586100231966171176/);
});

test("gateway: EN button on old #races result and summary translates ephemerally; never asks for /alta", async () => {
  const { bot, replies } = makeGateway();
  const resultContent = "<@1> · **P16/30** · Monza GP\nRemontada de las buenas. A guardar esta referencia de setup.";
  await dispatch(bot, {
    id: "100000000000000001", token: "stale-or-expired-token", type: 3, locale: "en-US", guild_locale: "es-ES",
    channel_id: "1374758830977712148", data: { custom_id: RACES_TRANSLATE_ID },
    message: { id: "200000000000000001", timestamp: "2026-12-01T10:00:00Z", content: resultContent },
  });
  const result = replies.find((r) => r.route === "/interactions/100000000000000001/stale-or-expired-token/callback");
  assert.ok(result, "translate button answered via interaction callback");
  assert.equal(result.method, "POST");
  assert.equal(result.body.type, 4);
  assert.equal(result.body.data.flags, 64);
  assert.equal(result.body.data.content, "Proper climb through the field. Save that setup reference.");
  assert.doesNotMatch(result.body.data.content, /\/alta/);

  const summaryContent = "**Sesiones**\n1. NEC\n   _" + PHRASES.es[0] + "_\n2. GT\n   _" + PHRASES.es[1] + "_";
  await dispatch(bot, {
    id: "100000000000000002", token: "stale-or-expired-token-2", type: 3, locale: "en-GB", guild_locale: "es-ES",
    channel_id: "1374758830977712148", data: { custom_id: RACES_TRANSLATE_ID },
    message: { id: "200000000000000002", timestamp: "2026-11-20T09:00:00Z", content: summaryContent },
  });
  const summary = replies.find((r) => r.route === "/interactions/100000000000000002/stale-or-expired-token-2/callback");
  assert.ok(summary, "summary EN button answered");
  assert.equal(summary.body.data.content, PHRASES.en[0] + "\n" + PHRASES.en[1]);
  assert.doesNotMatch(summary.body.data.content, /\/alta/);
});

test("gateway /alta: missing or failing staff channel returns a visible error, never the sent-to-staff confirmation", async () => {
  const errors = [];
  const orig = console.error;
  console.error = (...args) => { errors.push(args.map(String).join(" ")); };
  try {
    const missing = makeGateway({ DISCORD_STAFF_CHANNEL_ID: "" });
    await dispatch(missing.bot, altaInteraction());
    const missingCb = missing.replies.find((r) => r.route.includes("/callback"));
    assert.ok(missingCb, "interaction callback sent");
    assert.equal(missingCb.body.type, 5, "/alta acks within 3s with a deferred reply");
    const missingEdit = missing.replies.find((r) => r.method === "PATCH" && String(r.route).includes("/messages/@original"));
    assert.ok(missingEdit, "/alta edits the deferred reply");
    assert.doesNotMatch(missingEdit.body.content, /Solicitud enviada al staff/);
    assert.match(missingEdit.body.content, /No se pudo enviar tu solicitud al staff/);
    assert.equal(missing.replies.some((r) => /\/channels\/undefined\/messages/.test(r.route)), false);
    assert.ok(errors.some((line) => /onb_staff_channel_missing/.test(line)));

    const failing = makeGateway({ DISCORD_STAFF_CHANNEL_ID: "100000000000000003" });
    failing.bot._apiResponse = async (method, route) => (
      /\/channels\/\d+\/messages$/.test(route)
        ? { ok: false, status: 403, code: 50013, data: { message: "Missing Access" } }
        : { ok: true, status: 200, data: { id: "ok" } }
    );
    await dispatch(failing.bot, altaInteraction());
    const failedCb = failing.replies.find((r) => r.route.includes("/callback"));
    assert.ok(failedCb, "interaction callback sent after staff post failure");
    assert.equal(failedCb.body.type, 5);
    const failedEdit = failing.replies.find((r) => r.method === "PATCH" && String(r.route).includes("/messages/@original"));
    assert.ok(failedEdit);
    assert.doesNotMatch(failedEdit.body.content, /Solicitud enviada al staff/);
    assert.match(failedEdit.body.content, /No se pudo enviar tu solicitud al staff/);
    assert.equal(failing.replies.some((r) => r.route === "/channels/100000000000000003/messages" && r.method === "POST"), true);
    assert.ok(errors.some((line) => /onb_staff_post_failed/.test(line) && /403/.test(line)));
  } finally {
    console.error = orig;
  }
});

test("gateway /alta: configured staff channel posts the request before confirming; DO conf store is honored", async () => {
  const { bot, replies, storage } = makeGateway({ DISCORD_STAFF_CHANNEL_ID: "" });
  await storage.put("conf", { rev: "test", vars: { DISCORD_STAFF_CHANNEL_ID: "100000000000000009" } });
  await dispatch(bot, altaInteraction());
  const staff = replies.find((r) => r.route === "/channels/100000000000000009/messages");
  assert.ok(staff && staff.method === "POST");
  assert.equal(staff.body.components[0].components.length, 3);
  assert.equal(staff.body.embeds.length, 1);
  const cb = replies.find((r) => r.route.includes("/callback"));
  assert.ok(cb);
  assert.equal(cb.body.type, 5);
  const edit = replies.find((r) => r.method === "PATCH" && String(r.route).includes("/messages/@original"));
  assert.ok(edit);
  assert.match(edit.body.content, /Solicitud enviada al staff/);
});
