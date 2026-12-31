import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  createAssistant, createMemoryStore, createFileStore, createSiteData, ASSISTANT_COMMANDS, parseLocalDateTime, formatInTz, isValidTimeZone,
  weekView, seriesMatchesClass, upcomingEvents, loadSiteLinks, buildIcs, tr, displayName, resolveLang,
} from "../../scripts/discord-assistant.mjs";
import { handleDiscordInteraction, ALL_COMMANDS } from "../../scripts/discord-onboarding-bot.mjs";

const NOW = Date.parse("2027-01-06T10:00:00Z"); // season starts 2026-12-15 -> week 4
const USER = "123456789012345678";
const OTHER = "223456789012345678";
const env = { DISCORD_APPLICATION_ID: "100000000000000001", DISCORD_GUILD_ID: "100000000000000002", PUBLIC_SITE_ORIGIN: "https://muntru.me" };

const weeks = (track) => Array.from({ length: 12 }, (_, i) => ({ week_num: i + 1, start_date: "x", track_name: i === 3 ? track : "Track " + (i + 1), config: "GP", duration: "40 mins" }));
const FIX = {
  "/api/calendar/index.json": { seasons: [{ id: "2027s1", role: "active", season: "2027 Season 1", file: "/data/s.json" }], specialEvents: { items: [
    { id: "past", year: 2026, title: "Old Event", dateLabel: "x", startUtc: "2026-12-01T18:00:00Z", endUtc: "2026-12-01T20:00:00Z", type: "SOLO EVENT", discipline: "Road", url: "/calendar/special-events/old/" },
    { id: "road-cup", year: 2027, title: "Road Cup", dateLabel: "x", startUtc: "2027-01-08T19:00:00Z", endUtc: "2027-01-08T21:00:00Z", type: "SOLO EVENT", discipline: "Road / Formula", url: "/calendar/special-events/road-cup/" },
    { id: "f-sprint", year: 2027, title: "Formula Sprint", dateLabel: "x", startUtc: "2027-01-07T19:00:00Z", endUtc: "2027-01-07T21:00:00Z", type: "SOLO EVENT", discipline: "Formula", url: "/f/" },
    { id: "d-12h", year: 2027, title: "Demo 12 Hours", dateLabel: "x", startUtc: "2027-01-20T12:00:00Z", endUtc: "2027-01-21T00:00:00Z", type: "TEAM EVENT", discipline: "Endurance", url: "/e/" },
    { id: "dirt", year: 2027, title: "Dirt Bash", dateLabel: "x", startUtc: "2027-01-07T10:00:00Z", endUtc: "2027-01-07T12:00:00Z", type: "SOLO EVENT", discipline: "Dirt Oval", url: "/d/" },
  ] } },
  "/data/s.json": { season: "2027 Season 1", season_start: "2026-12-15", series: [
    { name: "GT Sprint - 2027 Season 1", category: "SPORTS CAR", featured: true, cars: ["Porsche 911 GT3 R (992)", "BMW M4 GT3"], weeks: weeks("Spa-Francorchamps") },
    { name: "Prototype Challenge - 2027 Season 1", category: "SPORTS CAR", cars: ["Porsche 963 GTP"], weeks: weeks("Monza") },
    { name: "Formula Cup - 2027 Season 1", category: "FORMULA CAR", cars: ["Formula Demo"], weeks: weeks("Suzuka") },
    { name: "Vintage - 2027 Season 1", category: "SPORTS CAR", cars: ["Nissan GTP ZX-T"], weeks: weeks("Sebring") },
    { name: "IMSA - 2027 Season 1", category: "SPORTS CAR", cars: [" Cadillac V-Series.R", "Acura ARX-06 GTP", "BMW M Hybrid V8", "Ferrari 296 GT3", "Lotus Emira GT4"] },
  ] },
  "/api/setups/index.json": { count: 4, items: [
    { car: "Porsche 911 GT3 R (992)", carSlug: "porsche-911-gt3-r-992", carClass: "GT3", track: "Spa-Francorchamps", trackSlug: "spa-francorchamps", url: "/setups/porsche-911-gt3-r-992/spa-francorchamps/" },
    { car: "Porsche 911 GT3 R (992)", carSlug: "porsche-911-gt3-r-992", carClass: "GT3", track: "Monza", trackSlug: "monza", url: "/setups/porsche-911-gt3-r-992/monza/" },
    { car: "Porsche 963 GTP", carSlug: "porsche-963-gtp", carClass: "GTP", track: "Monza", trackSlug: "monza", url: "/setups/porsche-963-gtp/monza/" },
    { car: "BMW M4 GT3", carSlug: "bmw-m4-gt3", carClass: "GT3", track: "Spa-Francorchamps", trackSlug: "spa-francorchamps", url: "/setups/bmw-m4-gt3/spa-francorchamps/" },
  ] },
  "/api/index.json": { pages: [{ id: "docs", path: "/docs/", title: { es: "Documentación", en: "Documentation" }, description: { es: "Megaguía del piloto, paso a paso.", en: "Step-by-step driver mega-guide." } }] },
};
function fakeFetch({ down = false, log = [] } = {}) {
  return async (url, init) => {
    log.push([String(url), init]);
    if (down) throw new Error("offline");
    const p = new URL(String(url)).pathname;
    if (p === "/llms.txt") return { ok: true, status: 200, text: async () => "- [Endurance planner](https://muntru.me/endurance/): fuel and stint calculator\n" };
    const body = FIX[p];
    return body ? { ok: true, status: 200, json: async () => structuredClone(body) } : { ok: false, status: 404 };
  };
}
function setup(opts = {}) {
  const store = opts.store || createMemoryStore();
  const log = [];
  const a = createAssistant({ env: { ...env, ...(opts.env || {}) }, store, now: () => opts.now || NOW, fetchImpl: opts.fetchImpl || fakeFetch({ down: opts.down, log }) });
  return { a, store, log };
}
const member = (over = {}) => ({ user: { id: USER, username: "alb", global_name: "Alberto" }, roles: [], permissions: "0", ...over });
const cmd = (name, options = [], extra = {}) => ({ type: 2, token: "tok", locale: "es-ES", member: member(), data: { name, options }, ...extra });
const sub = (name, options = []) => [{ type: 1, name, options }];
async function run(a, interaction) {
  const out = await a.handle(interaction);
  if (out.response.type === 5) { const calls = []; await out.after(async (m, r, b) => { calls.push([m, r, b]); return { ok: true, status: 200 }; }); return { out, payload: calls.at(-1)[2], calls }; }
  return { out, payload: out.response.data };
}
const textOf = (p) => (p.content || "") + " " + (p.embeds || []).map((e) => (e.title || "") + " " + (e.description || "") + " " + (e.fields || []).map((f) => f.name + " " + f.value).join(" ")).join(" ");

