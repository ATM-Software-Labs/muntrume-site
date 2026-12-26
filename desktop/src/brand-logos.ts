import { NEUTRAL_BRAND_MARK, OFFICIAL_BRAND_PATHS } from "./cars/brand-icons";
import { colorForLogo, NEUTRAL_BRAND_HEX } from "./cars/brand-colors";
import { CAR_CATALOG_LIST } from "./cars/catalog";
import { BRAND_LOGO_ASSETS, brandLogoSvg } from "./cars/brand-logo-assets";

export interface CarBrandInfo {
  id: string;
  name: string;
  color: string;
  bg: string;
  svg: string;
}

const normKey = (s: string) => {
  const leaf = String(s || "").trim().split(/[\\/]/).pop() || "";
  return leaf.toLowerCase().replace(/[^a-z0-9]/g, "");
};

const CATALOG_BRAND_BY_KEY = new Map(
  CAR_CATALOG_LIST.map((c) => [
    normKey(c.carFolder),
    { logo: c.svgLogoId, name: c.brand, color: c.accentColor },
  ])
);

interface BrandRule {
  logo: string;
  name: string;
}

const FALLBACK_BRAND_RULES: Array<[RegExp, BrandRule]> = [
  [/raygr|gr22|ff1600/i, { logo: "logo-ford", name: "Ford" }],
  [/formulavee|fvee|volkswagen|vwjetta|jettatdi|beetle/i, { logo: "logo-vw", name: "Volkswagen" }],
  [/mercedes|amg|\bmerc\b|w12|w13/i, { logo: "logo-mercedes", name: "Mercedes-AMG" }],
  [/porsche|911|992|991|963|718|cayman|missionr|919|rsr|pcup/i, { logo: "logo-porsche", name: "Porsche" }],
  [/ferrari|296|488|499p/i, { logo: "logo-ferrari", name: "Ferrari" }],
  [/bmw|m4gt|m4g82|m8gte|m2cs|m2g87|z4gt3|bmwm2|bmwm4|bmwlmdh|hybridv8/i, { logo: "logo-bmw", name: "BMW" }],
  [/audi|r8lms|rs3lms|90gto/i, { logo: "logo-audi", name: "Audi" }],
  [/\b(lamborghini|huracan|temerario|gallardo)\b|lamborghinievogt3|lamborghinitemerariogt3|lamborghinihuracan|lamborghinisc63/i, { logo: "logo-lambo", name: "Lamborghini" }],
  [/mclaren|720s|570s|mp4/i, { logo: "logo-mclaren", name: "McLaren" }],
  [/aston|amvantage|amvalkyrie|vantagegt|valkyriegtp|dbr9/i, { logo: "logo-aston", name: "Aston Martin" }],
  [/cadillac|vseries|ctsvr/i, { logo: "logo-cadillac", name: "Cadillac" }],
  [/acura|arx06|arx01|hpd|nsx/i, { logo: "logo-acura", name: "Acura" }],
  [/stockcarsford|mustang|fr500|gt40|specracer|fiesta|thunderbird|fusion|f150|ministock|streetstockeagle|\bford\b/i, { logo: "logo-ford", name: "Ford" }],
  [/stockcarschevy|corvette|chevy|chevrolet|camaro|silverado|impala|montecarlo|vette|c8r|c7dp|c6r|z06|streetstock(?!eagle)/i, { logo: "logo-chevy", name: "Chevrolet" }],
  [/toyota|gr86|supra|tundra|camry/i, { logo: "logo-toyota", name: "Toyota" }],
  [/mazda|mx5|miata|solstice/i, { logo: "logo-mazda", name: "Mazda" }],
  [/honda|civic/i, { logo: "logo-honda", name: "Honda" }],
  [/hyundai|elantra|veloster/i, { logo: "logo-hyundai", name: "Hyundai" }],
  [/renault|clio|formularenault/i, { logo: "logo-renault", name: "Renault" }],
  [/trucksram|ram1500/i, { logo: "logo-ram", name: "Ram" }],
  [/formulair04|ir04|fiacrosscar|fiaf4|\bf4\b|\bfia\b/i, { logo: "logo-fia", name: "FIA" }],
  [/euronascar|nextgen|xfinity|arca|gen4grandnational|skmodified|tourmodified|legends|\bnascar\b/i, { logo: "logo-nascar", name: "NASCAR" }],
  [/dirtlatemodel|dirtmodified|dirtumpmod|dirtstreetstock|dirtcar/i, { logo: "logo-dirtcar", name: "DIRTcar" }],
  [/silvercrown|dirtmidget|dirtsprintnonwinged|dirtmicrosprint|usac/i, { logo: "logo-usac", name: "USAC" }],
  [/dirtsprintwinged|dirtsprint305|\bsprint\b|worldofoutlaws/i, { logo: "logo-woo", name: "World of Outlaws" }],
  [/protruckpro|lucasoil/i, { logo: "logo-lucasoil", name: "Lucas Oil" }],
  [/latemodel2023|superlatemodel|carstour/i, { logo: "logo-carstour", name: "CARS Tour" }],
  [/dallara|lmp2|superformula|sfl|sf23|p217|ir18|ir01|dw12|f312|f317|f3|il15|indycar|indynxt/i, { logo: "logo-dallara", name: "Dallara" }],
  [/tatuus|usf2000|indypro|pm18/i, { logo: "logo-tatuus", name: "Tatuus" }],
  [/ligier|jsp320/i, { logo: "logo-ligier", name: "Ligier" }],
  [/nissan|gtpzxt/i, { logo: "logo-nissan", name: "Nissan" }],
  [/lotus49|lotus79|lotus/i, { logo: "logo-lotus", name: "Lotus" }],
  [/radical/i, { logo: "logo-radical", name: "Radical" }],
  [/caterham/i, { logo: "logo-caterham", name: "Caterham" }],
  [/pontiac/i, { logo: "logo-pontiac", name: "Pontiac" }],
  [/buick/i, { logo: "logo-buick", name: "Buick" }],
  [/holden|commodore/i, { logo: "logo-holden", name: "Holden" }],
  [/skip|rt2000/i, { logo: "logo-skip", name: "Skip Barber" }],
  [/kia|optima/i, { logo: "logo-kia", name: "Kia" }],
  [/subaru|wrx/i, { logo: "logo-subaru", name: "Subaru" }],
  [/williams|fw31/i, { logo: "logo-williams", name: "Williams" }],
  [/ruf|rt12/i, { logo: "logo-ruf", name: "Ruf" }],
  [/riley/i, { logo: "logo-riley", name: "Riley" }],
];

