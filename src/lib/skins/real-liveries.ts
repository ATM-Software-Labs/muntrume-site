/**
 * Real-world & historic motorsport liveries mapped per car/brand/category.
 * Uses all 21 UV-safe motorsport patterns (Martini, Gulf, JPS, Tricolor Works,
 * Chevron Works, Endurance Split, Dazzle Test, Apex Shards, Racing Stripes, etc.).
 */

import type { FinishType, PatternStyle } from "./types";

export interface RealLiveryPreset {
  id: string;
  label: string;
  era: string;
  primary: string;
  secondary: string;
  accent: string;
  detail: string;
  pattern: PatternStyle;
  finish: FinishType;
}

const SPECIFIC_CAR_LIVERIES: Array<{ match: RegExp; presets: RealLiveryPreset[] }> = [
  {
    match: /porsche992cup|992.*cup|carrera cup/,
    presets: [
      { id: "pcup-mobil1", label: "Porsche Mobil 1 Supercup", era: "Porsche Cup", primary: "#f8fafc", secondary: "#0f172a", accent: "#dc2626", detail: "#2563eb", pattern: "tricolor-works", finish: "gloss" },
      { id: "pcup-manthey", label: "Manthey Cup Grello #911", era: "Carrera Cup", primary: "#bef264", secondary: "#16a34a", accent: "#090b0f", detail: "#ffffff", pattern: "chevron-works", finish: "gloss" },
      { id: "pcup-tricolor-stripes", label: "Classic Tricolor Stripes Cup", era: "Porsche Cup", primary: "#f8fafc", secondary: "#1d4ed8", accent: "#dc2626", detail: "#38bdf8", pattern: "martini-heritage", finish: "gloss" },
      { id: "pcup-pesc", label: "PESC Esports Works", era: "iRacing PESC", primary: "#0f172a", secondary: "#1e293b", accent: "#ef4444", detail: "#f8fafc", pattern: "endurance-split", finish: "satin" },
      { id: "pcup-gulf", label: "Gulf Heritage Cup", era: "Carrera Cup", primary: "#38bdf8", secondary: "#0284c7", accent: "#f97316", detail: "#0f172a", pattern: "gulf-classic", finish: "gloss" },
    ],
  },
  {
    match: /296challenge|challenge/,
    presets: [
      { id: "fc-trofeo-rosso", label: "Trofeo Pirelli Rosso Corsa", era: "Ferrari Challenge", primary: "#b91c1c", secondary: "#0f172a", accent: "#facc15", detail: "#ffffff", pattern: "racing-stripes", finish: "gloss" },
      { id: "fc-giallo", label: "Modena Giallo Challenge", era: "Ferrari Challenge", primary: "#facc15", secondary: "#b91c1c", accent: "#090b0f", detail: "#ffffff", pattern: "endurance-split", finish: "gloss" },
      { id: "fc-tricolore", label: "Scuderia Tricolore Italia", era: "Ferrari Challenge", primary: "#f8fafc", secondary: "#16a34a", accent: "#dc2626", detail: "#090b0f", pattern: "tricolor-works", finish: "gloss" },
      { id: "fc-carbon", label: "Corsa Clienti Carbon", era: "Ferrari Challenge", primary: "#111827", secondary: "#b91c1c", accent: "#facc15", detail: "#ffffff", pattern: "forged-carbon", finish: "satin" },
    ],
  },
  {
    match: /hyundai|elantra|rs3lms|civictyper|tcr/,
    presets: [
      { id: "tcr-brc-n", label: "Hyundai N Performance Blue", era: "TCR World Tour / IMSA", primary: "#38bdf8", secondary: "#0f172a", accent: "#ef4444", detail: "#ffffff", pattern: "chevron-works", finish: "gloss" },
      { id: "tcr-audi-sport", label: "Audi Sport Comtoyou TCR", era: "TCR World Tour", primary: "#e2e8f0", secondary: "#0f172a", accent: "#dc2626", detail: "#ffffff", pattern: "apex-shards", finish: "satin" },
      { id: "tcr-hrc-civic", label: "Honda HRC JAS Motorsport", era: "IMSA TCR", primary: "#f8fafc", secondary: "#dc2626", accent: "#1d4ed8", detail: "#090b0f", pattern: "tricolor-works", finish: "gloss" },
      { id: "tcr-dazzle", label: "TCR Pre-Season Test Camo", era: "TCR Test", primary: "#0f172a", secondary: "#1e293b", accent: "#f97316", detail: "#f8fafc", pattern: "dazzle-test", finish: "matte" },
    ],
  },
  {
    match: /mx5|miata|gr86|toyotagr86/,
    presets: [
      { id: "cup-gazoo", label: "Toyota GAZOO Racing GR", era: "GR Cup / PCC", primary: "#f8fafc", secondary: "#090b0f", accent: "#dc2626", detail: "#ffffff", pattern: "tricolor-works", finish: "gloss" },
      { id: "cup-mazda-787", label: "Mazda Renown Heritage #55", era: "Global MX-5 Cup", primary: "#ea580c", secondary: "#16a34a", accent: "#f8fafc", detail: "#090b0f", pattern: "apex-shards", finish: "gloss" },
      { id: "cup-castrol", label: "Castrol TOM'S Classic", era: "GR Cup / MX-5", primary: "#f8fafc", secondary: "#16a34a", accent: "#dc2626", detail: "#090b0f", pattern: "chevron-works", finish: "gloss" },
      { id: "cup-soul-red", label: "Soul Red Clubsport", era: "Global MX-5 Cup", primary: "#991b1b", secondary: "#0f172a", accent: "#f8fafc", detail: "#facc15", pattern: "racing-stripes", finish: "metallic" },
    ],
  },
  {
    match: /dallarap217|ligierjsp320|lmp2|lmp3/,
    presets: [
      { id: "lmp-jumbo", label: "Racing Team Nederland #29", era: "WEC / IMSA LMP2", primary: "#facc15", secondary: "#090b0f", accent: "#f8fafc", detail: "#dc2626", pattern: "endurance-split", finish: "gloss" },
      { id: "lmp-united", label: "United Autosports #22", era: "IMSA LMP2 / Le Mans", primary: "#1d4ed8", secondary: "#0f172a", accent: "#ef4444", detail: "#ffffff", pattern: "tricolor-works", finish: "gloss" },
      { id: "lmp-ao-spike", label: "AO Racing 'Spike' #99", era: "IMSA LMP2", primary: "#7e22ce", secondary: "#0f172a", accent: "#f97316", detail: "#ffffff", pattern: "stealth-camo", finish: "gloss" },
      { id: "lmp-ligier-works", label: "Ligier Works French Blue", era: "IMSA VP LMP3", primary: "#0284c7", secondary: "#0f172a", accent: "#ef4444", detail: "#ffffff", pattern: "chevron-works", finish: "metallic" },
    ],
  },
  {
    match: /superformula|sf23|lights324|dallaraf3|formulair04|raygr22|formulavee/,
    presets: [
      { id: "sf-toms", label: "Vantelin TOM'S Emerald #37", era: "Super Formula", primary: "#065f46", secondary: "#090b0f", accent: "#bef264", detail: "#ffffff", pattern: "endurance-split", finish: "metallic" },
      { id: "f3-prema", label: "Prema Powerteam Tricolore", era: "FIA F3 / F4", primary: "#dc2626", secondary: "#f8fafc", accent: "#16a34a", detail: "#090b0f", pattern: "tricolor-works", finish: "gloss" },
      { id: "f1-jps", label: "Lotus JPS Black & Gold", era: "Formula Heritage", primary: "#090b0f", secondary: "#1e293b", accent: "#ca8a04", detail: "#facc15", pattern: "jps-pinstripe", finish: "gloss" },
      { id: "f1-gulf", label: "Gulf Heritage Open-Wheel", era: "Formula Heritage", primary: "#38bdf8", secondary: "#0284c7", accent: "#f97316", detail: "#0f172a", pattern: "gulf-classic", finish: "gloss" },
      { id: "f1-tricolor-stripes", label: "Classic Tricolor Stripes", era: "Formula Heritage", primary: "#f8fafc", secondary: "#1d4ed8", accent: "#dc2626", detail: "#38bdf8", pattern: "martini-heritage", finish: "gloss" },
      { id: "f-mmt", label: "Muntrume Formula Works", era: "MMT Open-Wheel", primary: "#0f1722", secondary: "#1a2c3a", accent: "#00e699", detail: "#ffffff", pattern: "chevron-works", finish: "satin" },
    ],
  },
];

