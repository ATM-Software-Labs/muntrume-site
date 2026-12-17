/**
 * Automatic car detection for skins.muntru.me (.TGA / .PNG / .PSD / .mmtskin.json).
 * 100% local, zero network calls, zero Cloudflare D1 reads.
 */
import { CAR_PROFILES } from "./catalog";
import type { CarProfile } from "./types";

export interface DetectedCarMatch {
  carId: string;
  carName: string;
  matchedBy: string;
}

const CAR_TOKEN_ALIASES: Record<string, readonly string[]> = {
  chevyvettez06rgt3: ["chevyvettez06rgt3", "corvettez06gt3r", "corvettez06gt3", "corvettec8gt3", "z06gt3r", "z06gt3", "vettez06"],
  ferrari296gt3: ["ferrari296gt3", "f296gt3", "296gt3"],
  porsche992rgt3: ["porsche992rgt3", "porsche992gt3r", "992gt3r", "911gt3r992", "p992gt3"],
  bmwm4gt3: ["bmwm4gt3", "bmwm4gt3evo", "bmwm4evogt3", "m4gt3evo", "m4evogt3", "bmwgt3m4", "m4gt3"],
  mercedesamggt3: ["mercedesamggt3", "mercedesamgevogt3", "amggt32020", "amggt3"],
  audir8lmsevo2gt3: ["audir8lmsevo2gt3", "audir8gt3", "r8lmsevo2", "r8lmsgt3"],
  fordmustanggt3: ["fordmustanggt3", "fordmustangdarkhorsegt3", "mustangdarkhorsegt3", "fordgt3mustang", "mustanggt3evo", "mustanggt3"],
  lamborghinievogt3: ["lamborghinievogt3", "huracangt3evo", "huracangt3", "lambogt3"],
  lamborghinitemerariogt3: ["lamborghinitemerariogt3", "temerariogt3"],
  mclaren720sgt3: ["mclaren720sgt3", "720sgt3evo", "720sgt3"],
  acuransxevo22gt3: ["acuransxevo22gt3", "nsxgt3evo22", "nsxgt3"],
  astonmartinvantagegt3: ["astonmartinvantagegt3", "amvantageevogt3", "vantagegt3evo", "vantagegt3"],
  acuraarx06gtp: ["acuraarx06gtp", "arx06gtp", "arx06"],
  bmwlmdh: ["bmwlmdh", "bmwmhybridv8", "hybridv8"],
  cadillacvseriesrgtp: ["cadillacvseriesrgtp", "cadillacvseriesr", "vseriesr"],
  ferrari499p: ["ferrari499p", "499pgtp", "499p"],
  porsche963gtp: ["porsche963gtp", "963gtp", "porsche963"],
  dallarap217: ["dallarap217", "p217lmp2", "p217"],
  ligierjsp320: ["ligierjsp320", "jsp320", "lmp3"],
  amvantagegt4: ["amvantagegt4", "vantagegt4"],
  bmwm4g82gt4: ["bmwm4g82gt4", "bmwm4evogt4", "m4gt4"],
  mercedesamggt4: ["mercedesamggt4", "amggt4"],
  porsche718gt4: ["porsche718gt4", "caymangt4", "718gt4"],
  porsche992cup: ["porsche992cup", "porsche9922cup", "992cup", "porschecup"],
  dallaraf3: ["dallaraf3", "f3"],
  formulair04: ["formulair04", "fiaf4", "ir04"],
  superformulalights324: ["superformulalights324", "superformulalights", "sfl324"],
  superformulasf23: ["superformulasf23", "sf23honda", "sf23toyota", "sf23"],
  hyundaielantrantc: ["hyundaielantrantc", "hyundaielantracn7", "elantratcr"],
  mx5mx52016: ["mx5mx52016", "mx5cup", "mazdamx5"],
  toyotagr86: ["toyotagr86", "gr86cup", "gr86"],
};

function compact(s: string): string {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function findProfileById(id: string): CarProfile | undefined {
  const c = compact(id);
  return CAR_PROFILES.find(
    (p) => compact(p.id) === c || compact(p.iracingFolder || "") === c,
  );
}

/**
 * Resolves a car profile from a raw carId, carSlug, filename, or relative path.
 * Prioritizes exact folder/id matches, then longest specific alias match to avoid cross-class collisions.
 */
export function detectCarFromText(raw: string): DetectedCarMatch | null {
  const clean = compact(raw);
  if (clean.length < 3) return null;

  // 1. Direct exact match against CAR_PROFILES id or iracingFolder
  for (const p of CAR_PROFILES) {
    const pid = compact(p.id);
    const pfolder = compact(p.iracingFolder || "");
    if (clean === pid || (pfolder && clean === pfolder)) {
      return { carId: p.id, carName: p.name, matchedBy: p.id };
    }
  }

  // 2. Substring match on path segments or full string (longest token first)
  let best: { match: DetectedCarMatch; score: number } | null = null;
  const consider = (carId: string, carName: string, token: string, bonus: number) => {
    if (token.length < 4) return;
    if (clean.includes(token)) {
      const score = token.length * 10 + bonus;
      if (!best || score > best.score) {
        best = { match: { carId, carName, matchedBy: token }, score };
      }
    }
  };

  for (const p of CAR_PROFILES) {
    consider(p.id, p.name, compact(p.id), 40);
    if (p.iracingFolder) consider(p.id, p.name, compact(p.iracingFolder), 45);
    consider(p.id, p.name, compact(p.name), 30);
  }

  for (const [key, aliases] of Object.entries(CAR_TOKEN_ALIASES)) {
    const profile = findProfileById(key);
    if (!profile) continue;
    for (const alias of aliases) {
      consider(profile.id, profile.name, compact(alias), 35);
    }
  }

  return best ? (best as { match: DetectedCarMatch; score: number }).match : null;
}

export function detectCarFromFiles(files: File[]): DetectedCarMatch | null {
  for (const f of files) {
    const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || "";
    const hit = detectCarFromText(`${rel} ${f.name}`);
    if (hit) return hit;
  }
  return null;
}

/**
 * Switches the active car through the studio's own #skCarSelect dropdown so studio-app.ts
 * updates its internal state, UV map, 3D model, and official series decals cleanly.
 */
export function selectCarInStudioUi(carId: string): boolean {
  if (typeof document === "undefined" || !carId) return false;
  const sel = document.getElementById("skCarSelect") as HTMLSelectElement | null;
  if (!sel) return false;
  if (sel.value === carId) return true;

  const hasOption = () => Array.from(sel.options).some((o) => o.value === carId);
  if (!hasOption()) {
    const search = document.getElementById("skCarSearch") as HTMLInputElement | null;
    if (search && search.value) {
      search.value = "";
      search.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }
  if (!hasOption()) return false;

  sel.value = carId;
  sel.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}
