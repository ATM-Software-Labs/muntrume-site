import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { generateKeyPairSync, sign } from "node:crypto";
import { handleDiscordInteraction, approveOnboarding, verifyDiscordSignature, isFreshTimestamp, registerSlashCommand, missingEnv, ENV_KEYS, ALTA_SLASH_COMMAND } from "../../scripts/discord-onboarding-bot.mjs";
import { verifyInvite } from "../../src/lib/invite-token.ts";

const SECRET = "bot-test-secret-bot-test-secret-0123456789";
const USER = "123456789012345678";
const STAFF = "333333333333333333";
const env = {
  DISCORD_BOT_TOKEN: "fake-token", DISCORD_APPLICATION_ID: "100000000000000001", DISCORD_GUILD_ID: "100000000000000002",
  DISCORD_STAFF_CHANNEL_ID: "100000000000000003", DISCORD_WELCOME_CHANNEL_ID: "100000000000000004", DISCORD_ROLE_STAFF: "100000000000000005",
  DISCORD_ROLE_PILOT: "100000000000000006", DISCORD_ROLE_GT3: "100000000000000007", INVITE_SIGNING_SECRET: SECRET, PUBLIC_SITE_ORIGIN: "https://muntru.me",
};

function recorder({ dmClosed = false } = {}) {
  const calls = [];
  const api = async (method, route, body) => {
    calls.push({ method, route, body });
    if (route === "/users/@me/channels") return { ok: true, status: 200, data: { id: "900000000000000001" } };
    if (/\/channels\/900000000000000001\/messages$/.test(route)) return dmClosed ? { ok: false, status: 403, code: 50007 } : { ok: true, status: 200, data: {} };
    return { ok: true, status: 200, data: {} };
  };
  return { api, calls };
}
const altaInteraction = (over = {}) => ({ type: 2, locale: "es-ES", member: { user: { id: USER } }, data: { name: "alta", options: [
  { name: "piloto", value: "Piloto Demo" }, { name: "dorsal", value: 16 }, { name: "licencia_irating", value: "A 3.8" }, { name: "categoria", value: "GT3" } ] }, ...over });

test("PING is answered with PONG", async () => {
  const r = await handleDiscordInteraction({ type: 1 }, env, recorder().api);
  assert.deepEqual(r.response, { type: 1 });
});

test("/alta posts the request with approve/reject buttons in the staff channel before confirming", async () => {
  const { api, calls } = recorder();
  const r = await handleDiscordInteraction(altaInteraction(), env, api);
  assert.equal(r.response.type, 4);
  assert.equal(r.response.data.flags, 64);
  assert.match(r.response.data.content, /Solicitud enviada al staff/);
  assert.equal(r.after, undefined);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].route, "/channels/" + env.DISCORD_STAFF_CHANNEL_ID + "/messages");
  assert.equal(calls[0].body.components[0].components.length, 3);
  assert.deepEqual(calls[0].body.allowed_mentions, { parse: [] });
});

test("/alta reports an explicit error and logs when the staff channel is missing or the post fails", async () => {
  const errors = [];
  const orig = console.error;
  console.error = (...args) => { errors.push(args.map(String).join(" ")); };
  try {
    const { api, calls } = recorder();
    const missing = await handleDiscordInteraction(altaInteraction(), { ...env, DISCORD_STAFF_CHANNEL_ID: "" }, api);
    assert.equal(missing.response.data.flags, 64);
    assert.doesNotMatch(missing.response.data.content, /Solicitud enviada al staff/);
    assert.match(missing.response.data.content, /No se pudo enviar tu solicitud al staff/);
    assert.equal(missing.after, undefined);
    assert.equal(calls.length, 0);
    const failCalls = [];
    const failingApi = async (method, route) => {
      failCalls.push({ method, route });
      return { ok: false, status: 403, code: 50013, data: { message: "Missing Access" } };
    };
    const failed = await handleDiscordInteraction(altaInteraction(), env, failingApi);
    assert.doesNotMatch(failed.response.data.content, /Solicitud enviada al staff/);
    assert.match(failed.response.data.content, /No se pudo enviar tu solicitud al staff/);
    assert.equal(failed.after, undefined);
    assert.equal(failCalls.length, 1);
    assert.equal(failCalls[0].route, "/channels/" + env.DISCORD_STAFF_CHANNEL_ID + "/messages");
    const thrown = await handleDiscordInteraction(altaInteraction(), env, async () => { throw new Error("network down"); });
    assert.doesNotMatch(thrown.response.data.content, /Solicitud enviada al staff/);
    assert.match(thrown.response.data.content, /No se pudo enviar tu solicitud al staff/);
    assert.ok(errors.some((line) => /onb_staff_channel_missing/.test(line)));
    assert.ok(errors.some((line) => /onb_staff_post_failed/.test(line) && /403/.test(line)));
    assert.ok(errors.some((line) => /onb_staff_post_failed/.test(line) && /network down/.test(line)));
  } finally {
    console.error = orig;
  }
});

