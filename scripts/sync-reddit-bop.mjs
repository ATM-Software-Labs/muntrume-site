#!/usr/bin/env node
/**
 * Syncs public r/iRacing community threads & BoP / setup analysis into
 * public/data/reddit-bop-2027s1.json (static JSON, 0 Cloudflare D1 reads).
 * Gracefully degrades on rate-limit/network errors without breaking builds.
 */

import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const OUT_FILE = path.join(ROOT, "public", "data", "reddit-bop-2027s1.json");
const SCHEDULE_FILE = path.join(ROOT, "public", "assets", "data", "season_schedule_2027_s1.json");

const USER_AGENT = "MuntrumeMotorsport-BoP-Tracker/1.0 (+https://eu.muntru.me/calendar/)";

const TRACKED_CARS = [
  { car: "BMW M4 GT3 EVO", rx: /bmw\s*m4\s*gt3|m4\s*gt3/i, baseBop: 92, profile: "Sprint + Endurance + Special Events", category: "SPORTS CAR" },
  { car: "Ferrari 296 GT3", rx: /ferrari\s*296\s*gt3|296\s*gt3/i, baseBop: 90, profile: "Sprint + Endurance + Special Events", category: "SPORTS CAR" },
  { car: "McLaren 720S GT3 EVO", rx: /mclaren\s*720s|720s\s*gt3/i, baseBop: 91, profile: "Sprint + Endurance + Special Events", category: "SPORTS CAR" },
  { car: "Porsche 911 GT3 R (992)", rx: /porsche.*992.*gt3|911\s*gt3\s*r/i, baseBop: 91, profile: "Sprint + Endurance + Special Events", category: "SPORTS CAR" },
  { car: "Ford Mustang GT3", rx: /mustang\s*gt3/i, baseBop: 88, profile: "Sprint + Endurance + Special Events", category: "SPORTS CAR" },
  { car: "Mercedes-AMG GT3 2020", rx: /mercedes.*gt3|amg\s*gt3/i, baseBop: 86, profile: "Sprint + Endurance + Special Events", category: "SPORTS CAR" },
  { car: "Audi R8 LMS EVO II GT3", rx: /audi\s*r8.*gt3|r8\s*lms/i, baseBop: 85, profile: "Sprint + Endurance", category: "SPORTS CAR" },
  { car: "Chevrolet Corvette Z06 GT3.R", rx: /corvette\s*z06|z06\s*gt3/i, baseBop: 86, profile: "Sprint + Endurance + Special Events", category: "SPORTS CAR" },
  { car: "Aston Martin Vantage GT3 EVO", rx: /aston.*gt3|vantage\s*gt3/i, baseBop: 87, profile: "Sprint + Endurance + Special Events", category: "SPORTS CAR" },
  { car: "Acura NSX GT3 EVO 22", rx: /acura\s*nsx|nsx\s*gt3/i, baseBop: 84, profile: "Sprint + Endurance", category: "SPORTS CAR" },
  { car: "Lamborghini Temerario GT3", rx: /temerario|lamborghini.*gt3|huracan\s*gt3/i, baseBop: 87, profile: "Sprint + Endurance", category: "SPORTS CAR" },
  { car: "Porsche 911 Cup (992.2)", rx: /porsche\s*cup|992\.?2\s*cup|pcup/i, baseBop: 89, profile: "Porsche Cup + Endurance + Special Events", category: "SPORTS CAR" },
  { car: "Ligier JS P320", rx: /ligier|lmp3|p320/i, baseBop: 86, profile: "Falken Tyre + Endurance Multiclase", category: "SPORTS CAR" },
  { car: "Dallara P217", rx: /p217|lmp2/i, baseBop: 88, profile: "IMSA Multiclase + Endurance + Special Events", category: "SPORTS CAR" },
  { car: "Cadillac V-Series.R GTP", rx: /cadillac.*gtp|v-?series\.?r/i, baseBop: 89, profile: "IMSA GTP + Endurance + Special Events", category: "SPORTS CAR" },
  { car: "Porsche 963 GTP", rx: /porsche\s*963|963\s*gtp/i, baseBop: 88, profile: "IMSA GTP + Endurance + Special Events", category: "SPORTS CAR" },
  { car: "BMW M Hybrid V8 (Evo)", rx: /bmw.*hybrid\s*v8|lmdh/i, baseBop: 87, profile: "IMSA GTP + Endurance + Special Events", category: "SPORTS CAR" },
  { car: "Acura ARX-06 GTP", rx: /arx-?06/i, baseBop: 87, profile: "IMSA GTP + Endurance", category: "SPORTS CAR" },
  { car: "Ferrari 499P", rx: /499p/i, baseBop: 88, profile: "IMSA GTP + Endurance + Special Events", category: "SPORTS CAR" },
  { car: "Aston Martin Valkyrie AMR-LMH", rx: /valkyrie/i, baseBop: 86, profile: "IMSA GTP + Endurance", category: "SPORTS CAR" },
  { car: "FIA F4", rx: /\bf4\b|fia\s*f4|ir-?04/i, baseBop: 90, profile: "Formula D + Regionales + Open/Fixed", category: "FORMULA CAR" },
  { car: "Super Formula Lights", rx: /super\s*formula\s*lights|\bsfl\b/i, baseBop: 91, profile: "Formula C + Open/Fixed + Special Events", category: "FORMULA CAR" },
  { car: "Dallara F3", rx: /dallara\s*f3|\bf3\b/i, baseBop: 85, profile: "Formula C Clásica", category: "FORMULA CAR" },
  { car: "Super Formula SF23 - Honda", rx: /super\s*formula|sf23/i, baseBop: 87, profile: "Formula B Open/Fixed", category: "FORMULA CAR" },
];