function neutralSvg(color: string): string {
  return `<svg viewBox="0 0 24 24" data-logo-kind="mono" fill="none" style="color:var(--mmt-logo-color,${color})" class="w-full h-full" aria-hidden="true"><circle cx="12" cy="12" r="8.8" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="2.8" stroke="currentColor" stroke-width="1.8"/><path d="M3.5 10.8h5.8m5.4 0h5.8M12 14.8v5.7" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
}

const DEFAULT_BRAND: CarBrandInfo = {
  id: "neutral",
  name: "Sin marca",
  color: NEUTRAL_BRAND_HEX,
  bg: `${NEUTRAL_BRAND_HEX}22`,
  svg: neutralSvg(NEUTRAL_BRAND_HEX),
};

const brandInfoCache = new Map<string, CarBrandInfo>();

export function getCarBrandInfo(carNameOrFolder: string, carScreenName?: string): CarBrandInfo {
  const rawKey = `${String(carNameOrFolder || "").trim()}|${String(carScreenName || "").trim()}`;
  const cached = brandInfoCache.get(rawKey);
  if (cached) return cached;
  let info = computeCarBrandInfo(carNameOrFolder || "");
  if (info.id === "neutral" && carScreenName && carScreenName.trim()) {
    info = computeCarBrandInfo(carScreenName);
  }
  if (brandInfoCache.size > 256) brandInfoCache.clear();
  brandInfoCache.set(rawKey, info);
  return info;
}

function buildOfficialSvg(logoId: string, color: string): string | null {
  const colored = brandLogoSvg(logoId, 32);
  if (colored) return colored;
  const d = OFFICIAL_BRAND_PATHS[logoId];
  if (!d || d === NEUTRAL_BRAND_MARK) return null;
  return `<svg viewBox="0 0 24 24" data-logo-kind="mono" fill="currentColor" fill-rule="evenodd" clip-rule="evenodd" style="color:var(--mmt-logo-color,${color})" class="w-full h-full"><path fill-rule="evenodd" d="${d}"/></svg>`;
}

function computeCarBrandInfo(carNameOrFolder: string): CarBrandInfo {
  const key = normKey(carNameOrFolder);
  const catalogHit = CATALOG_BRAND_BY_KEY.get(key);
  if (catalogHit) {
    const finalColor = colorForLogo(catalogHit.logo).hex;
    const svg = buildOfficialSvg(catalogHit.logo, finalColor) ?? neutralSvg(finalColor);
    return {
      id: catalogHit.logo.replace(/^logo-/, ""),
      name: catalogHit.name,
      color: finalColor,
      bg: `${finalColor}22`,
      svg,
    };
  }

  for (const [regex, meta] of FALLBACK_BRAND_RULES) {
    if (regex.test(carNameOrFolder) || regex.test(key)) {
      const finalColor = colorForLogo(meta.logo).hex;
      const svg = buildOfficialSvg(meta.logo, finalColor);
      if (svg) {
        return {
          id: meta.logo.replace(/^logo-/, ""),
          name: meta.name,
          color: finalColor,
          bg: `${finalColor}22`,
          svg,
        };
      }
    }
  }

  return DEFAULT_BRAND;
}

export function createBrandLogoBadge(carNameOrFolder: string, size: "sm" | "md" = "md"): HTMLSpanElement {
  const brand = getCarBrandInfo(carNameOrFolder);
  const el = document.createElement("span");
  const isCircular = brand.id === "bmw";
  const radius = isCircular ? "rounded-full overflow-hidden" : (size === "sm" ? "rounded-lg" : "rounded-xl");
  const dims = size === "sm" ? `w-6 h-6 p-[3px] ${radius}` : `w-8 h-8 p-1 ${radius}`;
  el.className = `mmt-brand-badge inline-flex items-center justify-center shrink-0 border ${dims}`;
  el.style.background = brand.bg;
  el.style.borderColor = `${brand.color}44`;
  el.style.color = brand.color;
  el.title = brand.name;
  el.innerHTML = brand.svg;
  return el;
}

export interface SupportedBrandCar {
  carFolder: string;
  model: string;
  legacy: boolean;
}

export interface SupportedBrandEntry {
  id: string;
  logoId: string;
  name: string;
  color: string;
  colorKind: "brand" | "neutral";
  logoVerified: boolean;
  path: string;
  carPath: string;
  carPaths: string[];
  cars: SupportedBrandCar[];
  sampleModel: string;
  svg: string;
  sourceUrl: string;
  license: string;
}

const DUPLICATE_CAR_FOLDERS = new Set([
  "mx5mx52016",
  "mxmx52016",
  "formulaveeformulavee2",
  "formulaveeformulavee3",
  "caterhamcaterham420r",
  "caterhamcaterhamacademy",
]);

export function getSupportedBrandsCatalog(): SupportedBrandEntry[] {
  const groups = new Map<string, SupportedBrandEntry>();

  const sortedCars = [...CAR_CATALOG_LIST].sort((a, b) => a.carFolder.localeCompare(b.carFolder));
  for (const car of sortedCars) {
    if (DUPLICATE_CAR_FOLDERS.has(normKey(car.carFolder))) continue;
    const info = getCarBrandInfo(car.carFolder);
    const logoId = `logo-${info.id}`;
    const key = info.name;
    let entry = groups.get(key);
    if (!entry) {
      const color = colorForLogo(logoId);
      const asset = BRAND_LOGO_ASSETS[logoId];
      const path = OFFICIAL_BRAND_PATHS[logoId] || NEUTRAL_BRAND_MARK;
      entry = {
        id: info.id,
        logoId,
        name: info.name,
        color: info.color,
        colorKind: color.kind,
        logoVerified: Boolean(asset),
        path,
        carPath: car.carFolder,
        carPaths: [],
        cars: [],
        sampleModel: `${car.brand} ${car.model}`,
        svg: info.svg,
        sourceUrl: asset?.sourceUrl ?? "",
        license: asset?.license ?? "",
      };
      groups.set(key, entry);
    }
    if (!entry.carPaths.includes(car.carFolder)) {
      entry.carPaths.push(car.carFolder);
      entry.cars.push({ carFolder: car.carFolder, model: car.model, legacy: car.legacy });
    }
  }

  for (const entry of groups.values()) {
    entry.carPath = entry.carPaths[0] || entry.id;
    entry.sampleModel = entry.carPaths.join(" ");
  }

  return [...groups.values()].sort((a, b) => {
    if (a.name === "Sin fabricante único") return 1;
    if (b.name === "Sin fabricante único") return -1;
    return a.name.localeCompare(b.name, "es");
  });
}
