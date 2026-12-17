import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeLocale, resolveLang, tr, TEXTS } from "../../scripts/assistant/core.mjs";
import { createAssistant, createMemoryStore } from "../../scripts/discord-assistant.mjs";
import { resolveInteractionLang, ui, pickLang } from "../../workers/muntru-bot/lang.mjs";
import { extractWeeklyBriefingData, buildWeeklyBriefingPayload } from "../../workers/muntru-bot/weekly-briefing.mjs";
import { extractEventConditions, buildConditionsPayload } from "../../workers/muntru-bot/event-conditions.mjs";
import { buildSetupsSnapshot, buildSetupsUpdatePayload } from "../../workers/muntru-bot/setup-updates.mjs";
import { buildAnnouncementPayload, buildLangGuidePayload, handleAutosortInteraction } from "../../workers/muntru-bot/commands.mjs";
import { enforceEphemeralInGeneral, guardDiscordWrite } from "../../workers/muntru-bot/channel-roles.mjs";
import { canReactInChannel, DEFAULT_REACT_COOLDOWN_MS } from "../../workers/muntru-bot/teammate.mjs";
import { isGeneralChannel } from "../../workers/muntru-bot/channel-policy.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const readJson = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, "public", "data", p), "utf8"));
const scheduleJson = readJson("season_schedule_2027_s1.json");
const auditJson = readJson("garage61-team-audit.json");
const improveLogJson = readJson("setups-self-improve-log.json");
const FILLER = /¡Hola|\bHola\b|\bHi\b,|\bHey\b|Box,? box|espero que|hope this helps|no dudes|don't hesitate|que tengas|have a great|aquí tienes|here you go|Fernando Alonso|HYMO/i;
const txt = (p) => JSON.stringify(p);
const GENERAL = "1188239583478022167";

test("tone-i18n: locale normalization and resolver priority (explicit > profile > locale > guild_locale > es)", () => {
  assert.equal(normalizeLocale("en-US"), "en");
  assert.equal(normalizeLocale("en-GB"), "en");
  assert.equal(normalizeLocale("ca"), "ca");
  assert.equal(normalizeLocale("ca-ES"), "ca");
  assert.equal(normalizeLocale("es-ES"), "es");
  assert.equal(normalizeLocale("es-419"), "es");
  assert.equal(normalizeLocale("fr"), null);
  assert.equal(resolveInteractionLang({ locale: "en-US" }), "en");
  assert.equal(resolveInteractionLang({ locale: "en-GB" }), "en");
  assert.equal(resolveInteractionLang({ locale: "ca" }), "ca");
  assert.equal(resolveInteractionLang({ locale: "es-ES" }), "es");
  assert.equal(resolveInteractionLang({ locale: "en-US" }, { prefs: { lang: "ca" } }), "ca");
  assert.equal(resolveInteractionLang({ locale: "en-US", muntruPrefs: { lang: "es" } }), "es");
  const explicit = { locale: "es-ES", data: { name: "semana", options: [{ name: "idioma", value: "en" }] } };
  assert.equal(resolveInteractionLang(explicit, { prefs: { lang: "ca" } }), "en");
  const sub = { locale: "es-ES", data: { name: "perfil", options: [{ type: 1, name: "ver", options: [{ name: "language", value: "ca" }] }] } };
  assert.equal(resolveInteractionLang(sub), "ca");
  assert.equal(resolveInteractionLang({ guild_locale: "en-US" }), "en");
  assert.equal(resolveInteractionLang({ locale: "de", guild_locale: "ja" }), "es");
  assert.equal(resolveInteractionLang({}), "es");
  assert.equal(resolveInteractionLang(null), "es");
  // assistant resolver: same order
  assert.equal(resolveLang({ locale: "en-GB" }, {}, {}), "en");
  assert.equal(resolveLang({ locale: "en-GB" }, { lang: "ca" }, {}), "ca");
  assert.equal(resolveLang({ locale: "pt-BR" }, {}, {}), "es");
});

test("tone-i18n: sober es/en/ca texts without greetings or filler", () => {
  for (const lang of ["es", "en", "ca"]) {
    assert.ok(TEXTS[lang], "TEXTS." + lang);
    assert.equal(TEXTS[lang].hello || "", "");
    assert.equal(TEXTS[lang].signoff || "", "");
    for (const [k, v] of Object.entries(TEXTS[lang])) if (typeof v === "string") assert.doesNotMatch(v, FILLER, lang + "." + k);
    assert.ok(ui("staffOnly", lang).length < 60);
    assert.ok(!ui("staffOnly", lang).includes(" · "), "one language per reply");
    assert.ok(ui("cooldown", lang).length > 0);
  }
  assert.equal(tr("ca", "profileSaved"), "Perfil actualitzat.");
  assert.equal(pickLang("ca", { es: "a", en: "b", ca: "c" }), "c");
  assert.equal(pickLang("xx", { es: "a", en: "b" }), "a");
});

test("tone-i18n: weekly briefing, conditions and setups views in es/en/ca", () => {
  const data = extractWeeklyBriefingData(scheduleJson, auditJson);
  const ds = extractEventConditions(scheduleJson);
  const snap = buildSetupsSnapshot({ auditJson, improveLogJson, scheduleJson });
  const out = {};
  for (const lang of ["es", "en", "ca"]) {
    out[lang] = [
      txt(buildWeeklyBriefingPayload({ data, weekNum: 1, lang })),
      txt(buildConditionsPayload({ dataset: ds, weekNum: 1, lang })),
      txt(buildSetupsUpdatePayload({ snapshot: snap, isCommand: true, lang })),
    ];
    for (const s of out[lang]) assert.doesNotMatch(s, FILLER);
  }
  for (let i = 0; i < 3; i++) {
    assert.notEqual(out.ca[i], out.es[i], "ca differs from es (view " + i + ")");
    assert.notEqual(out.en[i], out.es[i], "en differs from es (view " + i + ")");
  }
});

