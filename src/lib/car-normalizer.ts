/**
 * Commercial car name normalizer & 7-category classifier for iRacing internal folder slugs.
 * Turns raw folder names (e.g. "stockcars2 camaro2019", "stockcarschevycamarozl12022",
 * "dirtlatemodel 358", "acuraarx06gtp") into crisp commercial labels.
 */

export type GarageCategory =
  | "GT3"
  | "GTP / LMP2"
  | "GT4"
  | "Formula"
  | "Cup / Touring"
  | "Oval"
  | "Dirt";

export const GARAGE_CATEGORIES: readonly GarageCategory[] = [
  "GT3",
  "GTP / LMP2",
  "GT4",
  "Formula",
  "Cup / Touring",
  "Oval",
  "Dirt",
];

const EXACT_COMMERCIAL_NAMES: Record<string, string> = {
  acuraarx06gtp: "Acura ARX-06 GTP",
  acuransxevo22gt3: "Acura NSX GT3 EVO 22",
  amvalkyriegtp: "Aston Martin Valkyrie GTP",
  amvantageevogt3: "Aston Martin Vantage GT3 EVO",
  astonmartinvantagegt3: "Aston Martin Vantage GT3 EVO",
  amvantagegt4: "Aston Martin Vantage GT4",
  audir8lmsevo2gt3: "Audi R8 LMS EVO II GT3",
  audirs3lmsgen2: "Audi RS 3 LMS Gen 2 TCR",
  bmwlmdh: "BMW M Hybrid V8 GTP",
  bmwmhybridv8: "BMW M Hybrid V8 GTP",
  bmwm4gt3: "BMW M4 GT3 EVO",
  bmwm4g82gt4: "BMW M4 G82 GT4 EVO",
  bmwm2g87: "BMW M2 CS Racing (G87)",
  cadillacvseriesrgtp: "Cadillac V-Series.R GTP",
  chevyvettez06rgt3: "Chevrolet Corvette Z06 GT3.R",
  corvettec8gt3: "Chevrolet Corvette Z06 GT3.R",
  c8rvettegte: "Chevrolet Corvette C8.R GTE",
  dallaraf3: "Dallara F312 F3",
  dallarap217: "Dallara P217 LMP2",
  dallarair18: "Dallara IR18 IndyCar",
  dallarail15: "Dallara IL-15 Indy NXT",
  ferrari296gt3: "Ferrari 296 GT3",
  ferrari296challenge: "Ferrari 296 Challenge",
  ferrari499p: "Ferrari 499P Hypercar",
  fordmustanggt3: "Ford Mustang GT3",
  fordmustanggt4: "Ford Mustang GT4",
  formulair04: "FIA Formula 4",
  formulavee: "Formula Vee",
  hondacivictyper: "Honda Civic Type R TCR",
  hyundaielantrantc: "Hyundai Elantra N TCR",
  lamborghinievogt3: "Lamborghini Huracán GT3 EVO",
  lamborghinitemerariogt3: "Lamborghini Temerario GT3",
  temerariogt3: "Lamborghini Temerario GT3",
  ligierjsp320: "Ligier JS P320 LMP3",
  mclaren720sgt3: "McLaren 720S GT3 EVO",
  mclaren570sgt4: "McLaren 570S GT4",
  mercedesamgevogt3: "Mercedes-AMG GT3 2020",
  mercedesamggt3: "Mercedes-AMG GT3 2020",
  mercedesamggt4: "Mercedes-AMG GT4",
  mx5mx52016: "Mazda MX-5 Cup",
  mx5: "Mazda MX-5 Cup",
  porsche992rgt3: "Porsche 911 GT3 R (992)",
  porsche992cup: "Porsche 911 GT3 Cup (992)",
  porsche963gtp: "Porsche 963 GTP",
  porsche718gt4: "Porsche 718 Cayman GT4 RS",
  raygr22: "Ray FF1600",
  superformulalights324: "Super Formula Lights 324",
  superformulasf23: "Super Formula SF23",
  toyotagr86: "Toyota GR86 Cup",
  // Oval / NASCAR / Dirt internal iRacing folder slugs
  stockcars2camaro2019: "NASCAR Xfinity Chevrolet Camaro (2019)",
  stockcars2mustang2019: "NASCAR Xfinity Ford Mustang (2019)",
  stockcars2supra: "NASCAR Xfinity Toyota Supra",
  stockcarschevycamarozl12022: "NASCAR Cup Chevrolet Camaro ZL1 Next Gen",
  stockcarsfordmustang2022: "NASCAR Cup Ford Mustang Next Gen",
  stockcarstoyotacamry2022: "NASCAR Cup Toyota Camry Next Gen",
  stockcarscamaro2019: "NASCAR Cup Chevrolet Camaro ZL1",
  stockcarsfordmustang2019: "NASCAR Cup Ford Mustang",
  stockcarstoyotacamry2019: "NASCAR Cup Toyota Camry",
  arcachevyss: "ARCA Menards Chevrolet SS",
  dirtlatemodel358: "Dirt Late Model 358",
  dirtlatemodelpro: "Dirt Late Model Pro",
  dirtlatemodellimited: "Dirt Late Model Limited",
  dirtlatemodelsuper: "Dirt Late Model Super",
  dirtsprint305: "Dirt Sprint Car 305",
  dirtsprint360: "Dirt Sprint Car 360",
  dirtsprint410: "Dirt Sprint Car 410",
  dirtmicrosprintwinged: "Dirt Micro Sprint (Winged)",
  dirtmicrosprintnonwinged: "Dirt Micro Sprint (Non-Winged)",
  dirtmidget: "Dirt Midget",
  dirtstreetstock: "Dirt Street Stock",
  dirtumpmodified: "Dirt UMP Modified",
};