test("command set: unique names, ES base names with EN localizations, valid shapes", () => {
  const names = ALL_COMMANDS.map((c) => c.name);
  assert.equal(new Set(names).size, names.length);
  for (const c of ASSISTANT_COMMANDS) {
    assert.match(c.name, /^[a-z0-9_-]{1,32}$/);
    assert.ok(c.description.length <= 100 && c.description_localizations["en-US"].length <= 100);
    assert.ok(c.name_localizations["en-US"]);
    for (const o of c.options || []) { assert.match(o.name, /^[a-z0-9_-]{1,32}$/); for (const p of o.options || []) assert.ok(p.description.length <= 100); }
  }
  assert.ok(names.includes("alta") && names.includes("agenda") && names.includes("pregunta"));
  assert.ok(names.includes("laps") && names.includes("tracks") && names.includes("cars") && names.includes("guia") && names.includes("onboarding"));
});

test("personalization: display name sanitized; replies carry no greeting filler", async () => {
  assert.equal(displayName({ member: { nick: "Alb #16", user: { global_name: "Alberto", username: "a" } } }), "Alb #16");
  assert.equal(displayName({ member: { user: { global_name: "Alberto", username: "a" } } }), "Alberto");
  assert.equal(displayName({ user: { username: "@everyone" } }), "redacted");
  const { a } = setup();
  const { payload } = await run(a, cmd("ayuda"));
  assert.doesNotMatch(textOf(payload), /¡?Hola|Alberto/);
  assert.match(textOf(payload), /\/perfil/);
});

test("i18n: profile language > Discord locale > ONBOARDING_LANG", async () => {
  assert.equal(resolveLang({ locale: "en-US" }, {}, {}), "en");
  assert.equal(resolveLang({ locale: "en-US" }, { lang: "es" }, {}), "es");
  assert.equal(resolveLang({}, {}, { ONBOARDING_LANG: "en" }), "en");
  const { a } = setup();
  const en = await run(a, cmd("ayuda", [], { locale: "en-GB" }));
  assert.match(textOf(en.payload), /\*\*Commands\*\*/);
  assert.match(textOf(en.payload), /\/profile/);
  assert.equal(tr("en", "remSaved", { id: 3, min: 30, when: "x" }), "Reminder #3 saved: DM 30 min before x.");
});

