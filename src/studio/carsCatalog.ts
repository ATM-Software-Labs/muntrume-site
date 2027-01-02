/**
 * Muntrume Motorsport · Typed Car Registry, Heuristic Folder/ZIP Detector & Class Fallback Presets.
 * 100% local-first (IndexedDB / localStorage). Zero external network calls.
 */

export type StudioCarClass = "Cup" | "GT3" | "GT4" | "GTP" | "Fórmula" | "Custom";

export interface StudioCarEntry {
  carId: string;
  displayName: string;
  class: StudioCarClass;
  brand: string;
  iRacingFolderHint: string;
  defaultResolution: 2048 | 4096;
  aliases: string[];
  /** True when iRacing dynamically stamps official number plates (e.g. Porsche Cup 992.2) */
  hasDynamicSimNumberPlates: boolean;
  /** Minimum internal safe-zone margin (0.15 = 15%) for MUNTRUME & Liveryhaus decals */
  defaultSafeMargin: number;
  needsUvCalibration?: boolean;
}

export const CLASS_UV_FALLBACK_CAR: Record<StudioCarClass, string> = {
  Cup: "porsche_911_cup_992_2",
  GT4: "mclaren_570s_gt4",
  GT3: "ferrari_296_gt3",
  GTP: "porsche_963_gtp",
  "Fórmula": "formula_ir04",
  Custom: "ferrari_296_gt3",
};