export function normalizeCommercialCarName(raw: string, fallbackLabel?: string): string {
  const key = String(raw || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  if (EXACT_COMMERCIAL_NAMES[key]) return EXACT_COMMERCIAL_NAMES[key];

  // If fallbackLabel already looks human-readable (has spaces & uppercase without raw prefixes)
  if (
    fallbackLabel &&
    !/^(stockcars|dirtlatemodel|dirtsprint|trucks\s|latemodel|legends)/i.test(fallbackLabel) &&
    /[A-Z]/.test(fallbackLabel) &&
    fallbackLabel.includes(" ")
  ) {
    return fallbackLabel;
  }

  // Clean token prettifier for any unlisted internal iRacing folder name
  const cleaned = String(fallbackLabel || raw || "")
    .replace(/^stockcars2?\s*/i, "NASCAR ")
    .replace(/^dirtlatemodel\s*/i, "Dirt Late Model ")
    .replace(/^dirtsprint\s*/i, "Dirt Sprint Car ")
    .replace(/^trucks\s*/i, "NASCAR Truck ")
    .replace(/[_-]+/g, " ")
    .replace(/([a-z])([0-9]{4})\b/gi, "$1 ($2)")
    .replace(/\bgt3r?\b/gi, (m) => m.toUpperCase())
    .replace(/\bgt4\b/gi, "GT4")
    .replace(/\bgtp\b/gi, "GTP")
    .replace(/\blmp([23])\b/gi, "LMP$1")
    .replace(/\btcr\b/gi, "TCR")
    .replace(/\bchevy\b/gi, "Chevrolet")
    .replace(/\s+/g, " ")
    .trim();

  return cleaned.replace(/\b([a-z])/g, (ch) => ch.toUpperCase());
}

export function classifyGarageCategory(carId: string, carLabel = ""): GarageCategory {
  const s = `${carId} ${carLabel}`.toLowerCase();
  if (/dirt|rallycross|rx\b|off[- ]?road|pro2|pro4|sprint.*(305|360|410)|midget|ump|microsprint/.test(s)) {
    return "Dirt";
  }
  if (/stockcar|nascar|arca|truck|silverado|tundra|f150|late\s?model|sk\s?modified|street\s?stock|indy.*oval|legends|monte\s?carlo|impala|camaro.*class|super\s?late/.test(s)) {
    return "Oval";
  }
  if (/gtp|lmdh|hypercar|499p|963|arx06|vseries|valkyrie|p217|lmp2|lmp3|jsp320|ligier|c7.*dp|hpd/.test(s)) {
    return "GTP / LMP2";
  }
  if (/gt3|296\s*gt3|992r|z06.*gt3|m4.*gt3|r8.*lms|720s|huracan|temerario|amg.*gt3|vantage.*gt3|nsx.*gt3|mustang.*gt3|gte\b|rsr\b|c8\.?r/.test(s)) {
    return "GT3";
  }
  if (/gt4|718|570s|m4.*gt4|vantage.*gt4|amg.*gt4|mustang.*gt4/.test(s)) {
    return "GT4";
  }
  if (/formula|f1\b|f3\b|f4\b|ir04|ir18|il15|sf23|sfl|ff1600|ray.*gr22|vee|skip\s*barber|indy|lotus\s*(49|79)|tatuus|usf2000|pm18|dallara\s*(f3|ir|il)/.test(s)) {
    return "Formula";
  }
  return "Cup / Touring";
}
