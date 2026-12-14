import bopSnapshot from "../../public/data/reddit-bop-2027s1.json";
import bopLapsSnapshot from "../../public/data/bop-laps-snapshot.json";
import scheduleJson from "../../public/data/season_schedule_2027_s1.json";
import raceForumFeed from "../../public/data/race-forum-feed.json";
import {
  computeBopScoreAndTier,
  filterLapsByScope,
  formatDeltaSec,
  selectBestLapsByCategoryBrand,
  type BopLapRecord,
  type BopTrackOption,
} from "./bop-scoring";

export type BopCategoryId = "GT3" | "GTP" | "GT4" | "TCR";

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
  {
    id: "TCR",
    slug: "tcr",
    title: "TCR · 4 modelos (3+ marcas)",
    shortLabel: "TCR (4)",
    subtitle: "TCR Virtual Challenge · Tracción delantera",
    accent: "#F59E0B",
    seriesBadge: "TCR Road",
    brands: [
      { brand: "Audi", car: "Audi RS 3 LMS", logo: "/assets/brand/logos/logo-audi.svg" },
      { brand: "Honda", car: "Honda Civic Type R TCR", logo: "/assets/brand/logos/logo-honda.svg" },
      { brand: "Hyundai", car: "Hyundai Elantra N TC", logo: "/assets/brand/logos/logo-hyundai.svg" },
      { brand: "Hyundai", car: "Hyundai Veloster N TC", logo: "/assets/brand/logos/logo-hyundai.svg" },
    ],
  },
];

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
  const weekMeta = getActiveWeekScheduleMeta();
  const activeTracksByCat: Record<string, string> = {
    GT3: weekMeta.gtSprintTrack,
    GTP: weekMeta.imsaTrack,
    GT4: "",
    TCR: "",
  };
  const rawSnapshotLaps = Array.isArray((bopLapsSnapshot as { laps?: BopLapRecord[] })?.laps)
    ? (bopLapsSnapshot as { laps: BopLapRecord[] }).laps
    : [];
  const snapshotLaps = filterLapsByScope(rawSnapshotLaps, "season");
  const { bestByCatBrand, fastestByCat, selectedTrackByCat, tracksByCat } = selectBestLapsByCategoryBrand(
    snapshotLaps,
    activeTracksByCat,
  );

  return MULTI_BRAND_CATALOG.map((cat) => {
    const ref = fastestByCat[cat.id] || null;
    const availableTracks = tracksByCat[cat.id] || [];
    const activeTrack = selectedTrackByCat[cat.id] || ref?.track || activeTracksByCat[cat.id] || "Sin circuito activo";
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
  return ((raceForumFeed as any)?.items || [])
    .filter(
      (it: any) =>
        String(it?.source || "").toLowerCase() === "youtube" &&
        !EXCLUDED_EXTERNAL_RE.test(`${it?.title || ""} ${it?.summary || ""}`),
    )
    .slice(0, 4);
}
