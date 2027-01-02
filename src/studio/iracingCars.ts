/**
 * Muntrume Motorsport · Typed iRacing Car Roster by Discipline (Sports Car, Formula, Oval, Dirt).
 * 100% local-first catalog with popularity tiers (1=Top, 2=Core, 3=Niche), folder/ZIP aliases,
 * dynamic iRacing number-plate metadata, and discipline-adapted UV safe zones.
 */
import type { NormRect } from "../lib/uvSafePlacer";

export type IracingDiscipline = "sports_car" | "formula" | "oval" | "dirt";

export type IracingSubcategory =
  | "GTP"
  | "GT3"
  | "GT4"
  | "Cup"
  | "SuperFormula"
  | "F3"
  | "F4"
  | "IndyCar"
  | "NASCAR_Cup"
  | "Trucks"
  | "Dirt";

export type PopularityTier = 1 | 2 | 3;

export interface IracingCarItem {
  carId: string;
  displayName: string;
  brand: string;
  discipline: IracingDiscipline;
  subcategory: IracingSubcategory;
  popularity: PopularityTier;
  aliases: string[];
  dynamicNumbers: boolean;
  defaultResolution: 2048 | 4096;
  needsUvCalibration?: boolean;
}

export interface DisciplineSafeZones {
  discipline: IracingDiscipline;
  slotLabels: Record<string, string>;
  zones: Record<string, NormRect>;
  numberPlates: Array<{ id: string; label: string } & NormRect>;
}

export const DISCIPLINE_META: Array<{ id: IracingDiscipline; label: string; subcategories: IracingSubcategory[] }> = [
  { id: "sports_car", label: "Sports Car", subcategories: ["GT3", "Cup", "GT4", "GTP"] },
  { id: "formula", label: "Formula", subcategories: ["F4", "F3", "SuperFormula", "IndyCar"] },
  { id: "oval", label: "Oval", subcategories: ["NASCAR_Cup", "Trucks"] },
  { id: "dirt", label: "Dirt", subcategories: ["Dirt"] },
];

