import bopSnapshot from "../../public/data/reddit-bop-2027s1.json";
import bopLapsSnapshot from "../../public/data/bop-laps-snapshot.json";
import scheduleJson from "../../public/data/season_schedule_2027_s1.json";
import raceForumFeed from "../../public/data/race-forum-feed.json";
import { formatLapTimeMs } from "../../workers/muntru-bot/bop-laps.mjs";
import {
  computeBopScoreAndTier,
  filterLapsByScope,
  formatDeltaSec,
  selectBestLapsByCategoryBrand,
  type BopLapRecord,
  type BopTrackOption,
  type BopBestLap,
} from "./bop-scoring";

export type BopCategoryId = "GT3" | "GTP" | "GT4";

interface BopCarSnapshot {
  car: string;
  bopScore: number;
  bopTier: string;
  mentions: number;
  seriesCount27S1: number;
  profile: string;
  searchUrl: string;
  topThreads?: Array<{ title?: string; url?: string }>;
}

export interface BopEntry {
  category: BopCategoryId;
  brand: string;
  car: string;
  logo: string;
  bopScore: number | null;
  bopTier: string | null;
  mentions: number;
  topThreadUrl: string | null;
  searchUrl: string | null;
  lapFormatted: string | null;
  lapMs: number | null;
  variant: string | null;
  deltaText: string | null;
  isRef: boolean;
}

export interface BopCategoryData {
  id: BopCategoryId;
  slug: string;
  title: string;
  shortLabel: string;
  subtitle: string;
  accent: string;
  seriesBadge: string;
  activeTrack: string;
  availableTracks: BopTrackOption[];
  refSummary: string;
  entries: BopEntry[];
  /** True when the category had no lap this season and shows its latest bot lap from history. */
  fromHistory?: boolean;
}

const EXCLUDED_EXTERNAL_RE = /\b(hymo|vrs|cda|coach\s*dave|grid\s*and\s*go|p1doks|majors\s*garage|apex\s*racing\s*academy)\b/i;

