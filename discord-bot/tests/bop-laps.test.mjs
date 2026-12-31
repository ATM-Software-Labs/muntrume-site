import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { extractWeeklyBriefingData } from "../../workers/muntru-bot/weekly-briefing.mjs";
import {
  GT3_BRANDS_AZ,
  NO_BOP_CATEGORIES,
  IMSA_EXCLUDED_BRANDS,
  isRealisticBopLapMs,
  parseLapTimeMs,
  formatLapTimeMs,
  parseLapsFromMessages,
  resolveBrandIcons,
  buildTrackBopTable,
  buildBopLapsPayload,
  buildHistoricalBopByTrack,
  syncBopLapsTable,
  handleBopLapsInteraction,
  handleBopLapsAutocomplete,
} from "../../workers/muntru-bot/bop-laps.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const scheduleJson = JSON.parse(fs.readFileSync(path.join(ROOT, "public", "data", "season_schedule_2027_s1.json"), "utf8"));
const weeklyData = extractWeeklyBriefingData(scheduleJson, null);

test("bop-laps: GT3 brands are strictly sorted A -> Z and lap parser handles valid/invalid times", () => {
  const names = GT3_BRANDS_AZ.map((b) => b.brand);
  const sorted = [...names].sort((a, b) => a.localeCompare(b, "en"));
  assert.deepEqual(names, sorted);
  assert.equal(names.length, 11);

  assert.equal(parseLapTimeMs("1:44.321"), 104_321);
  assert.equal(parseLapTimeMs("Old: 1:45.100 | New: 1:43.850"), 103_850);
  assert.equal(formatLapTimeMs(104_321), "1:44.321");
  assert.equal(parseLapTimeMs("no lap time here"), null);
});

test("bop-laps: parses real #laps entries, omits driver names, filters old weeks & marks unrecorded brands pending", () => {
  const sampleMsgs = [
    {
      id: "m1",
      timestamp: "2026-12-16T18:00:00Z", // inside W01 active window
      author: { global_name: "Alberto" },
      content: "Watkins Glen International · Lamborghini Temerario GT3 · 1:43.850 _Q",
    },
    {
      id: "m2",
      timestamp: "2026-12-17T19:00:00Z", // inside W01 active window
      author: { global_name: "Carlos" },
      embeds: [{ title: "Garage 61 Lap", description: "Porsche 911 GT3 R (992) at Watkins Glen - 1:44.100 _R" }],
    },
    {
      id: "m_old",
      timestamp: "2026-10-01T12:00:00Z", // old season lap -> must be filtered out!
      author: { global_name: "OldDriver" },
      content: "Watkins Glen International · BMW M4 GT3 EVO · 1:42.000 _Q",
    },
  ];

  const parsed = parseLapsFromMessages(sampleMsgs);
  assert.equal(parsed.length, 3);
  // Strictly anonymous: no driver field stored
  assert.equal("driver" in parsed[0], false);

  const icons = resolveBrandIcons([{ id: "777", name: "porsche" }], [{ id: "888", name: "bmw" }]);
  assert.equal(icons["Porsche"].prefix, "<:porsche:777>");
  assert.equal(icons["BMW"].prefix, "<:bmw:888>");
  assert.equal(icons["Acura"].isEmoji, false);
  assert.match(icons["Acura"].logoUrl, /logo-acura\.svg$/);

  const weekWindow = { minMs: Date.parse("2026-12-11T00:00:00Z"), maxMs: Date.parse("2026-12-22T00:00:00Z") };
  const table = buildTrackBopTable("Watkins Glen International", parsed, icons, weekWindow);
  assert.equal(table.recordedBrandsCount, 2); // old BMW lap excluded!
  assert.equal(table.fastestFormatted, "1:43.850");

  const lamboRow = table.rows.find((r) => r.brand === "Lamborghini");
  const porscheRow = table.rows.find((r) => r.brand === "Porsche");
  const bmwRow = table.rows.find((r) => r.brand === "BMW");
  assert.equal(lamboRow.deltaFormatted, "REF");
  assert.equal(porscheRow.deltaFormatted, "+0.250s");
  assert.equal(bmwRow.hasLap, false);
  assert.match(bmwRow.line, /Pendiente|Sin registro/i);

  // Zero driver names or mentions anywhere in rendered lines or payload
  const allRendered = table.rows.map((r) => r.line).join("\n");
  assert.doesNotMatch(allRendered, /Alberto|Carlos|OldDriver|<@\d+>/i);
});