export const DISCIPLINE_SAFE_ZONES: Record<IracingDiscipline, DisciplineSafeZones> = {
  sports_car: {
    discipline: "sports_car",
    slotLabels: {
      hood: "Capó",
      sides_lr: "Puertas L/R",
      rear_wing: "Alerón",
      bumpers: "Paragolpes",
      windshield: "Parabrisas",
    },
    zones: {
      hood: { x: 0.30, y: 0.26, w: 0.40, h: 0.18 },
      doors: { x: 0.05, y: 0.41, w: 0.24, h: 0.22 },
      wing: { x: 0.24, y: 0.83, w: 0.52, h: 0.11 },
      bumper: { x: 0.24, y: 0.035, w: 0.52, h: 0.09 },
      windshield: { x: 0.24, y: 0.15, w: 0.52, h: 0.09 },
    },
    numberPlates: [
      { id: "num-door-l", label: "Dorsal Puerta Izq", x: 0.12, y: 0.45, w: 0.10, h: 0.09 },
      { id: "num-door-r", label: "Dorsal Puerta Der", x: 0.78, y: 0.45, w: 0.10, h: 0.09 },
      { id: "num-hood", label: "Dorsal Capó", x: 0.44, y: 0.27, w: 0.12, h: 0.08 },
    ],
  },
  formula: {
    discipline: "formula",
    slotLabels: {
      hood: "Morro / Nose",
      sides_lr: "Sidepods L/R",
      rear_wing: "Alerón Trasero",
      bumpers: "Alerón Delantero",
      windshield: "Halo",
    },
    zones: {
      nose: { x: 0.36, y: 0.22, w: 0.28, h: 0.20 },
      sidepods: { x: 0.06, y: 0.42, w: 0.23, h: 0.22 },
      wing: { x: 0.22, y: 0.83, w: 0.56, h: 0.11 },
      front_wing: { x: 0.22, y: 0.04, w: 0.56, h: 0.095 },
      halo: { x: 0.33, y: 0.15, w: 0.34, h: 0.065 },
    },
    numberPlates: [
      { id: "num-nose", label: "Dorsal Morro", x: 0.45, y: 0.24, w: 0.10, h: 0.07 },
      { id: "num-sidepod-l", label: "Dorsal Sidepod Izq", x: 0.13, y: 0.46, w: 0.09, h: 0.08 },
      { id: "num-sidepod-r", label: "Dorsal Sidepod Der", x: 0.78, y: 0.46, w: 0.09, h: 0.08 },
    ],
  },
  oval: {
    discipline: "oval",
    slotLabels: {
      hood: "Capó Principal",
      sides_lr: "Laterales / Doors",
      rear_wing: "Decklid / Spoiler",
      bumpers: "Morro / Bumper",
      windshield: "Parabrisas / Banner",
    },
    zones: {
      hood: { x: 0.27, y: 0.24, w: 0.46, h: 0.20 },
      doors: { x: 0.05, y: 0.42, w: 0.24, h: 0.22 },
      wing: { x: 0.26, y: 0.82, w: 0.48, h: 0.11 },
      bumper: { x: 0.24, y: 0.035, w: 0.52, h: 0.09 },
      windshield: { x: 0.24, y: 0.145, w: 0.52, h: 0.08 },
    },
    numberPlates: [
      { id: "num-oval-door-l", label: "Dorsal Puerta Izq", x: 0.10, y: 0.44, w: 0.13, h: 0.11 },
      { id: "num-oval-door-r", label: "Dorsal Puerta Der", x: 0.77, y: 0.44, w: 0.13, h: 0.11 },
      { id: "num-oval-roof", label: "Dorsal Techo", x: 0.42, y: 0.50, w: 0.16, h: 0.12 },
    ],
  },
  dirt: {
    discipline: "dirt",
    slotLabels: {
      hood: "Capó / Nose",
      sides_lr: "Paneles Laterales",
      rear_wing: "Top Wing / Spoiler",
      bumpers: "Paragolpes",
      windshield: "Visera / Techo",
    },
    zones: {
      hood: { x: 0.30, y: 0.25, w: 0.40, h: 0.18 },
      doors: { x: 0.05, y: 0.42, w: 0.24, h: 0.22 },
      wing: { x: 0.20, y: 0.80, w: 0.60, h: 0.14 },
      bumper: { x: 0.24, y: 0.04, w: 0.52, h: 0.09 },
      windshield: { x: 0.28, y: 0.15, w: 0.44, h: 0.08 },
    },
    numberPlates: [
      { id: "num-dirt-side-l", label: "Dorsal Lateral Izq", x: 0.11, y: 0.45, w: 0.11, h: 0.10 },
      { id: "num-dirt-side-r", label: "Dorsal Lateral Der", x: 0.78, y: 0.45, w: 0.11, h: 0.10 },
      { id: "num-dirt-wing", label: "Dorsal Top Wing", x: 0.44, y: 0.83, w: 0.12, h: 0.08 },
    ],
  },
};

