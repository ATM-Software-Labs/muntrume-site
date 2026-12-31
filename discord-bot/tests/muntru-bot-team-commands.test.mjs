import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { extractWeeklyBriefingData } from "../../workers/muntru-bot/weekly-briefing.mjs";
import { extractEventConditions } from "../../workers/muntru-bot/event-conditions.mjs";
import { AUTOSORT_COMMANDS, buildDeduplicatedCommandSets, ESSENTIAL_COMMAND_NAMES } from "../../workers/muntru-bot/commands.mjs";
import { ALL_COMMANDS as ONBOARDING_COMMANDS } from "../../scripts/discord-onboarding-bot.mjs";
import {
  TEAM_COMMANDS,
  REGISTERED_HELP,
  buildPistaPayload,
  buildProximaCarreraPayload,
  buildAyudaPayload,
  buildPerfilPayload,
  pickCurrentWeekTrackVideo,
  handleTeamCommandInteraction,
  isPersistedAssistantCommand,
  memberRoleSummary,
} from "../../workers/muntru-bot/team-commands.mjs";
import {
  summarizeWeekLaps,
  buildWeeklyLapsRecapPayload,
  maybeSendWeeklyLapsRecap,
} from "../../workers/muntru-bot/weekly-laps-recap.mjs";
import { LANGUAGE_ROLES } from "../../workers/muntru-bot/welcome-guide.mjs";
import { SELF_ROLES } from "../../workers/muntru-bot/self-roles.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const scheduleJson = JSON.parse(fs.readFileSync(path.join(ROOT, "public", "data", "season_schedule_2027_s1.json"), "utf8"));
const weeklyData = extractWeeklyBriefingData(scheduleJson, null);
const conditions = extractEventConditions(scheduleJson);
const WEEK3 = new Date("2026-12-31T12:00:00Z");
const WEEK1 = new Date("2026-12-16T12:00:00Z");

const interaction = (name, options = [], extra = {}) => ({
  type: 2,
  locale: extra.locale || "es-ES",
  member: extra.member || { user: { id: "123456789012345678" }, roles: extra.roles || [] },
  data: { name, options },
});

test("register: /pista and /recordatorio are essential guild commands", () => {
  assert.ok(TEAM_COMMANDS.some((c) => c.name === "pista"));
  assert.ok(ESSENTIAL_COMMAND_NAMES.has("pista"));
  const { guildPayload, globalPayload } = buildDeduplicatedCommandSets(ONBOARDING_COMMANDS, AUTOSORT_COMMANDS);
  assert.ok(guildPayload.some((c) => c.name === "recordatorio"));
  const names = guildPayload.map((c) => c.name);
  assert.ok(names.includes("pista"));
  assert.ok(names.includes("recordatorio"));
  assert.ok(names.includes("proxima-carrera"));
  assert.ok(names.includes("perfil"));
  assert.ok(names.includes("ayuda"));
  assert.deepEqual(globalPayload, []);
  assert.equal(names.length, new Set(names).size);
});