test("non-onboarding interactions never tell users to run /alta", async () => {
  const { api, calls } = recorder();
  const oldButton = await handleDiscordInteraction({ type: 3, locale: "es-ES", data: { custom_id: "races_tr" }, message: { content: "x" } }, env, api);
  assert.equal(oldButton.response.data.flags, 64);
  assert.doesNotMatch(oldButton.response.data.content, /\/alta/);
  const unknownCommand = await handleDiscordInteraction({ type: 2, locale: "en-US", data: { name: "desconocido" } }, env, api);
  assert.doesNotMatch(unknownCommand.response.data.content, /\/alta/);
  const malformedOnb = await handleDiscordInteraction({ type: 3, locale: "es-ES", data: { custom_id: "onb_ok_pilot:bad" } }, env, api);
  assert.match(malformedOnb.response.data.content, /\/alta/);
  assert.equal(calls.length, 0);
});

test("/alta rejects a bad dorsal or category without calling the API", async () => {
  const { api, calls } = recorder();
  const bad = altaInteraction(); bad.data.options[1].value = "abc";
  assert.equal((await handleDiscordInteraction(bad, env, api)).response.data.flags, 64);
  const badCat = altaInteraction(); badCat.data.options[3].value = "Karting";
  assert.equal((await handleDiscordInteraction(badCat, env, api)).after, undefined);
  assert.equal(calls.length, 0);
});

async function staffMessage() {
  const { api, calls } = recorder();
  await handleDiscordInteraction(altaInteraction(), env, api);
  return { embeds: [calls[0].body.embeds[0]] };
}
const click = (message, memberOver, id = "onb_ok_pilot:" + USER) => ({ type: 3, token: "tok", message, data: { custom_id: id },
  member: { user: { id: STAFF }, roles: [], permissions: "0", ...memberOver } });

test("only staff can approve (role or Manage Roles / Administrator)", async () => {
  const msg = await staffMessage();
  const { api, calls } = recorder();
  const denied = await handleDiscordInteraction(click(msg, {}), env, api);
  assert.equal(denied.response.data.flags, 64);
  assert.equal(denied.after, undefined);
  assert.equal(calls.length, 0);
  assert.equal((await handleDiscordInteraction(click(msg, { roles: [env.DISCORD_ROLE_STAFF] }), env, api)).response.type, 6);
  assert.equal((await handleDiscordInteraction(click(msg, { permissions: String(1n << 28n) }), env, api)).response.type, 6);
  assert.equal((await handleDiscordInteraction(click(msg, { permissions: String(1n << 3n) }), env, api)).response.type, 6);
});

test("approval signs a verifiable invite, assigns roles, welcomes and DMs the link", async () => {
  const { api, calls } = recorder();
  const entry = { userId: USER, dorsal: 16, categoria: "GT3", lang: "es", piloto: "Piloto Demo" };
  const out = await approveOnboarding(entry, "pilot", STAFF, env, api);
  assert.equal(out.dm, "ok");
  assert.equal(out.welcome, "ok");
  const roleCalls = calls.filter((c) => c.method === "PUT").map((c) => c.route.split("/").pop());
  assert.deepEqual(roleCalls, [env.DISCORD_ROLE_PILOT, env.DISCORD_ROLE_GT3]);
  const dm = calls.find((c) => /channels\/900000000000000001\/messages$/.test(c.route));
  const url = dm.body.content.match(/https:\/\/muntru\.me\/join\/\?invite=([^\s]+)/);
  assert.ok(url, "DM carries the join link");
  const check = await verifyInvite(decodeURIComponent(url[1]), SECRET);
  assert.equal(check.valid, true);
  assert.equal(check.claims.discordId, USER);
  assert.equal(check.claims.dorsal, 16);
  assert.equal(check.claims.perm, "pilot");
  assert.equal(calls.some((c) => c.route === "/channels/" + env.DISCORD_STAFF_CHANNEL_ID + "/messages"), false);
});

test("closed DMs -> notice with the link in the staff channel", async () => {
  const { api, calls } = recorder({ dmClosed: true });
  const out = await approveOnboarding({ userId: USER, dorsal: 7, categoria: "GT3", lang: "es", piloto: "X" }, "community", STAFF, env, api);
  assert.equal(out.dm, "closed");
  const staff = calls.filter((c) => c.route === "/channels/" + env.DISCORD_STAFF_CHANNEL_ID + "/messages");
  assert.equal(staff.length, 1);
  assert.match(staff[0].body.content, /join\/\?invite=mmt2\./);
});