export const IRACING_CARS: IracingCarItem[] = [
  // ─── SPORTS CAR ───
  { carId: "ferrari_296_gt3", displayName: "Ferrari 296 GT3", brand: "Ferrari", discipline: "sports_car", subcategory: "GT3", popularity: 1, aliases: ["ferrari296gt3", "296_gt3"], dynamicNumbers: true, defaultResolution: 2048 },
  { carId: "porsche_911_cup_992_2", displayName: "Porsche 911 Cup (992.2)", brand: "Porsche", discipline: "sports_car", subcategory: "Cup", popularity: 1, aliases: ["porsche_992_2_cup", "porsche9922cup", "cup_992_2", "992.2", "porsche_cup"], dynamicNumbers: true, defaultResolution: 2048 },
  { carId: "porsche_911_gt3_r", displayName: "Porsche 911 GT3 R (992)", brand: "Porsche", discipline: "sports_car", subcategory: "GT3", popularity: 1, aliases: ["porsche992rgt3", "porsche_992r_gt3", "porsche_911_gt3_r_992", "porsche_911r_gt3"], dynamicNumbers: true, defaultResolution: 2048 },
  { carId: "mclaren_720s_gt3_evo", displayName: "McLaren 720S GT3 EVO", brand: "McLaren", discipline: "sports_car", subcategory: "GT3", popularity: 1, aliases: ["mclaren720sgt3", "mclaren_720s_evo_gt3", "mclaren_720s_gt3"], dynamicNumbers: true, defaultResolution: 2048 },
  { carId: "ford_mustang_gt3", displayName: "Ford Mustang GT3", brand: "Ford", discipline: "sports_car", subcategory: "GT3", popularity: 1, aliases: ["fordmustanggt3", "mustang_gt3"], dynamicNumbers: true, defaultResolution: 2048 },
  { carId: "bmw_m4_gt3", displayName: "BMW M4 GT3", brand: "BMW", discipline: "sports_car", subcategory: "GT3", popularity: 1, aliases: ["bmwm4gt3", "m4_gt3"], dynamicNumbers: true, defaultResolution: 2048 },
  { carId: "porsche_911_gt3_cup_992_1", displayName: "Porsche 911 GT3 Cup (992.1)", brand: "Porsche", discipline: "sports_car", subcategory: "Cup", popularity: 2, aliases: ["porsche_992_cup", "porsche992cup", "cup_992_1", "992.1"], dynamicNumbers: true, defaultResolution: 2048 },
  { carId: "aston_martin_vantage_gt3_evo", displayName: "Aston Martin Vantage GT3 EVO", brand: "Aston Martin", discipline: "sports_car", subcategory: "GT3", popularity: 2, aliases: ["amvantageevogt3", "aston_martin_vantage_evo_gt3"], dynamicNumbers: true, defaultResolution: 2048 },
  { carId: "chevrolet_corvette_z06_gt3_r", displayName: "Chevrolet Corvette Z06 GT3.R", brand: "Chevrolet", discipline: "sports_car", subcategory: "GT3", popularity: 2, aliases: ["chevyvettez06rgt3", "chevrolet_corvette_z06_gt3r"], dynamicNumbers: true, defaultResolution: 2048 },
  { carId: "mercedes_amg_gt3_2020", displayName: "Mercedes-AMG GT3 (2020)", brand: "Mercedes-AMG", discipline: "sports_car", subcategory: "GT3", popularity: 2, aliases: ["mercedesamgevogt3", "mercedes_amg_evo_gt3"], dynamicNumbers: true, defaultResolution: 2048 },
  { carId: "lamborghini_huracan_gt3_evo", displayName: "Lamborghini Huracán GT3 EVO", brand: "Lamborghini", discipline: "sports_car", subcategory: "GT3", popularity: 2, aliases: ["lamborghinievogt3", "lamborghini_evo_gt3"], dynamicNumbers: true, defaultResolution: 2048 },
  { carId: "bmw_m4_g82_gt4_evo", displayName: "BMW M4 G82 GT4 EVO", brand: "BMW", discipline: "sports_car", subcategory: "GT4", popularity: 1, aliases: ["bmwm4evogt4", "bmw_m4_evo_gt4", "bmwm4gt4"], dynamicNumbers: true, defaultResolution: 2048 },
  { carId: "mclaren_570s_gt4", displayName: "McLaren 570S GT4", brand: "McLaren", discipline: "sports_car", subcategory: "GT4", popularity: 2, aliases: ["mclaren570sgt4", "mclaren_720s_gt4"], dynamicNumbers: true, defaultResolution: 2048 },
  { carId: "porsche_718_cayman_gt4", displayName: "Porsche 718 Cayman GT4", brand: "Porsche", discipline: "sports_car", subcategory: "GT4", popularity: 2, aliases: ["porsche718gt4", "porsche_718_gt4"], dynamicNumbers: true, defaultResolution: 2048 },
  { carId: "porsche_963_gtp", displayName: "Porsche 963 GTP", brand: "Porsche", discipline: "sports_car", subcategory: "GTP", popularity: 1, aliases: ["porsche963gtp"], dynamicNumbers: true, defaultResolution: 2048 },
  { carId: "ferrari_499p", displayName: "Ferrari 499P", brand: "Ferrari", discipline: "sports_car", subcategory: "GTP", popularity: 1, aliases: ["ferrari499p"], dynamicNumbers: true, defaultResolution: 2048 },
  { carId: "cadillac_v_series_r_gtp", displayName: "Cadillac V-Series.R GTP", brand: "Cadillac", discipline: "sports_car", subcategory: "GTP", popularity: 2, aliases: ["cadillacvseriesrgtp", "cadillac_vseriesr_gtp"], dynamicNumbers: true, defaultResolution: 2048 },
  { carId: "bmw_m_hybrid_v8", displayName: "BMW M Hybrid V8", brand: "BMW", discipline: "sports_car", subcategory: "GTP", popularity: 2, aliases: ["bmwlmdh", "bmw_m_hybrid_v8"], dynamicNumbers: true, defaultResolution: 2048 },
  { carId: "acura_arx_06_gtp", displayName: "Acura ARX-06 GTP", brand: "Acura", discipline: "sports_car", subcategory: "GTP", popularity: 2, aliases: ["acuraarx06gtp", "acura_arx06_gtp"], dynamicNumbers: true, defaultResolution: 2048 },
  { carId: "aston_martin_valkyrie_gtp", displayName: "Aston Martin Valkyrie GTP", brand: "Aston Martin", discipline: "sports_car", subcategory: "GTP", popularity: 3, aliases: ["amvalkyriegtp"], dynamicNumbers: true, defaultResolution: 2048 },

  // ─── FORMULA ───
  { carId: "formula_ir04", displayName: "FIA Fórmula 4 (iR-04)", brand: "FIA F4", discipline: "formula", subcategory: "F4", popularity: 1, aliases: ["formulair04", "fia_f4", "f4", "formula_4"], dynamicNumbers: true, defaultResolution: 2048 },
  { carId: "super_formula_sf23", displayName: "Super Formula SF23", brand: "Dallara", discipline: "formula", subcategory: "SuperFormula", popularity: 1, aliases: ["superformulasf23", "sf23", "super_formula_sf23_honda", "super_formula_sf23_toyota"], dynamicNumbers: true, defaultResolution: 2048 },
  { carId: "dallara_ir18", displayName: "Dallara IR-18 (IndyCar)", brand: "Dallara", discipline: "formula", subcategory: "IndyCar", popularity: 1, aliases: ["dallarair18", "ir18", "indycar_ir18"], dynamicNumbers: true, defaultResolution: 2048 },
  { carId: "dallara_f3", displayName: "Dallara F3", brand: "Dallara", discipline: "formula", subcategory: "F3", popularity: 2, aliases: ["dallaraf3", "f3"], dynamicNumbers: true, defaultResolution: 2048 },
  { carId: "super_formula_lights", displayName: "Super Formula Lights 324", brand: "Dallara", discipline: "formula", subcategory: "SuperFormula", popularity: 2, aliases: ["superformulalights", "sfl", "dallara_324"], dynamicNumbers: true, defaultResolution: 2048 },
  { carId: "formula_vee", displayName: "Formula Vee", brand: "Formula Vee", discipline: "formula", subcategory: "F4", popularity: 3, aliases: ["formulavee", "fvee"], dynamicNumbers: true, defaultResolution: 2048 },

  // ─── OVAL ───
  { carId: "nascar_nextgen_mustang", displayName: "NASCAR Cup Next Gen (Ford Mustang)", brand: "Ford", discipline: "oval", subcategory: "NASCAR_Cup", popularity: 1, aliases: ["ford_mustang_nextgen", "nextgen_mustang", "nascar_cup_nextgen", "next_gen_cup"], dynamicNumbers: true, defaultResolution: 2048 },
  { carId: "nascar_nextgen_camaro", displayName: "NASCAR Cup Next Gen (Chevy Camaro)", brand: "Chevrolet", discipline: "oval", subcategory: "NASCAR_Cup", popularity: 1, aliases: ["chevy_camaro_nextgen", "nextgen_camaro", "stockcars_camarozl12022"], dynamicNumbers: true, defaultResolution: 2048 },
  { carId: "nascar_nextgen_camry", displayName: "NASCAR Cup Next Gen (Toyota Camry)", brand: "Toyota", discipline: "oval", subcategory: "NASCAR_Cup", popularity: 2, aliases: ["toyota_camry_nextgen", "nextgen_camry"], dynamicNumbers: true, defaultResolution: 2048 },
  { carId: "nascar_truck_f150", displayName: "NASCAR Craftsman Truck (Ford F-150)", brand: "Ford", discipline: "oval", subcategory: "Trucks", popularity: 1, aliases: ["ford_f150", "trucks_f150", "nascar_truck", "truck"], dynamicNumbers: true, defaultResolution: 2048 },
  { carId: "nascar_truck_silverado", displayName: "NASCAR Craftsman Truck (Silverado)", brand: "Chevrolet", discipline: "oval", subcategory: "Trucks", popularity: 2, aliases: ["chevy_silverado", "trucks_silverado"], dynamicNumbers: true, defaultResolution: 2048 },
  { carId: "arca_ford_mustang", displayName: "ARCA Menards Mustang", brand: "Ford", discipline: "oval", subcategory: "NASCAR_Cup", popularity: 3, aliases: ["arca_ford_mustang", "arca_chevy_ss"], dynamicNumbers: true, defaultResolution: 2048 },

  // ─── DIRT ───
  { carId: "dirt_late_model_pro", displayName: "Dirt Late Model (Pro / Super)", brand: "Dirt", discipline: "dirt", subcategory: "Dirt", popularity: 1, aliases: ["dirtlatemodel", "dirt_late_model", "late_model_dirt"], dynamicNumbers: true, defaultResolution: 2048 },
  { carId: "dirt_sprint_410", displayName: "Dirt Sprint Car 410", brand: "Dirt", discipline: "dirt", subcategory: "Dirt", popularity: 1, aliases: ["dirtsprint", "dirt_sprint_car", "sprint_410"], dynamicNumbers: true, defaultResolution: 2048 },
  { carId: "dirt_mini_stock", displayName: "Dirt Mini Stock", brand: "Dirt", discipline: "dirt", subcategory: "Dirt", popularity: 2, aliases: ["dirtministock", "dirt_mini_stock"], dynamicNumbers: true, defaultResolution: 2048 },
  { carId: "legends_ford34c_dirt", displayName: "Legends Ford '34 Coupe (Dirt)", brand: "Ford", discipline: "dirt", subcategory: "Dirt", popularity: 3, aliases: ["legends_ford34c_dirt", "legends_dirt"], dynamicNumbers: true, defaultResolution: 2048 },
];

