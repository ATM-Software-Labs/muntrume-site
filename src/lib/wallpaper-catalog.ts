import fs from "node:fs";
import path from "node:path";
import { CAR_CATALOG_LIST, type CarMetadata } from "../../desktop/src/cars/catalog";
import schedule from "../../desktop/src/season_schedule_2027_s1.json";
import manifestData from "../data/wallpaper-manifest.json";
import communityManifest from "../data/gallery-community-photos.json";
import { TRACK_GALLERY_PHOTOS } from "../data/paddock-gallery";
import { carGroup } from "./car-group";
import { getCarOfficialSeries } from "./car-series";
import {
  hasBlockedPathSegment,
  isAllowedManifestPath,
  isAllowedRemoteWallpaper,
  pathnameOf,
} from "./wallpaper-allowlist";

const API_BASE = "https://api.muntru.me";

export interface WallpaperItem {
  id: string;
  brand: string;
  model: string;
  carSlug: string;
  carClass: string;
  categoryKey: string;
  circuit: string;
  img: string;
  cleanFileBase: string;
  accentColor: string;
  title: string;
  alt: string;
  seriesId: string;
  seriesSlug: string;
  seriesName: string;
  seriesKind: "series" | "category";
  seriesOrder: number;
  shotIndex: number;
}

export interface WallpaperSeries {
  id: string;
  slug: string;
  name: string;
  kind: "series" | "category";
  order: number;
  accent: string;
  carCount: number;
  items: WallpaperItem[];
}

export interface WallpaperAlbum {
  slug: string;
  title: string;
  carClass: string;
  count: number;
  cover: string;
  items: WallpaperItem[];
  seriesOrder: number;
}

export interface RejectedWallpaper {
  img: string;
  id: string;
  reason: string;
}

export interface WallpaperCatalog {
  items: WallpaperItem[];
  series: WallpaperSeries[];
  albums: WallpaperAlbum[];
  rejected: RejectedWallpaper[];
}

interface ManifestEntry {
  id: string;
  img: string;
  title: string;
  car: string;
  circuit: string;
  category: string;
}

interface GalleryPhoto {
  id?: string;
  title?: string;
  car?: string;
  category?: string;
  track?: string;
  carSlug?: string;
  imageUrl?: string;
  url?: string;
  isOfficialPress?: boolean;
  sourceType?: string;
}

interface ScheduleSeries {
  id: string;
  name: string;
  cars?: string[];
}

/**
 * Imágenes de muntru.me que la página pública mezclaba con los wallpapers
 * (galería estática de paddock y gráficos de serie). No son wallpapers.
 */
export const REMOVED_PUBLIC_LEAKS: readonly RejectedWallpaper[] = [
  {
    img: "/assets/img/hero-bg.webp",
    id: "paddock-telemetry-pit",
    reason: "Asset de paddock/telemetría (hero-bg), no es un wallpaper.",
  },
  {
    img: "/assets/img/series/imsa.jpg",
    id: "gtp-lemans-dusk",
    reason: "Gráfico de la serie IMSA, no es una foto de wallpaper.",
  },
  {
    img: "/assets/img/series/gt-sprint.jpg",
    id: "gt3-sprint-grid",
    reason: "Gráfico de la serie GT Sprint, no es una foto de wallpaper.",
  },
  {
    img: "/assets/img/series/porsche-cup.jpg",
    id: "night-cup-endurance",
    reason: "Gráfico de la serie Porsche Cup, no es una foto de wallpaper.",
  },
];

const SERIES_ORDER = new Map<string, number>(
  ((schedule as { series?: ScheduleSeries[] }).series ?? []).map((series, index) => [series.id, index]),
);

function norm(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "");
}

function findCatalogCar(name: string): CarMetadata | undefined {
  const n = norm(name);
  if (!n) return undefined;
  let best: { car: CarMetadata; score: number } | undefined;
  for (const car of CAR_CATALOG_LIST) {
    const full = norm(`${car.brand} ${car.model}`);
    const model = norm(car.model);
    let score = 0;
    if (n === full) score = 1000 + full.length;
    else if (model.length >= 6 && n === model) score = 800 + model.length;
    else if (full.length >= 8 && n.includes(full)) score = 700 + full.length;
    else if (model.length >= 8 && n.includes(model)) score = 500 + model.length;
    else if (n.length >= 10 && full.startsWith(n)) score = 650 + n.length;
    if (score > 0 && (!best || score > best.score)) best = { car, score };
  }
  return best?.car;
}

