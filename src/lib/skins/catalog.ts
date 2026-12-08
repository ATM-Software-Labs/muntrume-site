import type { CarCategory, CarProfile, DecalLayer, DriverProfile, PresetDefinition, SkinDesignState, ZoneKey, ZoneRect } from "./types";
import { getArchetypeZones } from "./uv-archetypes";
import carsIndexData from "../../data/cars-index.json";

function makeBaseZones(overrides: Partial<Record<ZoneKey, Partial<ZoneRect>>> = {}): Record<ZoneKey, ZoneRect> {
  const base: Record<ZoneKey, ZoneRect> = {
    hood: { key: "hood", label: "Capó", x: 0.30, y: 0.06, w: 0.40, h: 0.24 },
    roof: { key: "roof", label: "Techo", x: 0.34, y: 0.33, w: 0.32, h: 0.22 },
    leftSide: { key: "leftSide", label: "Lateral Izq.", x: 0.03, y: 0.32, w: 0.27, h: 0.44 },
    rightSide: { key: "rightSide", label: "Lateral Der.", x: 0.70, y: 0.32, w: 0.27, h: 0.44 },
    rearWing: { key: "rearWing", label: "Alerón Trasero", x: 0.28, y: 0.80, w: 0.44, h: 0.12 },
    mirrors: { key: "mirrors", label: "Retrovisores", x: 0.05, y: 0.08, w: 0.18, h: 0.10 },
    frontBumper: { key: "frontBumper", label: "Parachoques Del.", x: 0.26, y: 0.58, w: 0.48, h: 0.11 },
    rearBumper: { key: "rearBumper", label: "Parachoques Tras.", x: 0.26, y: 0.70, w: 0.48, h: 0.09 },
    numberPlateLeft: { key: "numberPlateLeft", label: "Placa Dorsal Izq. (iRacing)", x: 0.10, y: 0.47, w: 0.12, h: 0.12, restricted: true },
    numberPlateRight: { key: "numberPlateRight", label: "Placa Dorsal Der. (iRacing)", x: 0.78, y: 0.47, w: 0.12, h: 0.12, restricted: true },
  };
  for (const [k, patch] of Object.entries(overrides)) {
    const key = k as ZoneKey;
    if (patch && base[key]) {
      base[key] = { ...base[key], ...patch };
    }
  }
  return base;
}

export const CAR_CATEGORY_ORDER = [
  "GT3",
  "GTP / Hypercar",
  "LMP2 / LMP3",
  "GT4 & Cup",
  "Fórmula",
  "TCR & Producción",
] as const;

