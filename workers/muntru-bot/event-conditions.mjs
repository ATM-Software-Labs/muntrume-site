/**
 * Muntru Bot · 2027 Season 1 Event Conditions (`/condiciones`, 0 Cloudflare D1 reads).
 *
 * Extracts official calendar data (track, config, weather rule, duration, sim_time) for:
 * - IMSA iRacing Series (Weeks 1–12)
 * - GT Sprint Series (Weeks 1–12)
 * - Nürburgring Endurance Championship / NEC (Week 13)
 *
 * Strictly road/formula only (0 fixed, 0 regional-tour / regional tour, 0 ovals; max 2 tracks/regular week).
 * Clearly separates official confirmed schedule fields from estimated track/air temperature & humidity
 * prior to weekly session open. Never starts messages/titles with an emoji; wraps URLs in <...>.
 */
import { resolveInteractionLang } from "./lang.mjs";

const EXCLUDED_RE = /\b(fixed|regional[\s-]*tour|oval|nascar|dirt|hymo)\b/i;

function parseLighting(simTime) {
  const m = String(simTime || "").match(/\b(\d{2}):(\d{2})\b/);
  if (!m) return { hour: 13, labelEs: "Mediodía / Día", labelEn: "Midday / Daylight" };
  const hour = Number(m[1]);
  if (hour < 7) return { hour, labelEs: "Amanecer / Noche", labelEn: "Dawn / Night" };
  if (hour < 11) return { hour, labelEs: "Mañana (pista fresca)", labelEn: "Morning (cooler track)" };
  if (hour < 15) return { hour, labelEs: "Mediodía (sol alto)", labelEn: "Midday (high sun)" };
  if (hour < 18) return { hour, labelEs: "Tarde (sol bajando)", labelEn: "Afternoon (cooling)" };
  return { hour, labelEs: "Atardecer / Noche", labelEn: "Sunset / Night" };
}

function estimateAmbientAndTrack(simTime, rainPossible) {
  const { hour } = parseLighting(simTime);
  const monthMatch = String(simTime || "").match(/\b\d{4}-(\d{2})-\d{2}\b/);
  const month = monthMatch ? Number(monthMatch[1]) : 4;
  // Realistic spring/winter sim estimates until server publishes live weather
  const baseAir = month <= 2 ? 15 : month === 3 ? 18 : 21;
  const hourDelta = hour < 10 ? -2 : hour <= 15 ? 3 : 0;
  const airMin = baseAir + hourDelta - 2;
  const airMax = baseAir + hourDelta + 2;
  const trackMin = airMin + (rainPossible ? 4 : 8);
  const trackMax = airMax + (hour >= 11 && hour <= 15 ? 14 : 9);
  const humidity = rainPossible ? "55–80 %" : "40–60 %";
  return {
    airTempRangeC: `${airMin}–${airMax} °C`,
    trackTempRangeC: `${trackMin}–${trackMax} °C`,
    humidityRange: humidity,
  };
}

/**
 * Extracts structured 2027 S1 road event conditions from `public/data/season_schedule_2027_s1.json`.
 */