test("/proxima-carrera: week 3 team series, Madrid time, muntru.me links", () => {
  const payload = buildProximaCarreraPayload({ weeklyData, conditions, lang: "es", now: WEEK3 });
  assert.match(payload.content, /Semana 3/);
  assert.match(payload.content, /Europe\/Madrid/);
  assert.match(payload.content, /IMSA/);
  assert.match(payload.content, /GT Sprint/);
  assert.match(payload.content, /Motegi|Paul Ricard/);
  assert.match(payload.content, /https:\/\/muntru\.me\/calendar\//);
  assert.match(payload.content, /https:\/\/muntru\.me\/tracks\//);
  assert.doesNotMatch(payload.content, /discord\.gg\/(?!AbVd6kFNzb)/);
  const en = buildProximaCarreraPayload({ weeklyData, conditions, lang: "en", now: WEEK3 });
  assert.match(en.content, /Week 3/);
  assert.match(en.content, /Week start/);
  const out = handleTeamCommandInteraction(interaction("proxima-carrera"), { weeklyData, conditions, env: {} });
  assert.equal(out.response.type, 4);
});

test("/pista: current-week video only; off-week track gets no video", () => {
  const week3 = buildPistaPayload({ weeklyData, conditions, lang: "es", now: WEEK3 });
  assert.match(week3.content, /Paul Ricard/);
  assert.match(week3.content, /Motegi/);
  assert.match(week3.content, /youtube\.com\/watch\?v=jFjaqsW4vLI/);
  assert.doesNotMatch(week3.content, /youtube\.com\/watch\?v=Bzzisr7jCVU/); // Monza is week 1 GT Sprint

  const monzaNow = buildPistaPayload({ weeklyData, conditions, trackQuery: "Monza", lang: "es", now: WEEK3 });
  assert.match(monzaNow.content, /no está en el calendario/);
  assert.doesNotMatch(monzaNow.content, /youtube\.com/);

  const ricard = buildPistaPayload({ weeklyData, conditions, trackQuery: "Paul Ricard", lang: "en", now: WEEK3 });
  assert.match(ricard.content, /Video:/);
  assert.match(ricard.content, /jFjaqsW4vLI/);

  const week1 = buildPistaPayload({ weeklyData, conditions, trackQuery: "Monza", lang: "es", now: WEEK1 });
  assert.match(week1.content, /Monza/);
  assert.match(week1.content, /Bzzisr7jCVU/);

  assert.equal(pickCurrentWeekTrackVideo("Monza", ["paulricard", "motegi"]), null);
  assert.ok(pickCurrentWeekTrackVideo("Circuit Paul Ricard", ["paulricard"]));
});

test("/ayuda lists registered commands in one language", () => {
  const es = buildAyudaPayload({ lang: "es" });
  const en = buildAyudaPayload({ lang: "en" });
  assert.match(es.content, /\/pista/);
  assert.match(es.content, /\/recordatorio/);
  assert.match(es.content, /\/proxima-carrera/);
  assert.doesNotMatch(es.content, /\/track`/);
  assert.match(en.content, /\/track/);
  assert.match(en.content, /\/reminder/);
  assert.match(en.content, /\/next-race/);
  assert.doesNotMatch(en.content, /\/pista/);
  assert.match(es.content, /muntru\.me\/join/);
  assert.ok(REGISTERED_HELP.length >= 15);
  const out = handleTeamCommandInteraction(interaction("ayuda", [], { locale: "en-GB" }), { weeklyData, conditions });
  assert.equal(out.response.data.flags & 64, 64);
});

test("/perfil shows language and one-word roles, plus how to change them", () => {
  const roles = [LANGUAGE_ROLES.es.id, SELF_ROLES.find((r) => r.key === "iracing").id, SELF_ROLES.find((r) => r.key === "setups").id];
  const summary = memberRoleSummary(roles);
  assert.deepEqual(summary.langs, ["Español"]);
  assert.deepEqual(summary.interests, ["iRacing", "Ingenieria"]);
  const payload = buildPerfilPayload({ interaction: interaction("perfil", [], { roles }), lang: "es" });
  assert.match(payload.content, /Español/);
  assert.match(payload.content, /iRacing/);
  assert.match(payload.content, /Ingenieria/);
  assert.match(payload.content, /\/roles/);
  assert.doesNotMatch(payload.content, /Endurance Team|Ingeniería/);
  const view = handleTeamCommandInteraction(interaction("perfil"), { weeklyData, conditions });
  assert.equal(view.response.data.flags, 64);
  assert.equal(handleTeamCommandInteraction(interaction("perfil", [{ type: 1, name: "set", options: [] }]), { weeklyData, conditions }), null);
  assert.equal(isPersistedAssistantCommand(interaction("recordatorio")), true);
  assert.equal(isPersistedAssistantCommand(interaction("perfil")), false);
  assert.equal(isPersistedAssistantCommand(interaction("perfil", [{ type: 1, name: "set", options: [] }])), true);
});

test("weekly laps recap: bilingual, anonymous, current-week tracks, once per week", async () => {
  const laps = [
    { category: "GT3", brand: "Porsche", lapMs: 104321, lapFormatted: "1:44.321", track: "Circuit Paul Ricard" },
    { category: "GT3", brand: "BMW", lapMs: 105000, lapFormatted: "1:45.000", track: "Circuit Paul Ricard" },
    { category: "GT3", brand: "Porsche", lapMs: 103000, lapFormatted: "1:43.000", track: "Circuit Paul Ricard" },
    { category: "GT3", brand: "Ferrari", lapMs: 99000, lapFormatted: "1:39.000", track: "Autodromo Nazionale Monza" },
  ];
  const rows = summarizeWeekLaps(laps, ["Mobility Resort Motegi", "Circuit Paul Ricard"]);
  assert.equal(rows.length, 2);
  assert.equal(rows.find((r) => r.brand === "Porsche").lapFormatted, "1:43.000");
  assert.equal(rows.some((r) => r.brand === "Ferrari"), false);

  const built = buildWeeklyLapsRecapPayload({ weeklyData, parsedLaps: laps, weekNum: 3, now: WEEK3 });
  assert.match(built.payload.content, /Vueltas del equipo/);
  assert.match(built.payload.content, /Team laps/);
  assert.match(built.payload.content, /Porsche/);
  assert.doesNotMatch(built.payload.content, /Alberto|Carlos|driver/i);
  assert.match(built.payload.content, /muntru\.me\/bop\//);

  const storeMap = new Map();
  const store = { get: async (k) => storeMap.get(k) || null, put: async (k, v) => { storeMap.set(k, v); } };
  const posts = [];
  const api = async (method, route, body) => { posts.push({ method, route, body }); return { ok: true, status: 200, data: { id: "msg-1" } }; };
  const first = await maybeSendWeeklyLapsRecap({ env: { WEEKLY_BRIEFING_CHANNEL_ID: "1374758830977712148" }, api, store, weeklyData, parsedLaps: laps, now: WEEK3, weekNum: 3 });
  assert.equal(first.ok, true);
  assert.equal(first.skipped, false);
  assert.equal(posts.length, 1);
  const second = await maybeSendWeeklyLapsRecap({ env: { WEEKLY_BRIEFING_CHANNEL_ID: "1374758830977712148" }, api, store, weeklyData, parsedLaps: laps, now: WEEK3, weekNum: 3 });
  assert.equal(second.skipped, true);
  assert.equal(posts.length, 1);
});