function shotIndexOf(title: string, img: string): number {
  const fromTitle = /#(\d+)/.exec(title);
  if (fromTitle) return Number(fromTitle[1]);
  const file = img.split("/").pop() || "";
  const fromFile = /-(\d+)\.[a-z0-9]+$/i.exec(file);
  return fromFile ? Number(fromFile[1]) : 0;
}

function cleanFileBase(brand: string, model: string, id: string): string {
  const base = `${brand}_${model}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return base || id;
}

const BROKEN_REMOTE_URL_PATTERNS: readonly RegExp[] = [
  /carid_139\/shot_ss_[23]_screen_full\.jpg$/i,
  /next-gen-camry-2024-2\.jpg$/i,
  /street-stocks-eagle-01\.jpg$/i,
  /street-stocks-0[28]\.jpg$/i,
  /2021-06-04-1[01]-(?:08-56|59-58)_0\.jpg$/i,
];

function isBrokenRemoteWallpaper(img: string): boolean {
  return BROKEN_REMOTE_URL_PATTERNS.some((rx) => rx.test(img));
}

function cleanSeriesName(name: string): string {
  return name
    .replace(/\s*-\s*2026 Season(?:\s*\d+)?(?:\s*-?\s*Fixed)?\s*$/i, "")
    .replace(/\s+2026 Season(?:\s*\d+)?(?:\s*-?\s*Fixed)?\s*$/i, "")
    .replace(/\bSeries\s+Series\b/gi, "Series")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function normalizeCarClass(rawClass: string, carName: string, category: string): string {
  const blob = `${carName} ${category}`.toLowerCase();
  if (/\b(dirt|sprint car|midget|rallycross|pro 2|pro 4|ump modified|358 modified|big block|late model.*dirt|micro sprint)\b/i.test(blob)) {
    return "DIRT";
  }
  const c = (rawClass || category || "ROAD").trim().toUpperCase();
  if (c === "PROTOTYPE" || c === "GTP" || c === "LMP2" || c === "LMP3") return c;
  if (c.includes("DIRT")) return "DIRT";
  if (c.includes("OVAL") || c.includes("NASCAR") || c.includes("STOCK")) return "OVAL";
  if (c.includes("FORMULA") || c.includes("OPEN WHEEL") || c.includes("INDY")) return "FORMULA";
  return c;
}

function seriesListedInSchedule(carName: string): { id: string; name: string; order: number } | undefined {
  const n = norm(carName);
  if (n.length < 6) return undefined;
  const all = (schedule as { series?: ScheduleSeries[] }).series ?? [];
  for (let index = 0; index < all.length; index++) {
    const series = all[index];
    if ((series.cars ?? []).some((listed) => norm(listed) === n)) {
      return { id: series.id, name: cleanSeriesName(series.name), order: index };
    }
  }
  return undefined;
}

function categorySlug(category: string): string {
  const key = (category || "otros").toLowerCase().replace(/[^a-z0-9]+/g, "") || "otros";
  return `clase-${key}`;
}

function displayBrand(car: CarMetadata | undefined, carName: string): string {
  if (car && car.brand && car.brand !== "Sin fabricante único") return car.brand;
  const n = (carName || "").toLowerCase();
  if (n.includes("ford")) return "Ford";
  if (n.includes("chevrolet") || n.includes("chevy") || n.includes("camaro") || n.includes("corvette") || n.includes("silverado")) return "Chevrolet";
  if (n.includes("toyota") || n.includes("camry") || n.includes("tundra") || n.includes("gr86")) return "Toyota";
  if (n.includes("mazda")) return "Mazda";
  if (n.includes("porsche")) return "Porsche";
  if (n.includes("ferrari")) return "Ferrari";
  if (n.includes("bmw")) return "BMW";
  if (n.includes("mercedes")) return "Mercedes-AMG";
  if (n.includes("audi")) return "Audi";
  if (n.includes("acura")) return "Acura";
  if (n.includes("honda")) return "Honda";
  if (n.includes("hyundai")) return "Hyundai";
  if (n.includes("lamborghini")) return "Lamborghini";
  if (n.includes("mclaren")) return "McLaren";
  if (n.includes("aston martin")) return "Aston Martin";
  if (n.includes("cadillac")) return "Cadillac";
  if (n.includes("dallara") || n.includes("indy") || n.includes("usf") || n.includes("super formula")) return "Dallara";
  if (n.includes("renault")) return "Renault";
  if (n.includes("subaru")) return "Subaru";
  if (n.includes("volkswagen") || n.includes("vw ")) return "Volkswagen";
  if (n.includes("pontiac")) return "Pontiac";
  if (n.includes("buick")) return "Buick";
  if (n.includes("lotus")) return "Lotus";
  if (n.includes("ligier")) return "Ligier";
  if (n.includes("radical")) return "Radical";
  return "Monomarca / Otros";
}

function displayModel(car: CarMetadata | undefined, carName: string): string {
  if (carName.trim()) return carName.trim();
  if (car && car.brand !== "Sin fabricante único") return `${car.brand} ${car.model}`;
  return car?.model || "";
}

function assignSeries(carName: string, category: string): {
  seriesId: string;
  seriesSlug: string;
  seriesName: string;
  seriesKind: "series" | "category";
  seriesOrder: number;
  accent: string;
  brand: string;
  model: string;
  carClass: string;
  carSlug: string;
} {
  const car = findCatalogCar(carName);
  const official = car ? getCarOfficialSeries(car)[0] : undefined;
  const listed = official ? undefined : seriesListedInSchedule(carName);
  if (listed) {
    return {
      seriesId: listed.id,
      seriesSlug: listed.id,
      seriesName: listed.name,
      seriesKind: "series",
      seriesOrder: listed.order,
      accent: car?.accentColor || "#C0C0C0",
      brand: displayBrand(car, carName),
      model: displayModel(car, carName),
      carClass: normalizeCarClass(car?.carClass || "", carName, category),
      carSlug: car?.carFolder || norm(carName),
    };
  }
  if (official) {
    return {
      seriesId: official.id,
      seriesSlug: official.id,
      seriesName: cleanSeriesName(official.name),
      seriesKind: "series",
      seriesOrder: SERIES_ORDER.get(official.id) ?? 9000,
      accent: car?.accentColor || "#C0C0C0",
      brand: displayBrand(car, carName),
      model: displayModel(car, carName),
      carClass: normalizeCarClass(car?.carClass || "", carName, category),
      carSlug: car?.carFolder || norm(carName),
    };
  }
  const key = (category || "otros").toLowerCase();
  return {
    seriesId: categorySlug(key),
    seriesSlug: categorySlug(key),
    seriesName: key.toUpperCase(),
    seriesKind: "category",
    seriesOrder: 10000 + key.charCodeAt(0),
    accent: car?.accentColor || "#C0C0C0",
    brand: displayBrand(car, carName),
    model: displayModel(car, carName) || key.toUpperCase(),
    carClass: normalizeCarClass(car?.carClass || "", carName, key),
    carSlug: car?.carFolder || norm(carName || key),
  };
}

function altText(title: string, model: string, circuit: string): string {
  const base = title.trim() || model.trim();
  if (!circuit.trim() || base.toLowerCase().includes(circuit.trim().toLowerCase())) return base;
  return `${base} · ${circuit.trim()}`;
}

function loadManifest(): ManifestEntry[] {
  const entries = manifestData as ManifestEntry[];
  const publicDir = path.join(process.cwd(), "public");
  const paths = new Set(entries.map((entry) => pathnameOf(entry.img)));
  for (const entry of entries) {
    const imgPath = pathnameOf(entry.img);
    if (!isAllowedManifestPath(imgPath, paths)) {
      throw new Error(`[wallpapers] El manifiesto incluye una ruta no permitida: ${entry.img}`);
    }
    if (hasBlockedPathSegment(imgPath)) {
      throw new Error(`[wallpapers] El manifiesto incluye un segmento bloqueado: ${entry.img}`);
    }
    if (!fs.existsSync(path.join(publicDir, imgPath))) {
      throw new Error(`[wallpapers] El manifiesto apunta a un archivo que no existe: ${entry.img}`);
    }
  }
  return entries;
}

async function fetchOfficialPhotos(): Promise<{ photos: GalleryPhoto[]; albums: Array<Record<string, unknown>> }> {
  const photos: GalleryPhoto[] = [];
  let albums: Array<Record<string, unknown>> = [];
  const fetchRemote =
    typeof process !== "undefined" &&
    (process as unknown as { env?: Record<string, string | undefined> })?.env?.FETCH_REMOTE_GALLERY === "1";
  if (!fetchRemote) {
    return { photos, albums };
  }
  try {
    for (let offset = 0; offset < 5000; offset += 200) {
      const res = await fetch(`${API_BASE}/api/gallery?status=published&sort=popular&limit=200&offset=${offset}`, {
        headers: { "User-Agent": "MuntrumeSiteBuild/2.0 (+https://muntru.me)" },
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) {
        console.warn(`[wallpapers] Galería oficial respondió ${res.status} — continuando compilación sin fotos remotas.`);
        break;
      }
      const data = await res.json();
      if (offset === 0 && Array.isArray(data?.albums)) albums = data.albums;
      const list: GalleryPhoto[] = Array.isArray(data?.photos) ? data.photos : [];
      photos.push(...list);
      if (!list.length || !data?.hasMore) break;
    }
  } catch (err) {
    console.warn(`[wallpapers] Error consultando galería oficial (${err instanceof Error ? err.message : String(err)}) — continuando compilación.`);
  }
  return { photos, albums };
}

function compareItems(a: WallpaperItem, b: WallpaperItem): number {
  if (a.seriesOrder !== b.seriesOrder) return a.seriesOrder - b.seriesOrder;
  const byName = a.model.localeCompare(b.model, "es");
  if (byName !== 0) return byName;
  if (a.shotIndex !== b.shotIndex) return a.shotIndex - b.shotIndex;
  return a.id.localeCompare(b.id);
}

let catalogPromise: Promise<WallpaperCatalog> | null = null;

export function getWallpaperCatalog(): Promise<WallpaperCatalog> {
  if (!catalogPromise) catalogPromise = buildWallpaperCatalog();
  return catalogPromise;
}

async function buildWallpaperCatalog(): Promise<WallpaperCatalog> {
  const rejected: RejectedWallpaper[] = [...REMOVED_PUBLIC_LEAKS];
  const seen = new Set<string>();
  const items: WallpaperItem[] = [];

  const pushItem = (item: WallpaperItem) => {
    if (!item.img || seen.has(item.img) || seen.has(item.id)) return;
    if (hasBlockedPathSegment(item.img)) {
      rejected.push({ img: item.img, id: item.id, reason: "Segmento de ruta interno bloqueado." });
      return;
    }
    seen.add(item.img);
    seen.add(item.id);
    items.push(item);
  };

  const { photos, albums: rawAlbums } = await fetchOfficialPhotos();
  for (const photo of photos) {
    const img = String(photo.imageUrl || photo.url || "");
    const id = String(photo.id || img);
    if (!isAllowedRemoteWallpaper(img, photo) || isBrokenRemoteWallpaper(img)) {
      rejected.push({
        img: img || id,
        id,
        reason: isBrokenRemoteWallpaper(img)
          ? "URL oficial rota / 404 detectada en auditoría."
          : "Fuera del prefijo de media oficial iRacing o sin sourceType official_press.",
      });
      continue;
    }
    const carName = String(photo.car || photo.title || "").trim();
    const category = String(photo.category || "");
    const placed = assignSeries(carName, category);
    const title = String(photo.title || placed.model).trim();
    const circuit = String(photo.track || "").trim();
    pushItem({
      id,
      brand: placed.brand,
      model: placed.model,
      carSlug: String(photo.carSlug || placed.carSlug),
      carClass: placed.carClass,
      categoryKey: category.toLowerCase() || placed.seriesSlug,
      circuit,
      img,
      cleanFileBase: cleanFileBase(placed.brand, placed.model, id),
      accentColor: placed.accent,
      title,
      alt: altText(title, placed.model, circuit),
      seriesId: placed.seriesId,
      seriesSlug: placed.seriesSlug,
      seriesName: placed.seriesName,
      seriesKind: placed.seriesKind,
      seriesOrder: placed.seriesOrder,
      shotIndex: shotIndexOf(title, img),
    });
  }

  // Fotos de la galería, sin lecturas D1: capturas locales en pista + manifiesto estático
  // generado desde una exportación local de community_photos (solo publicadas).
  const publicDir = path.join(process.cwd(), "public");
  const catalogByFolder = new Map(CAR_CATALOG_LIST.map((car) => [car.carFolder.toLowerCase(), car]));
  const nameOf = (car: CarMetadata) =>
    car.brand && car.brand !== "Sin fabricante único" ? [car.brand, car.model].join(" ").trim() : car.model.trim();

  for (const carEntry of CAR_CATALOG_LIST) {
    const folder = carEntry.carFolder.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const file = folder + ".webp";
    const car = carEntry;
    const imgPath = "/assets/gallery/cars/" + file;
    if (!fs.existsSync(path.join(publicDir, "assets/gallery/cars", file))) continue;
    const fullName = nameOf(car);
    const placed = assignSeries(fullName, car.carClass);
    const id = "gal-" + folder;
    pushItem({
      id,
      brand: placed.brand,
      model: fullName,
      carSlug: car.carFolder,
      carClass: placed.carClass,
      categoryKey: car.carClass.toLowerCase(),
      circuit: "",
      img: imgPath,
      cleanFileBase: cleanFileBase(placed.brand, fullName, id),
      accentColor: car.accentColor || placed.accent,
      title: fullName + " · En pista",
      alt: fullName + " · En pista",
      seriesId: placed.seriesId,
      seriesSlug: placed.seriesSlug,
      seriesName: placed.seriesName,
      seriesKind: placed.seriesKind,
      seriesOrder: placed.seriesOrder,
      shotIndex: 0,
    });
  }

  // Capturas en pista de la galería del paddock (se omiten gráficos de serie y hero-bg).
  const leakImgs = new Set(REMOVED_PUBLIC_LEAKS.map((entry) => entry.img));
  for (const photo of TRACK_GALLERY_PHOTOS) {
    const imgPath = pathnameOf(photo.img);
    if (leakImgs.has(imgPath) || !imgPath.startsWith("/assets/img/")) continue;
    if (!fs.existsSync(path.join(publicDir, imgPath))) continue;
    const matched = findCatalogCar(photo.title);
    const carName = matched ? nameOf(matched) : "";
    const placed = assignSeries(carName || photo.title, photo.category);
    const model = carName || "Varios coches";
    pushItem({
      id: photo.id,
      brand: carName ? placed.brand : "",
      model,
      carSlug: carName ? placed.carSlug : "varios-coches",
      carClass: placed.carClass,
      categoryKey: photo.category,
      circuit: photo.circuit,
      img: imgPath,
      cleanFileBase: cleanFileBase(placed.brand, model, photo.id),
      accentColor: placed.accent,
      title: photo.title,
      alt: altText(photo.title, model, photo.circuit),
      seriesId: placed.seriesId,
      seriesSlug: placed.seriesSlug,
      seriesName: placed.seriesName,
      seriesKind: placed.seriesKind,
      seriesOrder: placed.seriesOrder,
      shotIndex: shotIndexOf(photo.title, imgPath),
    });
  }

  for (const photo of communityManifest.photos) {
    const img = String(photo.url || "");
    const id = String(photo.id || img);
    const meta = { isOfficialPress: true, sourceType: "official_press" };
    if (!isAllowedRemoteWallpaper(img, meta) || isBrokenRemoteWallpaper(img)) {
      rejected.push({ img, id, reason: "Fuera de la lista permitida o URL rota." });
      continue;
    }
    const carName = String(photo.car || "").trim();
    const category = String(photo.category || "");
    const placed = assignSeries(carName, category);
    const title = String(photo.title || carName).trim();
    const circuit = String(photo.track || "").trim();
    pushItem({
      id,
      brand: placed.brand,
      model: carName || placed.model,
      carSlug: String(photo.carSlug || placed.carSlug),
      carClass: normalizeCarClass(category.toUpperCase(), carName, category),
      categoryKey: category.toLowerCase() || placed.seriesSlug,
      circuit,
      img,
      cleanFileBase: cleanFileBase(placed.brand, carName || placed.model, id),
      accentColor: placed.accent,
      title,
      alt: altText(title, carName || placed.model, circuit),
      seriesId: placed.seriesId,
      seriesSlug: placed.seriesSlug,
      seriesName: placed.seriesName,
      seriesKind: placed.seriesKind,
      seriesOrder: placed.seriesOrder,
      shotIndex: shotIndexOf(title, img),
    });
  }

  // Only fall back to the 5 generic manifest items if neither remote photos nor local car images exist
  if (items.length === 0) {
    for (const entry of loadManifest()) {
      const placed = assignSeries(entry.car || entry.title, entry.category);
      const circuit = entry.circuit.trim();
      pushItem({
        id: entry.id,
        brand: placed.brand,
        model: entry.car.trim() || placed.model,
        carSlug: placed.carSlug || entry.id,
        carClass: placed.carClass,
        categoryKey: entry.category,
        circuit,
        img: pathnameOf(entry.img),
        cleanFileBase: cleanFileBase(placed.brand, entry.car || entry.title, entry.id),
        accentColor: placed.accent,
        title: entry.title,
        alt: altText(entry.title, entry.car || placed.model, circuit),
        seriesId: placed.seriesId,
        seriesSlug: placed.seriesSlug,
        seriesName: placed.seriesName,
        seriesKind: placed.seriesKind,
        seriesOrder: placed.seriesOrder,
        shotIndex: shotIndexOf(entry.title, entry.img),
      });
    }
  }

  for (const item of items) {
    const group = carGroup(item.model, item.carSlug);
    item.model = group.name;
  }

  items.sort(compareItems);

  // Build Many-to-Many official 2026 S4 series groups: every official series receives ALL wallpapers of ALL eligible cars.
  const BARE_BRANDS = new Set([
    "mclaren", "aston", "astonmartin", "chevrolet", "dallara", "mercedes", "mercedesamg",
    "porsche", "ferrari", "bmw", "audi", "ford", "toyota", "honda", "hyundai", "lamborghini",
    "acura", "cadillac", "mazda", "subaru", "renault", "lotus", "ligier", "nascars", "nascarcup",
    "evo", "tcr", "gt4", "gt3", "cup", "camry",
  ]);

  const SPLIT_PREFIX_RE = /^(?:aston(?:\s+martin)?|mclaren|chevrolet|dallara|mercedes(?:-amg)?|ford|hyundai|porsche\s+(?:911|718)|honda\s+civic|honda\s+civic\s+type\s+r|audi\s+rs3\s+lms\s+gen2|hyundai\s+elantra\s+n|bmw\s+m4\s+g82\s+gt4|bmw\s+m4\s+gt3|aston\s+martin\s+vantage\s+gt3|lamborghini\s+hurac[aá]n|global\s+mazda\s+mx-5|nascar\s+cup(?:\s+series\s+next\s+gen\s+toyota)?|\[legacy\]\s+mazda\s+mx-5)$/i;
  const SPLIT_SUFFIX_RE = /^(?:evo|tcr|gt4|gt3|cup|camry|p217|570s\s+gt4|amg\s+gt4|gt3\s+evo|mustang\s+gt3|gt3\s+r\s*\(992\)|cayman\s+gt4.*|martin\s+vantage.*|corvette\s+z06.*|valkyrie\s+amr.*|type\s+r\s+tcr|veloster\s+n\s+tcr|series\s+next\s+gen.*|roadster.*)$/i;

  function repairSplitCarNames(rawCars: string[]): string[] {
    const out: string[] = [];
    for (let i = 0; i < rawCars.length; i++) {
      const cur = (rawCars[i] || "").trim();
      const next = (rawCars[i + 1] || "").trim();
      if (!cur) continue;
      if (next && (cur.endsWith("-") || SPLIT_PREFIX_RE.test(cur) || SPLIT_SUFFIX_RE.test(next))) {
        const joined = cur.endsWith("-") ? `${cur}${next}` : `${cur} ${next}`;
        out.push(joined);
        i++;
      } else {
        out.push(cur);
      }
    }
    return out;
  }

  const CLASS_TOKENS = ["gt4", "gt3", "gte", "gtp", "lmp2", "lmp3", "tcr"] as const;
  function extractClassTokens(n: string): string[] {
    return CLASS_TOKENS.filter((tok) => n.includes(tok));
  }
  function hasConflictingClass(a: string, b: string): boolean {
    const ca = extractClassTokens(a);
    const cb = extractClassTokens(b);
    if (!ca.length || !cb.length) return false;
    return !ca.some((tok) => cb.includes(tok));
  }

  const allScheduleSeries = (schedule as { series?: ScheduleSeries[] }).series ?? [];
  const itemMetaCache = items.map((item) => {
    const car = findCatalogCar(item.model);
    const officialIds = new Set(car ? getCarOfficialSeries(car).map((s) => s.id) : []);
    const norms = new Set<string>([
      norm(item.model),
      car ? norm(`${car.brand} ${car.model}`) : "",
      car ? norm(car.model) : "",
    ].filter((x) => x.length >= 4 && !BARE_BRANDS.has(x)));
    return { item, car, officialIds, norms };
  });

  const seriesByName = new Map<string, WallpaperSeries>();
  allScheduleSeries.forEach((sched, idx) => {
    const displayName = cleanSeriesName(sched.name);
    if (!displayName) return;
    const repairedCars = repairSplitCarNames(sched.cars ?? []);
    const schedCarNorms = repairedCars.map((c) => norm(c)).filter((x) => x.length >= 4 && !BARE_BRANDS.has(x));
    const matchedItems: WallpaperItem[] = [];
    const seenItemIds = new Set<string>();

    for (const entry of itemMetaCache) {
      let match = entry.officialIds.has(sched.id);
      if (!match && schedCarNorms.length > 0) {
        for (const sn of schedCarNorms) {
          for (const cn of entry.norms) {
            if (hasConflictingClass(cn, sn)) continue;
            if (cn === sn || (cn.length >= 8 && sn.includes(cn)) || (sn.length >= 8 && cn.includes(sn))) {
              match = true;
              break;
            }
          }
          if (match) break;
        }
      }
      if (match && !seenItemIds.has(entry.item.id)) {
        seenItemIds.add(entry.item.id);
        matchedItems.push(entry.item);
      }
    }

    if (matchedItems.length < 3) return;
    matchedItems.sort(compareItems);

    const nameKey = norm(displayName);
    const existing = seriesByName.get(nameKey);
    if (existing) {
      const mergedMap = new Map(existing.items.map((it) => [it.id, it]));
      for (const it of matchedItems) mergedMap.set(it.id, it);
      const merged = [...mergedMap.values()].sort(compareItems);
      existing.items = merged;
      existing.carCount = new Set(merged.map((it) => it.carSlug || it.model)).size;
      return;
    }

    const carCount = new Set(matchedItems.map((it) => it.carSlug || it.model)).size;
    seriesByName.set(nameKey, {
      id: sched.id,
      slug: sched.id,
      name: displayName,
      kind: "series",
      order: idx,
      accent: matchedItems[0].accentColor,
      carCount,
      items: matchedItems,
    });
  });

  // Sort official series: most complete / flagship multi-car series first, then schedule order
  const series = [...seriesByName.values()].sort((a, b) => {
    const scoreA = a.items.length + a.carCount * 3;
    const scoreB = b.items.length + b.carCount * 3;
    return scoreB - scoreA || a.order - b.order || a.name.localeCompare(b.name, "es");
  });

  const byId = new Map(items.map((item) => [item.id, item]));
  const albums: WallpaperAlbum[] = [];
  for (const album of rawAlbums) {
    const photosInAlbum = Array.isArray(album.photos) ? album.photos as GalleryPhoto[] : [];
    const albumItems = photosInAlbum
      .map((photo) => byId.get(String(photo.id || "")))
      .filter((item): item is WallpaperItem => Boolean(item));
    if (!albumItems.length) continue;
    albumItems.sort(compareItems);
    const title = String(album.car || album.title || album.slug || "Álbum");
    albums.push({
      slug: String(album.slug || title),
      title,
      carClass: String(album.category || albumItems[0].carClass),
      count: albumItems.length,
      cover: albumItems[0].img,
      items: albumItems,
      seriesOrder: Math.min(...albumItems.map((item) => item.seriesOrder)),
    });
  }
  albums.sort((a, b) => a.seriesOrder - b.seriesOrder || a.title.localeCompare(b.title, "es"));

  const leaked = new Set(REMOVED_PUBLIC_LEAKS.map((entry) => entry.img));
  if (items.some((item) => leaked.has(pathnameOf(item.img)))) {
    throw new Error("[wallpapers] Una imagen interna sigue dentro del catálogo público.");
  }

  console.log(`[wallpapers] Públicos: ${items.length}. Series: ${series.length}. Rechazados: ${rejected.length}.`);
  for (const leak of REMOVED_PUBLIC_LEAKS) {
    console.log(`[wallpapers] Fuera del listado: ${leak.img} (${leak.id}) — ${leak.reason}`);
  }

  return { items, series, albums, rejected };
}

export function absoluteWallpaperUrl(img: string): string {
  if (img.startsWith("http://") || img.startsWith("https://")) return img;
  return `https://muntru.me${img.startsWith("/") ? img : `/${img}`}`;
}