export function extractEventConditions(scheduleJson) {
  const seriesList = Array.isArray(scheduleJson?.series)
    ? scheduleJson.series.filter((s) => !EXCLUDED_RE.test(`${s.id || ""} ${s.name || ""}`))
    : [];

  const imsa = seriesList.find((s) => s.id === "imsa-iracing-series-by-go-fast-2027-season-1");
  const gtSprint = seriesList.find((s) => s.id === "gt-sprint-series-by-simucube-2027-season-1");

  const events = [];
  const pushSeries = (seriesObj, seriesKey, shortName, fuelNoteEs, fuelNoteEn) => {
    if (!seriesObj) return;
    for (const w of seriesObj.weeks || []) {
      const weekNum = Number(w.week_num || 0);
      if (weekNum < 1 || weekNum > 12) continue;
      const track = String(w.track_name || "").trim();
      const config = String(w.config || "").trim();
      if (!track || EXCLUDED_RE.test(`${track} ${config}`)) continue;
      const weatherRaw = String(w.weather || "Dynamic weather");
      const rainPossible = /rain/i.test(weatherRaw);
      const simTime = String(w.sim_time || "2027-04-01 13:00 1x");
      const lighting = parseLighting(simTime);
      const est = estimateAmbientAndTrack(simTime, rainPossible);

      events.push({
        weekNum,
        weekCode: `W${String(weekNum).padStart(2, "0")}`,
        seriesKey,
        seriesName: shortName,
        startDate: String(w.start_date || scheduleJson?.season_start || "2026-12-15"),
        track,
        config,
        duration: String(w.duration || (seriesKey === "imsa" ? "45 mins" : "40 mins")),
        simTime,
        lightingEs: lighting.labelEs,
        lightingEn: lighting.labelEn,
        weatherOfficial: weatherRaw,
        rainPossible,
        airTempRangeC: est.airTempRangeC,
        trackTempRangeC: est.trackTempRangeC,
        humidityRange: est.humidityRange,
        scheduleStatus: "confirmed",
        telemetryStatus: "estimated", // becomes "confirmed" once weekly server snapshot is published
        fuelTyreEs: fuelNoteEs,
        fuelTyreEn: fuelNoteEn,
        variants: ["_Q", "_R", "_END", "_W"],
      });
    }
  };

  pushSeries(
    imsa,
    "imsa",
    "IMSA",
    "45 min multiclass · 1 parada aprox. (combustible limitado) · variantes _Q / _R / _END / _W",
    "45 min multiclass · ~1 pit stop (fuel limited) · _Q / _R / _END / _W variants"
  );
  pushSeries(
    gtSprint,
    "gt_sprint",
    "GT Sprint (GT3)",
    "40 min GT3 · 1 parada de combustible · gestión de gomas en stint completo · variantes _Q / _R / _W",
    "40 min GT3 · 1 fuel stop · full-stint tyre management · _Q / _R / _W variants"
  );

  // Week 13 reserved exclusively for NEC
  events.push({
    weekNum: 13,
    weekCode: "W13",
    seriesKey: "nec",
    seriesName: "NEC (Nürburgring Endurance)",
    startDate: "2027-03-09",
    track: "Nürburgring Combined",
    config: "Gesamtstrecke VLN",
    duration: "4 hours",
    simTime: "2027-04-10 09:00 1x",
    lightingEs: "Mañana a tarde (evolución térmica en Nordschleife)",
    lightingEn: "Morning to afternoon (Nordschleife thermal evolution)",
    weatherOfficial: "Rain possible, Rolling start, Dynamic sky",
    rainPossible: true,
    airTempRangeC: "14–19 °C",
    trackTempRangeC: "18–29 °C",
    humidityRange: "60–85 %",
    scheduleStatus: "confirmed",
    telemetryStatus: "estimated",
    fuelTyreEs: "Resistencia 4 h · múltiples stints y dobles juegos · prioridad _END y _W",
    fuelTyreEn: "4h Endurance · multi-stint & tyre sets · _END and _W priority",
    variants: ["_Q", "_R", "_END", "_W"],
  });

  return {
    schemaVersion: 1,
    season: String(scheduleJson?.season || "2027 Season 1"),
    seasonStart: String(scheduleJson?.season_start || "2026-12-15"),
    d1Reads: 0,
    totalEvents: events.length,
    events,
  };
}

export function resolveCurrentWeek(dataset, now = new Date()) {
  const nowMs = now instanceof Date ? now.getTime() : Number(now) || Date.now();
  const startMs = Date.parse(`${dataset?.seasonStart || "2026-12-15"}T00:00:00Z`);
  if (!Number.isFinite(startMs) || nowMs < startMs) return 1;
  const w = Math.floor((nowMs - startMs) / (7 * 24 * 60 * 60 * 1000)) + 1;
  return w <= 12 ? Math.max(1, w) : 13;
}

export function queryEventConditions(dataset, { weekNum = null, series = "todas", track = "", now = new Date() } = {}) {
  const all = Array.isArray(dataset?.events) ? dataset.events : [];
  const normTrack = String(track || "").trim().toLowerCase();
  const normSeries = String(series || "todas").trim().toLowerCase();

  let list = all;
  if (normSeries && normSeries !== "todas" && normSeries !== "all") {
    list = list.filter((e) => e.seriesKey === normSeries || e.seriesName.toLowerCase().includes(normSeries));
  }
  if (normTrack) {
    list = list.filter((e) => `${e.track} ${e.config}`.toLowerCase().includes(normTrack));
  }
  if (Number.isInteger(weekNum) && weekNum >= 1 && weekNum <= 13) {
    list = list.filter((e) => Number(e.weekNum) === weekNum);
  } else if (!normTrack && normSeries !== "nec") {
    const activeW = resolveCurrentWeek(dataset, now);
    list = list.filter((e) => Number(e.weekNum) === activeW);
  }
  return list.slice(0, 3);
}

/**
 * Builds a clean Discord embed for `/condiciones` (no leading emoji, URLs wrapped in <...>).
 */