test("optional pieces missing: no welcome channel, no role ids, nickname off -> still approves", async () => {
  const { api, calls } = recorder();
  const lean = { DISCORD_GUILD_ID: env.DISCORD_GUILD_ID, DISCORD_STAFF_CHANNEL_ID: env.DISCORD_STAFF_CHANNEL_ID, INVITE_SIGNING_SECRET: SECRET };
  const out = await approveOnboarding({ userId: USER, dorsal: 1, categoria: "GTP", lang: "en", piloto: "X" }, "pilot", STAFF, lean, api);
  assert.equal(out.welcome, "skipped");
  assert.equal(out.roles, "skipped");
  assert.equal(out.dm, "ok");
  assert.equal(calls.some((c) => c.method === "PATCH"), false);
});

test("DISCORD_SET_NICKNAME=1 sets the dorsal nickname (<= 32 chars)", async () => {
  const { api, calls } = recorder();
  const out = await approveOnboarding({ userId: USER, dorsal: 16, categoria: "GT3", lang: "es", piloto: "A".repeat(60) }, "pilot", STAFF, { ...env, DISCORD_SET_NICKNAME: "1" }, api);
  const patch = calls.find((c) => c.method === "PATCH");
  assert.ok(patch.body.nick.startsWith("#16 "));
  assert.ok(patch.body.nick.length <= 32);
  assert.match(out.roles, /nick: ok/);
});

test("approval without a signing secret reports failure instead of crashing the handler", async () => {
  const msg = await staffMessage();
  const { api, calls } = recorder();
  const r = await handleDiscordInteraction(click(msg, { roles: [env.DISCORD_ROLE_STAFF] }), { ...env, INVITE_SIGNING_SECRET: "" }, api);
  await r.after();
  const patch = calls.find((c) => c.method === "PATCH");
  assert.match(patch.body.content, /missing or shorter/);
  assert.equal(calls.some((c) => c.method === "PUT"), false);
});

test("Discord Ed25519 signature check + replay window", () => {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const rawPub = publicKey.export({ format: "der", type: "spki" }).subarray(-32).toString("hex");
  const ts = String(Math.floor(Date.now() / 1000));
  const body = JSON.stringify({ type: 1 });
  const sig = sign(null, Buffer.from(ts + body), privateKey).toString("hex");
  assert.equal(verifyDiscordSignature(rawPub, sig, ts, body), true);
  assert.equal(verifyDiscordSignature(rawPub, sig, ts, body + " "), false);
  assert.equal(verifyDiscordSignature(rawPub, sig.replace(/.$/, sig.endsWith("0") ? "1" : "0"), ts, body), false);
  assert.equal(verifyDiscordSignature("", sig, ts, body), false);
  assert.equal(verifyDiscordSignature("zz", "zz", ts, body), false);
  assert.equal(isFreshTimestamp(ts), true);
  assert.equal(isFreshTimestamp(String(Number(ts) - 3600)), false);
  assert.equal(isFreshTimestamp("abc"), false);
});

test("command registration is graceful without env and uses the guild route with it", async () => {
  assert.deepEqual(await registerSlashCommand({}), { ok: false, missing: ["DISCORD_BOT_TOKEN", "DISCORD_APPLICATION_ID", "DISCORD_GUILD_ID"] });
  const seen = [];
  const r = await registerSlashCommand(env, async (m, route, body) => { seen.push([m, route, body]); return { ok: true, status: 200 }; });
  assert.equal(r.ok, true);
  assert.equal(seen[0][0], "PUT");
  assert.equal(seen[0][1], "/applications/" + env.DISCORD_APPLICATION_ID + "/guilds/" + env.DISCORD_GUILD_ID + "/commands");
  assert.ok(Array.isArray(seen[0][2]));
  assert.equal(seen[0][2][0].name, "alta");
  assert.ok(seen[0][2].some((c) => c.name === "perfil" && c.name_localizations["en-US"] === "profile"));
  assert.equal(ALTA_SLASH_COMMAND.options.length, 4);
  assert.deepEqual(await registerSlashCommand(env, async () => { throw new Error("net"); }), { ok: false, status: 0 });
});

test(".env.example lists every variable name and carries no values", () => {
  const text = readFileSync(new URL("../.env.example", import.meta.url), "utf8");
  const names = new Map();
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^([A-Z][A-Z0-9_]*)=(.*)$/);
    if (m) names.set(m[1], m[2]);
  }
  for (const k of [...ENV_KEYS.required, ...ENV_KEYS.optional]) assert.ok(names.has(k), k + " missing in .env.example");
  for (const [k, v] of names) assert.equal(v, "", k + " must have no value");
  assert.deepEqual(missingEnv({}), ENV_KEYS.required);
});