const BRAND_LIVERIES: Array<{ match: RegExp; presets: RealLiveryPreset[] }> = [
  {
    match: /porsche|992|963|718|991/,
    presets: [
      { id: "manthey-grello", label: "Manthey 'Grello' #911", era: "NLS / N24", primary: "#bef264", secondary: "#16a34a", accent: "#090b0f", detail: "#ffffff", pattern: "chevron-works", finish: "gloss" },
      { id: "ao-rexy", label: "AO Racing 'Rexy' #77", era: "IMSA GTD Pro", primary: "#22c55e", secondary: "#14532d", accent: "#f8fafc", detail: "#ef4444", pattern: "stealth-camo", finish: "gloss" },
      { id: "penske-wec", label: "Porsche Penske #6", era: "WEC / IMSA GTP", primary: "#f8fafc", secondary: "#dc2626", accent: "#0f172a", detail: "#facc15", pattern: "endurance-split", finish: "gloss" },
      { id: "lemans-heritage-82", label: "Le Mans 1982 Heritage", era: "Histórica", primary: "#f8fafc", secondary: "#1e3a8a", accent: "#ca8a04", detail: "#dc2626", pattern: "tricolor-works", finish: "gloss" },
      { id: "classic-tricolor-911", label: "Classic Tricolor Stripes", era: "Histórica", primary: "#f8fafc", secondary: "#1d4ed8", accent: "#dc2626", detail: "#38bdf8", pattern: "martini-heritage", finish: "gloss" },
      { id: "pink-pig", label: "Pink Pig 'Sau' #92", era: "Le Mans 1971/2018", primary: "#f472b6", secondary: "#db2777", accent: "#be123c", detail: "#ffffff", pattern: "topo-flow", finish: "satin" },
    ],
  },
  {
    match: /ferrari|296|499p|488/,
    presets: [
      { id: "af-corse-51", label: "AF Corse Le Mans #51", era: "WEC / GTWC", primary: "#b91c1c", secondary: "#7f1d1d", accent: "#facc15", detail: "#ffffff", pattern: "racing-stripes", finish: "gloss" },
      { id: "modena-83", label: "AF Corse Giallo #83", era: "WEC 2024", primary: "#facc15", secondary: "#b91c1c", accent: "#090b0f", detail: "#ffffff", pattern: "endurance-split", finish: "gloss" },
      { id: "risi-62", label: "Risi Competizione #62", era: "IMSA GTD Pro", primary: "#dc2626", secondary: "#0f172a", accent: "#ffffff", detail: "#facc15", pattern: "chevron-works", finish: "gloss" },
      { id: "cetilar-47", label: "Cetilar Racing #47", era: "IMSA / WEC", primary: "#1e3a8a", secondary: "#0f172a", accent: "#38bdf8", detail: "#ffffff", pattern: "pearl-shift", finish: "metallic" },
      { id: "fxx-carbon", label: "Corsa Clienti Carbon", era: "Track", primary: "#111827", secondary: "#b91c1c", accent: "#facc15", detail: "#ffffff", pattern: "forged-carbon", finish: "satin" },
    ],
  },
  {
    match: /bmw|m4|m8|m2|lmdh|hybridv8|z4/,
    presets: [
      { id: "bmw-m-works", label: "BMW M Motorsport Works", era: "IMSA / WEC", primary: "#f8fafc", secondary: "#0f172a", accent: "#2563eb", detail: "#ef4444", pattern: "tricolor-works", finish: "gloss" },
      { id: "wrt-46-rossi", label: "Team WRT #46 (Rossi)", era: "GTWC / WEC", primary: "#0f172a", secondary: "#1d4ed8", accent: "#facc15", detail: "#ffffff", pattern: "apex-shards", finish: "satin" },
      { id: "rowe-998", label: "ROWE Racing #998", era: "Spa 24h / N24", primary: "#facc15", secondary: "#090b0f", accent: "#dc2626", detail: "#ffffff", pattern: "endurance-split", finish: "gloss" },
      { id: "paul-miller-1", label: "Paul Miller Racing #1", era: "IMSA GTD Pro", primary: "#1d4ed8", secondary: "#090b0f", accent: "#38bdf8", detail: "#ffffff", pattern: "chevron-works", finish: "gloss" },
      { id: "classic-orange-gt", label: "Classic Orange GT", era: "Histórica", primary: "#ea580c", secondary: "#090b0f", accent: "#ffffff", detail: "#22c55e", pattern: "jps-pinstripe", finish: "gloss" },
    ],
  },
  {
    match: /audi|r8|rs3|r18|90_gto/,
    presets: [
      { id: "audi-sport-wrt", label: "Audi Sport WRT #32", era: "GTWC", primary: "#e2e8f0", secondary: "#0f172a", accent: "#dc2626", detail: "#ffffff", pattern: "apex-shards", finish: "satin" },
      { id: "abt-dtm", label: "ABT Sportsline #7", era: "DTM", primary: "#1e3a8a", secondary: "#dc2626", accent: "#facc15", detail: "#ffffff", pattern: "chevron-works", finish: "gloss" },
      { id: "quattro-84", label: "Audi Quattro 1984", era: "Histórica", primary: "#f8fafc", secondary: "#475569", accent: "#dc2626", detail: "#ca8a04", pattern: "tricolor-works", finish: "gloss" },
      { id: "sainteloc-25", label: "Saintéloc Racing #25", era: "Spa 24h", primary: "#0f172a", secondary: "#dc2626", accent: "#38bdf8", detail: "#ffffff", pattern: "forged-carbon", finish: "satin" },
      { id: "joest-silver", label: "Joest Le Mans Silver", era: "Histórica", primary: "#cbd5e1", secondary: "#0f172a", accent: "#dc2626", detail: "#ffffff", pattern: "brushed-metal", finish: "metallic" },
    ],
  },
  {
    match: /mercedes|amg|w12|w13/,
    presets: [
      { id: "amg-petronas", label: "Mercedes-AMG Petronas", era: "F1 / GT3", primary: "#475569", secondary: "#0f172a", accent: "#00d2be", detail: "#ffffff", pattern: "brushed-metal", finish: "metallic" },
      { id: "mamba-mann", label: "Mann-Filter 'Mamba' #48", era: "DTM / GTWC", primary: "#facc15", secondary: "#16a34a", accent: "#090b0f", detail: "#ffffff", pattern: "hex-stealth", finish: "gloss" },
      { id: "winward-57", label: "Winward Racing #57", era: "IMSA / DTM", primary: "#0f172a", secondary: "#0284c7", accent: "#38bdf8", detail: "#ffffff", pattern: "pearl-shift", finish: "gloss" },
      { id: "sunenergy1-75", label: "SunEnergy1 #75", era: "Bathurst 12h", primary: "#090b0f", secondary: "#1e293b", accent: "#f97316", detail: "#38bdf8", pattern: "carbon-exposed", finish: "chrome" },
    ],
  },
  {
    match: /mclaren|720s|570s|mp4/,
    presets: [
      { id: "mclaren-papaya", label: "McLaren Papaya Works", era: "GT3 / GT4", primary: "#ea580c", secondary: "#0f172a", accent: "#38bdf8", detail: "#ffffff", pattern: "endurance-split", finish: "satin" },
      { id: "gulf-mclaren", label: "Gulf Racing Heritage", era: "Le Mans / Monaco", primary: "#38bdf8", secondary: "#0284c7", accent: "#f97316", detail: "#0f172a", pattern: "gulf-classic", finish: "gloss" },
      { id: "pfaff-plaid", label: "Pfaff Motorsport #9", era: "IMSA GTD Pro", primary: "#dc2626", secondary: "#090b0f", accent: "#ffffff", detail: "#facc15", pattern: "checkered-flag", finish: "gloss" },
      { id: "garage-59", label: "Garage 59 #159", era: "GTWC", primary: "#0f172a", secondary: "#1e293b", accent: "#f97316", detail: "#ffffff", pattern: "forged-carbon", finish: "satin" },
    ],
  },
  {
    match: /aston|vantage|valkyrie|dbr9/,
    presets: [
      { id: "amr-works", label: "AMR British Green & Lime", era: "WEC / IMSA", primary: "#065f46", secondary: "#022c22", accent: "#a3e635", detail: "#ffffff", pattern: "chevron-works", finish: "metallic" },
      { id: "heart-of-racing", label: "Heart of Racing #23", era: "IMSA / WEC", primary: "#0284c7", secondary: "#0f172a", accent: "#a3e635", detail: "#ffffff", pattern: "endurance-split", finish: "gloss" },
      { id: "gulf-dbr9", label: "Gulf DBR9 #009", era: "Le Mans 2008", primary: "#38bdf8", secondary: "#0284c7", accent: "#f97316", detail: "#0f172a", pattern: "gulf-classic", finish: "gloss" },
      { id: "comtoyou-007", label: "Comtoyou Racing #007", era: "Spa 24h Winner", primary: "#064e3b", secondary: "#090b0f", accent: "#bef264", detail: "#ffffff", pattern: "jps-pinstripe", finish: "metallic" },
    ],
  },
  {
    match: /ford|mustang/,
    presets: [
      { id: "multimatic-64", label: "Ford Multimatic #64", era: "IMSA GTD Pro", primary: "#1d4ed8", secondary: "#0f172a", accent: "#38bdf8", detail: "#ffffff", pattern: "chevron-works", finish: "gloss" },
      { id: "proton-77", label: "Proton Competition #77", era: "WEC / Le Mans", primary: "#090b0f", secondary: "#1e293b", accent: "#facc15", detail: "#ffffff", pattern: "jps-pinstripe", finish: "satin" },
      { id: "gulf-gt40", label: "Gulf GT40 Le Mans 1968", era: "Histórica", primary: "#38bdf8", secondary: "#0284c7", accent: "#f97316", detail: "#0f172a", pattern: "gulf-classic", finish: "gloss" },
      { id: "motorcraft-heritage", label: "Motorcraft IMSA 1985", era: "Histórica", primary: "#f8fafc", secondary: "#dc2626", accent: "#1d4ed8", detail: "#090b0f", pattern: "racing-stripes", finish: "gloss" },
    ],
  },
  {
    match: /corvette|chevy|camaro|silverado|cadillac|vseries/,
    presets: [
      { id: "corvette-pratt-3", label: "Corvette Racing #3", era: "IMSA / WEC", primary: "#facc15", secondary: "#090b0f", accent: "#ef4444", detail: "#ffffff", pattern: "endurance-split", finish: "gloss" },
      { id: "cadillac-whelen-31", label: "Cadillac Whelen #31", era: "IMSA GTP", primary: "#dc2626", secondary: "#090b0f", accent: "#f8fafc", detail: "#facc15", pattern: "chevron-works", finish: "gloss" },
      { id: "cadillac-01-gold", label: "Cadillac Racing #01", era: "IMSA / Le Mans", primary: "#facc15", secondary: "#1d4ed8", accent: "#090b0f", detail: "#ffffff", pattern: "apex-shards", finish: "metallic" },
      { id: "corvette-dazzle", label: "Pratt Miller Test Camo", era: "IMSA Test", primary: "#090b0f", secondary: "#1e293b", accent: "#facc15", detail: "#f8fafc", pattern: "dazzle-test", finish: "matte" },
    ],
  },
  {
    match: /lamborghini|huracan|temerario/,
    presets: [
      { id: "iron-lynx-63", label: "Iron Lynx #63", era: "IMSA / WEC", primary: "#16a34a", secondary: "#090b0f", accent: "#facc15", detail: "#ffffff", pattern: "forged-carbon", finish: "satin" },
      { id: "iron-dames-85", label: "Iron Dames #85", era: "WEC / IMSA", primary: "#ec4899", secondary: "#090b0f", accent: "#ffffff", detail: "#f472b6", pattern: "apex-shards", finish: "gloss" },
      { id: "grasser-19", label: "Grasser Racing Team #19", era: "GTWC / DTM", primary: "#84cc16", secondary: "#090b0f", accent: "#ffffff", detail: "#facc15", pattern: "chevron-works", finish: "gloss" },
      { id: "kpax-6", label: "K-PAX Racing #6", era: "GT World Challenge", primary: "#ea580c", secondary: "#090b0f", accent: "#ffffff", detail: "#facc15", pattern: "stealth-camo", finish: "satin" },
    ],
  },
  {
    match: /acura|arx06|nsx|honda|hpd/,
    presets: [
      { id: "wtr-10", label: "Wayne Taylor Racing #10", era: "IMSA GTP", primary: "#0284c7", secondary: "#090b0f", accent: "#38bdf8", detail: "#ffffff", pattern: "chevron-works", finish: "gloss" },
      { id: "msr-60", label: "Meyer Shank Racing #60", era: "Daytona 24h", primary: "#ec4899", secondary: "#090b0f", accent: "#ffffff", detail: "#38bdf8", pattern: "endurance-split", finish: "gloss" },
      { id: "hrc-tricolor", label: "Honda Racing HRC", era: "IMSA / Super GT", primary: "#f8fafc", secondary: "#dc2626", accent: "#1d4ed8", detail: "#0f172a", pattern: "tricolor-works", finish: "gloss" },
      { id: "castrol-mugen", label: "Castrol Mugen NSX", era: "JGTC Histórica", primary: "#f8fafc", secondary: "#16a34a", accent: "#dc2626", detail: "#090b0f", pattern: "racing-stripes", finish: "gloss" },
    ],
  },
];