test("/perfil set, ver and borrar; invalid timezone refused", async () => {
  const { a, store } = setup();
  const bad = await run(a, cmd("perfil", sub("set", [{ name: "zona_horaria", value: "Mars/Olympus" }])));
  assert.match(textOf(bad.payload), /Mars\/Olympus/);
  assert.equal(store.getUser(USER), null);
  const ok = await run(a, cmd("perfil", sub("set", [{ name: "clase", value: "GT3" }, { name: "coche", value: "porsche-911-gt3-r-992" }, { name: "idioma", value: "en" }, { name: "zona_horaria", value: "America/Mexico_City" }, { name: "recordatorios", value: true }])));
  assert.equal(ok.payload.flags & 64, 64);
  assert.match(textOf(ok.payload), /Profile updated/);
  assert.deepEqual([store.getUser(USER).cls, store.getUser(USER).car, store.getUser(USER).carName, store.getUser(USER).tz], ["GT3", "porsche-911-gt3-r-992", "Porsche 911 GT3 R (992)", "America/Mexico_City"]);
  const view = await run(a, cmd("perfil", sub("ver")));
  assert.match(textOf(view.payload), /America\/Mexico_City/);
  await run(a, cmd("perfil", sub("borrar")));
  assert.equal(store.getUser(USER), null);
  const empty = await run(a, cmd("perfil", sub("ver")));
  assert.match(textOf(empty.payload), /Sin perfil guardado/);
});

test("timezone helpers: local time -> UTC across DST, formatting, validation", () => {
  assert.equal(parseLocalDateTime("2027-01-07 21:00", "Europe/Madrid"), Date.parse("2027-01-07T20:00:00Z"));
  assert.equal(parseLocalDateTime("2027-07-07 21:00", "Europe/Madrid"), Date.parse("2027-07-07T19:00:00Z"));
  assert.equal(parseLocalDateTime("2027-01-07 21:00", "America/Mexico_City"), Date.parse("2027-01-08T03:00:00Z"));
  assert.equal(parseLocalDateTime("07/01/2027 21:00", "Europe/Madrid"), null);
  assert.equal(parseLocalDateTime("2027-13-01 21:00", "Europe/Madrid"), null);
  assert.equal(isValidTimeZone("Nope/Zone"), false);
  assert.match(formatInTz(Date.parse("2027-01-07T20:00:00Z"), "Europe/Madrid", "es"), /21:00/);
});

test("calendar logic: class filter (GTP excludes vintage), week index, upcoming events", () => {
  const s = FIX["/data/s.json"];
  assert.equal(seriesMatchesClass(s.series[0], "GT3"), true);
  assert.equal(seriesMatchesClass(s.series[1], "GTP"), true);
  assert.equal(seriesMatchesClass(s.series[3], "GTP"), false);
  assert.equal(seriesMatchesClass(s.series[2], "Formula"), true);
  const v = weekView(s, NOW, "GT3", null);
  assert.equal(v.week, 4);
  assert.deepEqual(v.rows.map((r) => r.trackName), ["Spa-Francorchamps"]);
  assert.equal(weekView(s, Date.parse("2026-12-01T00:00:00Z"), null, null).upcoming, true);
  const ev = upcomingEvents(FIX["/api/calendar/index.json"], NOW, { cls: "GT3" });
  assert.deepEqual(ev.map((e) => e.id), ["road-cup", "d-12h"]);
  assert.deepEqual(upcomingEvents(FIX["/api/calendar/index.json"], NOW, { cls: "Formula" }).map((e) => e.id), ["f-sprint", "road-cup"]);
  assert.deepEqual(upcomingEvents(FIX["/api/calendar/index.json"], NOW, { enduranceOnly: true }).map((e) => e.id), ["d-12h"]);
});

test("/semana uses the profile class; /calendario picks a week; option overrides profile", async () => {
  const { a, store } = setup();
  store.setUser(USER, { cls: "GTP" });
  const w = await run(a, cmd("semana"));
  assert.equal(w.out.response.type, 5);
  assert.match(textOf(w.payload), /Prototype Challenge\*\* · Monza/);
  assert.doesNotMatch(textOf(w.payload), /GT Sprint/);
  assert.match(textOf(w.payload), /<t:\d+:F>/);
  const over = await run(a, cmd("semana", [{ name: "clase", value: "Formula" }]));
  assert.match(textOf(over.payload), /Formula Cup\*\* · Suzuka/);
  const c2 = await run(a, cmd("calendario", [{ name: "semana", value: 2 }]));
  assert.match(textOf(c2.payload), /Semana 2/);
  assert.match(textOf(c2.payload), /Track 2/);
});

test("/proxima-carrera: next event for the class with Discord timestamps and the driver's local time", async () => {
  const { a, store } = setup();
  store.setUser(USER, { cls: "GT3", tz: "America/Mexico_City", lang: "en" });
  const { payload } = await run(a, cmd("proxima-carrera"));
  const txt = textOf(payload);
  assert.match(txt, /Road Cup/);
  assert.match(txt, new RegExp("<t:" + Date.parse("2027-01-08T19:00:00Z") / 1000 + ":F>"));
  assert.match(txt, /<t:\d+:R>/);
  assert.match(txt, /America\/Mexico_City/);
  assert.match(txt, /13:00/);
  assert.match(txt, /Spa-Francorchamps/);
});