const TOPIC_RX = /\b(bop|balance of performance|gt3|gt4|lmp2|lmp3|gtp|formula|f4|sfl|porsche cup|pcup|setup|setups|2027\s*s1|2027\s*season\s*1|season\s*1|meta|tier list|which car|what car)\b/i;
const POS_RX = /\b(best|great|meta|strong|op|fast|love|planted|safe|stable|recommend|worth|top|competitive|quick)\b/i;
const NEG_RX = /\b(slow|nerf|nerfed|broken|terrible|worst|undriveable|snap|dead|awful|struggl|bad bop)\b/i;

function count27S1Series() {
  const counts = new Map();
  if (!fs.existsSync(SCHEDULE_FILE)) return counts;
  try {
    const data = JSON.parse(fs.readFileSync(SCHEDULE_FILE, "utf8"));
    for (const s of data.series || []) {
      for (const c of s.cars || []) {
        const key = String(c || "").trim().toLowerCase();
        if (!key) continue;
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    }
  } catch {}
  return counts;
}

async function fetchRedditJson(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9000);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const seriesCounts = count27S1Series();
  const endpoints = [
    "https://www.reddit.com/r/iRacing/hot.json?limit=50&raw_json=1",
    "https://www.reddit.com/r/iRacing/search.json?q=BoP+OR+GT3+OR+GTP+OR+2027+OR+setup&restrict_sr=1&sort=new&t=month&limit=50&raw_json=1",
  ];

  const seenIds = new Set();
  const threads = [];
  let liveFetched = false;

  for (const url of endpoints) {
    const json = await fetchRedditJson(url);
    const children = json?.data?.children;
    if (!Array.isArray(children)) continue;
    liveFetched = true;
    for (const ch of children) {
      const d = ch?.data;
      if (!d || !d.id || seenIds.has(d.id)) continue;
      seenIds.add(d.id);
      const text = `${d.title || ""} ${d.link_flair_text || ""} ${(d.selftext || "").slice(0, 400)}`;
      if (!TOPIC_RX.test(text)) continue;
      threads.push({
        id: d.id,
        title: String(d.title || "").trim().slice(0, 140),
        flair: String(d.link_flair_text || "r/iRacing").trim(),
        url: `https://www.reddit.com${d.permalink || ""}`,
        score: Number(d.score || 0),
        comments: Number(d.num_comments || 0),
        createdUtc: Number(d.created_utc || 0),
        snippet: String(d.selftext || "").replace(/\s+/g, " ").trim().slice(0, 180),
        _full: text,
      });
    }
  }

  let prevData = null;
  if (fs.existsSync(OUT_FILE)) {
    try { prevData = JSON.parse(fs.readFileSync(OUT_FILE, "utf8")); } catch {}
  }

  // If Reddit rate-limited us and we already have a cached live dataset, keep threads from previous sync
  const effectiveThreads = threads.length > 0 ? threads : (prevData?.featuredThreads || []);

  const carsOut = {};
  for (const spec of TRACKED_CARS) {
    const matched = effectiveThreads.filter((t) => spec.rx.test(t._full || `${t.title} ${t.snippet || ""}`));
    let pos = 0;
    let neg = 0;
    for (const t of matched) {
      const txt = t._full || `${t.title} ${t.snippet || ""}`;
      if (POS_RX.test(txt)) pos++;
      if (NEG_RX.test(txt)) neg++;
    }
    const delta = Math.max(-6, Math.min(8, pos * 2 - neg * 2 + Math.min(4, matched.length)));
    const bopScore = Math.max(70, Math.min(99, spec.baseBop + delta));
    const bopTier = bopScore >= 90 ? "S" : bopScore >= 85 ? "A" : "B";
    const sentiment = pos > neg ? "positivo" : neg > pos ? "mixto" : "equilibrado";
    const seriesCount27S1 = seriesCounts.get(spec.car.toLowerCase()) || 0;

    carsOut[spec.car] = {
      car: spec.car,
      category: spec.category,
      bopScore,
      bopTier,
      bopLabel: bopTier === "S" ? "BoP S-Tier · Consenso r/iRacing" : bopTier === "A" ? "BoP A-Tier · Competitivo" : "BoP B-Tier · Situacional",
      mentions: matched.length,
      sentiment,
      seriesCount27S1,
      profile: spec.profile,
      searchUrl: `https://www.reddit.com/r/iRacing/search/?q=${encodeURIComponent(spec.car + " BoP")}&restrict_sr=1&sort=new`,
      topThreads: matched
        .sort((a, b) => (b.score + b.comments) - (a.score + a.comments))
        .slice(0, 3)
        .map(({ id, title, flair, url, score, comments, createdUtc }) => ({
          id, title, flair, url, score, comments, createdUtc,
        })),
    };
  }

  const featuredThreads = effectiveThreads
    .sort((a, b) => (b.score + b.comments * 2) - (a.score + a.comments * 2))
    .slice(0, 12)
    .map(({ id, title, flair, url, score, comments, createdUtc }) => ({
      id, title, flair, url, score, comments, createdUtc,
    }));

  const payload = {
    schemaVersion: 1,
    season: "2027 Season 1",
    source: "r/iRacing",
    sourceUrl: "https://www.reddit.com/r/iRacing/",
    ttlHours: 4,
    liveFetched,
    lastSyncedAt: new Date().toISOString(),
    threadsAnalyzed: effectiveThreads.length,
    cars: carsOut,
    featuredThreads,
  };

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(payload, null, 2) + "\n", "utf8");
  console.log(`[sync-reddit-bop] Wrote ${OUT_FILE} (liveFetched=${liveFetched}, threads=${effectiveThreads.length}, cars=${Object.keys(carsOut).length})`);
}

main().catch((err) => {
  console.warn("[sync-reddit-bop] Non-fatal error:", err?.message || err);
  process.exit(0);
});