export const CAR_PROFILES: CarProfile[] = [
  // ─── GT3 (orden alfabético) ───
  {
    id: "acuransxevo22gt3",
    name: "Acura NSX GT3 EVO 22",
    brand: "Acura",
    category: "GT3",
    iracingFolder: "acuransxevo22gt3",
    logoPath: "/assets/brand/logos/logo-acura.svg",
    notes: "Laterales estilizados con tomas de aire traseras; capó bajo con gran visibilidad.",
    defaultZones: makeBaseZones(),
  },
  {
    id: "astonmartinvantagegt3",
    name: "Aston Martin Vantage GT3 EVO",
    brand: "Aston Martin",
    category: "GT3",
    iracingFolder: "astonmartinvantagegt3",
    logoPath: "/assets/brand/logos/logo-aston.svg",
    notes: "Parrilla frontal ancha y capó largo; gran espacio lateral para sponsors.",
    defaultZones: makeBaseZones({ hood: { x: 0.28, y: 0.05, w: 0.44, h: 0.26 } }),
  },
  {
    id: "audir8lmsevo2gt3",
    name: "Audi R8 LMS EVO II GT3",
    brand: "Audi",
    category: "GT3",
    iracingFolder: "audir8lmsevo2gt3",
    logoPath: "/assets/brand/logos/logo-audi.svg",
    notes: "Sideblade lateral muy reconocible para acentos en verde MMT o carbono.",
    defaultZones: makeBaseZones({ mirrors: { x: 0.06, y: 0.09, w: 0.17, h: 0.09 } }),
  },
  {
    id: "bmwm4gt3",
    name: "BMW M4 GT3",
    brand: "BMW",
    category: "GT3",
    iracingFolder: "bmwm4gt3",
    logoPath: "/assets/brand/logos/logo-bmw.svg",
    notes: "Laterales muy limpios y planos, excelentes para franjas diagonales y sponsors.",
    defaultZones: makeBaseZones({ hood: { x: 0.29, y: 0.05, w: 0.42, h: 0.26 } }),
  },
  {
    id: "chevyvettez06rgt3",
    name: "Chevrolet Corvette Z06 GT3.R",
    brand: "Chevrolet",
    category: "GT3",
    iracingFolder: "chevyvettez06rgt3",
    logoPath: "/assets/brand/logos/logo-chevy.svg",
    notes: "Líneas angulosas con tomas laterales en boomerang; ideal para acentos neón.",
    defaultZones: makeBaseZones(),
  },
  {
    id: "ferrari296gt3",
    name: "Ferrari 296 GT3",
    brand: "Ferrari",
    category: "GT3",
    iracingFolder: "ferrari296gt3",
    logoPath: "/assets/brand/logos/logo-ferrari.svg",
    notes: "Frontal afilado y paso de rueda marcado; placas de dorsal centradas en puerta.",
    defaultZones: makeBaseZones({
      hood: { x: 0.32, y: 0.06, w: 0.36, h: 0.23 },
      frontBumper: { x: 0.24, y: 0.58, w: 0.52, h: 0.11 },
    }),
  },
  {
    id: "fordmustanggt3",
    name: "Ford Mustang GT3",
    brand: "Ford",
    category: "GT3",
    iracingFolder: "fordmustanggt3",
    logoPath: "/assets/brand/logos/logo-ford.svg",
    notes: "Capó largo y ancho ideal para el emblema MMT grande; laterales altos.",
    defaultZones: makeBaseZones({
      hood: { x: 0.28, y: 0.05, w: 0.44, h: 0.27 },
      roof: { x: 0.35, y: 0.35, w: 0.30, h: 0.20 },
    }),
  },
  {
    id: "lamborghinievogt3",
    name: "Lamborghini Huracán GT3 EVO",
    brand: "Lamborghini",
    category: "GT3",
    iracingFolder: "lamborghinievogt3",
    logoPath: "/assets/brand/logos/logo-lambo.svg",
    notes: "Geometría angular; las líneas diagonales siguen muy bien las aristas del capó.",
    defaultZones: makeBaseZones(),
  },
  {
    id: "lamborghinitemerariogt3",
    name: "Lamborghini Temerario GT3",
    brand: "Lamborghini",
    category: "GT3",
    iracingFolder: "lamborghinitemerariogt3",
    logoPath: "/assets/brand/logos/logo-lambo.svg",
    notes: "Nuevo GT3 V8 biturbo de Sant'Agata; líneas hexagonales afiladas en capó y laterales limpios para dorsales y sponsors.",
    defaultZones: makeBaseZones(),
  },
  {
    id: "mclaren720sgt3",
    name: "McLaren 720S GT3 EVO",
    brand: "McLaren",
    category: "GT3",
    iracingFolder: "mclaren720sgt3",
    logoPath: "/assets/brand/logos/logo-mclaren.svg",
    notes: "Laterales esculpidos con tomas de aire; mantener logos por encima del corte de puerta.",
    defaultZones: makeBaseZones({
      leftSide: { x: 0.03, y: 0.30, w: 0.27, h: 0.45 },
      rightSide: { x: 0.70, y: 0.30, w: 0.27, h: 0.45 },
    }),
  },
  {
    id: "mercedesamggt3",
    name: "Mercedes-AMG GT3 2020",
    brand: "Mercedes-AMG",
    category: "GT3",
    iracingFolder: "mercedesamggt3",
    logoPath: "/assets/brand/logos/logo-mercedes.svg",
    notes: "Capó muy largo con rejillas; evitar texto pequeño sobre las branquias.",
    defaultZones: makeBaseZones({ hood: { x: 0.28, y: 0.04, w: 0.44, h: 0.28 } }),
  },
  {
    id: "porsche992rgt3",
    name: "Porsche 911 GT3 R (992)",
    brand: "Porsche",
    category: "GT3",
    iracingFolder: "porsche992rgt3",
    logoPath: "/assets/brand/logos/logo-porsche.svg",
    notes: "Capó inclinado con entrada central; alerón swan-neck en zona inferior del UV.",
    defaultZones: makeBaseZones({
      hood: { x: 0.31, y: 0.05, w: 0.38, h: 0.25 },
      rearWing: { x: 0.26, y: 0.81, w: 0.48, h: 0.11 },
    }),
  },

  // ─── GTP / Hypercar ───
  {
    id: "acuraarx06gtp",
    name: "Acura ARX-06 GTP",
    brand: "Acura",
    category: "GTP / Hypercar",
    iracingFolder: "acuraarx06gtp",
    logoPath: "/assets/brand/logos/logo-acura.svg",
    notes: "Prototipo LMDh con aleta de tiburón amplia para sponsors principales.",
    defaultZones: makeBaseZones(),
  },
  {
    id: "bmwlmdh",
    name: "BMW M Hybrid V8",
    brand: "BMW",
    category: "GTP / Hypercar",
    iracingFolder: "bmwlmdh",
    logoPath: "/assets/brand/logos/logo-bmw.svg",
    notes: "Pontones largos y limpios; excelente superficie superior en morro.",
    defaultZones: makeBaseZones(),
  },
  {
    id: "cadillacvseriesrgtp",
    name: "Cadillac V-Series.R GTP",
    brand: "Cadillac",
    category: "GTP / Hypercar",
    iracingFolder: "cadillacvseriesrgtp",
    logoPath: "/assets/brand/logos/logo-cadillac.svg",
    notes: "Aristas marcadas en pontones y aleta trasera alta.",
    defaultZones: makeBaseZones(),
  },
  {
    id: "ferrari499p",
    name: "Ferrari 499P",
    brand: "Ferrari",
    category: "GTP / Hypercar",
    iracingFolder: "ferrari499p",
    logoPath: "/assets/brand/logos/logo-ferrari.svg",
    notes: "Hypercar LMH con doble plano trasero y gran superficie en aleta central.",
    defaultZones: makeBaseZones(),
  },
  {
    id: "porsche963gtp",
    name: "Porsche 963 GTP",
    brand: "Porsche",
    category: "GTP / Hypercar",
    iracingFolder: "porsche963gtp",
    logoPath: "/assets/brand/logos/logo-porsche.svg",
    notes: "Prototipo LMDh oficial de resistencia; gran visibilidad en cubierta motor.",
    defaultZones: makeBaseZones(),
  },

  // ─── LMP2 / LMP3 ───
  {
    id: "dallarap217",
    name: "Dallara P217 LMP2",
    brand: "Dallara",
    category: "LMP2 / LMP3",
    iracingFolder: "dallarap217",
    logoPath: "/assets/brand/logos/logo-dallara.svg",
    notes: "Prototipo LMP2; cuidar la unión del morro y la aleta dorsal.",
    defaultZones: makeBaseZones(),
  },
  {
    id: "ligierjsp320",
    name: "Ligier JS P320 LMP3",
    brand: "Ligier",
    category: "LMP2 / LMP3",
    iracingFolder: "ligierjsp320",
    logoPath: "/assets/brand/logos/logo-ligier.svg",
    notes: "Prototipo LMP3 con pasos de rueda amplios para dorsales y sponsors.",
    defaultZones: makeBaseZones(),
  },

  // ─── GT4 & Cup ───
  {
    id: "amvantagegt4",
    name: "Aston Martin Vantage GT4",
    brand: "Aston Martin",
    category: "GT4 & Cup",
    iracingFolder: "amvantagegt4",
    logoPath: "/assets/brand/logos/logo-aston.svg",
    notes: "GT4 de líneas limpias con capó amplio.",
    defaultZones: makeBaseZones(),
  },
  {
    id: "bmwm4g82gt4",
    name: "BMW M4 G82 GT4",
    brand: "BMW",
    category: "GT4 & Cup",
    iracingFolder: "bmwm4g82gt4",
    logoPath: "/assets/brand/logos/logo-bmw.svg",
    notes: "GT4 muy equilibrado para franjas laterales y dorsales grandes.",
    defaultZones: makeBaseZones(),
  },
  {
    id: "mercedesamggt4",
    name: "Mercedes-AMG GT4",
    brand: "Mercedes-AMG",
    category: "GT4 & Cup",
    iracingFolder: "mercedesamggt4",
    logoPath: "/assets/brand/logos/logo-mercedes.svg",
    notes: "Capó largo estilo GT3 con laterales muy limpios.",
    defaultZones: makeBaseZones(),
  },
  {
    id: "porsche718gt4",
    name: "Porsche 718 Cayman GT4 Clubsport MR",
    brand: "Porsche",
    category: "GT4 & Cup",
    iracingFolder: "porsche718gt4",
    logoPath: "/assets/brand/logos/logo-porsche.svg",
    notes: "Compacto y estilizado; mantener sponsors centrados en puertas.",
    defaultZones: makeBaseZones(),
  },
  {
    id: "porsche992cup",
    name: "Porsche 911 GT3 Cup (992)",
    brand: "Porsche",
    category: "GT4 & Cup",
    iracingFolder: "porsche992cup",
    logoPath: "/assets/brand/logos/logo-porsche.svg",
    notes: "Monomarca 992 Cup; ideal para decoraciones limpias de alta visibilidad.",
    defaultZones: makeBaseZones(),
  },

  // ─── Fórmula ───
  {
    id: "dallaraf3",
    name: "Dallara F3",
    brand: "Dallara",
    category: "Fórmula",
    iracingFolder: "dallaraf3",
    logoPath: "/assets/brand/logos/logo-dallara.svg",
    notes: "Monoplaza con pontones largos y cubierta motor estrecha.",
    defaultZones: makeBaseZones(),
  },
  {
    id: "formulair04",
    name: "FIA F4",
    brand: "FIA",
    category: "Fórmula",
    iracingFolder: "formulair04",
    logoPath: "/assets/brand/logos/logo-fia.svg",
    notes: "Fórmula 4 con morro limpio para escudo MMT y dorsal frontal.",
    defaultZones: makeBaseZones(),
  },
  {
    id: "superformulalights324",
    name: "Super Formula Lights (324)",
    brand: "Dallara",
    category: "Fórmula",
    iracingFolder: "superformulalights324",
    logoPath: "/assets/brand/logos/logo-dallara.svg",
    notes: "Halo y pontones modernos ideales para sponsors largos.",
    defaultZones: makeBaseZones(),
  },
  {
    id: "superformulasf23",
    name: "Super Formula SF23",
    brand: "Toyota / Honda",
    category: "Fórmula",
    iracingFolder: "superformulasf23",
    logoPath: "/assets/brand/logos/logo-toyota.svg",
    notes: "Monoplaza de alta carga con gran superficie en cubierta motor y alerón.",
    defaultZones: makeBaseZones(),
  },

  // ─── TCR & Producción ───
  {
    id: "hyundaielantrantc",
    name: "Hyundai Elantra N TC",
    brand: "Hyundai",
    category: "TCR & Producción",
    iracingFolder: "hyundaielantrantc",
    logoPath: "/assets/brand/logos/logo-hyundai.svg",
    notes: "Turismo TCR con laterales altos y techo muy visible.",
    defaultZones: makeBaseZones(),
  },
  {
    id: "mx5",
    name: "Mazda MX-5 Cup",
    brand: "Mazda",
    category: "TCR & Producción",
    iracingFolder: "mx5 mx52016",
    logoPath: "/assets/brand/logos/logo-mazda.svg",
    notes: "Descapotable compacto; gran visibilidad en capó y pasos de rueda.",
    defaultZones: makeBaseZones(),
  },
  {
    id: "toyotagr86",
    name: "Toyota GR86",
    brand: "Toyota",
    category: "TCR & Producción",
    iracingFolder: "toyotagr86",
    logoPath: "/assets/brand/logos/logo-toyota.svg",
    notes: "Coupé ligero ideal para franjas limpias y sponsors laterales.",
    defaultZones: makeBaseZones(),
  },
];