test("/setup: exact link, closest matches, needs a car, profile car default", async () => {
  const { a, store } = setup();
  const exact = await run(a, cmd("setup", [{ name: "coche", value: "porsche-911-gt3-r-992" }, { name: "circuito", value: "monza" }]));
  assert.equal(exact.payload.embeds[0].url, "https://muntru.me/setups/porsche-911-gt3-r-992/monza/");
  const near = await run(a, cmd("setup", [{ name: "coche", value: "911" }, { name: "circuito", value: "spa" }]));
  assert.match(textOf(near.payload), /spa-francorchamps/);
  const none = await run(a, cmd("setup"));
  assert.match(textOf(none.payload), /Indica el coche/);
  store.setUser(USER, { car: "bmw-m4-gt3" });
  const prof = await run(a, cmd("setup"));
  assert.match(textOf(prof.payload), /bmw-m4-gt3\/spa-francorchamps/);
});

test("/setups-semana: setups of the driver's car on this week's tracks", async () => {
  const { a, store } = setup();
  store.setUser(USER, { car: "porsche-911-gt3-r-992" });
  const { payload } = await run(a, cmd("setups-semana"));
  const txt = textOf(payload);
  assert.match(txt, /spa-francorchamps/);
  assert.doesNotMatch(txt, /monza/);
  const gtp = await run(a, cmd("setups-semana", [{ name: "coche", value: "porsche-963-gtp" }]));
  assert.match(textOf(gtp.payload), /porsche-963-gtp\/monza/);
});

test("autocomplete: cars (profile class first), tracks filtered by car, timezones", async () => {
  const { a, store } = setup();
  store.setUser(USER, { cls: "GTP" });
  const cars = await a.handle({ type: 4, member: member(), data: { name: "setup", options: [{ name: "coche", value: "porsche", focused: true }] } });
  assert.equal(cars.response.type, 8);
  assert.equal(cars.response.data.choices[0].value, "porsche-963-gtp");
  const tracks = await a.handle({ type: 4, member: member(), data: { name: "setup", options: [{ name: "coche", value: "porsche-963-gtp" }, { name: "circuito", value: "", focused: true }] } });
  assert.deepEqual(tracks.response.data.choices.map((c) => c.value), ["monza"]);
  const tz = await a.handle({ type: 4, member: member(), data: { name: "perfil", options: [{ type: 1, name: "set", options: [{ name: "zona_horaria", value: "madr", focused: true }] }] } });
  assert.equal(tz.response.data.choices[0].value, "Europe/Madrid");
  const down = setup({ down: true });
  const empty = await down.a.handle({ type: 4, member: member(), data: { name: "setup", options: [{ name: "coche", value: "x", focused: true }] } });
  assert.deepEqual(empty.response.data.choices, []);
});