const FALLBACK_LIVERIES: RealLiveryPreset[] = [
  { id: "mmt-works", label: "Muntrume Factory Works", era: "MMT", primary: "#0f1722", secondary: "#1a2c3a", accent: "#00e699", detail: "#f8fafc", pattern: "chevron-works", finish: "satin" },
  { id: "gulf-classic", label: "Gulf Racing Heritage", era: "Le Mans", primary: "#38bdf8", secondary: "#0284c7", accent: "#f97316", detail: "#0f172a", pattern: "gulf-classic", finish: "gloss" },
  { id: "classic-tricolor-stripes", label: "Classic Tricolor Stripes", era: "Histórica", primary: "#f8fafc", secondary: "#1d4ed8", accent: "#dc2626", detail: "#38bdf8", pattern: "martini-heritage", finish: "gloss" },
  { id: "jps-gold", label: "Black & Gold Classic", era: "Histórica", primary: "#090b0f", secondary: "#1e293b", accent: "#ca8a04", detail: "#facc15", pattern: "jps-pinstripe", finish: "gloss" },
  { id: "dazzle-proto", label: "Pre-Season Dazzle Camo", era: "Test", primary: "#090b0f", secondary: "#1e293b", accent: "#00e699", detail: "#e2e8f0", pattern: "dazzle-test", finish: "matte" },
];