const MULTI_BRAND_CATALOG: Array<{
  id: BopCategoryId;
  slug: string;
  title: string;
  shortLabel: string;
  subtitle: string;
  accent: string;
  seriesBadge: string;
  brands: Array<{ brand: string; car: string; logo: string }>;
}> = [
  {
    id: "GT3",
    slug: "gt3",
    title: "GT3 · 11 marcas",
    shortLabel: "GT3 (11)",
    subtitle: "GT Sprint (#E1251B) · IMSA (#0057B8) · NEC",
    accent: "#E1251B",
    seriesBadge: "GT Sprint / IMSA",
    brands: [
      { brand: "Acura", car: "Acura NSX GT3 EVO 22", logo: "/assets/brand/logos/logo-acura.svg" },
      { brand: "Aston Martin", car: "Aston Martin Vantage GT3 EVO", logo: "/assets/brand/logos/logo-aston.svg" },
      { brand: "Audi", car: "Audi R8 LMS EVO II GT3", logo: "/assets/brand/logos/logo-audi.svg" },
      { brand: "BMW", car: "BMW M4 GT3 EVO", logo: "/assets/brand/logos/logo-bmw.svg" },
      { brand: "Chevrolet", car: "Chevrolet Corvette Z06 GT3.R", logo: "/assets/brand/logos/logo-chevy.svg" },
      { brand: "Ferrari", car: "Ferrari 296 GT3", logo: "/assets/brand/logos/logo-ferrari.svg" },
      { brand: "Ford", car: "Ford Mustang GT3", logo: "/assets/brand/logos/logo-ford.svg" },
      { brand: "Lamborghini", car: "Lamborghini Temerario GT3", logo: "/assets/brand/logos/logo-lambo.svg" },
      { brand: "McLaren", car: "McLaren 720S GT3 EVO", logo: "/assets/brand/logos/logo-mclaren.svg" },
      { brand: "Mercedes-AMG", car: "Mercedes-AMG GT3 2020", logo: "/assets/brand/logos/logo-mercedes.svg" },
      { brand: "Porsche", car: "Porsche 911 GT3 R (992)", logo: "/assets/brand/logos/logo-porsche.webp" },
    ],
  },
  {
    id: "GTP",
    slug: "gtp",
    title: "GTP · 6 marcas",
    shortLabel: "GTP (6)",
    subtitle: "IMSA Prototipos (#0057B8) · Balance híbrido 2027 S1",
    accent: "#0057B8",
    seriesBadge: "IMSA",
    brands: [
      { brand: "Acura", car: "Acura ARX-06 GTP", logo: "/assets/brand/logos/logo-acura.svg" },
      { brand: "Aston Martin", car: "Aston Martin Valkyrie", logo: "/assets/brand/logos/logo-aston.svg" },
      { brand: "BMW", car: "BMW M Hybrid V8", logo: "/assets/brand/logos/logo-bmw.svg" },
      { brand: "Cadillac", car: "Cadillac V-Series.R GTP", logo: "/assets/brand/logos/logo-cadillac.svg" },
      { brand: "Ferrari", car: "Ferrari 499P", logo: "/assets/brand/logos/logo-ferrari.svg" },
      { brand: "Porsche", car: "Porsche 963", logo: "/assets/brand/logos/logo-porsche.webp" },
    ],
  },
  {
    id: "GT4",
    slug: "gt4",
    title: "GT4 · 6 marcas",
    shortLabel: "GT4 (6)",
    subtitle: "Sports Car Challenge · Clases multimarca Road",
    accent: "#10B981",
    seriesBadge: "GT4 Road",
    brands: [
      { brand: "Aston Martin", car: "Aston Martin Vantage GT4", logo: "/assets/brand/logos/logo-aston.svg" },
      { brand: "BMW", car: "BMW M4 G82 GT4", logo: "/assets/brand/logos/logo-bmw.svg" },
      { brand: "Ford", car: "Ford Mustang GT4", logo: "/assets/brand/logos/logo-ford.svg" },
      { brand: "McLaren", car: "McLaren 570S GT4", logo: "/assets/brand/logos/logo-mclaren.svg" },
      { brand: "Mercedes-AMG", car: "Mercedes-AMG GT4", logo: "/assets/brand/logos/logo-mercedes.svg" },
      { brand: "Porsche", car: "Porsche 718 Cayman GT4", logo: "/assets/brand/logos/logo-porsche.webp" },
    ],
  },
];

/** BoP rule: only categories with MORE than 3 distinct brands are published. */
export const MIN_BRANDS_EXCLUSIVE = 3;
function isMultiBrand(cat: { brands: Array<{ brand: string }> }): boolean {
  return new Set(cat.brands.map((b) => b.brand)).size > MIN_BRANDS_EXCLUSIVE;
}

const snapshotCars = (bopSnapshot as { cars?: Record<string, BopCarSnapshot> }).cars || {};

function findRedditMatch(carName: string): BopCarSnapshot | null {
  if (snapshotCars[carName]) return snapshotCars[carName];
  const norm = carName.toLowerCase().replace(/[^a-z0-9]/g, "");
  for (const [k, val] of Object.entries(snapshotCars)) {
    const kn = k.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (kn === norm || kn.includes(norm) || norm.includes(kn)) return val;
  }
  return null;
}

