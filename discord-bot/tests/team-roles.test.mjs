import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ROLES, ROLE_BEHAVIOR, PUBLIC_PROTECTED_ROLES, createChannelMeta, resolveChannelRole,
  guardDiscordWrite, enforceEphemeralInGeneral, isProtectedPublicChannel,
} from "../../workers/muntru-bot/channel-roles.mjs";
import { GENERAL_CHANNEL_ID, CHANNEL_ROUTES } from "../../workers/muntru-bot/channel-policy.mjs";
import {
  detectSetupIssues, buildSetupDiagnosis, buildSetupRequestReply, isSetupRequest, createG61Queue,
  G61_QUEUE_KEY, G61_STATUS_PENDING,
} from "../../workers/muntru-bot/setup-doctor.mjs";
import {
  cleanLapDisplay, parseRaceResult, formatRaceSummaryLines, formatRaceDigest, classifyTeamRepost,
  createTeamReposter, TEAM_REPOST_KEY,
} from "../../workers/muntru-bot/team-reposter.mjs";
import { createPhrasePicker, detectTeamLang, PHRASES, TEAM_LEXICON } from "../../workers/muntru-bot/team-voice.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BOT_DIR = path.join(HERE, "../../workers/muntru-bot");
const ENV = { DISCORD_GUILD_ID: "1188239582865661992" };

function memStore() {
  const m = new Map();
  return { m, get: async (k) => m.get(k), put: async (k, v) => { m.set(k, structuredClone(v)); } };
}

function guildMeta() {
  const meta = createChannelMeta();
  meta.ingestGuild({
    channels: [
      { id: "900", name: "AUTOMATED", type: 4 },
      { id: "901", name: "bot-feed", type: 0, parent_id: "900" },
      { id: "910", name: "COMMUNITY", type: 4 },
      { id: "911", name: "tips", type: 0, parent_id: "910" },
      { id: "920", name: "RACES", type: 4 },
      { id: "921", name: "resultados", type: 0, parent_id: "920" },
      { id: "930", name: "SETUPS", type: 4 },
      { id: "931", name: "gt3", type: 0, parent_id: "930" },
    ],
    threads: [{ id: "999", name: "Duda frenada", type: 11, parent_id: CHANNEL_ROUTES.raceForum }],
  });
  return meta;
}

test("team roles: id map, category names and threads resolve to the right role", () => {
  const meta = guildMeta();
  assert.equal(resolveChannelRole(CHANNEL_ROUTES.setups, { meta }), ROLES.SETUPS);
  assert.equal(resolveChannelRole(CHANNEL_ROUTES.series, { meta }), ROLES.RACES);
  assert.equal(resolveChannelRole(CHANNEL_ROUTES.raceForum, { meta }), ROLES.RACE_FORUM);
  assert.equal(resolveChannelRole("999", { meta }), ROLES.RACE_FORUM, "forum thread climbs to its parent");
  assert.equal(resolveChannelRole("901", { meta }), ROLES.AUTOMATED);
  assert.equal(resolveChannelRole("911", { meta }), ROLES.COMMUNITY, "category name wins over channel name");
  assert.equal(resolveChannelRole("921", { meta }), ROLES.RACES);
  assert.equal(resolveChannelRole("931", { meta }), ROLES.SETUPS);
  assert.equal(resolveChannelRole(GENERAL_CHANNEL_ID, { meta }), ROLES.GENERAL);
  assert.equal(resolveChannelRole("123", { meta }), ROLES.OTHER);
  assert.equal(ROLE_BEHAVIOR.setups.diagnose, true);
  assert.equal(ROLE_BEHAVIOR.races.chat, false);
  assert.equal(ROLE_BEHAVIOR.automated.chat, false);
  assert.equal(ROLE_BEHAVIOR.community.curateTo, "raceForum");
  assert.equal(ROLE_BEHAVIOR.general.chat, false);
  assert.deepEqual([...PUBLIC_PROTECTED_ROLES].sort(), ["automated", "community", "raceForum", "races", "setups"]);
});