export function popularityBadgeLabel(tier: PopularityTier): "Top" | "Core" | "Niche" {
  if (tier === 1) return "Top";
  if (tier === 2) return "Core";
  return "Niche";
}

function compactStr(s: string): string {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function matchIracingCar(rawNameOrId: string): IracingCarItem | null {
  const c = compactStr(rawNameOrId);
  if (!c) return null;
  for (const car of IRACING_CARS) {
    if (compactStr(car.carId) === c || compactStr(car.displayName) === c) return car;
    if (car.aliases.some((a) => compactStr(a) === c)) return car;
  }
  for (const car of IRACING_CARS) {
    const keys = [car.carId, car.displayName, ...car.aliases].map(compactStr);
    if (keys.some((k) => k.length >= 5 && (c.includes(k) || k.includes(c)))) return car;
  }
  return null;
}

export function getIracingCarOrCustom(rawNameOrId: string): IracingCarItem {
  const matched = matchIracingCar(rawNameOrId);
  if (matched) return matched;
  const slug = String(rawNameOrId || "car")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
  const discipline: IracingDiscipline = /dirt/.test(slug)
    ? "dirt"
    : /nascar|truck|arca|oval|camaro_nextgen|mustang_nextgen/.test(slug)
      ? "oval"
      : /formula|dallara|sf23|f3|f4|ir18|indy|vee/.test(slug)
        ? "formula"
        : "sports_car";
  return {
    carId: slug.startsWith("custom_") ? slug : `custom_${slug}`,
    displayName: slug.replace(/^custom_/, "").replace(/_/g, " ").replace(/\b\w/g, (m) => m.toUpperCase()),
    brand: "Custom",
    discipline,
    subcategory: discipline === "formula" ? "F4" : discipline === "oval" ? "NASCAR_Cup" : discipline === "dirt" ? "Dirt" : "GT3",
    popularity: 3,
    aliases: [slug],
    dynamicNumbers: true,
    defaultResolution: 2048,
    needsUvCalibration: true,
  };
}

export function listCarsByDiscipline(
  discipline: IracingDiscipline,
  opts: { subcategory?: string; query?: string; extraCars?: IracingCarItem[] } = {},
): IracingCarItem[] {
  const pool = [...IRACING_CARS];
  if (opts.extraCars) {
    const seen = new Set(pool.map((c) => c.carId));
    for (const c of opts.extraCars) {
      if (!seen.has(c.carId)) {
        pool.push(c);
        seen.add(c.carId);
      }
    }
  }
  const q = String(opts.query || "").trim().toLowerCase();
  const sub = opts.subcategory || "all";

  return pool
    .filter((car) => {
      if (car.discipline !== discipline) return false;
      if (sub !== "all" && car.subcategory !== sub) return false;
      if (q) {
        const hay = `${car.displayName} ${car.carId} ${car.brand} ${car.subcategory} ${car.aliases.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (a.popularity !== b.popularity) return a.popularity - b.popularity;
      return a.displayName.localeCompare(b.displayName);
    });
}