export function getAllBopCategories(): BopCategoryData[] {
  // Circuit per category comes from the latest lap recorded by Muntru Bot (Discord #laps), not the calendar.
  const rawSnapshotLaps = Array.isArray((bopLapsSnapshot as { laps?: BopLapRecord[] })?.laps)
    ? (bopLapsSnapshot as { laps: BopLapRecord[] }).laps
    : [];
  const seasonLaps = filterLapsByScope(rawSnapshotLaps, "season");
  const seasonSel = selectBestLapsByCategoryBrand(seasonLaps, {});
  // If a category has no lap in the current season, fall back to its latest lap recorded by the bot (histórico).
  const historySel = selectBestLapsByCategoryBrand(rawSnapshotLaps, {});
  const usesHistory = (id: string) => (seasonSel.tracksByCat[id] || []).length === 0;
  const selFor = (id: string) => (usesHistory(id) ? historySel : seasonSel);
  // Never mix: a category's best laps only come from the selection that owns its chosen track.
  const bestByCatBrand: Record<string, BopBestLap> = {};
  for (const cat of MULTI_BRAND_CATALOG) {
    const src = selFor(cat.id).bestByCatBrand;
    for (const [k, v] of Object.entries(src)) if (k.startsWith(cat.id + "::")) bestByCatBrand[k] = v;
  }
  const fastestByCat: Record<string, BopBestLap> = {};
  const selectedTrackByCat: Record<string, string> = {};
  const tracksByCat: Record<string, BopTrackOption[]> = {};
  const historyFallbackCats = new Set<string>();
  for (const cat of MULTI_BRAND_CATALOG) {
    const sel = selFor(cat.id);
    if (sel.fastestByCat[cat.id]) fastestByCat[cat.id] = sel.fastestByCat[cat.id];
    if (sel.selectedTrackByCat[cat.id]) selectedTrackByCat[cat.id] = sel.selectedTrackByCat[cat.id];
    tracksByCat[cat.id] = sel.tracksByCat[cat.id] || [];
    if (usesHistory(cat.id) && tracksByCat[cat.id].length > 0) historyFallbackCats.add(cat.id);
  }

  return MULTI_BRAND_CATALOG.filter(isMultiBrand).map((cat) => {
    const ref = fastestByCat[cat.id] || null;
    const availableTracks = tracksByCat[cat.id] || [];
    const activeTrack = selectedTrackByCat[cat.id] || ref?.track || "Sin circuito activo";
    const entries: BopEntry[] = [...cat.brands]
      .sort((a, b) => a.brand.localeCompare(b.brand, "es") || a.car.localeCompare(b.car, "es"))
      .map((item) => {
        const r = findRedditMatch(item.car);
        const validThread = (r?.topThreads || []).find(
          (t) => t?.url && !EXCLUDED_EXTERNAL_RE.test(String(t.title || "")),
        );
        const hit = bestByCatBrand[`${cat.id}::${item.brand}`] || null;
        const diffSec = hit && ref ? (hit.lapMs - ref.lapMs) / 1000 : null;
        const delta = diffSec !== null ? formatDeltaSec(diffSec) : null;
        const scored = diffSec !== null ? computeBopScoreAndTier(diffSec) : null;
        return {
          category: cat.id,
          brand: item.brand,
          car: item.car,
          logo: item.logo,
          bopScore: scored ? scored.bopScore : r ? r.bopScore : null,
          bopTier: scored ? scored.bopTier : r ? r.bopTier : null,
          mentions: r && Number(r.mentions) > 0 ? Number(r.mentions) : 0,
          topThreadUrl: validThread?.url ? String(validThread.url) : null,
          searchUrl: r && Number(r.mentions) > 0 ? r.searchUrl : null,
          lapFormatted: hit ? hit.lapFormatted : null,
          lapMs: hit ? hit.lapMs : null,
          variant: hit?.variant || null,
          deltaText: delta ? delta.deltaText : null,
          isRef: delta ? delta.isRef : false,
        };
      });
    return {
      ...cat,
      activeTrack,
      availableTracks,
      refSummary: ref ? `Ref. ${cat.id} (3.4k iR): ${ref.lapFormatted}` : "Ref. semana: sin registro",
      entries,
      fromHistory: historyFallbackCats.has(cat.id),
    };
  });
}

export function getBopCategoryBySlug(slug: string): BopCategoryData | null {
  const clean = String(slug || "").toLowerCase().trim();
  return getAllBopCategories().find((c) => c.slug === clean) || null;
}