test("team roles: hard guard never lets the bot post, edit, react or open threads in #general", () => {
  for (const [method, route] of [
    ["POST", "/channels/" + GENERAL_CHANNEL_ID + "/messages"],
    ["PATCH", "/channels/" + GENERAL_CHANNEL_ID + "/messages/1"],
    ["PUT", "/channels/" + GENERAL_CHANNEL_ID + "/messages/1/reactions/%F0%9F%8F%81/@me"],
    ["POST", "/channels/" + GENERAL_CHANNEL_ID + "/threads"],
    ["POST", "/channels/" + GENERAL_CHANNEL_ID + "/typing"],
  ]) {
    assert.equal(guardDiscordWrite(method, route, { content: "hola" }, { env: ENV }), "general_channel_write_blocked", method + " " + route);
  }
  assert.equal(guardDiscordWrite("GET", "/channels/" + GENERAL_CHANNEL_ID + "/messages", null, { env: ENV }), null);
  assert.equal(guardDiscordWrite("DELETE", "/channels/" + GENERAL_CHANNEL_ID + "/messages/1", null, { env: ENV }), null, "cleanup deletes stay allowed");
  assert.equal(guardDiscordWrite("POST", "/channels/" + CHANNEL_ROUTES.setups + "/messages", { content: "ok" }, { env: ENV }), null);
  const eph = enforceEphemeralInGeneral({ channel_id: GENERAL_CHANNEL_ID }, { type: 4, data: { content: "x" } }, ENV);
  assert.equal(eph.data.flags & 64, 64, "slash replies in #general become ephemeral");
  const pub = enforceEphemeralInGeneral({ channel_id: CHANNEL_ROUTES.series }, { type: 4, data: { content: "x" } }, ENV);
  assert.equal(pub.data.flags, undefined);
});

test("team roles: AUTOMATED, RACES, SETUPS, RACE FORUM and COMMUNITY can never be made private", () => {
  const meta = guildMeta();
  const hide = [{ id: ENV.DISCORD_GUILD_ID, type: 0, allow: "0", deny: "1024" }];
  const show = [{ id: ENV.DISCORD_GUILD_ID, type: 0, allow: "1024", deny: "0" }];
  for (const ch of [CHANNEL_ROUTES.setups, CHANNEL_ROUTES.series, CHANNEL_ROUTES.raceForum, "900", "901", "910", "911"]) {
    assert.ok(isProtectedPublicChannel(ch, { env: ENV, meta }), ch);
    assert.equal(guardDiscordWrite("PATCH", "/channels/" + ch, { permission_overwrites: hide }, { env: ENV, meta }), "protected_channel_privatize_blocked");
    assert.equal(guardDiscordWrite("PUT", "/channels/" + ch + "/permissions/" + ENV.DISCORD_GUILD_ID, { deny: "1024", type: 0 }, { env: ENV, meta }), "protected_channel_privatize_blocked");
    assert.equal(guardDiscordWrite("PATCH", "/channels/" + ch, { permission_overwrites: show }, { env: ENV, meta }), null, "unlock/repair stays allowed");
  }
});