export const STUDIO_CARS_CATALOG: StudioCarEntry[] = [
  // ─── CUP ───
  {
    carId: "porsche_911_cup_992_2",
    displayName: "Porsche 911 Cup (992.2)",
    class: "Cup",
    brand: "Porsche",
    iRacingFolderHint: "porsche9922cup",
    defaultResolution: 2048,
    aliases: [
      "992.2",
      "992_2",
      "cup_992_2",
      "porsche_cup",
      "porsche_992_2_cup",
      "porsche9922cup",
      "porsche_911_cup_9922",
      "911_cup_992_2",
      "porsche_cup_992_2",
    ],
    hasDynamicSimNumberPlates: true,
    defaultSafeMargin: 0.15,
  },
  {
    carId: "porsche_911_gt3_cup_992_1",
    displayName: "Porsche 911 GT3 Cup (992.1)",
    class: "Cup",
    brand: "Porsche",
    iRacingFolderHint: "porsche992cup",
    defaultResolution: 2048,
    aliases: [
      "992.1",
      "992_1",
      "cup_992_1",
      "porsche_992_cup",
      "porsche992cup",
      "porsche_911_cup",
      "porsche911cup",
      "porsche_gt3_cup_992",
    ],
    hasDynamicSimNumberPlates: true,
    defaultSafeMargin: 0.15,
  },
  {
    carId: "ferrari_296_challenge",
    displayName: "Ferrari 296 Challenge",
    class: "Cup",
    brand: "Ferrari",
    iRacingFolderHint: "ferrari296challenge",
    defaultResolution: 2048,
    aliases: ["ferrari296challenge", "296_challenge"],
    hasDynamicSimNumberPlates: true,
    defaultSafeMargin: 0.15,
  },

  // ─── GT3 ───
  {
    carId: "mclaren_720s_gt3_evo",
    displayName: "McLaren 720S GT3 EVO",
    class: "GT3",
    brand: "McLaren",
    iRacingFolderHint: "mclaren720sgt3",
    defaultResolution: 2048,
    aliases: ["mclaren720sgt3", "mclaren_720s_evo_gt3", "mclaren_720s_gt3", "720s_gt3_evo", "720s_gt3"],
    hasDynamicSimNumberPlates: true,
    defaultSafeMargin: 0.15,
  },
  {
    carId: "aston_martin_vantage_gt3_evo",
    displayName: "Aston Martin Vantage GT3 EVO",
    class: "GT3",
    brand: "Aston Martin",
    iRacingFolderHint: "amvantageevogt3",
    defaultResolution: 2048,
    aliases: [
      "amvantageevogt3",
      "aston_martin_vantage_evo_gt3",
      "astonmartinvantagegt3",
      "vantage_gt3_evo",
      "am_vantage_gt3",
    ],
    hasDynamicSimNumberPlates: true,
    defaultSafeMargin: 0.15,
  },
  {
    carId: "chevrolet_corvette_z06_gt3_r",
    displayName: "Chevrolet Corvette Z06 GT3.R",
    class: "GT3",
    brand: "Chevrolet",
    iRacingFolderHint: "chevyvettez06rgt3",
    defaultResolution: 2048,
    aliases: [
      "chevyvettez06rgt3",
      "chevrolet_corvette_z06_gt3r",
      "corvette_z06_gt3r",
      "corvette_z06_gt3",
      "c8_gt3",
      "z06_gt3",
    ],
    hasDynamicSimNumberPlates: true,
    defaultSafeMargin: 0.15,
  },
  {
    carId: "ferrari_296_gt3",
    displayName: "Ferrari 296 GT3",
    class: "GT3",
    brand: "Ferrari",
    iRacingFolderHint: "ferrari296gt3",
    defaultResolution: 2048,
    aliases: ["ferrari296gt3", "296_gt3", "296gt3"],
    hasDynamicSimNumberPlates: true,
    defaultSafeMargin: 0.15,
  },
  {
    carId: "ford_mustang_gt3",
    displayName: "Ford Mustang GT3",
    class: "GT3",
    brand: "Ford",
    iRacingFolderHint: "fordmustanggt3",
    defaultResolution: 2048,
    aliases: ["fordmustanggt3", "mustang_gt3", "mustanggt3"],
    hasDynamicSimNumberPlates: true,
    defaultSafeMargin: 0.15,
  },
  {
    carId: "bmw_m4_gt3",
    displayName: "BMW M4 GT3",
    class: "GT3",
    brand: "BMW",
    iRacingFolderHint: "bmwm4gt3",
    defaultResolution: 2048,
    aliases: ["bmwm4gt3", "bmw_m4_gt3_evo", "m4_gt3"],
    hasDynamicSimNumberPlates: true,
    defaultSafeMargin: 0.15,
  },
  {
    carId: "porsche_911_gt3_r",
    displayName: "Porsche 911 GT3 R (992)",
    class: "GT3",
    brand: "Porsche",
    iRacingFolderHint: "porsche992rgt3",
    defaultResolution: 2048,
    aliases: ["porsche992rgt3", "porsche_992r_gt3", "porsche_911r_gt3", "porsche_911_gt3_r_992", "992_gt3_r"],
    hasDynamicSimNumberPlates: true,
    defaultSafeMargin: 0.15,
  },
  {
    carId: "mercedes_amg_gt3_2020",
    displayName: "Mercedes-AMG GT3 (2020)",
    class: "GT3",
    brand: "Mercedes-AMG",
    iRacingFolderHint: "mercedesamgevogt3",
    defaultResolution: 2048,
    aliases: ["mercedesamgevogt3", "mercedes_amg_evo_gt3", "mercedes_amg_gt3", "amg_gt3_2020", "amg_gt3"],
    hasDynamicSimNumberPlates: true,
    defaultSafeMargin: 0.15,
  },
  {
    carId: "lamborghini_huracan_gt3_evo",
    displayName: "Lamborghini Huracán GT3 EVO",
    class: "GT3",
    brand: "Lamborghini",
    iRacingFolderHint: "lamborghinievogt3",
    defaultResolution: 2048,
    aliases: ["lamborghinievogt3", "lamborghini_evo_gt3", "huracan_gt3"],
    hasDynamicSimNumberPlates: true,
    defaultSafeMargin: 0.15,
  },
  {
    carId: "lamborghini_temerario_gt3",
    displayName: "Lamborghini Temerario GT3",
    class: "GT3",
    brand: "Lamborghini",
    iRacingFolderHint: "lamborghinitemerariogt3",
    defaultResolution: 2048,
    aliases: ["lamborghinitemerariogt3", "temerario_gt3"],
    hasDynamicSimNumberPlates: true,
    defaultSafeMargin: 0.15,
  },
  {
    carId: "audi_r8_lms_evo_ii_gt3",
    displayName: "Audi R8 LMS EVO II GT3",
    class: "GT3",
    brand: "Audi",
    iRacingFolderHint: "audir8lmsevo2gt3",
    defaultResolution: 2048,
    aliases: ["audir8lmsevo2gt3", "audi_r8_lms_evo2_gt3", "audi_r8_lms_gt3", "r8_gt3"],
    hasDynamicSimNumberPlates: true,
    defaultSafeMargin: 0.15,
  },
  {
    carId: "acura_nsx_gt3_evo22",
    displayName: "Acura NSX GT3 EVO 22",
    class: "GT3",
    brand: "Acura",
    iRacingFolderHint: "acuransxevo22gt3",
    defaultResolution: 2048,
    aliases: ["acuransxevo22gt3", "acura_nsx_evo22_gt3", "nsx_gt3"],
    hasDynamicSimNumberPlates: true,
    defaultSafeMargin: 0.15,
  },

  // ─── GT4 ───
  {
    carId: "bmw_m4_g82_gt4_evo",
    displayName: "BMW M4 G82 GT4 EVO",
    class: "GT4",
    brand: "BMW",
    iRacingFolderHint: "bmwm4evogt4",
    defaultResolution: 2048,
    aliases: ["bmwm4evogt4", "bmw_m4_evo_gt4", "bmwm4gt4", "bmw_m4_gt4", "m4_g82_gt4", "m4_gt4_evo"],
    hasDynamicSimNumberPlates: true,
    defaultSafeMargin: 0.15,
  },
  {
    carId: "mclaren_570s_gt4",
    displayName: "McLaren 570S GT4",
    class: "GT4",
    brand: "McLaren",
    iRacingFolderHint: "mclaren570sgt4",
    defaultResolution: 2048,
    aliases: ["mclaren570sgt4", "570s_gt4", "mclaren_720s_gt4", "mclaren_gt4"],
    hasDynamicSimNumberPlates: true,
    defaultSafeMargin: 0.15,
  },
  {
    carId: "porsche_718_cayman_gt4",
    displayName: "Porsche 718 Cayman GT4 Clubsport",
    class: "GT4",
    brand: "Porsche",
    iRacingFolderHint: "porsche718gt4",
    defaultResolution: 2048,
    aliases: ["porsche718gt4", "porsche_718_gt4", "718_gt4", "cayman_gt4"],
    hasDynamicSimNumberPlates: true,
    defaultSafeMargin: 0.15,
  },
  {
    carId: "aston_martin_vantage_gt4",
    displayName: "Aston Martin Vantage GT4",
    class: "GT4",
    brand: "Aston Martin",
    iRacingFolderHint: "amvantagegt4",
    defaultResolution: 2048,
    aliases: ["amvantagegt4", "vantage_gt4"],
    hasDynamicSimNumberPlates: true,
    defaultSafeMargin: 0.15,
  },
  {
    carId: "ford_mustang_gt4",
    displayName: "Ford Mustang GT4",
    class: "GT4",
    brand: "Ford",
    iRacingFolderHint: "fordmustanggt4",
    defaultResolution: 2048,
    aliases: ["fordmustanggt4", "mustang_gt4"],
    hasDynamicSimNumberPlates: true,
    defaultSafeMargin: 0.15,
  },

  // ─── GTP ───
  {
    carId: "porsche_963_gtp",
    displayName: "Porsche 963 GTP",
    class: "GTP",
    brand: "Porsche",
    iRacingFolderHint: "porsche963gtp",
    defaultResolution: 2048,
    aliases: ["porsche963gtp", "963_gtp"],
    hasDynamicSimNumberPlates: true,
    defaultSafeMargin: 0.15,
  },
  {
    carId: "ferrari_499p",
    displayName: "Ferrari 499P",
    class: "GTP",
    brand: "Ferrari",
    iRacingFolderHint: "ferrari499p",
    defaultResolution: 2048,
    aliases: ["ferrari499p", "499p"],
    hasDynamicSimNumberPlates: true,
    defaultSafeMargin: 0.15,
  },
  {
    carId: "cadillac_v_series_r_gtp",
    displayName: "Cadillac V-Series.R GTP",
    class: "GTP",
    brand: "Cadillac",
    iRacingFolderHint: "cadillacvseriesrgtp",
    defaultResolution: 2048,
    aliases: ["cadillacvseriesrgtp", "cadillac_vseriesr_gtp", "cadillac_gtp"],
    hasDynamicSimNumberPlates: true,
    defaultSafeMargin: 0.15,
  },
  {
    carId: "bmw_m_hybrid_v8",
    displayName: "BMW M Hybrid V8",
    class: "GTP",
    brand: "BMW",
    iRacingFolderHint: "bmwlmdh",
    defaultResolution: 2048,
    aliases: ["bmwlmdh", "bmw_lmdh", "m_hybrid_v8"],
    hasDynamicSimNumberPlates: true,
    defaultSafeMargin: 0.15,
  },
  {
    carId: "acura_arx_06_gtp",
    displayName: "Acura ARX-06 GTP",
    class: "GTP",
    brand: "Acura",
    iRacingFolderHint: "acuraarx06gtp",
    defaultResolution: 2048,
    aliases: ["acuraarx06gtp", "acura_arx06_gtp", "arx06_gtp"],
    hasDynamicSimNumberPlates: true,
    defaultSafeMargin: 0.15,
  },
  {
    carId: "aston_martin_valkyrie_gtp",
    displayName: "Aston Martin Valkyrie GTP",
    class: "GTP",
    brand: "Aston Martin",
    iRacingFolderHint: "amvalkyriegtp",
    defaultResolution: 2048,
    aliases: ["amvalkyriegtp", "valkyrie_gtp"],
    hasDynamicSimNumberPlates: true,
    defaultSafeMargin: 0.15,
  },

  // ─── FÓRMULA ───
  {
    carId: "formula_ir04",
    displayName: "FIA F4 (Formula iR-04)",
    class: "Fórmula",
    brand: "FIA F4",
    iRacingFolderHint: "formulair04",
    defaultResolution: 2048,
    aliases: ["formulair04", "fia_f4", "f4"],
    hasDynamicSimNumberPlates: true,
    defaultSafeMargin: 0.15,
  },
  {
    carId: "dallara_f3",
    displayName: "Dallara F3",
    class: "Fórmula",
    brand: "Dallara",
    iRacingFolderHint: "dallaraf3",
    defaultResolution: 2048,
    aliases: ["dallaraf3", "f3"],
    hasDynamicSimNumberPlates: true,
    defaultSafeMargin: 0.15,
  },
];