export const DRIVER_PROFILES: DriverProfile[] = [
  { id: "albertot", name: "Alberto Trujillo", shortName: "TRUJILLO", number: "16", customerId: "994512", nationality: "ESP", accentHex: "#10b981" },
  { id: "mateob", name: "Mateo Berbis", shortName: "BERBIS", number: "1", customerId: "1012480", nationality: "ESP", accentHex: "#38bdf8" },
  { id: "eduardoc", name: "Eduardo Chongkan", shortName: "CHONGKAN", number: "22", customerId: "1048215", nationality: "ESP", accentHex: "#f59e0b" },
  { id: "juanluc", name: "Juanlu Carrillo", shortName: "CARRILLO", number: "44", customerId: "1084320", nationality: "ESP", accentHex: "#22c55e" },
  { id: "custom", name: "Piloto Personalizado", shortName: "MMT", number: "77", customerId: "123456", nationality: "ESP", accentHex: "#10b981" },
];

export const SKIN_PRESETS: PresetDefinition[] = [
  {
    id: "endurance",
    name: "MMT Endurance",
    tagline: "Base grafito, flechas esmeralda MMT y techo de alta visibilidad",
    palette: {
      primary: "#16202e",
      secondary: "#243447",
      accent: "#00e699",
      detail: "#f8fafc",
      numberColor: "#090b0f",
      numberBg: "#f8fafc",
    },
    spec: { finish: "satin", metallic: 28, roughness: 34, clearcoat: 72, carbonAccent: true },
    fontStyle: "racing-bold",
  },
  {
    id: "sprint",
    name: "MMT Sprint",
    tagline: "Contraste agresivo blanco glaciar + esmeralda + negro competición",
    palette: {
      primary: "#f1f5f9",
      secondary: "#0f172a",
      accent: "#10b981",
      detail: "#020617",
      numberColor: "#ffffff",
      numberBg: "#0f172a",
    },
    spec: { finish: "gloss", metallic: 12, roughness: 14, clearcoat: 92, carbonAccent: false },
    fontStyle: "condensed-gt",
  },
  {
    id: "carbon-stealth",
    name: "Carbono / Oscuro",
    tagline: "Fibra de carbono expuesta con filos neón verde y acentos metálicos",
    palette: {
      primary: "#090b0f",
      secondary: "#141923",
      accent: "#00ff9d",
      detail: "#38bdf8",
      numberColor: "#00ff9d",
      numberBg: "#090b0f",
    },
    spec: { finish: "carbon", metallic: 42, roughness: 48, clearcoat: 55, carbonAccent: true },
    fontStyle: "mono-tech",
  },
  {
    id: "tricolor",
    name: "Tricolor Motorsport",
    tagline: "Franjas diagonales clásicas de fábrica adaptadas a Muntrume",
    palette: {
      primary: "#111827",
      secondary: "#047857",
      accent: "#38bdf8",
      detail: "#f8fafc",
      numberColor: "#090b0f",
      numberBg: "#f8fafc",
    },
    spec: { finish: "metallic", metallic: 68, roughness: 24, clearcoat: 88, carbonAccent: false },
    fontStyle: "racing-bold",
  },
  {
    id: "clean-minimal",
    name: "Limpio Minimal",
    tagline: "Diseño sobrio de escudería oficial con acentos finos y máxima legibilidad",
    palette: {
      primary: "#131a22",
      secondary: "#1e293b",
      accent: "#10b981",
      detail: "#e2e8f0",
      numberColor: "#090b0f",
      numberBg: "#e2e8f0",
    },
    spec: { finish: "matte", metallic: 10, roughness: 78, clearcoat: 20, carbonAccent: false },
    fontStyle: "condensed-gt",
  },
  {
    id: "geo-camo",
    name: "DTM Geo-Camo",
    tagline: "Camuflaje geométrico splinter en 4 tonos estilo Audi Sport / DTM",
    palette: {
      primary: "#0f141c",
      secondary: "#273447",
      accent: "#ef4444",
      detail: "#f8fafc",
      numberColor: "#090b0f",
      numberBg: "#f8fafc",
    },
    spec: { finish: "matte", metallic: 16, roughness: 76, clearcoat: 22, carbonAccent: false },
    fontStyle: "condensed-gt",
  },
  {
    id: "hex-tech",
    name: "Hex Carbon Tech",
    tagline: "Malla hexagonal degradada de resistencia con cortes cyber neón",
    palette: {
      primary: "#090d14",
      secondary: "#132238",
      accent: "#06b6d4",
      detail: "#00ff9d",
      numberColor: "#090b0f",
      numberBg: "#f8fafc",
    },
    spec: { finish: "satin", metallic: 38, roughness: 34, clearcoat: 74, carbonAccent: true },
    fontStyle: "mono-tech",
  },
  {
    id: "apex-fade",
    name: "Apex Gradient Fade",
    tagline: "Degradado fluido de fábrica GT World Challenge con cortes de velocidad",
    palette: {
      primary: "#0a1128",
      secondary: "#1d4ed8",
      accent: "#f97316",
      detail: "#ffffff",
      numberColor: "#090b0f",
      numberBg: "#ffffff",
    },
    spec: { finish: "metallic", metallic: 76, roughness: 20, clearcoat: 92, carbonAccent: false },
    fontStyle: "racing-bold",
  },
  {
    id: "heritage-gulf",
    name: "Heritage Classic",
    tagline: "Banda central ancha clásica de resistencia con doble filete de contraste",
    palette: {
      primary: "#38bdf8",
      secondary: "#0369a1",
      accent: "#f97316",
      detail: "#0f172a",
      numberColor: "#0f172a",
      numberBg: "#ffffff",
    },
    spec: { finish: "gloss", metallic: 14, roughness: 12, clearcoat: 95, carbonAccent: false },
    fontStyle: "racing-bold",
  },
  {
    id: "factory-chevron",
    name: "Factory V-Chevron",
    tagline: "Chevrones simétricos en V estilo equipo oficial Porsche / BMW GT3",
    palette: {
      primary: "#f8fafc",
      secondary: "#0f172a",
      accent: "#dc2626",
      detail: "#facc15",
      numberColor: "#ffffff",
      numberBg: "#0f172a",
    },
    spec: { finish: "gloss", metallic: 18, roughness: 16, clearcoat: 92, carbonAccent: false },
    fontStyle: "condensed-gt",
  },
  {
    id: "lightning-drift",
    name: "Apex Lightning",
    tagline: "Cortes eléctricos de alto contraste y energía para GT3 / Fórmula",
    palette: {
      primary: "#0b0f17",
      secondary: "#1e1b4b",
      accent: "#eab308",
      detail: "#38bdf8",
      numberColor: "#090b0f",
      numberBg: "#facc15",
    },
    spec: { finish: "metallic", metallic: 66, roughness: 24, clearcoat: 88, carbonAccent: false },
    fontStyle: "condensed-gt",
  },
  {
    id: "topo-flow",
    name: "Topo-Lines Flow",
    tagline: "Curvas topográficas fluidas de competición (queda perfecto en cualquier UV)",
    palette: {
      primary: "#0d1117",
      secondary: "#182230",
      accent: "#00e699",
      detail: "#f8fafc",
      numberColor: "#090b0f",
      numberBg: "#f8fafc",
    },
    spec: { finish: "satin", metallic: 32, roughness: 34, clearcoat: 76, carbonAccent: false },
    fontStyle: "racing-bold",
  },
  {
    id: "halftone-pro",
    name: "Halftone GT Pro",
    tagline: "Degradado de puntos halftone estilo GT World Challenge / IMSA Pro",
    palette: {
      primary: "#111827",
      secondary: "#1e3a8a",
      accent: "#38bdf8",
      detail: "#ffffff",
      numberColor: "#090b0f",
      numberBg: "#ffffff",
    },
    spec: { finish: "gloss", metallic: 22, roughness: 16, clearcoat: 94, carbonAccent: false },
    fontStyle: "condensed-gt",
  },
];

