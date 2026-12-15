/**
 * Muntru Bot · Race Reports, iRating / SR Tracking & Summaries by Day, Season & Car (0 Cloudflare D1 reads).
 *
 * Parses race reports from `#races`, strips technical suffixes like `(_R)`, rejects fake/out-of-range
 * lap times, deduplicates in Durable Object JSON storage (`race_reports_history`, max 300),
 * and produces clean aggregated summaries by day, season, and car.
 */
import { parseLapTimeMs, formatLapTimeMs, CATEGORY_BRANDS_AZ } from "./bop-laps.mjs";
import { cleanTechnicalNoise, isRealisticRepostLap } from "./chat-reposter.mjs";

function fnv1a(str) {
  let h = 2166136261;
  const s = String(str || "");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

function extractCombinedText(msg) {
  const parts = [String(msg?.content || "")];
  for (const emb of Array.isArray(msg?.embeds) ? msg.embeds : []) {
    if (emb?.title) parts.push(String(emb.title));
    if (emb?.description) parts.push(String(emb.description));
    for (const f of Array.isArray(emb?.fields) ? emb.fields : []) {
      parts.push(`${f?.name || ""}: ${f?.value || ""}`);
    }
  }
  return parts.join("\n").trim();
}

function detectCar(text) {
  for (const cat of ["GTP", "GT4", "GT3"]) {
    if (cat === "GT3" && /\b(valkyrie|lmh|499p|963|v-series|hybrid|arx)\b/i.test(text)) continue;
    const hit = (CATEGORY_BRANDS_AZ[cat] || []).find((b) => b.matchRe.test(text));
    if (hit) return { category: cat, brand: hit.brand, model: hit.model };
  }
  return null;
}

function detectTrack(text) {
  const m = text.match(/(?:track|circuito)\s*:\s*([^\n\r|·]+)/i);
  if (m && m[1]) return cleanTechnicalNoise(m[1]);
  const known = text.match(
    /\b(Monza|Watkins\s+Glen|Suzuka|Paul\s+Ricard|Le\s+Mans|Road\s+Atlanta|Road\s+America|Spa(?:-Francorchamps)?|Sebring|Daytona|Imola|Barcelona|Silverstone|Fuji|Mugello|Red\s+Bull\s+Ring|Nordschleife)\b/i,
  );
  return known ? known[1].trim() : "Circuito Road";
}

function detectSeason(tsMs) {
  const cutoff = Date.parse("2026-12-13T00:00:00Z");
  return tsMs >= cutoff ? "2027 S1" : "2026 S4";
}

/**
 * Parses a race result message into a normalized race report, or null if not a race report.
 */
export function parseRaceReportMessage(msg) {
  if (!msg) return null;
  const raw = extractCombinedText(msg);
  if (!raw) return null;
  const clean = cleanTechnicalNoise(raw);

  const irDeltaMatch = clean.match(/\biR(?:ating)?\s*[:=]?\s*(\d{3,5})?\s*\(\s*([+-]\d{1,4})\s*\)/i) ||
    clean.match(/\biR(?:ating)?\s*[:=]?\s*([+-]\d{1,4})\b/i);
  const sofMatch = clean.match(/\bSOF\s*[:=]?\s*(\d{3,5})\b/i);
  const posArrowMatch = clean.match(/\bP?(\d{1,2})\s*(?:->|→)\s*P?(\d{1,2})\b/i);
  const startMatch = clean.match(/\b(?:start|salida)\s*[:=]?\s*P?(\d{1,2})\b/i);
  const finishMatch = clean.match(/\b(?:finish|fin|pos(?:ici[oó]n)?)\s*[:=]?\s*P?(\d{1,2})\b/i);
  const srMatch = clean.match(/\bSR\s*[:=]?\s*([A-DR]\s*\d\.\d{2}|\d\.\d{2})(?:\s*\(\s*([+-]\d\.\d{2})\s*\))?/i);
  const incMatch = clean.match(/\b(?:inc(?:identes?)?\s*[:=]?\s*)?(\d{1,2})x\b/i);
  const lapsMatch = clean.match(/\b(?:laps|vueltas)\s*[:=]?\s*(\d{1,3})\b/i);

  // Must have at least 2 race-result signals (e.g. iR delta, SOF, finish pos, SR, or incidents+laps)
  const signals = [irDeltaMatch, sofMatch, posArrowMatch || finishMatch, srMatch, incMatch].filter(Boolean).length;
  if (signals < 2) return null;

  const carHit = detectCar(clean);
  const track = detectTrack(clean);
  const series = /\b(imsa|gtp|lmp2)\b/i.test(clean)
    ? "IMSA"
    : /\b(gt4|sports\s*car)\b/i.test(clean)
      ? "GT4"
      : /\b(nec|nordschleife|endurance)\b/i.test(clean)
        ? "NEC"
        : "GT Sprint";

  const tsMs = msg?.timestamp ? Date.parse(String(msg.timestamp)) : Date.now();
  const validTs = Number.isFinite(tsMs) ? tsMs : Date.now();
  const dayKey = new Date(validTs).toISOString().slice(0, 10);
  const seasonKey = detectSeason(validTs);

  let irRating = null;
  let irDelta = 0;
  if (irDeltaMatch) {
    if (irDeltaMatch.length >= 3 && irDeltaMatch[2] !== undefined) {
      irRating = irDeltaMatch[1] ? Number(irDeltaMatch[1]) : null;
      irDelta = Number(irDeltaMatch[2]);
    } else {
      irDelta = Number(irDeltaMatch[1]);
    }
  }

  const startPos = posArrowMatch ? Number(posArrowMatch[1]) : startMatch ? Number(startMatch[1]) : null;
  const finishPos = posArrowMatch ? Number(posArrowMatch[2]) : finishMatch ? Number(finishMatch[1]) : null;
  const sof = sofMatch ? Number(sofMatch[1]) : null;
  const incidents = incMatch ? Number(incMatch[1]) : null;
  const laps = lapsMatch ? Number(lapsMatch[1]) : null;
  const sr = srMatch ? srMatch[1].trim() : null;
  const srDelta = srMatch && srMatch[2] ? Number(srMatch[2]) : null;

  const bestCandidate = clean.match(/\b(?:best(?:\s+lap)?|mejor\s+vuelta)\s*[:=]?\s*(\d{1,2}:[0-5]\d[.,]\d{2,3})/i);
  const avgCandidate = clean.match(/\b(?:avg|average|media)\s*(?:lap)?\s*[:=]?\s*(\d{1,2}:[0-5]\d[.,]\d{2,3})/i);
  const rawBestMs = bestCandidate ? parseLapTimeMs(bestCandidate[1]) : parseLapTimeMs(clean);
  const bestLapMs = rawBestMs && isRealisticRepostLap(carHit?.category || "GT3", `${track} ${clean}`, rawBestMs) ? rawBestMs : null;
  const rawAvgMs = avgCandidate ? parseLapTimeMs(avgCandidate[1]) : null;
  const avgLapMs = rawAvgMs && isRealisticRepostLap(carHit?.category || "GT3", `${track} ${clean}`, rawAvgMs) ? rawAvgMs : null;

  const carLabel = carHit ? carHit.model : "GT3 / Road";
  const dedupeKey = msg?.id
    ? `race:m:${msg.id}`
    : `race:${fnv1a(`${dayKey}|${series}|${track}|${carLabel}|${finishPos}|${irDelta}|${sof}`)}`;

  return {
    dedupeKey,
    timestampMs: validTs,
    dayKey,
    seasonKey,
    series,
    track,
    category: carHit?.category || "GT3",
    car: carLabel,
    startPos,
    finishPos,
    sof,
    irRating,
    irDelta: Number.isFinite(irDelta) ? irDelta : 0,
    sr,
    srDelta: Number.isFinite(srDelta) ? srDelta : null,
    incidents,
    laps,
    bestLapMs,
    bestLapFormatted: bestLapMs ? formatLapTimeMs(bestLapMs) : null,
    avgLapMs,
    avgLapFormatted: avgLapMs ? formatLapTimeMs(avgLapMs) : null,
  };
}

function aggregateBucket(list) {
  let netIrDelta = 0;
  let totalInc = 0;
  let incCount = 0;
  let sofSum = 0;
  let sofCount = 0;
  let finishSum = 0;
  let finishCount = 0;
  let bestFinish = null;
  let bestLapMs = null;
  let bestLapFormatted = null;
  let latestSr = null;

  const sorted = [...list].sort((a, b) => Number(a.timestampMs || 0) - Number(b.timestampMs || 0));
  for (const r of sorted) {
    netIrDelta += Number(r.irDelta || 0);
    if (Number.isFinite(r.incidents)) {
      totalInc += r.incidents;
      incCount++;
    }
    if (Number.isFinite(r.sof)) {
      sofSum += r.sof;
      sofCount++;
    }
    if (Number.isFinite(r.finishPos)) {
      finishSum += r.finishPos;
      finishCount++;
      if (bestFinish === null || r.finishPos < bestFinish) bestFinish = r.finishPos;
    }
    if (Number.isFinite(r.bestLapMs) && (bestLapMs === null || r.bestLapMs < bestLapMs)) {
      bestLapMs = r.bestLapMs;
      bestLapFormatted = r.bestLapFormatted || formatLapTimeMs(r.bestLapMs);
    }
    if (r.sr) latestSr = r.sr;
  }

  return {
    races: list.length,
    netIrDelta,
    avgSof: sofCount ? Math.round(sofSum / sofCount) : null,
    totalIncidents: totalInc,
    avgIncidents: incCount ? Number((totalInc / incCount).toFixed(2)) : null,
    bestFinish,
    avgFinish: finishCount ? Number((finishSum / finishCount).toFixed(1)) : null,
    latestSr,
    bestLapMs,
    bestLapFormatted,
  };
}

export function summarizeRaceReports(reports = []) {
  const list = Array.isArray(reports) ? reports : [];
  const byDayMap = new Map();
  const bySeasonMap = new Map();
  const byCarMap = new Map();

  for (const r of list) {
    if (!r) continue;
    const dk = r.dayKey || "unknown";
    const sk = r.seasonKey || "2027 S1";
    const ck = r.car || "GT3 / Road";
    if (!byDayMap.has(dk)) byDayMap.set(dk, []);
    byDayMap.get(dk).push(r);
    if (!bySeasonMap.has(sk)) bySeasonMap.set(sk, []);
    bySeasonMap.get(sk).push(r);
    if (!byCarMap.has(ck)) byCarMap.set(ck, []);
    byCarMap.get(ck).push(r);
  }

  const mapToObj = (m, sortDesc = false) =>
    Object.fromEntries(
      [...m.entries()]
        .sort(([a], [b]) => (sortDesc ? b.localeCompare(a) : a.localeCompare(b, "es")))
        .map(([k, v]) => [k, aggregateBucket(v)]),
    );

  return {
    d1Reads: 0,
    totalRaces: list.length,
    overall: aggregateBucket(list),
    byDay: mapToObj(byDayMap, true),
    bySeason: mapToObj(bySeasonMap, true),
    byCar: mapToObj(byCarMap, false),
  };
}

export async function recordRaceReport({ msg, store = null, maxReports = 300 } = {}) {
  const parsed = parseRaceReportMessage(msg);
  if (!parsed) return { ok: true, skipped: true, reason: "not_race_report", d1Reads: 0 };

  const prev = (store ? await store.get("race_reports_history").catch(() => null) : null) || [];
  const list = Array.isArray(prev) ? prev : [];
  if (list.some((r) => r?.dedupeKey === parsed.dedupeKey)) {
    return { ok: true, skipped: true, reason: "duplicate_race_report", dedupeKey: parsed.dedupeKey, d1Reads: 0 };
  }

  const next = [parsed, ...list].slice(0, maxReports);
  if (store) {
    await store.put("race_reports_history", next).catch(() => {});
  }
  return { ok: true, recorded: true, report: parsed, totalStored: next.length, d1Reads: 0 };
}