test("bop-laps: enforces max 1/day automatic post ONLY on new weekly records & ephemeral /bop-laps in #general", async () => {
  const mem = new Map();
  const store = { get: async (k) => mem.get(k), put: async (k, v) => mem.set(k, v) };
  let lapsFeed = [];
  const calls = [];
  const api = async (method, route, body) => {
    calls.push({ method, route, body });
    if (method === "GET" && route.includes("/messages")) return { ok: true, status: 200, data: lapsFeed };
    if (method === "GET" && route.includes("/emojis")) return { ok: true, status: 200, data: [] };
    if (method === "POST") return { ok: true, status: 200, data: { id: "bop_msg_1" } };
    if (method === "PATCH") return { ok: true, status: 200, data: { id: "bop_msg_1" } };
    return { ok: true, status: 200, data: {} };
  };

  // 1) No records yet -> MUST NOT post any channel message (may register missing app emojis once)
  const rEmpty = await syncBopLapsTable({ env: {}, api, store, weeklyData, weekNum: 1, now: new Date("2026-12-16T10:00:00Z") });
  assert.equal(rEmpty.skipped, true);
  assert.equal(rEmpty.reason, "no_new_records");
  assert.equal(calls.filter((c) => c.route.includes("/messages") && (c.method === "POST" || c.method === "PATCH")).length, 0);

  // 2) First real weekly record arrives -> posts once to #setups
  lapsFeed = [{ id: "l1", timestamp: "2026-12-16T10:30:00Z", content: "Watkins Glen · Lamborghini Temerario GT3 · 1:43.850 _Q" }];
  const rNew = await syncBopLapsTable({ env: {}, api, store, weeklyData, weekNum: 1, now: new Date("2026-12-16T11:00:00Z") });
  assert.equal(rNew.skipped, false);
  assert.equal(rNew.action, "created");
  assert.equal(rNew.channelId, "1218987338600939590");

  // 3) Another faster record 2 hours later -> blocked by 24h daily cooldown
  lapsFeed.push({ id: "l2", timestamp: "2026-12-16T12:30:00Z", content: "Watkins Glen · Porsche 911 GT3 R (992) · 1:43.700 _Q" });
  const rCooldown = await syncBopLapsTable({ env: {}, api, store, weeklyData, weekNum: 1, now: new Date("2026-12-16T13:00:00Z") });
  assert.equal(rCooldown.skipped, true);
  assert.equal(rCooldown.reason, "daily_cooldown");

  // 4) After 24h with that new faster record -> updates in-place via PATCH
  const rNextDay = await syncBopLapsTable({ env: {}, api, store, weeklyData, weekNum: 1, now: new Date("2026-12-17T12:00:00Z") });
  assert.equal(rNextDay.skipped, false);
  assert.equal(rNextDay.action, "updated");

  // 5) After another 24h with NO new records -> skipped
  const rNoNew = await syncBopLapsTable({ env: {}, api, store, weeklyData, weekNum: 1, now: new Date("2026-12-18T13:00:00Z") });
  assert.equal(rNoNew.skipped, true);
  assert.equal(rNoNew.reason, "no_new_records");

  // On-demand /bop-laps inside #general -> automatically ephemeral (flags: 64, NOT 68 so embeds render!)
  const cmdGeneral = handleBopLapsInteraction({
    type: 2,
    channel_id: "1188239583478022167",
    locale: "es-ES",
    data: { name: "bop-laps", options: [{ name: "semana", value: 1 }] },
  }, { weeklyData });
  assert.equal(cmdGeneral.response.type, 4);
  assert.equal(cmdGeneral.response.data.flags, 64);
  assert.ok(cmdGeneral.response.data.embeds.length >= 1);
  assert.ok(cmdGeneral.response.data.embeds[0].fields.length >= 1);
  assert.equal(cmdGeneral.response.data.embeds[0].thumbnail.url, "https://muntru.me/og/garage.png");
  assert.equal(cmdGeneral.response.data.embeds[0].author.icon_url, "https://muntru.me/assets/img/logo-128.png");
  assert.match(cmdGeneral.response.data.content, /^[A-Za-z0-9]/);
  assert.doesNotMatch(JSON.stringify(cmdGeneral.response.data), /\bhymo\b|◈|\[ACU\]/i);

  // Series filtering: GT Sprint -> strictly GT3 only; IMSA -> GTP/GT3 (LMP2 excluded: <=3 brands); GTP -> strictly GTP
  const cmdGtSprint = handleBopLapsInteraction({
    type: 2,
    channel_id: "1218987338600939590",
    locale: "es-ES",
    data: { name: "bop-laps", options: [{ name: "semana", value: 1 }, { name: "serie", value: "GT Sprint" }] },
  }, { weeklyData });
  assert.equal(cmdGtSprint.response.data.embeds.length, 1);
  assert.equal(cmdGtSprint.response.data.embeds[0].color, 0xE1251B);
  assert.match(cmdGtSprint.response.data.embeds[0].title, /^GT Sprint · GT3/);

  const cmdImsa = handleBopLapsInteraction({
    type: 2,
    channel_id: "1218987338600939590",
    locale: "es-ES",
    data: { name: "bop-laps", options: [{ name: "semana", value: 1 }, { name: "serie", value: "IMSA" }] },
  }, { weeklyData });
  assert.equal(cmdImsa.response.data.embeds.length, 1);
  assert.equal(cmdImsa.response.data.embeds[0].color, 0x0057B8);
  assert.match(cmdImsa.response.data.embeds[0].title, /^IMSA · GTP · GT3/);
  assert.ok(cmdImsa.response.data.embeds[0].fields.some((f) => f.name.startsWith("GTP ·")));
  assert.ok(!cmdImsa.response.data.embeds[0].fields.some((f) => f.name.startsWith("LMP2")));
  assert.ok(cmdImsa.response.data.embeds[0].fields.some((f) => f.name.startsWith("GT3 ·")));

  const cmdGtp = handleBopLapsInteraction({
    type: 2,
    channel_id: "1218987338600939590",
    locale: "es-ES",
    data: { name: "bop-laps", options: [{ name: "semana", value: 1 }, { name: "serie", value: "GTP" }] },
  }, { weeklyData });
  assert.equal(cmdGtp.response.data.embeds.length, 1);
  assert.match(cmdGtp.response.data.embeds[0].title, /^IMSA · GTP/);

  // Public /bop-laps outside #general -> must NOT set flags: 4 (SUPPRESS_EMBEDS)
  const cmdPublic = handleBopLapsInteraction({
    type: 2,
    channel_id: "1218987338600939590",
    locale: "es-ES",
    data: { name: "bop-laps", options: [{ name: "semana", value: 1 }, { name: "ephemeral", value: false }] },
  }, { weeklyData });
  assert.equal(cmdPublic.response.data.flags, undefined);

  // Explicit ephemeral: false in #general also stays public when requested? Wait: #general stays clean unless explicitPublic?
  // Outside #general solo_para_mi: false is always public; inside #general without explicit false it is ephemeral.
  const cmdGeneralDefault = handleBopLapsInteraction({
    type: 2,
    channel_id: "1188239583478022167",
    locale: "es-ES",
    data: { name: "bop-laps", options: [{ name: "semana", value: 1 }] },
  }, { weeklyData });
  assert.equal(cmdGeneralDefault.response.data.flags, 64);

  const built = buildBopLapsPayload({ weeklyData, weekNum: 13 });
  assert.deepEqual(built.tracks, ["Nürburgring Combined"]);

  // Discord Components V2 (Garage 61 format: empty content & embeds, text inside components)
  const v2Parsed = parseLapsFromMessages([
    {
      id: "v2_1",
      timestamp: "2026-12-16T15:00:00Z",
      content: "",
      embeds: [],
      components: [
        {
          type: 17,
          components: [
            { type: 10, content: "Watkins Glen International · Ferrari 296 GT3 · 1:43.420" },
          ],
        },
      ],
    },
    {
      id: "v2_old_new_md",
      timestamp: "2026-12-16T15:05:00Z",
      content: "",
      embeds: [
        {
          title: "New team record!",
          description: "Autodromo Nazionale Monza · Aston Martin Vantage GT3 EVO\n**Old:** `1:46.437`\n**New:** `01:45.657`",
        },
      ],
    },
  ]);
  assert.equal(v2Parsed.length, 2);
  assert.equal(v2Parsed[0].brand, "Ferrari");
  assert.equal(v2Parsed[0].category, "GT3");
  assert.equal(v2Parsed[0].lapFormatted, "1:43.420");
  assert.equal(v2Parsed[1].brand, "Aston Martin");
  assert.equal(v2Parsed[1].lapFormatted, "1:45.657");

  // Autocomplete for /bop-laps (semana, serie, circuito)
  const autoWeek = handleBopLapsAutocomplete({
    type: 4,
    data: { name: "bop-laps", options: [{ name: "semana", value: "W0", focused: true }] },
  }, weeklyData);
  assert.equal(autoWeek.response.type, 8);
  assert.ok(autoWeek.response.data.choices.some((c) => c.value === "W01"));

  const autoSerie = handleBopLapsAutocomplete({
    type: 4,
    data: { name: "bop-laps", options: [{ name: "serie", value: "", focused: true }] },
  }, weeklyData);
  assert.equal(autoSerie.response.data.choices[0].value, "GT Sprint");

  const autoTrack = handleBopLapsAutocomplete({
    type: 4,
    data: {
      name: "bop-laps",
      options: [
        { name: "semana", value: "W01" },
        { name: "circuito", value: "", focused: true },
      ],
    },
  }, weeklyData);
  assert.ok(autoTrack.response.data.choices.some((c) => /Watkins Glen/.test(c.value)));
  assert.ok(autoTrack.response.data.choices.some((c) => /Monza/.test(c.value)));

  // Cross-track isolation: bot's own BoP table message in #laps must NEVER leak Monza 1:46.023 into Watkins Glen
  const mixedParsed = parseLapsFromMessages([
    {
      id: "bot_bop_summary",
      timestamp: "2026-12-16T15:00:00Z",
      author: { bot: true, username: "Muntru Bot" },
      embeds: [
        {
          title: "Tabla BoP de tiempos (A–Z) · 2027 Season 1 W01",
          fields: [
            { name: "GT3 · Watkins Glen International · Sin vueltas registradas aún", value: "Acura — Sin registro semanal (pendiente)" },
            { name: "GT3 · Autodromo Nazionale Monza · Ref: 1:46.023", value: "Acura — 1:46.023 (REF)" },
          ],
        },
      ],
    },
    {
      id: "real_g61_monza",
      timestamp: "2026-12-16T16:00:00Z",
      webhook_id: "999888777",
      author: { bot: true, username: "Garage 61" },
      content: "Autodromo Nazionale Monza · Acura NSX GT3 EVO 22 · New: 1:46.023",
    },
  ]);
  assert.equal(mixedParsed.length, 1);
  const w01Split = buildBopLapsPayload({ weeklyData, parsedLaps: mixedParsed, weekNum: 1, series: "ALL" });
  const gtSprintEmbed = w01Split.payload.embeds.find((e) => e.title.startsWith("GT Sprint"));
  const imsaEmbed = w01Split.payload.embeds.find((e) => e.title.startsWith("IMSA"));
  assert.match(gtSprintEmbed.fields[0].value, /Acura.*1:46\.023/);
  assert.doesNotMatch(JSON.stringify(imsaEmbed.fields), /1:46\.023/);
});