test("team roles: gateway wires the guard into api(), skips #general replies and adds no D1 reads", () => {
  const gw = fs.readFileSync(path.join(BOT_DIR, "gateway.mjs"), "utf8");
  assert.match(gw, /const blocked = guardDiscordWrite\(method, route, body/);
  assert.match(gw, /\(isDm \|\| isMention\) && selfId && !inGeneral/);
  assert.match(gw, /handleTeamRole\(m\.d/);
  assert.match(gw, /m\.t === "GUILD_CREATE"/);
  const idx = fs.readFileSync(path.join(BOT_DIR, "index.mjs"), "utf8");
  assert.match(idx, /const blocked = guardDiscordWrite\(method, route, body, \{ env \}\)/);
  for (const f of ["channel-roles.mjs", "setup-doctor.mjs", "team-reposter.mjs", "team-voice.mjs"]) {
    const src = fs.readFileSync(path.join(BOT_DIR, f), "utf8");
    assert.doesNotMatch(src, /\.prepare\(|\bSELECT\b|env\.DB\b|\bD1Database\b/, f + " must not touch D1");
    assert.doesNotMatch(src, /garage61\.net|api\.garage61|fetch\(/i, f + " must not call external APIs");
  }
});

test("setup doctor: detects understeer/oversteer/deg/braking/pressures/temps and G61 reports in ES/EN/CA", () => {
  assert.deepEqual(detectSetupIssues("El setup va mal, subviraje en la entrada").issues, ["understeer"]);
  assert.deepEqual(detectSetupIssues("Mucho sobreviraje en la salida").phases, ["exit"]);
  assert.ok(detectSetupIssues("The car has massive oversteer mid-corner").issues.includes("oversteer"));
  assert.ok(detectSetupIssues("El cotxe té subviratge a l'entrada").issues.includes("understeer"));
  assert.ok(detectSetupIssues("Degradación brutal a partir de la vuelta 10").issues.includes("degradation"));
  assert.ok(detectSetupIssues("Bloqueo delante en la frenada de la 1").issues.includes("braking"));
  assert.ok(detectSetupIssues("Las presiones de los neumáticos en caliente salen altas").issues.includes("tyre_pressure"));
  assert.ok(detectSetupIssues("La temperatura de los neumáticos traseros se dispara").issues.includes("tyre_temp"));
  assert.ok(detectSetupIssues("Falta subir a Garage 61 el setup de Spa").issues.includes("g61_missing"));
  assert.ok(detectSetupIssues("The setup is missing on G61, can someone upload it?").issues.includes("g61_missing"));
  assert.equal(detectSetupIssues("Mañana carrera a las 21h, quién se apunta").actionable, false);
  assert.equal(detectSetupIssues("Hay mucha presión de grupo para correr").issues.includes("tyre_pressure"), false);
});

test("setup doctor: concrete diagnosis per phase and language, never invented numbers", () => {
  const es = buildSetupDiagnosis("El setup va mal: subviraje en la entrada y bloqueo en la frenada");
  assert.equal(es.lang, "es");
  assert.match(es.content, /reparto de frenada/);
  assert.match(es.content, /barra delantera/);
  assert.match(es.content, /ABS \+1|reparto 0,5-1 % hacia atrás/);
  const en = buildSetupDiagnosis("My setup has snap oversteer on exit");
  assert.equal(en.lang, "en");
  assert.match(en.content, /traction control \+1/);
  const ca = buildSetupDiagnosis("El cotxe té sobreviratge a mitja corba");
  assert.equal(ca.lang, "ca");
  assert.match(ca.content, /aleró darrere/);
  const generic = buildSetupDiagnosis("El setup no funciona nada");
  assert.match(generic.content, /entrada, apoyo o salida/);
  assert.equal(buildSetupDiagnosis("Buenas noches equipo"), null);
  const g61 = buildSetupDiagnosis("Falta subir a Garage 61 el setup de Monza", { g61Queued: true });
  assert.match(g61.content, /Garage 61 de Muntrume Motorsport/);
  assert.doesNotMatch(es.content + en.content + ca.content, /\d+(\.\d+)?\s*(psi|kpa)\b/i, "no invented pressure targets");
});

test("setup doctor: setup requests get the library link; .sto shares are not treated as requests", () => {
  assert.equal(isSetupRequest("Alguien tiene setup para el BMW M4 GT3 en Spa?"), true);
  assert.equal(isSetupRequest("Anyone got a setup for the Ferrari 296 at Monza?"), true);
  assert.equal(isSetupRequest("Os dejo el setup", [{ filename: "spa.sto" }]), false);
  const reply = buildSetupRequestReply("Anyone got a setup for Monza?", { origin: "https://muntru.me/" });
  assert.match(reply.content, /https:\/\/muntru\.me\/setups\/$/);
  assert.equal(reply.lang, "en");
});

test("setup doctor: Garage 61 queue is a deduplicated trace in the DO store; .sto files are never touched", async () => {
  const store = memStore();
  const q = createG61Queue({ store, now: () => Date.UTC(2026, 11, 15, 16, 0, 0) });
  const msg = { id: "m1", channel_id: CHANNEL_ROUTES.setups, author: { id: "u1" }, content: "Setup Spa (_R) para subir a Garage 61", attachments: [{ filename: "MMT_BMW_SPA.sto", size: 4096 }] };
  const first = await q.enqueueFromMessage(msg, "sto_shared");
  assert.equal(first.queued, true);
  assert.equal(first.item.status, G61_STATUS_PENDING);
  assert.equal(first.item.team, "Muntrume Motorsport");
  assert.deepEqual(first.item.files, [{ name: "MMT_BMW_SPA.sto", size: 4096 }]);
  assert.doesNotMatch(first.item.note, /\(_R\)/);
  const dup = await q.enqueueFromMessage(msg, "sto_shared");
  assert.equal(dup.duplicate, true);
  assert.equal((await q.list()).length, 1);
  assert.equal(store.m.get(G61_QUEUE_KEY).length, 1);
  const reloaded = createG61Queue({ store });
  assert.equal((await reloaded.pending()).length, 1, "queue survives DO restarts");
  const src = fs.readFileSync(path.join(BOT_DIR, "setup-doctor.mjs"), "utf8");
  assert.doesNotMatch(src, /unlink|rmSync|writeFile|DELETE/, "no file deletes/overwrites");
});

test("races: cleanLapDisplay strips (_R) and never shows a time that disagrees with lapMs", () => {
  assert.equal(cleanLapDisplay("1:45.719 (_R)", 105719), "1:45.719");
  assert.equal(cleanLapDisplay("1:45.719_R", 105719), "1:45.719");
  assert.equal(cleanLapDisplay("1:40.000", 105719), "1:45.719");
  assert.equal(cleanLapDisplay("", 0), "");
});

test("races: parses result facts literally and builds an ordered summary without fake laps", () => {
  const r = parseRaceResult("Carrera terminada P3 en Monza con el BMW M4 GT3, +45 iR y SR +0.12, mejor vuelta 1:46.120 (_R) · 2026 S4 · 14/12");
  assert.equal(r.position, 3);
  assert.equal(r.irDelta, 45);
  assert.equal(r.srDelta, 0.12);
  assert.equal(r.track, "Monza");
  assert.equal(r.car, "BMW M4 GT3");
  assert.equal(r.bestLap, "1:46.120");
  assert.equal(r.season, "2026 S4");
  const lines = formatRaceSummaryLines(r, "es").join("\n");
  assert.match(lines, /P3/);
  assert.match(lines, /\+45/);
  assert.doesNotMatch(lines, /\(_R\)/);
  const fake = parseRaceResult("Race finished P1 at Monza, +60 iR, best lap 1:20.000");
  assert.equal(fake.bestLap, null, "unrealistic Monza GT3 lap is dropped");
  const arrow = parseRaceResult("Resultado: P5, iR 2450 -> 2421, SR 3.10 -> 3.25");
  assert.equal(arrow.irDelta, -29);
  assert.equal(arrow.srDelta, 0.15);
  const digest = formatRaceDigest([{ ...arrow, season: "2026 S4", day: "2026-12-14" }, { ...r, season: "2026 S4", day: "2026-12-13" }], "en");
  assert.match(digest.split("\n")[0], /^1\. Position: P3/);
  assert.equal(parseRaceResult("Buenas, ¿alguien para entrenar?"), null);
});

test("reposts: race results go to RACES, setup issues to SETUPS, useful community posts to RACE FORUM, never #general", () => {
  const meta = guildMeta();
  const race = classifyTeamRepost({ id: "r1", channel_id: "911", author: { id: "u" }, content: "Carrera hecha: P2 en Spa con el Porsche 911 GT3 R (992), +38 iR" }, { meta });
  assert.equal(race.kind, "race_result");
  assert.equal(race.targetChannelId, CHANNEL_ROUTES.series);
  const issue = classifyTeamRepost({ id: "s1", channel_id: CHANNEL_ROUTES.raceForum, author: { id: "u" }, content: "El Ferrari va fatal, mucho subviraje en la entrada de la 1" }, { meta });
  assert.equal(issue.kind, "setup_issue");
  assert.equal(issue.targetChannelId, CHANNEL_ROUTES.setups);
  const useful = classifyTeamRepost({ id: "c1", channel_id: "911", author: { id: "u" }, content: "Guía muy buena de trail braking con onboard https://muntru.me/guias/frenada" }, { meta });
  assert.equal(useful.kind, "useful_contrib");
  assert.equal(useful.targetChannelId, CHANNEL_ROUTES.raceForum);
  assert.equal(classifyTeamRepost({ id: "g1", channel_id: GENERAL_CHANNEL_ID, author: { id: "u" }, content: "Carrera P1 +50 iR" }, { meta }), null);
  assert.equal(classifyTeamRepost({ id: "a1", channel_id: "901", author: { id: "u" }, content: "Carrera P1 +50 iR" }, { meta }), null, "bot feeds are not echoed");
  assert.equal(classifyTeamRepost({ id: "b1", channel_id: "911", author: { id: "x", bot: true }, content: "Carrera P1 +50 iR" }, { meta }), null);
  const env = { GENERAL_CHANNEL_ID: CHANNEL_ROUTES.series };
  assert.equal(classifyTeamRepost({ id: "r2", channel_id: "911", author: { id: "u" }, content: "Carrera P2 +38 iR" }, { meta, env }), null, "a destination that is #general is refused");
});

test("reposts: deduplicated in memory and in the existing DO store across restarts", async () => {
  const meta = guildMeta();
  const store = memStore();
  const posts = [];
  const api = async (method, route, body) => { posts.push({ method, route, body }); return { ok: true, status: 200, data: { id: "p" + posts.length } }; };
  const msg = { id: "r9", channel_id: "911", author: { id: "u" }, content: "Carrera terminada P4 en Suzuka, +21 iR" };
  const rep = createTeamReposter();
  assert.equal((await rep.processMessage(msg, { meta, api, store })).reposted, true);
  assert.equal((await rep.processMessage(msg, { meta, api, store })).reason, "duplicate_memory");
  const rep2 = createTeamReposter();
  assert.equal((await rep2.processMessage(msg, { meta, api, store })).reason, "duplicate_store");
  assert.equal(posts.length, 1);
  assert.ok(store.m.get(TEAM_REPOST_KEY).includes("race_result:r9"));
  assert.ok(posts.every((p) => !p.route.includes(GENERAL_CHANNEL_ID)));
});

test("voice: ES/EN/CA detection and no reuse of the last N phrasings (persisted in the DO store)", async () => {
  assert.equal(detectTeamLang("El coche tiene subviraje"), "es");
  assert.equal(detectTeamLang("The car has understeer on entry"), "en");
  assert.equal(detectTeamLang("El cotxe no va bé a les voltes llargues"), "ca");
  for (const l of ["es", "en", "ca"]) {
    for (const k of ["engineering", "telemetry", "stint", "traffic", "bop", "slang"]) assert.ok(TEAM_LEXICON[l][k].length >= 5, l + "." + k);
  }
  const store = memStore();
  const picker = createPhrasePicker({ store, recentWindow: 4 });
  await picker.load();
  for (const lang of ["es", "en", "ca"]) {
    const bank = PHRASES.diagnosisOpener[lang];
    const seen = [];
    for (let i = 0; i < 20; i++) {
      const p = picker.pickSync("diagnosisOpener", lang, "setups");
      assert.ok(bank.includes(p));
      assert.ok(!seen.slice(-4).includes(p), lang + " repeated within the last 4: " + p);
      seen.push(p);
    }
  }
  await picker.persist();
  const saved = await store.get("team_voice_recent_v1");
  assert.ok(saved && saved["setups|diagnosisOpener|es"].length > 0);
});