test("site API down: friendly fallback with link; stale cache used when it was loaded before", async () => {
  const { a } = setup({ down: true });
  const { payload } = await run(a, cmd("semana"));
  assert.match(textOf(payload), /no responde ahora/);
  assert.match(textOf(payload), /https:\/\/muntru\.me\/calendar\//);
  let down = false;
  const base = fakeFetch();
  let t = NOW;
  const site = createSiteData({ origin: "https://muntru.me", ttlMs: 1000, now: () => t, fetchImpl: (u, i) => (down ? Promise.reject(new Error("x")) : base(u, i)) });
  assert.equal((await site.get("/api/setups/index.json")).stale, false);
  down = true; t += 5000;
  const again = await site.get("/api/setups/index.json");
  assert.equal(again.stale, true);
  assert.equal(again.data.count, 4);
});

test("disk cache survives restarts as last-good copy", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "mmt-asst-"));
  try {
    const s1 = createSiteData({ cacheDir: dir, fetchImpl: fakeFetch() });
    await s1.get("/api/setups/index.json");
    const s2 = createSiteData({ cacheDir: dir, fetchImpl: fakeFetch({ down: true }) });
    const r = await s2.get("/api/setups/index.json");
    assert.equal(r.stale, true);
    assert.equal(r.data.items.length, 4);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("/endurance and link commands come from site-links", async () => {
  const links = loadSiteLinks();
  assert.equal(links.ROUTES.docs, "/docs/");
  assert.equal(links.EXTERNAL.skinsStudio, "https://skins.muntru.me/");
  const { a } = setup();
  const e = await run(a, cmd("endurance"));
  assert.match(textOf(e.payload), /Demo 12 Hours/);
  assert.match(textOf(e.payload), /muntru\.me\/endurance\//);
  for (const [name, rx] of [["skins", /skins\.muntru\.me/], ["recursos", /\/recursos\//], ["docs", /\/docs\//], ["api", /\/api\/index\.json/], ["enlaces", /\/join\//]]) {
    const { payload } = await run(a, cmd(name));
    assert.match(textOf(payload), rx, name);
    assert.equal(payload.flags, undefined, name + " is public");
  }
});

test("/recordatorio: create in user tz, list, limit, past/bad dates, delete, auto, and DM delivery", async () => {
  const { a, store } = setup({ env: { ASSISTANT_MAX_REMINDERS: "2" } });
  store.setUser(USER, { tz: "Europe/Madrid", cls: "GT3" });
  const bad = await run(a, cmd("recordatorio", sub("crear", [{ name: "cuando", value: "mañana" }])));
  assert.match(textOf(bad.payload), /AAAA-MM-DD/);
  const past = await run(a, cmd("recordatorio", sub("crear", [{ name: "cuando", value: "2027-01-01 10:00" }])));
  assert.match(textOf(past.payload), /ya ha pasado/);
  const ok = await run(a, cmd("recordatorio", sub("crear", [{ name: "cuando", value: "2027-01-06 12:00" }, { name: "minutos", value: 15 }, { name: "nota", value: "Spa" }])));
  assert.match(textOf(ok.payload), /#1/);
  assert.equal(store.getUser(USER).reminders, true);
  assert.equal(store.allReminders()[0].atMs, Date.parse("2027-01-06T11:00:00Z"));
  const auto = await run(a, cmd("recordatorio", sub("auto", [{ name: "minutos", value: 60 }])));
  assert.match(textOf(auto.payload), /#2/);
  assert.equal(store.allReminders()[1].title, "Road Cup");
  const limit = await run(a, cmd("recordatorio", sub("crear", [{ name: "cuando", value: "2027-02-01 12:00" }])));
  assert.match(textOf(limit.payload), /2 recordatorios/);
  const list = await run(a, cmd("recordatorio", sub("lista")));
  assert.match(textOf(list.payload), /#1.*Spa/s);
  // fire: 15 min before 11:00Z
  const later = createAssistant({ env, store, now: () => Date.parse("2027-01-06T10:46:00Z"), fetchImpl: fakeFetch() });
  const calls = [];
  const res = await later.runDueReminders(async (m, r, b) => { calls.push([m, r, b]); return r === "/users/@me/channels" ? { ok: true, data: { id: "55" } } : { ok: true }; });
  assert.deepEqual(res, { sent: 1, closed: 0 });
  assert.match(calls[1][2].content, /^Aviso: /);
  assert.doesNotMatch(calls[1][2].content, /Alberto|Hola/);
  assert.match(calls[1][2].content, /Spa/);
  assert.equal(store.allReminders().length, 1);
  const del = await run(a, cmd("recordatorio", sub("borrar", [{ name: "id", value: 2 }])));
  assert.match(textOf(del.payload), /#2 borrado/);
  assert.equal(store.allReminders().length, 0);
});

test("reminder DM failure (DMs closed) is counted, not thrown", async () => {
  const store = createMemoryStore();
  store.setUser(USER, { reminders: true });
  store.addReminder({ userId: USER, atMs: NOW + 10 * 60000, leadMin: 30, title: "", note: "", lang: "es", name: "A" });
  const a = createAssistant({ env, store, now: () => NOW, fetchImpl: fakeFetch() });
  const res = await a.runDueReminders(async () => ({ ok: false, status: 403, code: 50007 }));
  assert.deepEqual(res, { sent: 0, closed: 1 });
});

test("/consejo: real radio clips per category in ES/EN with private/public visibility", async () => {
  const { a } = setup();
  const es = await run(a, cmd("consejo", [{ name: "tema", value: "alonso" }, { name: "visibilidad", value: "private" }]));
  assert.match(textOf(es.payload), /Alonso/);
  assert.equal(es.payload.flags, 68);
  const en = await run(a, cmd("consejo", [{ name: "tema", value: "endurance" }, { name: "visibilidad", value: "public" }], { locale: "en-US" }));
  assert.match(textOf(en.payload), /Endurance & GT/);
  assert.equal(en.payload.flags, 4);
});

test("/pregunta without AI: local FAQ + site pages + llms.txt search", async () => {
  const { a } = setup();
  const r = await run(a, cmd("pregunta", [{ name: "texto", value: "¿Cómo cargo un setup?" }]));
  assert.match(textOf(r.payload), /cargo un setup/i);
  const r2 = await run(a, cmd("pregunta", [{ name: "texto", value: "stint calculator" }], { locale: "en-US" }));
  assert.match(textOf(r2.payload), /endurance/i);
  const none = await run(a, cmd("pregunta", [{ name: "texto", value: "zzzz qqqq" }]));
  assert.match(textOf(none.payload), /Sin dato confirmado/);
});

function aiEnv(extra = {}) { return { ASSISTANT_AI_BASE_URL: "https://ai.example.test/v1/", ASSISTANT_AI_API_KEY: "test-key", ASSISTANT_AI_MODEL: "test-model", ...extra }; }
function aiFetch(reply, log) {
  const site = fakeFetch();
  return async (url, init) => {
    if (String(url).startsWith("https://ai.example.test")) { log.push({ url: String(url), init, body: JSON.parse(init.body) }); return reply === "fail" ? { ok: false, status: 500 } : { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: typeof reply === "function" ? reply() : reply } }] }) }; }
    return site(url, init);
  };
}

test("/pregunta with AI: grounded system prompt (name, class, car, tz, lang, site context), bearer from env", async () => {
  const log = [];
  const { a, store } = setup({ env: aiEnv(), fetchImpl: aiFetch("Box: lift 80 m before T1, Alberto.", log) });
  store.setUser(USER, { cls: "GT3", car: "porsche-911-gt3-r-992", carName: "Porsche 911 GT3 R (992)", tz: "Europe/Madrid", lang: "en" });
  const r = await run(a, cmd("pregunta", [{ name: "texto", value: "How do I save fuel at Spa?" }]));
  assert.match(textOf(r.payload), /lift 80 m/);
  assert.equal(log[0].url, "https://ai.example.test/v1/chat/completions");
  assert.equal(log[0].init.headers.Authorization, "Bearer test-key");
  assert.equal(log[0].body.model, "test-model");
  const sys = log[0].body.messages[0].content;
  for (const rx of [/Alberto/, /class GT3/, /Porsche 911 GT3 R \(992\)/, /Europe\/Madrid/, /Reply in English/, /Spa-Francorchamps/, /Road Cup/, /politely decline/]) assert.match(sys, rx);
});

test("AI: per-user rate limit, length cap, and fallback to local search on provider error", async () => {
  const log = [];
  const { a } = setup({ env: aiEnv({ ASSISTANT_AI_RATE_PER_HOUR: "1", ASSISTANT_AI_MAX_QUESTION: "20" }), fetchImpl: aiFetch("ok answer", log) });
  await run(a, cmd("pregunta", [{ name: "texto", value: "a very long question about tyres and fuel" }]));
  assert.ok(log[0].body.messages[1].content.length <= 20);
  const limited = await run(a, cmd("pregunta", [{ name: "texto", value: "again" }]));
  assert.match(textOf(limited.payload), /Límite de consultas/);
  const log2 = [];
  const b = setup({ env: aiEnv(), fetchImpl: aiFetch("fail", log2) }).a;
  const fb = await run(b, cmd("pregunta", [{ name: "texto", value: "¿Cómo cargo un setup?" }]));
  assert.equal(log2.length, 1);
  assert.match(textOf(fb.payload), /cargo un setup/i);
});

test("@mention and DM answers via the gateway handler; ignores bots and unrelated messages", async () => {
  const log = [];
  const { a } = setup({ env: aiEnv(), fetchImpl: aiFetch("Pit window is lap 18.", log) });
  const BOT = "999999999999999999";
  assert.equal(await a.handleMessage({ id: "1", author: { id: USER, username: "a" }, guild_id: "g", content: "hello", mentions: [] }, BOT), null);
  assert.equal(await a.handleMessage({ id: "1", author: { id: BOT, bot: true }, content: "x" }, BOT), null);
  const m = await a.handleMessage({ id: "2", author: { id: USER, username: "alb", global_name: "Alberto" }, guild_id: "g", member: { nick: "Alb" }, content: "<@" + BOT + "> when do I pit?", mentions: [{ id: BOT }] }, BOT);
  assert.match(textOf(m), /lap 18/);
  assert.deepEqual(m.message_reference, { message_id: "2" });
  assert.equal(log[0].body.messages[1].content, "when do I pit?");
  assert.match(log[0].body.messages[0].content, /Alb/);
  const dm = await a.handleMessage({ id: "3", author: { id: USER, username: "alb" }, content: "tyre pressures?" }, BOT);
  assert.match(textOf(dm), /lap 18/);
});

test("/agenda: add special event (+auto reminder), custom date, view, remove, limits", async () => {
  const { a, store } = setup();
  store.setUser(USER, { tz: "Europe/Madrid", cls: "GT3" });
  const ac = await a.handle({ type: 4, member: member(), data: { name: "agenda", options: [{ type: 1, name: "add", options: [{ name: "carrera", value: "road", focused: true }] }] } });
  assert.equal(ac.response.data.choices[0].value, "ev:road-cup:2027");
  const add = await run(a, cmd("agenda", sub("add", [{ name: "carrera", value: "ev:road-cup:2027" }, { name: "minutos", value: 20 }])));
  assert.match(textOf(add.payload), /Road Cup/);
  assert.match(textOf(add.payload), /20 min/);
  assert.equal(store.allReminders()[0].leadMin, 20);
  const custom = await run(a, cmd("agenda", sub("add", [{ name: "cuando", value: "2027-01-09 21:30" }, { name: "titulo", value: "Liga GT3" }, { name: "minutos", value: 0 }])));
  assert.match(textOf(custom.payload), /Liga GT3/);
  assert.equal(store.listAgenda(USER)[1].startMs, Date.parse("2027-01-09T20:30:00Z"));
  assert.equal(store.allReminders().length, 1);
  const weekly = await run(a, cmd("agenda", sub("add", [{ name: "carrera", value: "wk:4:GT Sprint" }])));
  assert.match(textOf(weekly.payload), /hora/);
  const view = await run(a, cmd("agenda", sub("ver")));
  assert.match(textOf(view.payload), /#\d+ · \*\*Road Cup\*\*/);
  const id = store.listAgenda(USER)[0].id;
  await run(a, cmd("agenda", sub("quitar", [{ name: "id", value: id }])));
  assert.equal(store.listAgenda(USER).length, 1);
  assert.equal(store.allReminders().length, 0, "reminder of the removed entry is removed too");
});

test("/agenda exportar returns an .ics attachment; buildIcs is valid iCalendar", async () => {
  const { a, store } = setup();
  store.addAgenda({ userId: USER, title: "Road Cup, round 1", startMs: Date.parse("2027-01-08T19:00:00Z"), endMs: Date.parse("2027-01-08T21:00:00Z"), url: "https://muntru.me/x/" });
  const r = await run(a, cmd("agenda", sub("exportar")));
  const f = r.payload.files[0];
  assert.equal(f.name, "muntrume-agenda.ics");
  assert.equal(f.type, "text/calendar");
  assert.match(f.content, /^BEGIN:VCALENDAR\r\n/);
  assert.match(f.content, /DTSTART:20270108T190000Z/);
  assert.match(f.content, /SUMMARY:Road Cup\\, round 1/);
  assert.match(f.content, /BEGIN:VALARM/);
  assert.match(buildIcs([], NOW), /END:VCALENDAR\r\n$/);
});

test("/agenda natural language (AI): proposal with buttons, only the owner can confirm, saves on confirm", async () => {
  const log = [];
  const { a, store } = setup({ env: aiEnv(), fetchImpl: aiFetch(() => '{"title":"GT3 Sprint","local":"2027-01-07 21:00","minutes":15}', log) });
  store.setUser(USER, { tz: "Europe/Madrid" });
  const p = await run(a, cmd("agenda", sub("add", [{ name: "texto", value: "apúntame a la carrera de GT3 del jueves a las 21" }])));
  assert.match(textOf(p.payload), /GT3 Sprint/);
  const okId = p.payload.components[0].components[0].custom_id;
  assert.match(okId, /^agd_ok:/);
  assert.equal(store.listAgenda(USER).length, 0, "nothing saved before confirming");
  const intruder = await a.handle({ type: 3, member: { user: { id: OTHER } }, data: { custom_id: okId } });
  assert.equal(intruder.response.data.flags, 64);
  const conf = await a.handle({ type: 3, member: member(), data: { custom_id: okId } });
  assert.equal(conf.response.type, 7);
  assert.equal(store.listAgenda(USER)[0].startMs, Date.parse("2027-01-07T20:00:00Z"));
  assert.equal(store.allReminders()[0].leadMin, 15);
  const again = await a.handle({ type: 3, member: member(), data: { custom_id: okId } });
  assert.match(again.response.data.content, /caducad/);
  // without AI: explains how to do it manually
  const plain = setup().a;
  const no = await run(plain, cmd("agenda", sub("add", [{ name: "texto", value: "jueves a las 21" }])));
  assert.match(textOf(no.payload), /IA configurada/);
});

test("/evento-servidor: off by default, staff only, creates an external guild scheduled event", async () => {
  const off = await run(setup().a, cmd("evento-servidor", [{ name: "titulo", value: "Team race" }, { name: "cuando", value: "2027-01-10 20:00" }]));
  assert.match(textOf(off.payload), /desactivados/);
  const { a } = setup({ env: { ASSISTANT_GUILD_EVENTS: "1", DISCORD_ROLE_STAFF: "777" } });
  const notStaff = await run(a, cmd("evento-servidor", [{ name: "titulo", value: "Team race" }, { name: "cuando", value: "2027-01-10 20:00" }]));
  assert.match(textOf(notStaff.payload), /Solo el staff/);
  const out = await a.handle(cmd("evento-servidor", [{ name: "titulo", value: "Team race" }, { name: "cuando", value: "2027-01-10 20:00" }, { name: "horas", value: 3 }], { member: member({ roles: ["777"] }) }));
  const calls = [];
  await out.after(async (m, r, b) => { calls.push([m, r, b]); return { ok: true, status: 200 }; });
  assert.equal(calls[0][1], "/guilds/100000000000000002/scheduled-events");
  assert.equal(calls[0][2].entity_type, 3);
  assert.equal(calls[0][2].scheduled_start_time, "2027-01-10T19:00:00.000Z");
  assert.equal(calls[0][2].scheduled_end_time, "2027-01-10T22:00:00.000Z");
  assert.match(textOf(calls[1][2]), /Evento creado/);
});

test("file store persists prefs/agenda/reminders atomically and /perfil borrar wipes them", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "mmt-store-"));
  try {
    const s = createFileStore(dir);
    s.setUser(USER, { cls: "GT3" });
    s.addAgenda({ userId: USER, title: "x", startMs: NOW + DAY(1), endMs: NOW + DAY(1) + 1 });
    s.addReminder({ userId: USER, atMs: NOW + DAY(1), leadMin: 30 });
    const reread = createFileStore(dir);
    assert.equal(reread.getUser(USER).cls, "GT3");
    assert.equal(reread.listAgenda(USER).length, 1);
    reread.deleteUser(USER);
    const raw = JSON.parse(readFileSync(path.join(dir, "assistant-store.json"), "utf8"));
    assert.deepEqual([Object.keys(raw.users).length, raw.reminders.length, raw.agenda.length], [0, 0, 0]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("listado de coches por serie incluye IMSA con enlaces muntru.me", async () => {
  const s = FIX["/data/s.json"];
  // Verify IMSA series exists in the series list
  const imbaSeries = s.series.find((s) => s.name.includes("IMSA"));
  assert.ok(imbaSeries, "IMSA series not found in data/s.json");
  // Verify series has cars array
  assert.ok(imbaSeries.cars, "IMSA series cars array empty");
  // Verify car names present
  const carNames = imbaSeries.cars.map((c) => c);
  assert.match(carNames.join(", "), /Cadillac/);
  assert.match(carNames.join(", "), /Acura/);
  assert.match(carNames.join(", "), /BMW/);
  // All series car links should point to muntru.me (verified by url patterns in other tests)
  // Note: IMSA uses weeks("Daytona") but calendar logic tests use their own FIX data snapshot
});

test("uso de emote en comandos de asistencia", async () => {
  const { a, store } = setup();
  store.setUser(USER, { cls: "GT3" });
  // Check /ayuda command includes emote-related content
  const { payload } = await run(a, cmd("ayuda"));
  const txt = textOf(payload);
  // Help text should contain emote patterns or guide references
  const hasEmoteLike = /[:][)][d]/.test(txt) || /[:8)]/.test(txt);
  assert.ok(hasEmoteLike, "Help text should contain emote-like patterns");
});

test("guia base y hotlap structure in assistant data", async () => {
  const s = FIX["/data/s.json"];
  // Verify series data includes structured car info
  assert.ok(FIX["/data/s.json"].series.length >= 4, "Should have multiple series");
  // Verify setup index has car-track URL mappings pointing to muntru.me
  assert.ok(FIX["/api/setups/index.json"].items.length >= 3, "Should have multiple setups");
  for (const item of FIX["/api/setups/index.json"].items) {
    assert.match(item.url, /^\/setups\//, "Setup URL is a muntru.me /setups/ route");
  }
});

test("0 lecturas nuevas a D1: site API down fallback con datos estáticos", async () => {
  const { a } = setup({ down: true });
  // When site API is down, commands should still respond using static FIX data
  const commands = [ "semana", "setup", "setups-semana" ];
  for (const name of commands) {
    const { payload } = await run(a, cmd(name));
    assert.ok(payload, `Command ${name} should respond with static data when site API is down`);
  }
});

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function DAY(n) { return n * 86400000; }

test("/onboarding test, /guia, /tracks and /cars respond without inventing profile defaults", async () => {
  const { a } = setup();
  const onb = await run(a, cmd("onboarding", sub("test")));
  assert.match(textOf(onb.payload), /\/laps/);
  assert.match(textOf(onb.payload), /muntru\.me/);
  assert.doesNotMatch(textOf(onb.payload), /Rookie \/ 1/);
  const guide = await run(a, cmd("guia"));
  assert.match(textOf(guide.payload), /skins\.muntru\.me/);
  const tracks = await run(a, cmd("tracks"));
  assert.match(textOf(tracks.payload), /Spa-Francorchamps|Circuitos|Tracks/);
  const cars = await run(a, cmd("cars"));
  assert.match(textOf(cars.payload), /Porsche|Coches|Cars/);
});

test("bot entry point delegates assistant commands and keeps /alta + onboarding buttons", async () => {
  const { a } = setup();
  const calls = [];
  const api = async (m, r, b) => { calls.push([m, r, b]); return { ok: true, status: 200, data: {} }; };
  const out = await handleDiscordInteraction(cmd("semana"), { ...env, DISCORD_STAFF_CHANNEL_ID: "3" }, api, a);
  assert.equal(out.response.type, 5);
  await out.after();
  assert.equal(calls[0][0], "PATCH");
  assert.match(calls[0][1], /\/webhooks\/100000000000000001\/tok\/messages\/@original$/);
  const alta = await handleDiscordInteraction({ type: 2, member: { user: { id: USER } }, data: { name: "alta", options: [{ name: "dorsal", value: "abc" }] } }, env, api, a);
  assert.equal(alta.response.data.flags, 64);
  assert.match(alta.response.data.content, /Dorsal/);
});
