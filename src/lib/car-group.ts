import { CAR_CATALOG_LIST } from "../../desktop/src/cars/catalog";

/**
 * Clave canónica de coche para agrupar /wallpapers y /gallery.
 * - Sin distinguir mayúsculas ni acentos.
 * - Los alias de slug solo unen coches que los datos existentes identifican como el mismo
 *   (slug de la galería oficial -> carpeta del catálogo local, o alias ya definidos en media-catalog).
 * - Coches distintos (p. ej. Mercedes-AMG GT3 2020 frente a GT3 2020 EVO, SF23 Honda frente a Toyota) se mantienen separados.
 */

const normSlug = (s: string) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "");

export const normCarText = (s: string) =>
  String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "");

// alias (normalizado) -> carpeta del catálogo o clave canónica
const SLUG_ALIASES: Record<string, string> = {
  acuransxevo22: "acuransxevo22gt3",
  astonmartinvantagegt3evo: "amvantageevogt3",
  astonmartinvalkyrieamrlmh: "amvalkyriegtp",
  audir8lmsevoiigt3: "audir8lmsevo2gt3",
  bmwm4gt3evo: "bmwm4gt3",
  chevroletcorvettez06gt3r: "chevyvettez06rgt3",
  chevroletcorvettez06gt3: "chevyvettez06rgt3",
  lamborghinihuracangt3evo: "lamborghinievogt3",
  globalmazdamx5cup: "mx5cup",
  caterhamcaterham420r: "caterham420r",
  caterhamcaterhamacademy: "caterhamcaterhamacademy",
  bmwlmdh: "bmwmhybridv8",
  mclaren720sgt3evo: "mclaren720sgt3",
  porsche911gt3r992: "porsche992rgt3",
  // media-catalog CANONICAL_ALBUM_MAP
  porsche911cup9921: "porsche911cup9921",
  porsche911gt3cup: "porsche911cup9921",
  porsche911gt3cup992: "porsche911cup9921",
  porsche992cup: "porsche911cup9921",
};

const catalogName = new Map<string, string>();
for (const car of CAR_CATALOG_LIST) {
  const brand = car.brand && car.brand !== "Sin fabricante único" ? car.brand.trim() : "";
  const model = car.model.trim();
  const full = brand && !new RegExp("(^|\\s)" + brand.toLowerCase().replace(/[^a-z0-9]+/g, "\\s*") + "(\\s|$)").test(model.toLowerCase()) ? brand + " " + model : model;
  const key = normSlug(car.carFolder);
  if (!catalogName.has(key)) catalogName.set(key, full);
}
// porsche963 y porsche963gtp son el mismo Porsche 963 GTP en el catálogo.
catalogName.set("porsche963", catalogName.get("porsche963gtp") || "Porsche 963 GTP");

function resolveSlug(slug: string): string {
  const k = normSlug(slug);
  if (!k) return "";
  const alias = SLUG_ALIASES[k];
  if (alias) return alias;
  if (catalogName.has(k)) return k === "porsche963" ? "porsche963gtp" : k;
  return k;
}

export interface CarGroup {
  key: string;
  name: string;
}

/** Devuelve clave y nombre visible para agrupar. */
export function carGroup(name: string, slug = ""): CarGroup {
  const resolved = resolveSlug(slug);
  if (resolved && catalogName.has(resolved)) {
    return { key: "c:" + resolved, name: catalogName.get(resolved)! };
  }
  if (resolved === "porsche911cup9921") return { key: "c:porsche911cup9921", name: "Porsche 911 Cup (992.1)" };
  const clean = String(name || "").trim();
  if (!clean || clean === "Varios coches") return { key: "z:varios", name: "Varios coches" };
  // Sin slug conocido: por nombre, sin distinguir mayúsculas. Si coincide con un nombre del catálogo, usar ese coche.
  const n = normCarText(clean);
  for (const [folder, label] of catalogName) {
    if (normCarText(label) === n) return { key: "c:" + (folder === "porsche963" ? "porsche963gtp" : folder), name: label };
  }
  if (resolved) return { key: "s:" + resolved, name: clean };
  return { key: "n:" + n, name: clean };
}

/** Tabla para el cliente: slug normalizado -> [clave, nombre]. */
export function carGroupTable(): Record<string, [string, string]> {
  const out: Record<string, [string, string]> = {};
  const add = (slug: string) => {
    const g = carGroup("", slug);
    if (g.key.startsWith("c:")) out[normSlug(slug)] = [g.key, g.name];
  };
  for (const f of catalogName.keys()) add(f);
  for (const a of Object.keys(SLUG_ALIASES)) add(a);
  return out;
}

export function carNameTable(): Record<string, [string, string]> {
  const out: Record<string, [string, string]> = {};
  for (const [folder, label] of catalogName) {
    out[normCarText(label)] = ["c:" + (folder === "porsche963" ? "porsche963gtp" : folder), label];
  }
  return out;
}