export interface BuiltinDecalAsset {
  id: string;
  label: string;
  svg: (color: string) => string;
}

export const BUILTIN_DECALS: BuiltinDecalAsset[] = [
  {
    id: "mmt-wordmark",
    label: "MUNTRUME Wordmark",
    svg: (c) =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 90"><rect x="6" y="14" width="12" height="62" rx="2" fill="#00e699"/><text x="32" y="64" fill="${c}" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="900" font-size="52" letter-spacing="4">MUNTRUME</text></svg>`,
  },
  {
    id: "mmt-crest",
    label: "MMT Shield Crest",
    svg: (c) =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 220"><path d="M110 14 L196 48 V116 C196 164 156 196 110 208 C64 196 24 164 24 116 V48 Z" fill="#090d12" stroke="#00e699" stroke-width="10"/><path d="M58 148 V76 L88 118 L110 86 L132 118 L162 76 V148" fill="none" stroke="${c}" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  },
  {
    id: "muntru-url",
    label: "MUNTRU.ME Domain",
    svg: (c) =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 380 70"><text x="190" y="50" text-anchor="middle" fill="${c}" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="800" font-size="42" letter-spacing="6">MUNTRU.ME</text></svg>`,
  },
  {
    id: "atm-labs",
    label: "ATM Software Labs",
    svg: (c) =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 72"><rect x="4" y="10" width="66" height="52" rx="8" fill="#00e699"/><text x="37" y="47" text-anchor="middle" fill="#090b0f" font-family="Inter,Arial,sans-serif" font-weight="900" font-size="28">ATM</text><text x="84" y="46" fill="${c}" font-family="Inter,Arial,sans-serif" font-weight="700" font-size="26" letter-spacing="3">SOFTWARE LABS</text></svg>`,
  },
  {
    id: "etoro-wordmark",
    label: "eToro Wordmark",
    svg: (c) =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 90"><rect x="8" y="18" width="12" height="54" rx="4" fill="#13c636"/><text x="34" y="64" fill="${c}" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="900" font-size="56" letter-spacing="1">eToro</text></svg>`,
  },
  {
    id: "etoro-badge",
    label: "eToro Badge Oscuro",
    svg: () =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 96"><rect x="4" y="6" width="312" height="84" rx="14" fill="#0b1410" stroke="#13c636" stroke-width="4"/><text x="160" y="65" text-anchor="middle" fill="#13c636" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="900" font-size="52" letter-spacing="1">eToro</text></svg>`,
  },
  {
    id: "mmt-stripe-chevron",
    label: "Chevrons MMT",
    svg: (c) =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 90"><polygon points="20,80 70,10 110,10 60,80" fill="${c}"/><polygon points="95,80 145,10 185,10 135,80" fill="${c}" opacity="0.8"/><polygon points="170,80 220,10 260,10 210,80" fill="${c}" opacity="0.55"/></svg>`,
  },
  // FIA / Motorsport mandatory safety & class decals (100% original vectors)
  {
    id: "fia-tow-arrow",
    label: "TOW Remolque FIA",
    svg: () =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 120"><polygon points="90,10 165,105 15,105" fill="#ef4444" stroke="#ffffff" stroke-width="6"/><text x="90" y="88" text-anchor="middle" fill="#ffffff" font-family="Inter,Arial,sans-serif" font-weight="900" font-size="30" letter-spacing="2">TOW</text></svg>`,
  },
  {
    id: "fia-fire-e",
    label: "Extintor FIA (E)",
    svg: () =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 140"><circle cx="70" cy="70" r="60" fill="#ffffff" stroke="#dc2626" stroke-width="10"/><text x="70" y="92" text-anchor="middle" fill="#dc2626" font-family="Inter,Arial,sans-serif" font-weight="900" font-size="74">E</text></svg>`,
  },
  {
    id: "fia-power-cut",
    label: "Corta-corrientes FIA",
    svg: () =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 140"><polygon points="80,10 148,128 12,128" fill="#1d4ed8" stroke="#ffffff" stroke-width="8"/><polygon points="88,36 56,82 78,82 68,118 106,70 84,70" fill="#ef4444"/></svg>`,
  },
  {
    id: "class-gt3-pro",
    label: "Placa GT3 PRO",
    svg: (c) =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 96"><rect x="4" y="4" width="292" height="88" rx="10" fill="#090d14" stroke="${c}" stroke-width="6"/><rect x="16" y="16" width="122" height="64" rx="6" fill="#00e699"/><text x="77" y="61" text-anchor="middle" fill="#05120d" font-family="Inter,Arial,sans-serif" font-weight="900" font-size="38">GT3</text><text x="215" y="62" text-anchor="middle" fill="${c}" font-family="Inter,Arial,sans-serif" font-weight="900" font-size="40" letter-spacing="3">PRO</text></svg>`,
  },
  {
    id: "class-24h-enduro",
    label: "Badge 24H Endurance",
    svg: (c) =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 340 90"><rect x="4" y="8" width="96" height="74" rx="8" fill="#ef4444"/><text x="52" y="60" text-anchor="middle" fill="#ffffff" font-family="Inter,Arial,sans-serif" font-weight="900" font-size="42">24H</text><text x="118" y="44" fill="${c}" font-family="Inter,Arial,sans-serif" font-weight="900" font-size="28" letter-spacing="3">ENDURANCE</text><text x="118" y="72" fill="#00e699" font-family="Inter,Arial,sans-serif" font-weight="800" font-size="20" letter-spacing="4">MOTORSPORT</text></svg>`,
  },
  {
    id: "imsa-badge-light",
    label: "IMSA Oficial (Claro)",
    svg: (c) =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 340 104"><polygon points="14,10 330,10 318,94 6,94" fill="#0b1120" fill-opacity="0.88" stroke="${c}" stroke-width="3.5"/><polygon points="18,14 48,14 38,90 10,90" fill="#dc2626"/><polygon points="52,14 68,14 58,90 42,90" fill="#2563eb"/><text x="192" y="59" text-anchor="middle" fill="${c}" font-family="'Arial Black',Inter,Arial,sans-serif" font-style="italic" font-weight="900" font-size="46" letter-spacing="5">IMSA</text><text x="192" y="82" text-anchor="middle" fill="#cbd5e1" font-family="Inter,Arial,sans-serif" font-weight="800" font-size="13" letter-spacing="5">SPORTSCAR SERIES</text></svg>`,
  },
  {
    id: "imsa-badge-emerald",
    label: "IMSA Oscuro / Esmeralda",
    svg: () =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 340 104"><polygon points="14,10 330,10 318,94 6,94" fill="#090d14" stroke="#00e699" stroke-width="4"/><polygon points="18,14 50,14 40,90 10,90" fill="#00e699"/><polygon points="54,14 68,14 58,90 44,90" fill="#dc2626"/><text x="192" y="59" text-anchor="middle" fill="#ffffff" font-family="'Arial Black',Inter,Arial,sans-serif" font-style="italic" font-weight="900" font-size="46" letter-spacing="5">IMSA</text><text x="192" y="82" text-anchor="middle" fill="#00e699" font-family="Inter,Arial,sans-serif" font-weight="800" font-size="13" letter-spacing="5">ENDURANCE · MMT</text></svg>`,
  },
  // Real motorsport & simracing technical sponsors (replaces legacy fictitious placeholders)
  {
    id: "tech-aero-labs",
    label: "Brembo Braking Systems",
    svg: (c) =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 84"><rect x="6" y="14" width="44" height="56" rx="8" fill="#dc2626"/><text x="28" y="54" text-anchor="middle" fill="#ffffff" font-family="Inter,Arial,sans-serif" font-weight="900" font-size="32">b</text><text x="64" y="48" fill="${c}" font-family="Inter,Arial,sans-serif" font-weight="900" font-size="38" letter-spacing="2">brembo</text><text x="66" y="70" fill="#ef4444" font-family="Inter,Arial,sans-serif" font-weight="800" font-size="14" letter-spacing="4">BRAKING SYSTEMS</text></svg>`,
  },
  {
    id: "tech-slick-grip",
    label: "Michelin Motorsport",
    svg: (c) =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 84"><rect x="6" y="14" width="44" height="56" rx="8" fill="#003da5"/><text x="28" y="54" text-anchor="middle" fill="#facc15" font-family="Inter,Arial,sans-serif" font-weight="900" font-size="30">M</text><text x="64" y="48" fill="${c}" font-family="Inter,Arial,sans-serif" font-weight="900" font-size="36" letter-spacing="2">MICHELIN</text><text x="66" y="70" fill="#facc15" font-family="Inter,Arial,sans-serif" font-weight="800" font-size="14" letter-spacing="5">MOTORSPORT</text></svg>`,
  },
  {
    id: "tech-telemetry-pro",
    label: "Garage 61 Telemetry",
    svg: (c) =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 84"><rect x="6" y="14" width="52" height="56" rx="8" fill="#00e699"/><text x="32" y="54" text-anchor="middle" fill="#05120d" font-family="Inter,Arial,sans-serif" font-weight="900" font-size="28">61</text><text x="72" y="48" fill="${c}" font-family="Inter,Arial,sans-serif" font-weight="900" font-size="34" letter-spacing="2">GARAGE 61</text><text x="74" y="70" fill="#00e699" font-family="Inter,Arial,sans-serif" font-weight="800" font-size="14" letter-spacing="4">IRACING TELEMETRY</text></svg>`,
  },
  {
    id: "tech-race-fuel",
    label: "Mobil 1 Racing Oils",
    svg: (c) =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 390 84"><rect x="8" y="14" width="54" height="56" rx="8" fill="#0f172a" stroke="#ef4444" stroke-width="3"/><text x="35" y="54" text-anchor="middle" fill="#ef4444" font-family="Inter,Arial,sans-serif" font-weight="900" font-size="34">1</text><text x="76" y="48" fill="${c}" font-family="Inter,Arial,sans-serif" font-weight="900" font-size="36" letter-spacing="2">Mobil 1</text><text x="78" y="70" fill="#ef4444" font-family="Inter,Arial,sans-serif" font-weight="800" font-size="14" letter-spacing="5">RACING OILS</text></svg>`,
  },
  // Clean National Flags for roof/door pilot strip
  {
    id: "flag-esp",
    label: "Bandera España (ESP)",
    svg: () =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 140"><rect width="240" height="35" y="0" fill="#aa151b"/><rect width="240" height="70" y="35" fill="#f1bf00"/><rect width="240" height="35" y="105" fill="#aa151b"/></svg>`,
  },
  {
    id: "flag-eu",
    label: "Bandera Europa (EU)",
    svg: () =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 140"><rect width="240" height="140" fill="#003399"/><circle cx="120" cy="70" r="38" fill="none" stroke="#ffcc00" stroke-width="6" stroke-dasharray="6 14"/></svg>`,
  },
  {
    id: "flag-ita",
    label: "Bandera Italia (ITA)",
    svg: () =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 140"><rect width="80" height="140" x="0" fill="#009246"/><rect width="80" height="140" x="80" fill="#ffffff"/><rect width="80" height="140" x="160" fill="#ce2b37"/></svg>`,
  },
  {
    id: "flag-ger",
    label: "Bandera Alemania (GER)",
    svg: () =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 140"><rect width="240" height="47" y="0" fill="#111111"/><rect width="240" height="47" y="47" fill="#dd0000"/><rect width="240" height="46" y="94" fill="#ffce00"/></svg>`,
  },
];

export function cloneZones(zones: Record<ZoneKey, ZoneRect>): Record<ZoneKey, ZoneRect> {
  const out = {} as Record<ZoneKey, ZoneRect>;
  for (const [k, v] of Object.entries(zones)) {
    out[k as ZoneKey] = { ...v };
  }
  return out;
}

export function createDefaultDecals(): DecalLayer[] {
  return [
    {
      id: "decal-hood-crest",
      name: "Escudo MMT Capó",
      kind: "builtin",
      assetId: "mmt-crest",
      color: "#f8fafc",
      x: 0.5,
      y: 0.17,
      scale: 0.14,
      rotation: 0,
      opacity: 1,
      mirrorX: false,
      zoneHint: "hood",
    },
    {
      id: "decal-side-wordmark",
      name: "MUNTRUME Lateral",
      kind: "builtin",
      assetId: "mmt-wordmark",
      color: "#f8fafc",
      x: 0.165,
      y: 0.65,
      scale: 0.22,
      rotation: 0,
      opacity: 0.96,
      mirrorX: true,
      zoneHint: "leftSide",
    },
    {
      id: "decal-wing-url",
      name: "MUNTRU.ME Alerón",
      kind: "builtin",
      assetId: "muntru-url",
      color: "#090b0f",
      x: 0.5,
      y: 0.86,
      scale: 0.30,
      rotation: 0,
      opacity: 1,
      mirrorX: false,
      zoneHint: "rearWing",
    },
  ];
}

export function createInitialDesign(carId = "porsche992rgt3", driverId = "albertot", presetId: PresetDefinition["id"] = "pearl-shift"): SkinDesignState {
  const car = CAR_PROFILES.find((c) => c.id === carId) ?? CAR_PROFILES[0];
  const driver = DRIVER_PROFILES.find((d) => d.id === driverId) ?? DRIVER_PROFILES[0];
  const preset = SKIN_PRESETS.find((p) => p.id === presetId) ?? SKIN_PRESETS[0];

  return {
    version: 2,
    name: `MMT · ${car.name} #${driver.number}`,
    carId: car.id,
    driverId: driver.id,
    customDriverName: driver.name,
    customNumber: driver.number,
    customerId: driver.customerId,
    resolution: 2048,
    pattern: "iracing-works-01",
    surfaceTexture: "none",
    psdPatternName: null,
    palette: { ...preset.palette },
    spec: { ...preset.spec, carbonAccent: false },
    fontStyle: preset.fontStyle,
    showNumberOnCar: false,
    zones: cloneZones(car.defaultZones),
    decals: [],
    strokes: [],
    updatedAt: new Date().toISOString(),
  };
}

export function getCarById(id: string): CarProfile {
  const exact = CAR_PROFILES.find((c) => c.id === id);
  if (exact) return exact;

  const slug = (id || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (/^(corvettez06gt3r|corvettec8gt3|chevroletcorvettez06gt3r|chevroletgt3|chevygt3|corvettegt3|z06rgt3|z06gt3r)$/.test(slug)) {
    const vette = CAR_PROFILES.find((c) => c.id === "chevyvettez06rgt3");
    if (vette) return vette;
  }
  if (/^(lamborghinitemerariogt3|lamborghinitemerario|temerariogt3|temerario|lambotemerariogt3|lambotemerario)$/.test(slug)) {
    const temerario = CAR_PROFILES.find((c) => c.id === "lamborghinitemerariogt3");
    if (temerario) return temerario;
  }
  if (/^(amvantageevogt3|astonmartinvantageevogt3|vantageevogt3)$/.test(slug)) {
    const aston = CAR_PROFILES.find((c) => c.id === "astonmartinvantagegt3");
    if (aston) return { ...aston, id: "amvantageevogt3", iracingFolder: "amvantageevogt3" };
  }
  if (/^(mercedesamgevogt3|amgevogt3|mercedesamggt32020)$/.test(slug)) {
    const merc = CAR_PROFILES.find((c) => c.id === "mercedesamggt3");
    if (merc) return { ...merc, id: "mercedesamgevogt3", iracingFolder: "mercedesamgevogt3" };
  }
  const indexed = (carsIndexData?.cars || []).find((c) => c.car_slug.toLowerCase() === (id || "").toLowerCase());
  if (indexed) {
    const validCat = (
      ["GT3", "GTP / Hypercar", "LMP2 / LMP3", "GT4 & Cup", "Fórmula", "TCR & Producción"].includes(indexed.category)
        ? indexed.category
        : "TCR & Producción"
    ) as CarCategory;
    return {
      id: indexed.car_slug,
      name: indexed.name,
      brand: indexed.brand || "iRacing",
      category: validCat,
      iracingFolder: indexed.car_slug,
      logoPath: "/assets/brand/muntrume-mono-white.svg",
      notes: `Vehículo oficial iRacing (${indexed.category}) · Arquetipo ${indexed.archetype}.`,
      defaultZones: getArchetypeZones(indexed.category, indexed.car_slug),
    };
  }

  return CAR_PROFILES[0];
}

export function getDriverById(id: string): DriverProfile {
  return DRIVER_PROFILES.find((d) => d.id === id) ?? DRIVER_PROFILES[0];
}