export function buildConditionsPayload({ dataset, weekNum = null, series = "todas", track = "", lang = "es", origin = "https://muntru.me", now = new Date() }) {
  const isEn = String(lang || "es").toLowerCase().startsWith("en");
  const isCa = String(lang || "").toLowerCase() === "ca";
  const baseOrigin = String(origin || "https://muntru.me").replace(/\/+$/, "");
  const matches = queryEventConditions(dataset, { weekNum, series, track, now });

  if (!matches.length) {
    return {
      content: isEn
        ? "No matching 2027 Season 1 road events found for those filters. Try `/condiciones semana:1` or `/condiciones serie:NEC`."
        : (isCa ? "No s'han trobat esdeveniments road de 2027 Season 1 amb aquests filtres. Prova `/condiciones semana:1` o `/condiciones serie:NEC`." : "No se encontraron eventos road de 2027 Season 1 con esos filtros. Prueba `/condiciones semana:1` o `/condiciones serie:NEC`."),
      flags: 68,
      allowed_mentions: { parse: [] },
    };
  }

  const fields = matches.map((ev) => {
    const statusLabel = ev.telemetryStatus === "confirmed"
      ? (isEn ? "Confirmed (official server live)" : (isCa ? "Confirmat (servidor oficial actiu)" : "Confirmado (servidor oficial activo)"))
      : (isEn ? "Calendar confirmed · Track/air temp estimated (pending official server open)" : (isCa ? "Calendari confirmat · Temp. pista/aire estimada (pendent de publicació oficial)" : "Calendario confirmado · Temp. pista/aire estimada (pendiente de publicación oficial)"));

    const weatherLine = isEn
      ? `Track: **${ev.trackTempRangeC}** · Air: **${ev.airTempRangeC}** · Humidity: **${ev.humidityRange}**\nSky/Rain: ${ev.weatherOfficial}\nSim time: \`${ev.simTime}\` (${ev.lightingEn})`
      : (isCa ? `Asfalt: **${ev.trackTempRangeC}** · Aire: **${ev.airTempRangeC}** · Humitat: **${ev.humidityRange}**\nClima/Pluja: ${ev.weatherOfficial}\nHora sim: \`${ev.simTime}\` (${ev.lightingEs})` : `Asfalto: **${ev.trackTempRangeC}** · Aire: **${ev.airTempRangeC}** · Humedad: **${ev.humidityRange}**\nClima/Lluvia: ${ev.weatherOfficial}\nHora sim: \`${ev.simTime}\` (${ev.lightingEs})`);

    const formatLine = isEn
      ? `Duration: **${ev.duration}** · Opens: **${ev.startDate}**\n${ev.fuelTyreEn}`
      : (isCa ? `Durada: **${ev.duration}** · Obertura: **${ev.startDate}**\n${ev.fuelTyreEs}` : `Duración: **${ev.duration}** · Apertura: **${ev.startDate}**\n${ev.fuelTyreEs}`);

    return {
      name: `${ev.weekCode} · ${ev.seriesName} — ${ev.track} (${ev.config})`,
      value: `**${isEn ? "Status" : (isCa ? "Estat" : "Estado")}:** ${statusLabel}\n${weatherLine}\n${formatLine}`,
      inline: false,
    };
  });

  fields.push({
    name: isEn ? "Setups & Full Schedule" : (isCa ? "Setups i calendari complet" : "Setups y calendario completo"),
    value: `<${baseOrigin}/setups/> · <${baseOrigin}/calendar/> · <${baseOrigin}/data/event-conditions-2027-s1.json>`,
    inline: false,
  });

  const headerWeek = matches.length === 1 ? matches[0].weekCode : `W${String(matches[0].weekNum).padStart(2, "0")}`;

  return {
    content: isEn
      ? `2027 Season 1 event conditions (${headerWeek}) — road/formula only.`
      : (isCa ? `Condicions d'esdeveniments 2027 Season 1 (${headerWeek}) — només road/formula.` : `Condiciones de eventos 2027 Season 1 (${headerWeek}) — solo road/formula.`),
    embeds: [
      {
        title: isEn ? `Event Conditions · ${dataset?.season || "2027 Season 1"} (${headerWeek})` : (isCa ? `Condicions de l'esdeveniment · ${dataset?.season || "2027 Season 1"} (${headerWeek})` : `Condiciones del evento · ${dataset?.season || "2027 Season 1"} (${headerWeek})`),
        description: isEn
          ? "Pre-race track, weather and format briefing before the weekly series opens (0 D1 reads)."
          : (isCa ? "Previsió de pista, clima i format abans de l'obertura de la sèrie setmanal." : "Previsión de pista, clima y formato antes de la apertura de la serie semanal."),
        color: 0x38BDF8,
        fields,
        footer: { text: "Muntru Bot · 2027 Season 1 · Condiciones previas" },
        timestamp: (now instanceof Date ? now : new Date()).toISOString(),
      },
    ],
    flags: 4,
    allowed_mentions: { parse: [] },
  };
}

/**
 * Fast-path handler for `/condiciones` (mobile & desktop, server & DM, < 5 ms, 0 D1).
 */
export function handleCondicionesInteraction(interaction, dataset, env = {}) {
  if (!interaction || interaction.type !== 2 || interaction?.data?.name !== "condiciones") return null;
  const opts = Array.isArray(interaction.data?.options) ? interaction.data.options : [];
  const weekOpt = opts.find((o) => o.name === "semana" || o.name === "week");
  const seriesOpt = opts.find((o) => o.name === "serie" || o.name === "series");
  const trackOpt = opts.find((o) => o.name === "circuito" || o.name === "track");

  const weekNum = weekOpt ? Number(weekOpt.value) : null;
  const series = seriesOpt ? String(seriesOpt.value || "todas") : "todas";
  const track = trackOpt ? String(trackOpt.value || "") : "";
  const lang = resolveInteractionLang(interaction);

  const payload = buildConditionsPayload({
    dataset,
    weekNum: Number.isInteger(weekNum) && weekNum >= 1 && weekNum <= 13 ? weekNum : null,
    series,
    track,
    lang,
    origin: env.PUBLIC_SITE_ORIGIN || "https://muntru.me",
    now: new Date(),
  });
  return { response: { type: 4, data: payload } };
}