test("bop-laps: F4 / Formula 4 is single-make: no BoP table, shows 'Sin BoP (monomarca)'", () => {
  const f4 = buildBopLapsPayload({ weeklyData, weekNum: 1, series: "F4" });
  const json = JSON.stringify(f4.payload.embeds);
  assert.match(json, /Sin BoP \(monomarca\)/);
  assert.doesNotMatch(json, /Pendiente|Acura|Porsche/);
  assert.equal(f4.totalRecorded, 0);

  // Single-make: category flagged, table has no BoP rows/deltas, localized label, no GT3 fallback
  assert.equal(NO_BOP_CATEGORIES.has("Formula"), true);
  const f4Table = buildTrackBopTable("Watkins Glen International", [], {}, null, "Formula");
  assert.equal(f4Table.noBop, true);
  assert.equal(f4Table.rows.length, 1);
  assert.equal(f4Table.rows[0].line, "Sin BoP (monomarca)");
  assert.equal(f4Table.fastestFormatted, null);
  const f4En = JSON.stringify(buildBopLapsPayload({ weeklyData, weekNum: 1, series: "formula 4", lang: "en" }).payload.embeds);
  assert.match(f4En, /No BoP \(single-make\)/);
  const f4Ca = JSON.stringify(buildBopLapsPayload({ weeklyData, weekNum: 1, series: "F4", lang: "ca" }).payload.embeds);
  assert.match(f4Ca, /Sense BoP \(monomarca\)/);
  // F4 laps in #laps must never produce BoP records or the "other circuits" note
  const f4Laps = parseLapsFromMessages([{ id: "f4_1", timestamp: "2026-12-16T18:00:00Z", content: "Watkins Glen International · FIA F4 · New: 1:50.100" }]);
  const f4WithLaps = buildBopLapsPayload({ weeklyData, parsedLaps: f4Laps, weekNum: 1, series: "F4" });
  assert.equal(f4WithLaps.totalRecorded, 0);
  assert.doesNotMatch(JSON.stringify(f4WithLaps.payload), /1:50\.100|#laps tiene/);
  // GT3/GTP/GT4 stay multi-brand BoP (F4 never leaks into them)
  assert.equal(NO_BOP_CATEGORIES.has("GT3"), false);
});

test("bop-laps: excludes Audi from IMSA blocks/records and rejects impossible lap times like 1:05.541 at Watkins Glen GT3", () => {
  assert.equal(IMSA_EXCLUDED_BRANDS.has("Audi"), true);
  assert.equal(isRealisticBopLapMs("Watkins Glen International", "GT3", 65_541), false);
  assert.equal(isRealisticBopLapMs("Watkins Glen International", "GT3", 104_200), true);

  const sample = parseLapsFromMessages([
    {
      id: "imsa_audi",
      timestamp: "2026-12-16T18:00:00Z",
      content: "Watkins Glen International · Audi R8 LMS EVO II GT3 · New: 1:43.900",
    },
    {
      id: "imsa_impossible",
      timestamp: "2026-12-16T18:05:00Z",
      content: "Watkins Glen International · Ferrari 296 GT3 · New: 1:05.541",
    },
    {
      id: "imsa_valid_porsche",
      timestamp: "2026-12-16T18:10:00Z",
      content: "Watkins Glen International · Porsche 911 GT3 R (992) · New: 1:44.210",
    },
  ]);

  const imsaPayload = buildBopLapsPayload({
    weeklyData,
    parsedLaps: sample,
    weekNum: 1,
    series: "IMSA",
    trackFilter: "Watkins Glen International",
  });
  const imsaJson = JSON.stringify(imsaPayload.payload.embeds);
  assert.doesNotMatch(imsaJson, /\bAudi\b/i, "Audi must never appear in IMSA BoP blocks");
  assert.doesNotMatch(imsaJson, /1:05\.541/, "Impossible 1:05.541 GT3 lap at Watkins Glen must be rejected");
  assert.match(imsaJson, /Porsche.*1:44\.210/);
  assert.equal(imsaPayload.payload.embeds[0].color, 0x0057B8);

  // GT Sprint still keeps Audi in its 11-brand A-Z list
  const gtPayload = buildBopLapsPayload({
    weeklyData,
    parsedLaps: sample,
    weekNum: 1,
    series: "GT Sprint",
    trackFilter: "Watkins Glen International",
  });
  assert.match(JSON.stringify(gtPayload.payload.embeds), /\bAudi\b/i);
  assert.equal(gtPayload.payload.embeds[0].color, 0xE1251B);
});

test("bop-laps: buildHistoricalBopByTrack groups by season desc and provides fallback when empty", () => {
  const laps = [
    { brand: "Porsche", track: "Monza", lapMs: 106500, season: "2026S4" },
    { brand: "Ferrari", track: "Autodromo Nazionale Monza", lapMs: 106200, season: "2027S1" },
    { brand: "BMW", track: "Monza", lapMs: 106400, season: "2027S1" },
    { brand: "Audi", track: "Spa-Francorchamps", lapMs: 136000, season: "2027S1" },
  ];

  const hist = buildHistoricalBopByTrack(laps, { trackFilter: "monza", seasonOrder: "desc" });
  assert.equal(hist.totalRecords, 3);
  assert.equal(hist.fallbackMessage, null);
  assert.deepEqual(hist.seasons.map((s) => s.season), ["2027S1", "2026S4"]);
  assert.equal(hist.seasons[0].records[0].brand, "Ferrari");

  const empty = buildHistoricalBopByTrack(laps, { trackFilter: "Suzuka" });
  assert.equal(empty.totalRecords, 0);
  assert.equal(empty.seasons.length, 0);
  assert.match(empty.fallbackMessage, /Sin registros BoP/);
});