export function getActiveWeekScheduleMeta() {
  const imsaSeries = (scheduleJson as any)?.series?.find(
    (s: any) => s.id === "imsa-iracing-series-by-go-fast-2027-season-1",
  );
  const gtSprintSeries = (scheduleJson as any)?.series?.find(
    (s: any) => s.id === "gt-sprint-series-by-simucube-2027-season-1",
  );
  return {
    imsaTrack: imsaSeries?.weeks?.find((w: any) => Number(w.week_num) === 1)?.track_name || "Watkins Glen International",
    gtSprintTrack: gtSprintSeries?.weeks?.find((w: any) => Number(w.week_num) === 1)?.track_name || "Autodromo Nazionale Monza",
  };
}

export function getYoutubeHotlaps() {
  const allHotlaps = ((raceForumFeed as any)?.items || [])
    .filter(
      (it: any) =>
        String(it?.source || "").toLowerCase() === "youtube" &&
        !EXCLUDED_EXTERNAL_RE.test(`${it?.title || ""} ${it?.summary || ""}`),
    );

  // Group by category from the title/series
  const categoryMap: Record<string, Array<{ it: any; lapMs?: number }>> = {};
  for (const it of allHotlaps) {
    const title = String(it?.title || "").toLowerCase();
    let cat: string = "GT3"; // default
    if (/formula.?4|f4|fia.?f4/i.test(title)) cat = "Formula";
    else if (/gtp|imsa.*prototype|hypercar|lmdh/i.test(title)) cat = "GTP";
    else if (/gt4|sports?.?car|challenge/i.test(title)) cat = "GT4";
    else cat = "GT3";
    if (!categoryMap[cat]) categoryMap[cat] = [];
    const lapMatch = String(it?.summary || "").match(/(\d{1,2}[:][0-5]\d[.,]\d{2,3})/);
    const lapMs = lapMatch ? Number(lapMatch[1].replace(".", "").replace(",", ".")) : undefined;
    categoryMap[cat].push({ it, lapMs });
  }

  // Select at least 1 hotlap per category, prioritizing the "meta" car (most common/featured)
  const result: Array<{ category: string; videoId: string; title: string; lapFormatted: string | null }> = [];
  // BoP only publishes GT3, GTP and GT4: never surface Formula/F4 hotlaps on /bop/.
  const priorityOrder = ["GT3", "GTP", "GT4"];

  for (const cat of priorityOrder) {
    const entries = categoryMap[cat] || [];
    // Filter entries with valid lap times
    const validEntries = entries.filter((e) => e.lapMs !== undefined && e.lapMs > 0);
    if (validEntries.length === 0) {
      // Fallback: use any entry even without lap time
      if (entries.length > 0) {
        const entry = entries[0];
        result.push({
          category: cat,
          videoId: entry.it?.id || entry.it?.videoId || "",
          title: entry.it?.title || "Sin título",
          lapFormatted: null,
        });
      }
    } else {
      // Sort by fastest lap time (meta = fastest/most representative)
      validEntries.sort((a, b) => (a.lapMs || Infinity) - (b.lapMs || Infinity));
      const meta = validEntries[0];
      result.push({
        category: cat,
        videoId: meta.it?.id || meta.it?.videoId || "",
        title: meta.it?.title || "Sin título",
        lapFormatted: formatLapTimeMs(meta.lapMs),
      });
    }
  }

  // Also include any extra categories that have hotlaps but weren't in the priority order
  for (const [cat, entries] of Object.entries(categoryMap)) {
    if (cat === "Formula") continue;
    if (!priorityOrder.includes(cat)) {
      const validEntries = entries.filter((e) => e.lapMs !== undefined && e.lapMs > 0);
      if (validEntries.length > 0) {
        validEntries.sort((a, b) => (a.lapMs || Infinity) - (b.lapMs || Infinity));
        const meta = validEntries[0];
        result.push({
          category: cat,
          videoId: meta.it?.id || meta.it?.videoId || "",
          title: meta.it?.title || "Sin título",
          lapFormatted: formatLapTimeMs(meta.lapMs),
        });
      }
    }
  }

  return result;
}