test("tone-i18n: assistant /ayuda and /perfil follow the user's language; profile preference wins", async () => {
  const store = createMemoryStore();
  const a = createAssistant({ env: { PUBLIC_SITE_ORIGIN: "https://muntru.me" }, store, now: () => Date.parse("2027-01-06T10:00:00Z"), fetchImpl: async () => ({ ok: false, status: 404 }) });
  const member = { user: { id: "123456789012345678", global_name: "Alberto" }, roles: [], permissions: "0" };
  const run = async (i) => { const o = await a.handle(i); if (o.response.type === 5) { const c = []; await o.after(async (m, r, b) => { c.push(b); return { ok: true, status: 200 }; }); return c.at(-1); } return o.response.data; };
  const cmd = (name, options = [], locale = "es-ES") => ({ type: 2, token: "t", locale, member, data: { name, options } });
  const es = txt(await run(cmd("ayuda")));
  const en = txt(await run(cmd("ayuda", [], "en-GB")));
  assert.match(es, /Comandos/);
  assert.match(en, /Commands/);
  for (const s of [es, en]) { assert.doesNotMatch(s, FILLER); assert.doesNotMatch(s, /Alberto/); }
  await run(cmd("perfil", [{ type: 1, name: "set", options: [{ name: "idioma", value: "ca" }] }], "en-US"));
  assert.equal(store.getUser("123456789012345678").lang, "ca");
  assert.equal(a.userPrefs("123456789012345678").lang, "ca");
  const ca = txt(await run(cmd("ayuda", [], "en-US")));
  assert.match(ca, /Comandes|Ordres|Idioma: català/);
  assert.doesNotMatch(ca, FILLER);
});

test("tone-i18n: shared announcement is short, single-language, with es/en/ca guide buttons", () => {
  const es = buildAnnouncementPayload();
  const en = buildAnnouncementPayload({ lang: "en" });
  assert.ok(es.content.split("\n").length <= 4 && es.content.length < 400);
  assert.doesNotMatch(es.content, /is live|Full guide| · Staff only/);
  assert.match(en.content, /is live/);
  assert.doesNotMatch(en.content, /está activo/);
  assert.deepEqual(es.components[0].components.map((b) => b.custom_id), ["ann_lang:es", "ann_lang:en", "ann_lang:ca"]);
  for (const lang of ["es", "en", "ca"]) {
    const g = buildLangGuidePayload(lang);
    assert.equal(g.flags, 68);
    assert.doesNotMatch(g.content, FILLER);
    const click = handleAutosortInteraction({ type: 3, data: { custom_id: "ann_lang:" + lang } }, { env: {} });
    assert.equal(click.response.data.content, g.content);
  }
  assert.match(buildLangGuidePayload("ca").content, /guia ràpida/);
  // staff-only refusal in a single language, following the interaction locale
  const deniedEn = handleAutosortInteraction({ type: 2, locale: "en-US", member: { permissions: "0" }, data: { name: "anunciar", options: [] } }, { env: {} });
  const deniedCa = handleAutosortInteraction({ type: 2, locale: "es-ES", member: { permissions: "0" }, data: { name: "anunciar", options: [{ name: "idioma", value: "ca" }] } }, { env: {} });
  for (const d of [deniedEn, deniedCa]) { assert.equal(d.response.data.flags & 64, 64); assert.ok(!d.response.data.content.includes(" · ")); }
  assert.notEqual(deniedEn.response.data.content, deniedCa.response.data.content);
});

test("tone-i18n: non-invasive guards — #general blocked, cooldowns respected", () => {
  assert.equal(isGeneralChannel(GENERAL), true);
  assert.equal(guardDiscordWrite("POST", "/channels/" + GENERAL + "/messages", { content: "x" }), "general_channel_write_blocked");
  assert.equal(guardDiscordWrite("POST", "/channels/1351882142078079017/messages", { content: "x" }), null);
  const eph = enforceEphemeralInGeneral({ channel_id: GENERAL }, { type: 4, data: { content: "x" } });
  assert.equal(eph.data.flags & 64, 64);
  const now = Date.parse("2027-01-06T10:00:00Z");
  assert.equal(canReactInChannel({ channelId: GENERAL, nowMs: now }), false);
  assert.equal(canReactInChannel({ channelId: "1351882142078079017", nowMs: now, lastReactMs: now - 1000 }), false);
  assert.equal(canReactInChannel({ channelId: "1351882142078079017", nowMs: now, lastReactMs: now - DEFAULT_REACT_COOLDOWN_MS - 1 }), true);
});

test("tone-i18n: 0 D1 reads in the language/tone modules", () => {
  const files = [
    "scripts/assistant/core.mjs", "workers/muntru-bot/lang.mjs", "workers/muntru-bot/commands.mjs", "workers/muntru-bot/self-roles.mjs",
    "workers/muntru-bot/weekly-briefing.mjs", "workers/muntru-bot/event-conditions.mjs", "workers/muntru-bot/setup-updates.mjs",
    "workers/muntru-bot/radar.mjs", "workers/muntru-bot/bop-laps.mjs",
  ];
  for (const f of files) {
    const src = fs.readFileSync(path.join(ROOT, f), "utf8");
    assert.doesNotMatch(src, /muntrume_vault|\.prepare\(|env\.DB\b|\bD1Database\b/, f);
  }
  const lang = fs.readFileSync(path.join(ROOT, "workers/muntru-bot/lang.mjs"), "utf8");
  assert.doesNotMatch(lang, /\.storage\.put|setInterval|setAlarm/);
});