const UNIVERSAL_SERIES_KITS: RealLiveryPreset[] = [
  { id: "uni-mmt-enduro", label: "MMT Oficial Endurance", era: "Kit Completo", primary: "#0f1722", secondary: "#1a2c3a", accent: "#00e699", detail: "#f8fafc", pattern: "pearl-shift", finish: "satin" },
  { id: "uni-mmt-classic", label: "MMT Clásico Verde/Blanco", era: "Kit Completo", primary: "#0e8f48", secondary: "#f8fafc", accent: "#0b0f14", detail: "#00e699", pattern: "iracing-works-01", finish: "gloss" },
  { id: "uni-carbon-hood", label: "Full Carbon Hood & Roof", era: "Kit Completo", primary: "#0b2545", secondary: "#13315c", accent: "#00e699", detail: "#f8fafc", pattern: "carbon-hood-roof", finish: "metallic" },
  { id: "uni-night-24h", label: "24h Night Spec Reflective", era: "Endurance 24H", primary: "#090d14", secondary: "#162032", accent: "#00ff9d", detail: "#ffffff", pattern: "night-spec-24h", finish: "carbon" },
  { id: "uni-rothmans", label: "Classic Navy & Gold", era: "Heritage", primary: "#f8fafc", secondary: "#0b2545", accent: "#d4af37", detail: "#dc2626", pattern: "rothmans-classic", finish: "gloss" },
  { id: "uni-castrol-wave", label: "Green & Red Wave", era: "Heritage", primary: "#f8fafc", secondary: "#15803d", accent: "#dc2626", detail: "#090d14", pattern: "castrol-wave", finish: "gloss" },
  { id: "uni-marlboro-v", label: "Formula Sharp Chevron", era: "Heritage", primary: "#f8fafc", secondary: "#dc2626", accent: "#090d14", detail: "#facc15", pattern: "marlboro-chevron", finish: "gloss" },
  { id: "uni-neon-vector", label: "Cyber Neon Vector", era: "Esports", primary: "#130924", secondary: "#2e1065", accent: "#f43f5e", detail: "#00e699", pattern: "neon-vector", finish: "satin" },
  { id: "uni-rear-fade", label: "Silver & Teal Rear Fade", era: "Esports", primary: "#cbd5e1", secondary: "#090d14", accent: "#00d2be", detail: "#ffffff", pattern: "rear-fade", finish: "metallic" },
  { id: "uni-speed-lines", label: "Aero Speed Lines Pro", era: "Esports", primary: "#0f172a", secondary: "#1e293b", accent: "#38bdf8", detail: "#00e699", pattern: "speed-lines-pro", finish: "gloss" },
];

export function getRealLiveriesForCar(carSlug: string, brand: string, name: string, category?: string): RealLiveryPreset[] {
  const key = `${carSlug} ${brand} ${name} ${category || ""}`.toLowerCase();
  const specific = SPECIFIC_CAR_LIVERIES.find((b) => b.match.test(key));
  const brandHit = BRAND_LIVERIES.find((b) => b.match.test(key));
  const primaryList = specific ? specific.presets : brandHit ? brandHit.presets : FALLBACK_LIVERIES;
  const seen = new Set(primaryList.map((p) => p.id));
  const merged = [...primaryList];
  for (const extra of UNIVERSAL_SERIES_KITS) {
    if (!seen.has(extra.id)) {
      merged.push(extra);
      seen.add(extra.id);
    }
  }
  return merged;
}