const STORAGE_RECENT_CARS = "mmt_skins_recent_cars_v1";
const STORAGE_FAV_CARS = "mmt_skins_fav_cars_v1";

/**
 * Strips template prefixes, extensions, version tags and normalizes into a snake_case slug.
 */
export function normalizeRawCarToken(rawName: string): string {
  return String(rawName || "")
    .trim()
    .toLowerCase()
    .replace(/\.(psd|xcf|tga|png|jpg|jpeg|webp|zip|json|glb|gltf)$/i, "")
    .replace(/^(template|car|wireframe|shell|guide|decal|spec|num|mask)[_\-\s]+/gi, "")
    .replace(/[_\-\s]+(cascaron|wireframe|guide|template|decal|spec|num|mask|v\d+|2048|4096)$/gi, "")
    .replace(/[.\-\s]+/g, "_")
    .replace(/[^a-z0-9_]/g, "")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
}

function compactKey(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function inferClassFromSlug(slug: string): StudioCarClass {
  if (/(cup|challenge|992_2|992_1)/.test(slug)) return "Cup";
  if (/(gt4|570s|718)/.test(slug)) return "GT4";
  if (/(gt3|296|720s|z06|vantage|mustang|huracan|temerario|amg)/.test(slug)) return "GT3";
  if (/(gtp|lmdh|499p|963|arx|valkyrie|hypercar|hybrid_v8)/.test(slug)) return "GTP";
  if (/(formula|f4|f3|sf23|sfl|indy|dallara_ir|dallara_f|mp4_30|vee)/.test(slug)) return "Fórmula";
  return "Custom";
}

function titleFromSlug(slug: string): string {
  return slug
    .replace(/^custom_/, "")
    .split("_")
    .filter(Boolean)
    .map((w) => {
      if (/^(gt3|gt4|gtp|bmw|amg|fia|f3|f4|evo|r|z06|lms|nsx|arx|lmdh|v8)$/i.test(w)) return w.toUpperCase();
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join(" ");
}

/**
 * Heuristically matches a folder/ZIP/file name or natural prompt token against STUDIO_CARS_CATALOG.
 * If unknown, returns a valid `custom_<slug>` entry with `class: "Custom"` and `needsUvCalibration: true`
 * so no newly added car template is ever hidden.
 */
export function detectCarFromName(rawName: string): StudioCarEntry {
  const norm = normalizeRawCarToken(rawName);
  const comp = compactKey(norm);

  if (!norm) {
    return STUDIO_CARS_CATALOG.find((c) => c.carId === "ferrari_296_gt3") || STUDIO_CARS_CATALOG[0];
  }

  // 1. Exact carId / iRacingFolderHint / alias match
  for (const car of STUDIO_CARS_CATALOG) {
    if (
      car.carId === norm ||
      compactKey(car.carId) === comp ||
      compactKey(car.iRacingFolderHint) === comp ||
      car.aliases.some((a) => normalizeRawCarToken(a) === norm || compactKey(a) === comp)
    ) {
      return car;
    }
  }

  // 2. Partial phrase match (longest alias/name wins to keep 992.2 distinct from 992.1 and 720S GT3 distinct from 570S GT4)
  let bestCar: StudioCarEntry | null = null;
  let bestScore = 0;
  for (const car of STUDIO_CARS_CATALOG) {
    const candidates = [car.carId, car.displayName, car.iRacingFolderHint, ...car.aliases];
    for (const cand of candidates) {
      const cc = compactKey(cand);
      if (cc.length >= 4 && (comp.includes(cc) || cc.includes(comp))) {
        const score = Math.min(cc.length, comp.length) * 2 - Math.abs(cc.length - comp.length);
        if (score > bestScore) {
          bestScore = score;
          bestCar = car;
        }
      }
    }
  }
  if (bestCar && bestScore >= 6) {
    return bestCar;
  }

  const customSlug = norm.startsWith("custom_") ? norm : `custom_${norm}`;
  return {
    carId: customSlug,
    displayName: titleFromSlug(norm),
    class: "Custom",
    brand: titleFromSlug(norm).split(" ")[0] || "Custom",
    iRacingFolderHint: comp,
    defaultResolution: 2048,
    aliases: [norm, comp],
    hasDynamicSimNumberPlates: false,
    defaultSafeMargin: 0.15,
    needsUvCalibration: true,
  };
}

export function getStudioCarById(carId: string): StudioCarEntry {
  const exact = STUDIO_CARS_CATALOG.find((c) => c.carId === carId);
  if (exact) return exact;
  return detectCarFromName(carId);
}

export function getFallbackCarIdForClass(carClass: StudioCarClass | string): string {
  return CLASS_UV_FALLBACK_CAR[carClass as StudioCarClass] || CLASS_UV_FALLBACK_CAR.Custom;
}

export function filterStudioCars(
  cars: StudioCarEntry[],
  opts: { classFilter?: "Todos" | StudioCarClass; query?: string; recentIds?: string[]; favoriteIds?: string[] } = {},
): StudioCarEntry[] {
  const cls = opts.classFilter || "Todos";
  const q = String(opts.query || "").trim().toLowerCase();
  const favSet = new Set(opts.favoriteIds || []);
  const recList = opts.recentIds || [];

  const filtered = cars.filter((car) => {
    if (cls !== "Todos" && car.class !== cls) return false;
    if (q) {
      const hay = `${car.displayName} ${car.carId} ${car.brand} ${car.class} ${car.aliases.join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return filtered.sort((a, b) => {
    const aFav = favSet.has(a.carId) ? 0 : 1;
    const bFav = favSet.has(b.carId) ? 0 : 1;
    if (aFav !== bFav) return aFav - bFav;
    const aRec = recList.indexOf(a.carId);
    const bRec = recList.indexOf(b.carId);
    if (aRec !== -1 || bRec !== -1) {
      if (aRec === -1) return 1;
      if (bRec === -1) return -1;
      return aRec - bRec;
    }
    return a.displayName.localeCompare(b.displayName);
  });
}

export function loadRecentCarIds(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_RECENT_CARS);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function saveRecentCarId(carId: string): string[] {
  const prev = loadRecentCarIds().filter((id) => id !== carId);
  const next = [carId, ...prev].slice(0, 8);
  try {
    localStorage.setItem(STORAGE_RECENT_CARS, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}

export function loadFavoriteCarIds(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_FAV_CARS);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function toggleFavoriteCarId(carId: string): string[] {
  const prev = loadFavoriteCarIds();
  const next = prev.includes(carId) ? prev.filter((id) => id !== carId) : [carId, ...prev];
  try {
    localStorage.setItem(STORAGE_FAV_CARS, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}

export { inferClassFromSlug };
