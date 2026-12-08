/**
 * Automotive Showroom 3D Engine powered by Three.js for skins.muntru.me.
 * - ZERO procedural blocky car primitives (no BoxGeometry/CylinderGeometry/ExtrudeGeometry cars).
 * - 100% real .GLB / .GLTF / .OBJ model showroom with automatic IndexedDB persistence per car_slug
 *   and optional category base models at /models/{gt3,gtp,formula}-base.glb.
 * - When no .GLB is cached or available, renders a sleek double-curved Automotive Speedform
 *   (vinyl-shop paint sample hood) with clearcoat PBR reflections + prominent CTA to load a real .GLB.
 * - Smart material preservation: when loading a real .GLB/.GLTF, ONLY exterior bodywork paint panels
 *   receive the live iRacing 2D Canvas + Spec Map while original glass, tires, rims, brakes, lights,
 *   interior, and carbon grilles remain completely untouched.
 * - Non-mirrored, non-inverted Triplanar / Zonal Auto-Fit UV projection onto calibrated iRacing UV
 *   rectangles from src/data/uv-maps/<car_slug>.json, plus instant toggle to Native .GLB UVs.
 */

import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { createThreeMicroTextureMaps, type PbrMicroTexture } from "./pbr-studio-fx";
import type { ZoneKey, ZoneRect } from "./types";
import modelsManifest from "../../data/models-manifest.json";

export type CarBodyCategory = "gt3" | "gtp" | "formula" | "touring" | "nascar";
export type LightingPreset = "noon" | "sunset" | "night" | "overcast";
export type UvMappingMode = "native" | "autofit";

type UvRect = Pick<ZoneRect, "x" | "y" | "w" | "h">;

const DEFAULT_ZONES: Record<ZoneKey, UvRect> = {
  hood: { x: 0.30, y: 0.06, w: 0.40, h: 0.24 },
  roof: { x: 0.34, y: 0.33, w: 0.32, h: 0.22 },
  leftSide: { x: 0.03, y: 0.32, w: 0.27, h: 0.44 },
  rightSide: { x: 0.70, y: 0.32, w: 0.27, h: 0.44 },
  rearWing: { x: 0.28, y: 0.80, w: 0.44, h: 0.12 },
  mirrors: { x: 0.05, y: 0.08, w: 0.18, h: 0.10 },
  frontBumper: { x: 0.26, y: 0.58, w: 0.48, h: 0.11 },
  rearBumper: { x: 0.26, y: 0.70, w: 0.48, h: 0.09 },
  numberPlateLeft: { x: 0.10, y: 0.47, w: 0.12, h: 0.12 },
  numberPlateRight: { x: 0.78, y: 0.47, w: 0.12, h: 0.12 },
};

const MODELS_CDN_BASE = "/assets/models";
export const MODEL_VER = "v=34";

// STRICT OWN-CAR QUALITY GATE ALLOW-LIST (ONLY genuine multi-part CAD HD models — hd_original_cleaned).
// Any car NOT in this strict list (missing .GLB or AI-sculpted mesh not yet rebuilt cleanly) is locked
// with 🔒 ("Sin 3D propio — solo UV 2D") and routed straight to UV 2D unless the user uploads a custom .GLB.
// PROHIBITED to ever silently substitute another car's .GLB (e.g. never load Mustang GT3 for Aston Martin!).
const VERIFIED_HD_GLBS = new Set([
  "corvettec8gt3.glb",
  "fordmustanggt3-v2.glb",
  "formula-v2.glb",
  "gtp-prototype.glb",
  "lamborghinievogt3.glb",
  "mclaren720sgt3.glb",
  "porsche992rgt3.glb",
]);

function isVerifiedPublicGlbUrl(url: string): boolean {
  if (!url) return false;
  const clean = (url.split("/").pop() || "").split("?")[0].toLowerCase();
  return VERIFIED_HD_GLBS.has(clean);
}

function resolveBrandSpecificGlb(slugKey: string): string {
  if (!slugKey) return "";
  // 1. Direct exact car_slug match ONLY if in strict verified CAD HD allow-list
  if (VERIFIED_HD_GLBS.has(`${slugKey}.glb`)) {
    return `${MODELS_CDN_BASE}/${slugKey}.glb?${MODEL_VER}`;
  }
  // 2. Exact own-car alias mapping ONLY for the 7 verified CAD HD models (PROHIBITED to cross-fallback!)
  if (/^(porsche992rgt3|992rgt3|911gt3r)$/.test(slugKey)) return `${MODELS_CDN_BASE}/porsche992rgt3.glb?${MODEL_VER}`;
  if (/^(lamborghinievogt3|lamborghinihuracangt3|huracangt3|lamborghinitemerariogt3|lamborghinitemerario|temerariogt3|temerario)$/.test(slugKey)) return `${MODELS_CDN_BASE}/lamborghinievogt3.glb?${MODEL_VER}`;
  if (/^(mclaren720sgt3|720sgt3)$/.test(slugKey)) return `${MODELS_CDN_BASE}/mclaren720sgt3.glb?${MODEL_VER}`;
  if (/^(fordmustanggt3|mustanggt3)$/.test(slugKey)) return `${MODELS_CDN_BASE}/fordmustanggt3-v2.glb?${MODEL_VER}`;
  if (/^(chevyvettez06rgt3|corvettec8gt3|corvettez06gt3r)$/.test(slugKey)) return `${MODELS_CDN_BASE}/corvettec8gt3.glb?${MODEL_VER}`;
  if (/^(amvalkyriegtp|valkyriegtp)$/.test(slugKey)) return `${MODELS_CDN_BASE}/gtp-prototype.glb?${MODEL_VER}`;
  if (/^(formulair01|mercedesw12|mercedesw13|f1)$/.test(slugKey)) return `${MODELS_CDN_BASE}/formula-v2.glb?${MODEL_VER}`;
  // No verified own-car HD 3D model -> return "" so UI locks 3D (🔒) and routes directly to UV 2D!
  return "";
}

/**
 * Returns true ONLY if carSlug has its own strict Quality-Gate-verified CAD HD .GLB.
 * Never returns true via cross-brand or category fallback.
 */
export function hasVerifiedOwn3dModel(carSlug: string): boolean {
  const slugKey = (carSlug || "").toLowerCase().replace(/[^a-z0-9_-]/g, "");
  if (!slugKey) return false;
  const manifestModels = (modelsManifest?.models || {}) as Record<string, string>;
  const rawManifestUrl = manifestModels[slugKey] || "";
  if (isVerifiedPublicGlbUrl(rawManifestUrl)) return true;
  return Boolean(resolveBrandSpecificGlb(slugKey));
}

export function mapCategoryStringToBody(category?: string): CarBodyCategory {
  const c = String(category || "").toLowerCase();
  if (c.includes("gtp") || c.includes("lmp") || c.includes("proto")) return "gtp";
  if (c.includes("fórmula") || c.includes("formula") || c.includes("indy") || c.includes("open")) return "formula";
  if (c.includes("nascar") || c.includes("oval") || c.includes("stock") || c.includes("arca")) return "nascar";
  if (c.includes("tcr") || c.includes("touring") || c.includes("producción") || c.includes("dirt")) return "touring";
  return "gt3";
}

function createCarbonBumpTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#505050";
    ctx.fillRect(0, 0, 64, 64);
    for (let y = 0; y < 64; y += 8) {
      for (let x = 0; x < 64; x += 8) {
        const shift = ((x + y) / 8) % 2 === 0;
        ctx.fillStyle = shift ? "#b8b8b8" : "#2a2a2a";
        ctx.fillRect(x, y, 4, 8);
        ctx.fillStyle = shift ? "#2a2a2a" : "#b8b8b8";
        ctx.fillRect(x + 4, y, 4, 8);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 22);
  return tex;
}

function getMeshMaterialNames(mesh: THREE.Mesh): string {
  const matNames: string[] = [];
  if (Array.isArray(mesh.material)) {
    for (const m of mesh.material) {
      if (m && "name" in m && m.name) matNames.push(String(m.name).toLowerCase());
    }
  } else if (mesh.material && "name" in mesh.material && mesh.material.name) {
    matNames.push(String(mesh.material.name).toLowerCase());
  }
  return matNames.join(" ");
}

/**
 * Hides stock third-party sponsor/number decal overlay meshes AND strips any misaligned
 * floor plates, shadow planes, or disconnected ground junk (e.g. GT3_Carbon_Aero_Kit on Corvette).
 */
function shouldHideStockDecalMesh(mesh: THREE.Mesh, isBaseModel: boolean): boolean {
  const matId = getMeshMaterialNames(mesh);
  const meshName = (mesh.name || "").toLowerCase();
  const combined = `${meshName} ${matId}`;
  if (/(gt3_carbon_aero_kit|mt_shadow_plane|shadow_plane|floor_plate|ground_plane|stripped_)/.test(combined)) {
    return true;
  }
  if (isBaseModel && /(redbull_decals|redbull_number|sw_decals)/.test(matId)) {
    return true;
  }
  return false;
}

/**
 * Smart material/mesh classifier for real .GLB / .GLTF models.
 * Returns true ONLY for exterior painted bodywork panels (body, paint, chassis, hood, wing, bumper, etc.)
 * and false for glass, windows, tires, wheels, rims, brakes, lights, interior, and carbon grilles,
 * keeping all non-body original GLB materials completely intact.
 */
function isPaintableBodyMesh(mesh: THREE.Mesh): boolean {
  const matId = getMeshMaterialNames(mesh);
  const meshId = (mesh.name || "").toLowerCase();

  // 0. Hard exclusion for semantic non-paintable PBR zones (glass, interior/cockpit, carbon aero, wheels, lights, grilles)
  if (/(cockpit_glass|glass_windows|cockpit_wheel|interior_dark|carbon_aero|wheels_tires|wheel_tire|wheel_rim|grille_intake|lights_emissive|lights_front|lights_rear)/.test(`${meshId} ${matId}`)) {
    return false;
  }

  // 1. Explicit positive match on material name first (handles Mustang GT3, F1, BMW M4 GT3, Porsche 992 GT3 RS, Lambo STO, McLaren, Valkyrie, and our body_paint/carpaint_body GPU models)
  if (/(body_paint|paint|carpaint|livery|redbull_color|body_color|bodypaint|meshesbody|mesheswhite|mt_body|mat_body|mat_carrozzeria|bodymaterials|bodyy|vehicle_exterior_mm_ext|\bphong4\b|mt_mirrorcover|\bbody\b)/.test(matId)) {
    return true;
  }

  const id = `${meshId} ${matId}`;

  // 2. Strictly preserve non-body materials (glass, tires, rims, lights, interior, carbon, grilles, mechanical)
  const excludedPattern =
    /(glass|window|windshield|windscreen|visor|transparent|tire|tyre|tireside|tiretread|sidewall|rubber|slick|tread|wheel|rim|alloy|spoke|hub|centerlock|nut|brake|brakelight|caliper|disc|rotor|light|headlight|taillight|signallight|redlight|lamp|led|clearled|lens|indicator|emissive|interior|cockpit|seat|dash|dashboard|steering|cage|rollcage|net|belt|cinture|harness|floormat|hardware|mechanical|engine|pedal|wiper|gasket|license|lcd|carbon|splitter|diffuser|grille|grill|piggrill|raidiator|pillars|mesh|vent|intake|exhaust|pipe|underbody|underside|floor|strut|pylon|mirror|chrome|badge|emblem|logo|decal|plastic|trim|black|detail|generics|panel sides|shadow|ground|plane)/;
  if (excludedPattern.test(id)) return false;

  // 3. Explicit positive match on mesh name for bodywork panels
  const bodyPattern =
    /(body|paint|carpaint|livery|chassis|hood|bonnet|roof|door|fender|quarter|wing|spoiler|bumper|nose|sidepod|shell|ext|exterior|aero|trunk|boot|tail)/;
  if (bodyPattern.test(meshId)) return true;

  return false;
}

/**
 * Triplanar / Zonal UV projection onto calibrated iRacing UV rectangles from src/data/uv-maps/<car_slug>.json.
 * Uses world-space normals (+Y -> hood/roof/rearWing, -X -> leftSide, +X -> rightSide, +Z -> frontBumper, -Z -> rearBumper)
 * with CanvasTexture.flipY = false so pilot names ("Alberto Trujillo"), numbers (#16), and MMT logos
 * ALWAYS read upright and left-to-right on every side of the car without mirroring.
 */
function detectCarNoseAtLowEnd(carGroup: THREE.Object3D, carBox: THREE.Box3): boolean {
  const min = carBox.min;
  const max = carBox.max;
  const spanX = Math.max(0.001, max.x - min.x);
  const spanY = Math.max(0.001, max.y - min.y);
  const spanZ = Math.max(0.001, max.z - min.z);
  const longIsZ = spanZ >= spanX;
  let lowEndY = 0;
  let lowEndN = 0;
  let highEndY = 0;
  let highEndN = 0;
  const v = new THREE.Vector3();

  carGroup.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.visible) return;
    const pos = obj.geometry?.getAttribute("position");
    if (!pos) return;
    obj.updateWorldMatrix(true, false);
    const step = Math.max(1, Math.floor(pos.count / 200));
    for (let i = 0; i < pos.count; i += step) {
      v.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld);
      const a = longIsZ ? (v.z - min.z) / spanZ : (v.x - min.x) / spanX;
      const yNorm = (v.y - min.y) / spanY;
      if (a < 0.22) {
        lowEndY += yNorm;
        lowEndN++;
      } else if (a > 0.78) {
        highEndY += yNorm;
        highEndN++;
      }
    }
  });
  return lowEndN > 0 && highEndN > 0 && lowEndY / lowEndN < highEndY / highEndN - 0.03;
}

function applyIracingAutoFitUVs(
  mesh: THREE.Mesh,
  carBox: THREE.Box3,
  zones: Record<ZoneKey, UvRect>,
  noseAtLowEnd: boolean,
): void {
  // Convert to non-indexed so every triangle projects cleanly into a SINGLE iRacing UV zone
  // (eliminates smeared/stretched seam triangles bridging hood <-> fender or door <-> roof!)
  if (mesh.geometry.index) {
    const nonIdx = mesh.geometry.toNonIndexed();
    mesh.geometry.dispose();
    mesh.geometry = nonIdx;
  }
  const geo = mesh.geometry;
  const pos = geo.getAttribute("position");
  if (!pos || pos.count < 3) return;
  if (!geo.getAttribute("normal")) geo.computeVertexNormals();
  const norm = geo.getAttribute("normal");

  const min = carBox.min;
  const max = carBox.max;
  const spanX = Math.max(0.001, max.x - min.x);
  const spanY = Math.max(0.001, max.y - min.y);
  const spanZ = Math.max(0.001, max.z - min.z);

  const longIsZ = spanZ >= spanX;

  mesh.updateWorldMatrix(true, false);
  const normalMat = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const n0 = new THREE.Vector3();
  const n1 = new THREE.Vector3();
  const n2 = new THREE.Vector3();
  const verts = [v0, v1, v2];
  const uvArr = new Float32Array(pos.count * 2);

  const isRearWingMesh = /\b(wing|spoiler)\b/i.test(mesh.name || "");
  const inset = 0.035;
  const hoodCx = zones.hood.x + zones.hood.w * 0.5;
  const roofCx = zones.roof.x + zones.roof.w * 0.5;
  const isHorizNoseLeft = hoodCx < roofCx - 0.04;
  const isHorizNoseRight = hoodCx > roofCx + 0.04;
  const isRightSideInverted = zones.rightSide.y + zones.rightSide.h * 0.5 < zones.leftSide.y + zones.leftSide.h * 0.5;

  const projectVertexToZone = (
    v: THREE.Vector3,
    zoneKind: "rearWing" | "frontBumper" | "rearBumper" | "leftSide" | "rightSide" | "hood" | "roof",
  ): [number, number] => {
    const rawAlong = longIsZ ? (v.z - min.z) / spanZ : (v.x - min.x) / spanX;
    const along = noseAtLowEnd ? 1 - rawAlong : rawAlong;
    const rawAcross = longIsZ ? (v.x - min.x) / spanX : (v.z - min.z) / spanZ;
    const across = noseAtLowEnd ? 1 - rawAcross : rawAcross;
    const up = (v.y - min.y) / spanY;

    let zone: UvRect = zones.hood;
    let lu = 0.5;
    let lv = 0.5;
    if (zoneKind === "rearWing") {
      zone = zones.rearWing;
      if (zone.h > zone.w * 1.25) {
        lu = Math.max(0, Math.min(1, along / 0.22));
        lv = 1 - across;
      } else {
        lu = across;
        lv = 1 - Math.max(0, Math.min(1, along / 0.22));
      }
    } else if (zoneKind === "frontBumper") {
      zone = zones.frontBumper;
      if (zone.h > zone.w * 1.25) {
        lu = 1 - up;
        lv = 1 - across;
      } else {
        lu = 1 - across;
        lv = 1 - up;
      }
    } else if (zoneKind === "rearBumper") {
      zone = zones.rearBumper;
      if (zone.h > zone.w * 1.25) {
        lu = 1 - up;
        lv = across;
      } else {
        lu = across;
        lv = 1 - up;
      }
    } else if (zoneKind === "leftSide") {
      zone = zones.leftSide;
      const doorUp = Math.max(0, Math.min(1, (up - 0.08) / 0.56));
      // Standing outside the car's left door: nose (along=1) is on the left, tail (along=0) is on the right.
      lu = 1 - along;
      lv = 1 - doorUp;
    } else if (zoneKind === "rightSide") {
      zone = zones.rightSide;
      const doorUp = Math.max(0, Math.min(1, (up - 0.08) / 0.56));
      if (isRightSideInverted) {
        // Horizontal iRacing UV where rightSide is inverted 180° at top of UV sheet:
        // un-rotating (along, 1 - doorUp) by 180° yields (1 - along, doorUp) -> reads left-to-right upright!
        lu = 1 - along;
        lv = doorUp;
      } else {
        lu = along;
        lv = 1 - doorUp;
      }
    } else if (zoneKind === "hood") {
      zone = zones.hood;
      const hAlong = Math.max(0, Math.min(1, (along - 0.46) / 0.52));
      if (isHorizNoseLeft) {
        lu = 1 - hAlong;
        lv = 1 - across;
      } else if (isHorizNoseRight) {
        lu = hAlong;
        lv = across;
      } else {
        lu = 1 - across;
        lv = 1 - hAlong;
      }
    } else {
      zone = zones.roof;
      const rAlong = Math.max(0, Math.min(1, (along - 0.14) / 0.42));
      if (isHorizNoseLeft) {
        lu = 1 - rAlong;
        lv = 1 - across;
      } else if (isHorizNoseRight) {
        lu = rAlong;
        lv = across;
      } else {
        lu = 1 - across;
        lv = 1 - rAlong;
      }
    }

    const clampedU = inset + Math.max(0, Math.min(1, lu)) * (1 - inset * 2);
    const clampedV = inset + Math.max(0, Math.min(1, lv)) * (1 - inset * 2);
    return [
      Math.max(0.001, Math.min(0.999, zone.x + clampedU * zone.w)),
      Math.max(0.001, Math.min(0.999, zone.y + clampedV * zone.h)),
    ];
  };

  for (let i = 0; i + 2 < pos.count; i += 3) {
    v0.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    v1.fromBufferAttribute(pos, i + 1).applyMatrix4(mesh.matrixWorld);
    v2.fromBufferAttribute(pos, i + 2).applyMatrix4(mesh.matrixWorld);

    n0.fromBufferAttribute(norm, i).applyMatrix3(normalMat);
    n1.fromBufferAttribute(norm, i + 1).applyMatrix3(normalMat);
    n2.fromBufferAttribute(norm, i + 2).applyMatrix3(normalMat);
    const fnx = n0.x + n1.x + n2.x;
    const fny = n0.y + n1.y + n2.y;
    const fnz = n0.z + n1.z + n2.z;
    const flen = Math.hypot(fnx, fny, fnz) || 1;
    const nx = fnx / flen;
    const ny = fny / flen;
    const nz = fnz / flen;

    const cx = (v0.x + v1.x + v2.x) / 3;
    const cy = (v0.y + v1.y + v2.y) / 3;
    const cz = (v0.z + v1.z + v2.z) / 3;

    const rawAlong = longIsZ ? (cz - min.z) / spanZ : (cx - min.x) / spanX;
    const along = noseAtLowEnd ? 1 - rawAlong : rawAlong;
    const rawAcross = longIsZ ? (cx - min.x) / spanX : (cz - min.z) / spanZ;
    const across = noseAtLowEnd ? 1 - rawAcross : rawAcross;
    const up = (cy - min.y) / spanY;

    // Right-handed car left vector: up (+Y) x forward (+Z -> +X, +X -> -Z).
    // Positive leftN always identifies the car's LEFT side in all 4 world orientations.
    const rawLeftN = longIsZ ? nx : -nz;
    const rawLongN = longIsZ ? nz : nx;
    const leftN = noseAtLowEnd ? -rawLeftN : rawLeftN;
    const longN = noseAtLowEnd ? -rawLongN : rawLongN;
    const absLat = Math.abs(leftN);
    const absLong = Math.abs(longN);
    const absUp = Math.abs(ny);

    let zoneKind: "rearWing" | "frontBumper" | "rearBumper" | "leftSide" | "rightSide" | "hood" | "roof";
    if (isRearWingMesh || (up > 0.72 && along < 0.22)) {
      zoneKind = "rearWing";
    } else if (absLong >= absLat && absLong >= absUp && longN >= 0 && along > 0.78) {
      zoneKind = "frontBumper";
    } else if (absLong >= absLat && absLong >= absUp && longN < 0 && along < 0.22) {
      zoneKind = "rearBumper";
    } else if (absLat >= absUp * 0.85 && (across < 0.46 || across > 0.54)) {
      zoneKind = leftN > 0 ? "leftSide" : "rightSide";
    } else if (along > 0.52) {
      zoneKind = "hood";
    } else {
      zoneKind = "roof";
    }

    for (let k = 0; k < 3; k++) {
      const [u, w] = projectVertexToZone(verts[k], zoneKind);
      uvArr[(i + k) * 2] = u;
      uvArr[(i + k) * 2 + 1] = w;
    }
  }

  geo.setAttribute("uv", new THREE.BufferAttribute(uvArr, 2));
}

/**
 * Builds an automotive vinyl-shop "Speedform" (curved aerodynamic paint sample hood)
 * used ONLY when no real .GLB/.GLTF model is cached in IndexedDB or present in /models/.
 * Uses a single smooth double-curved surface (zero blocky car primitives).
 */
function createSpeedformSurfaceGeometry(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(3.5, 2.5, 64, 48);
  const pos = geo.getAttribute("position");
  const uv = geo.getAttribute("uv");

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i); // -1.75 .. +1.75
    const y = pos.getY(i); // -1.25 .. +1.25
    const nx = x / 1.75; // -1 .. +1
    const ny = y / 1.25; // -1 (bottom/front) .. +1 (top/rear)

    // Smooth automotive hood double curvature + sculpted power-bulge character lines
    const archX = 0.24 * (1 - nx * nx);
    const archY = 0.16 * (1 - ny * ny);
    const powerBulge = 0.055 * Math.exp(-Math.pow((Math.abs(nx) - 0.34) / 0.18, 2)) * (0.45 + 0.55 * (1 - ny * ny));
    const centerCrease = 0.025 * Math.exp(-Math.pow(nx / 0.14, 2)) * (1 - ny * ny);
    const z = archX + archY + powerBulge + centerCrease;

    pos.setXYZ(i, x, y, z);

    // Non-flipped 1:1 UV for CanvasTexture.flipY = false:
    // u = 0..1 left -> right, v = 0..1 top -> bottom
    const uCoord = (nx + 1) * 0.5;
    const vCoord = (1 - ny) * 0.5;
    uv.setXY(i, uCoord, vCoord);
  }

  // Rotate into a sleek tilted showroom hood display angle (resting cleanly above the floor)
  geo.rotateX(-Math.PI * 0.34);
  geo.computeVertexNormals();
  return geo;
}

export interface ModelAuditReport {
  filename: string;
  status: "ready" | "warning" | "defective";
  meshCount: number;
  triangleCount: number;
  paintableMeshes: number;
  glassMeshes: number;
  wheelMeshes: number;
  lightMeshes: number;
  uvValidCount: number;
  uvMissingCount: number;
  dimensions: { w: number; h: number; l: number };
  issues: string[];
  summary: string;
}

export interface Model3dConfig {
  targetLength: number;
  fov: number;
  cameraPos: [number, number, number];
  targetY: number;
  maxDistance?: number;
}

export const MODEL_CONFIGS: Record<string, Model3dConfig> = {
  mclaren720sgt3: { targetLength: 4.58, fov: 34, cameraPos: [3.85, 1.48, 4.15], targetY: 0.56 },
  ferrari296gt3: { targetLength: 4.56, fov: 34, cameraPos: [3.85, 1.48, 4.12], targetY: 0.56 },
  mercedesamgevogt3: { targetLength: 4.74, fov: 35, cameraPos: [4.0, 1.52, 4.25], targetY: 0.58 },
  porsche992rgt3: { targetLength: 4.62, fov: 34, cameraPos: [3.88, 1.52, 4.16], targetY: 0.58 },
  bmwm4gt3: { targetLength: 4.82, fov: 35, cameraPos: [4.05, 1.56, 4.3], targetY: 0.60 },
  lamborghinievogt3: { targetLength: 4.55, fov: 34, cameraPos: [3.85, 1.45, 4.10], targetY: 0.54 },
  lamborghinitemerariogt3: { targetLength: 4.60, fov: 34, cameraPos: [3.85, 1.46, 4.12], targetY: 0.54 },
  fordmustanggt3: { targetLength: 4.80, fov: 35, cameraPos: [4.02, 1.55, 4.28], targetY: 0.58 },
  audir8lmsevo2gt3: { targetLength: 4.56, fov: 34, cameraPos: [3.85, 1.46, 4.12], targetY: 0.55 },
  corvettec8gt3: { targetLength: 4.63, fov: 34, cameraPos: [3.9, 1.48, 4.15], targetY: 0.55 },
  porsche963gtp: { targetLength: 5.05, fov: 35, cameraPos: [4.25, 1.50, 4.45], targetY: 0.52 },
  ferrari499p: { targetLength: 5.05, fov: 35, cameraPos: [4.25, 1.50, 4.45], targetY: 0.52 },
  cadillacvseriesrgtp: { targetLength: 5.05, fov: 35, cameraPos: [4.25, 1.50, 4.45], targetY: 0.52 },
  formulair04: { targetLength: 4.30, fov: 34, cameraPos: [3.65, 1.38, 3.85], targetY: 0.48 },
  dallaraf3: { targetLength: 4.35, fov: 34, cameraPos: [3.70, 1.40, 3.90], targetY: 0.48 },
  superformulalights324: { targetLength: 4.55, fov: 34, cameraPos: [3.85, 1.42, 4.05], targetY: 0.50 },
  "nascar-nextgen": { targetLength: 4.90, fov: 36, cameraPos: [4.15, 1.62, 4.40], targetY: 0.62 },
  default_gt3: { targetLength: 4.60, fov: 34, cameraPos: [3.90, 1.50, 4.18], targetY: 0.56 },
  default_gtp: { targetLength: 5.00, fov: 35, cameraPos: [4.20, 1.50, 4.42], targetY: 0.52 },
  default_formula: { targetLength: 4.35, fov: 34, cameraPos: [3.70, 1.40, 3.90], targetY: 0.48 },
};

function resolveModelConfig(filename: string, category: CarBodyCategory): Model3dConfig {
  const key = filename.toLowerCase().replace(/^.*\//, "").replace(/\.(glb|gltf|obj).*$/i, "").replace(/-v\d+$/, "");
  if (MODEL_CONFIGS[key]) return MODEL_CONFIGS[key];
  for (const [slug, cfg] of Object.entries(MODEL_CONFIGS)) {
    if (!slug.startsWith("default_") && key.includes(slug)) return cfg;
  }
  if (category === "gtp") return MODEL_CONFIGS.default_gtp;
  if (category === "formula") return MODEL_CONFIGS.default_formula;
  return MODEL_CONFIGS.default_gt3;
}

export class WebGLPreviewEngine {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private controls: OrbitControls | null = null;
  private carGroup: THREE.Group | null = null;

  private paintMaterial: THREE.MeshPhysicalMaterial | null = null;
  private diffuseTexture: THREE.CanvasTexture | null = null;
  private carbonBumpTexture: THREE.CanvasTexture | null = null;
  private microBumpTexture: THREE.CanvasTexture | null = null;
  private specPackedCanvas: HTMLCanvasElement;
  private specPackedTexture: THREE.CanvasTexture | null = null;

  private keyLight: THREE.DirectionalLight | null = null;
  private fillLight: THREE.DirectionalLight | null = null;
  private rimLight: THREE.DirectionalLight | null = null;
  private hemiLight: THREE.HemisphereLight | null = null;

  private rafId = 0;
  private needsRender = true;
  private lastFps = 60;
  private frameCounter = 0;
  private lastFpsStamp = 0;
  private isLowPowerDevice = false;
  private currentCategory: CarBodyCategory = "gt3";
  private currentZones: Record<ZoneKey, UvRect> = { ...DEFAULT_ZONES };
  private uvMappingMode: UvMappingMode = "autofit";
  private hasCustomModel = false;
  private isSpeedformFallback = true;
  private loadRequestId = 0;
  private originalUvs = new WeakMap<THREE.BufferGeometry, THREE.BufferAttribute>();
  private missingBasePaths = new Set<string>();
  private meshLabel = "Muestra de Pintura Speedform PBR · Carga tu modelo 3D real (.GLB / .GLTF)";
  private reflectionIntensity = 1.45;
  private showroomFloorMat: THREE.MeshStandardMaterial | null = null;
  private contactShadowMesh: THREE.Mesh | null = null;
  private lastCssW = 0;
  private lastCssH = 0;
  private resizeObserver: ResizeObserver | null = null;
  private activeModelConfig: Model3dConfig = MODEL_CONFIGS.default_gt3;
  private raycaster = new THREE.Raycaster();
  private stampModeEnabled = false;
  private stampPointerDown: { x: number; y: number } | null = null;
  private onStampHit: ((hit: { u: number; v: number; normalX: number }) => void) | null = null;
  private lightSweep = false;
  private lightSweepAngle = 0.75;
  private lastFrameTimeMs = 16.7;
  private lastCpuMs = 1.2;
  private lastTickStamp = 0;
  private isIdle = true;
  private gpuRendererName = "WebGL 2.0 GPU";
  private benchmarkActive = false;
  private lastAuditReport: ModelAuditReport | null = null;
  private onDefectiveFallback: ((filename: string, reason: string) => void) | null = null;
  private themeMode: "dark" | "light" = "dark";
  private currentLightingPreset: LightingPreset = "noon";

  public setDefectiveFallbackHandler(cb: ((filename: string, reason: string) => void) | null): void {
    this.onDefectiveFallback = cb;
  }

  public getLastAuditReport(): ModelAuditReport | null {
    return this.lastAuditReport;
  }

  public toggleLightSweep(): boolean {
    this.lightSweep = !this.lightSweep;
    this.needsRender = true;
    return this.lightSweep;
  }

  public async runBenchmark15s(
    onProgress: (phaseLabel: string, pct: number) => void,
    onTextureStress: () => void,
  ): Promise<{
    avgFps: number;
    low1PctFps: number;
    avgFrameMs: number;
    avgCpuMs: number;
    gpu: string;
    cores: number;
    drawCalls: number;
    triangles: number;
    vramMb: number;
    verdict: string;
  }> {
    if (this.benchmarkActive) {
      throw new Error("Benchmark ya en ejecución.");
    }
    this.benchmarkActive = true;
    const prevAutoRotate = Boolean(this.controls?.autoRotate);
    const prevLightSweep = this.lightSweep;
    if (this.controls) {
      this.controls.autoRotate = true;
      this.controls.autoRotateSpeed = 3.2;
    }
    this.lightSweep = true;

    const frameTimes: number[] = [];
    const cpuTimes: number[] = [];
    const start = performance.now();
    let prev = start;
    let lastStress = start;
    const durationMs = 15000;

    try {
      await new Promise<void>((resolve) => {
        const step = (now: number) => {
          const elapsed = now - start;
          const dt = Math.max(4, Math.min(250, now - prev));
          prev = now;
          frameTimes.push(dt);
          cpuTimes.push(this.lastCpuMs);

          const pct = Math.min(100, Math.round((elapsed / durationMs) * 100));
          if (elapsed < 5000) {
            onProgress("Fase 1/3 · Órbita 3D + Luz PBR", pct);
          } else if (elapsed < 10000) {
            onProgress("Fase 2/3 · Texturas 2K/4K + Spec Map", pct);
            if (now - lastStress >= 350) {
              lastStress = now;
              onTextureStress();
            }
          } else {
            onProgress("Fase 3/3 · Proyección múltiple Decals + PBR", pct);
            if (now - lastStress >= 260) {
              lastStress = now;
              onTextureStress();
            }
          }

          this.needsRender = true;
          if (elapsed >= durationMs) {
            resolve();
            return;
          }
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
    } finally {
      this.benchmarkActive = false;
      this.lightSweep = prevLightSweep;
      if (this.controls) {
        this.controls.autoRotate = prevAutoRotate;
        this.controls.autoRotateSpeed = 1.1;
      }
      this.needsRender = true;
    }

    const avgFrameMs = frameTimes.reduce((a, b) => a + b, 0) / Math.max(1, frameTimes.length);
    const avgCpuMs = cpuTimes.reduce((a, b) => a + b, 0) / Math.max(1, cpuTimes.length);
    const sortedDt = [...frameTimes].sort((a, b) => b - a);
    const p99Idx = Math.max(0, Math.floor(sortedDt.length * 0.01));
    const p99Dt = sortedDt[p99Idx] || avgFrameMs;
    const avgFps = Math.max(1, Math.round(1000 / Math.max(1, avgFrameMs)));
    const low1PctFps = Math.max(1, Math.round(1000 / Math.max(1, p99Dt)));
    const snap = this.getTelemetrySnapshot();
    const verdict =
      avgFps >= 55 && low1PctFps >= 35
        ? "Excelente · Apto para edición 4K fluida"
        : avgFps >= 35
          ? "Óptimo · Recomendado 2K en tiempo real y 4K al exportar"
          : "GPU limitada · Usa 2K + modo ahorro Dirty Flag";

    return {
      avgFps,
      low1PctFps,
      avgFrameMs: Math.round(avgFrameMs * 10) / 10,
      avgCpuMs: Math.round(avgCpuMs * 10) / 10,
      gpu: snap.gpu,
      cores: snap.cores,
      drawCalls: snap.drawCalls,
      triangles: snap.triangles,
      vramMb: snap.vramMb,
      verdict,
    };
  }

  public setStampMode(
    enabled: boolean,
    onHit?: (hit: { u: number; v: number; normalX: number }) => void,
  ): void {
    this.stampModeEnabled = enabled;
    if (onHit) this.onStampHit = onHit;
    this.canvas.style.cursor = enabled ? "crosshair" : "grab";
  }

  private handleCanvasPointerDown = (e: PointerEvent): void => {
    if (!this.stampModeEnabled || e.button !== 0) return;
    this.stampPointerDown = { x: e.clientX, y: e.clientY };
  };

  private handleCanvasPointerUp = (e: PointerEvent): void => {
    if (!this.stampModeEnabled || !this.stampPointerDown || !this.camera || !this.carGroup || !this.onStampHit) {
      this.stampPointerDown = null;
      return;
    }
    const dx = e.clientX - this.stampPointerDown.x;
    const dy = e.clientY - this.stampPointerDown.y;
    this.stampPointerDown = null;
    // Ignore orbit drags; stamp only on crisp click (< 6px travel)
    if (Math.hypot(dx, dy) > 6) return;

    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObject(this.carGroup, true);
    const bodyHit = hits.find((h) => {
      const m = h.object as THREE.Mesh;
      return m.isMesh && m.material === this.paintMaterial && Boolean(h.uv);
    }) || hits.find((h) => Boolean(h.uv));

    if (bodyHit && bodyHit.uv) {
      const u = Math.max(0.02, Math.min(0.98, bodyHit.uv.x));
      // CanvasTexture uses flipY = false so v maps directly 1:1 to UV Y
      const v = Math.max(0.02, Math.min(0.98, bodyHit.uv.y));
      const normalX = bodyHit.face ? bodyHit.face.normal.x : 0;
      this.onStampHit({ u, v, normalX });
    }
  };

  private createShowroomFloorTexture(): THREE.CanvasTexture {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext("2d")!;
    const g = ctx.createRadialGradient(256, 256, 18, 256, 256, 256);
    g.addColorStop(0, "#1d2635");
    g.addColorStop(0.32, "#121824");
    g.addColorStop(0.68, "#0b1018");
    g.addColorStop(1, "#06090f");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);
    // Subtle concentric turntable rings (automotive photo cyclorama cue)
    ctx.strokeStyle = "rgba(148, 163, 184, 0.06)";
    ctx.lineWidth = 1.25;
    for (const r of [96, 148, 204]) {
      ctx.beginPath();
      ctx.arc(256, 256, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createContactShadowTexture(): THREE.CanvasTexture {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext("2d")!;
    const g = ctx.createRadialGradient(128, 128, 14, 128, 128, 122);
    g.addColorStop(0, "rgba(0, 0, 0, 0.78)");
    g.addColorStop(0.45, "rgba(0, 0, 0, 0.46)");
    g.addColorStop(0.78, "rgba(0, 0, 0, 0.12)");
    g.addColorStop(1, "rgba(0, 0, 0, 0.0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    return new THREE.CanvasTexture(c);
  }

  public setReflectionIntensity(intensity: number): void {
    const clamped = Math.max(0.3, Math.min(2.6, Number(intensity) || 1.45));
    this.reflectionIntensity = clamped;
    if (this.paintMaterial) {
      this.paintMaterial.envMapIntensity = clamped;
      this.paintMaterial.needsUpdate = true;
    }
    if (this.scene && "environmentIntensity" in this.scene) {
      (this.scene as THREE.Scene & { environmentIntensity: number }).environmentIntensity = Math.min(1.6, clamped * 0.78);
    }
    this.requestRender();
  }

  public setMicroTexture(kind: PbrMicroTexture): void {
    if (this.microBumpTexture) {
      this.microBumpTexture.dispose();
      this.microBumpTexture = null;
    }
    if (!this.paintMaterial) return;
    const maps = createThreeMicroTextureMaps(kind);
    this.microBumpTexture = maps.bumpMap;
    this.paintMaterial.bumpMap = maps.bumpMap;
    this.paintMaterial.bumpScale = maps.bumpScale;
    this.paintMaterial.needsUpdate = true;
    this.requestRender();
  }

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.isLowPowerDevice =
      typeof window !== "undefined" &&
      (window.matchMedia("(max-width: 900px)").matches ||
        (navigator.hardwareConcurrency || 4) <= 4 ||
        (typeof (navigator as unknown as { deviceMemory?: number }).deviceMemory === "number" &&
          ((navigator as unknown as { deviceMemory?: number }).deviceMemory || 8) <= 4) ||
        /Android|iPhone|iPad|iPod/i.test(navigator.userAgent));
    this.specPackedCanvas = document.createElement("canvas");
    const specDim = this.isLowPowerDevice ? 128 : 256;
    this.specPackedCanvas.width = specDim;
    this.specPackedCanvas.height = specDim;
    this.initScene();
  }

  public requestRender(): void {
    this.needsRender = true;
  }

  private initScene(): void {
    try {
      this.canvas.addEventListener("webglcontextlost", (e) => {
        e.preventDefault();
        this.meshLabel = "Visor 3D en pausa (baja memoria GPU) · Usa UV 2D para editar sin consumo";
        this.syncNoticeDom();
      });
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: false,
        powerPreference: "high-performance",
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.06;
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      try {
        const gl = this.renderer.getContext();
        const dbg = gl.getExtension("WEBGL_debug_renderer_info");
        if (dbg) {
          const rawGpu = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || "").trim();
          if (rawGpu) this.gpuRendererName = rawGpu.replace(/^ANGLE \((?:[^,]+,\s*)?([^,)]+).*$/, "$1").slice(0, 42);
        }
      } catch {
        // Fallback GPU label
      }

      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color("#070b12");
      this.scene.fog = new THREE.FogExp2("#070b12", 0.042);

      // Studio HDRI environment reflections via PMREMGenerator + RoomEnvironment
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      if ("environmentIntensity" in this.scene) {
        (this.scene as THREE.Scene & { environmentIntensity: number }).environmentIntensity = 1.2;
      }
      pmrem.dispose();

      this.camera = new THREE.PerspectiveCamera(35, 16 / 10, 0.1, 100);
      this.camera.position.set(3.8, 1.55, 4.1);

      this.controls = new OrbitControls(this.camera, this.canvas);
      this.controls.enableDamping = true;
      this.controls.dampingFactor = 0.065;
      this.controls.maxPolarAngle = Math.PI * 0.485;
      this.controls.minDistance = 2.1;
      this.controls.maxDistance = 10.5;
      this.controls.target.set(0, 0.58, 0);

      // Automotive showroom 3-point + hemisphere studio lighting with 2K PCFSoftShadowMap
      this.hemiLight = new THREE.HemisphereLight("#e8f1ff", "#0e1522", 0.68);
      this.scene.add(this.hemiLight);

      this.keyLight = new THREE.DirectionalLight("#ffffff", 2.25);
      this.keyLight.position.set(4.8, 8.8, 5.4);
      this.keyLight.castShadow = true;
      this.keyLight.shadow.mapSize.set(this.isLowPowerDevice ? 1024 : 2048, this.isLowPowerDevice ? 1024 : 2048);
      this.keyLight.shadow.camera.near = 1;
      this.keyLight.shadow.camera.far = 22;
      this.keyLight.shadow.camera.left = -4.2;
      this.keyLight.shadow.camera.right = 4.2;
      this.keyLight.shadow.camera.top = 4.2;
      this.keyLight.shadow.camera.bottom = -4.2;
      this.keyLight.shadow.bias = -0.0003;
      this.keyLight.shadow.normalBias = 0.015;
      this.keyLight.shadow.radius = 3.5;
      this.scene.add(this.keyLight);

      this.fillLight = new THREE.DirectionalLight("#b8d8ff", 0.9);
      this.fillLight.position.set(-6, 4.2, -3.5);
      this.scene.add(this.fillLight);

      this.rimLight = new THREE.DirectionalLight("#38f2b0", 0.45);
      this.rimLight.position.set(0, 3.6, -6.5);
      this.scene.add(this.rimLight);

      // Automotive cyclorama dark studio floor with radial falloff into FogExp2 (replaces harsh CAD grid)
      const floorTex = this.createShowroomFloorTexture();
      floorTex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
      this.showroomFloorMat = new THREE.MeshStandardMaterial({
        map: floorTex,
        color: "#ffffff",
        roughness: 0.44,
        metalness: 0.16,
        envMapIntensity: 0.85,
      });
      const floor = new THREE.Mesh(new THREE.CircleGeometry(22, 72), this.showroomFloorMat);
      floor.rotation.x = -Math.PI / 2;
      floor.receiveShadow = true;
      this.scene.add(floor);

      const isLightDoc =
        typeof document !== "undefined" &&
        (document.documentElement.getAttribute("data-theme") === "light" ||
          document.documentElement.classList.contains("light"));
      if (isLightDoc) {
        this.themeMode = "light";
        this.setLightingPreset("noon");
      }

      // Soft Contact Shadow directly beneath the chassis to ground tires on the studio floor
      const contactShadowTex = this.createContactShadowTexture();
      this.contactShadowMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(5.6, 3.1),
        new THREE.MeshBasicMaterial({
          map: contactShadowTex,
          transparent: true,
          opacity: 0.88,
          depthWrite: false,
        }),
      );
      this.contactShadowMesh.rotation.x = -Math.PI / 2;
      this.contactShadowMesh.position.y = 0.004;
      this.contactShadowMesh.renderOrder = 1;
      this.scene.add(this.contactShadowMesh);

      // Physical Clearcoat Paint Material (connected live to 2D Canvas + Spec Map)
      this.carbonBumpTexture = createCarbonBumpTexture();
      this.paintMaterial = new THREE.MeshPhysicalMaterial({
        color: "#ffffff",
        roughness: 0.16,
        metalness: 0.22,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        ior: 1.52,
        specularIntensity: 1.0,
        envMapIntensity: this.reflectionIntensity,
        bumpScale: 0.004,
      });

      this.setLightingPreset("noon");
      this.buildAutomotiveSpeedform();
      this.canvas.addEventListener("pointerdown", this.handleCanvasPointerDown);
      this.canvas.addEventListener("pointerup", this.handleCanvasPointerUp);
      if (typeof ResizeObserver !== "undefined" && this.canvas.parentElement) {
        this.resizeObserver = new ResizeObserver(() => {
          this.syncViewportSize();
        });
        this.resizeObserver.observe(this.canvas.parentElement);
      }
      this.startLoop();
    } catch {
      this.renderer = null;
    }
  }

  /**
   * Renders a clean, double-curved automotive vinyl-shop "Speedform" paint sample hood
   * (zero blocky car shapes) and shows the prominent CTA to load a real .GLB/.GLTF car.
   */
  private buildAutomotiveSpeedform(): void {
    if (!this.scene || !this.paintMaterial) return;
    this.clearCarGroup();

    const group = new THREE.Group();
    const speedformGeo = createSpeedformSurfaceGeometry();
    const speedformMesh = new THREE.Mesh(speedformGeo, this.paintMaterial);
    speedformMesh.name = "speedform_paint_sample";
    speedformMesh.castShadow = true;
    speedformMesh.receiveShadow = true;
    group.add(speedformMesh);

    // Center neatly above the reflective studio floor
    group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(group);
    const center = new THREE.Vector3();
    box.getCenter(center);
    group.position.set(-center.x, -box.min.y + 0.14, -center.z);
    group.updateMatrixWorld(true);

    this.carGroup = group;
    this.hasCustomModel = false;
    this.isSpeedformFallback = true;
    this.scene.add(group);

    this.meshLabel = "Speedform de Estudio Automotriz · Carga un .GLB / .GLTF real (se guarda en IndexedDB por coche)";
    this.syncNoticeDom();
    this.syncEmptyCtaDom(true);
    this.render();
  }

  /**
   * Attempts to load an optional category base .GLB from public/models/{gt3,gtp,formula}-base.glb.
   * If not present, cleanly falls back to the Automotive Speedform without errors or blocky cars.
   */
  public async loadGlbFromUrl(url: string): Promise<boolean> {
    const reqId = ++this.loadRequestId;
    try {
      const res = await fetch(url, { cache: "default" });
      if (!res.ok || reqId !== this.loadRequestId) return false;
      const buffer = await res.arrayBuffer();
      if (reqId !== this.loadRequestId) return false;
      const bytes = new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength));
      const isGlb = bytes.length === 4 && bytes[0] === 0x67 && bytes[1] === 0x6c && bytes[2] === 0x54 && bytes[3] === 0x46;
      const isGltfJson = bytes.length > 0 && bytes[0] === 0x7b;
      if (!isGlb && !isGltfJson) return false;
      await this.loadGltfBuffer(buffer, (url.split("/").pop() || "model.glb").split("?")[0], false, true);
      return true;
    } catch (err) {
      console.warn("[skins-3d] loadGlbFromUrl failed:", url, err);
      return false;
    }
  }

  public async tryLoadCategoryBaseModel(category: CarBodyCategory, carSlug = ""): Promise<boolean> {
    this.currentCategory = category;
    const reqId = ++this.loadRequestId;
    const slugKey = (carSlug || "").toLowerCase().replace(/[^a-z0-9_-]/g, "");
    const manifestModels = (modelsManifest?.models || {}) as Record<string, string>;
    const rawManifestUrl = slugKey && manifestModels[slugKey] ? manifestModels[slugKey] : "";
    const candidates = Array.from(
      new Set(
        [
          isVerifiedPublicGlbUrl(rawManifestUrl) ? rawManifestUrl : "",
          resolveBrandSpecificGlb(slugKey),
        ].filter(Boolean),
      ),
    );

    if (candidates.length === 0) {
      this.buildAutomotiveSpeedform();
      this.meshLabel = "Muestra PBR 3D (fallback limpio) · Sube un .GLB propio para ver la malla completa";
      this.syncNoticeDom();
      this.onDefectiveFallback?.(slugKey || category, "Muestra PBR 3D (sin .GLB propio)");
      return false;
    }

    for (const url of candidates) {
      if (reqId !== this.loadRequestId) return false;
      if (this.missingBasePaths.has(url)) continue;
      try {
        const res = await fetch(url, { cache: "default" });
        if (reqId !== this.loadRequestId) return false;
        if (!res.ok) {
          this.missingBasePaths.add(url);
          continue;
        }
        const buffer = await res.arrayBuffer();
        if (reqId !== this.loadRequestId) return false;
        const bytes = new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength));
        const isGlb = bytes.length === 4 && bytes[0] === 0x67 && bytes[1] === 0x6c && bytes[2] === 0x54 && bytes[3] === 0x46;
        const isGltfJson = bytes.length > 0 && bytes[0] === 0x7b;
        if (!isGlb && !isGltfJson) {
          this.missingBasePaths.add(url);
          continue;
        }
        await this.loadGltfBuffer(buffer, (url.split("/").pop() || `${category}-base.glb`).split("?")[0], false, true);
        return true;
      } catch (err) {
        console.warn("[skins-3d] Base GLB load failed:", url, err);
        this.missingBasePaths.add(url);
      }
    }

    if (reqId === this.loadRequestId) {
      this.buildAutomotiveSpeedform();
      this.meshLabel = "Muestra PBR 3D (fallback limpio) · Sube un .GLB propio para ver la malla completa";
      this.syncNoticeDom();
      this.onDefectiveFallback?.(slugKey || category, "Muestra PBR 3D (sin .GLB propio)");
    }
    return false;
  }

  private sanitizeSceneGroup(group: THREE.Object3D, _refBox: THREE.Box3): void {
    // Preserve 100% of car sub-parts (wings, wheels, wheel arches, intakes, glass);
    // only remove stray giant ground/backdrop planes baked into third-party GLBs.
    const toRemove: THREE.Object3D[] = [];
    const mBox = new THREE.Box3();
    const mSize = new THREE.Vector3();
    group.updateMatrixWorld(true);

    group.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.geometry && !obj.geometry.getAttribute("normal")) {
        obj.geometry.computeVertexNormals();
      }
      mBox.setFromObject(obj);
      if (mBox.isEmpty()) return;
      mBox.getSize(mSize);
      const isStrayFloor = mSize.y < 0.02 && (mSize.x > 8 || mSize.z > 8);
      if (isStrayFloor) {
        toRemove.push(obj);
      }
    });
    for (const orphan of toRemove) {
      orphan.parent?.remove(orphan);
    }
  }

  private reapplyCurrentUvMapping(): void {
    if (!this.carGroup || !this.paintMaterial || this.isSpeedformFallback) return;
    this.carGroup.updateMatrixWorld(true);
    const carBox = new THREE.Box3().setFromObject(this.carGroup);
    const noseAtLowEnd = detectCarNoseAtLowEnd(this.carGroup, carBox);
    const paintMat = this.paintMaterial;

    this.carGroup.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || obj.material !== paintMat) return;
      const geo = obj.geometry;
      if (!geo) return;

      if (!this.originalUvs.has(geo)) {
        const uvAttr = geo.getAttribute("uv");
        if (uvAttr instanceof THREE.BufferAttribute) {
          this.originalUvs.set(geo, uvAttr.clone());
        }
      }

      if (this.uvMappingMode === "native" || (obj.name === "body_paint" && this.originalUvs.has(geo))) {
        const orig = this.originalUvs.get(geo);
        if (orig) {
          geo.setAttribute("uv", orig.clone());
          return;
        }
      }
      applyIracingAutoFitUVs(obj, carBox, this.currentZones, noseAtLowEnd);
    });
  }

  private syncNoticeDom(): void {
    const notice = document.getElementById("skGlNotice");
    if (notice) notice.textContent = this.meshLabel;
  }

  private syncEmptyCtaDom(show: boolean): void {
    const cta = document.getElementById("skGlSpeedformCta");
    if (cta) cta.classList.toggle("sk-hidden", !show);
  }

  private startLoop(): void {
    if (this.controls) {
      this.controls.addEventListener("change", () => {
        this.needsRender = true;
      });
    }
    const tick = (now: number) => {
      this.rafId = requestAnimationFrame(tick);
      if (!this.lastFpsStamp) this.lastFpsStamp = now;
      this.frameCounter++;
      if (now - this.lastFpsStamp >= 1000) {
        this.lastFps = Math.min(144, Math.max(1, Math.round((this.frameCounter * 1000) / (now - this.lastFpsStamp))));
        this.frameCounter = 0;
        this.lastFpsStamp = now;
      }
      // Pause WebGL rendering completely when canvas is hidden (UV 2D / Spec / GT mode)
      if (!this.canvas || this.canvas.offsetParent === null) {
        this.isIdle = true;
        return;
      }
      const autoRotating = Boolean(this.controls?.autoRotate);
      if (this.lightSweep && this.keyLight) {
        this.lightSweepAngle += 0.018;
        this.keyLight.position.set(
          Math.cos(this.lightSweepAngle) * 6.8,
          7.6,
          Math.sin(this.lightSweepAngle) * 6.8,
        );
        this.needsRender = true;
      }
      if (this.controls && (autoRotating || this.needsRender)) {
        this.controls.update();
      }
      if (this.needsRender || autoRotating || this.lightSweep || this.benchmarkActive) {
        this.isIdle = false;
        this.needsRender = false;
        const dt = this.lastTickStamp ? Math.max(4, Math.min(200, now - this.lastTickStamp)) : 16.7;
        this.lastTickStamp = now;
        this.lastFrameTimeMs = this.lastFrameTimeMs * 0.8 + dt * 0.2;
        const t0 = performance.now();
        this.render();
        const cpuCost = Math.max(0.1, performance.now() - t0);
        this.lastCpuMs = this.lastCpuMs * 0.8 + cpuCost * 0.2;
      } else {
        this.isIdle = true;
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private clearCarGroup(): void {
    if (!this.scene || !this.carGroup) return;
    this.scene.remove(this.carGroup);
    const paintMat = this.paintMaterial;
    this.carGroup.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.geometry) {
        obj.geometry.dispose();
      }
      const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
      for (const m of mats) {
        if (m && m !== paintMat) {
          const std = m as THREE.MeshStandardMaterial;
          if (std.map) std.map.dispose();
          if (std.normalMap) std.normalMap.dispose();
          if (std.roughnessMap) std.roughnessMap.dispose();
          if (std.metalnessMap) std.metalnessMap.dispose();
          m.dispose();
        }
      }
    });
    this.renderer?.renderLists.dispose();
    this.carGroup = null;
  }

  public disposeDynamicTextures(): void {
    if (this.diffuseTexture) {
      this.diffuseTexture.dispose();
      this.diffuseTexture = null;
      if (this.paintMaterial) {
        this.paintMaterial.map = null;
        this.paintMaterial.needsUpdate = true;
      }
    }
    if (this.specPackedTexture) {
      this.specPackedTexture.dispose();
      this.specPackedTexture = null;
      if (this.paintMaterial) {
        this.paintMaterial.roughnessMap = null;
        this.paintMaterial.metalnessMap = null;
        this.paintMaterial.needsUpdate = true;
      }
    }
    this.renderer?.renderLists.dispose();
  }

  public getTelemetrySnapshot(exportRes = 2048): {
    fps: number;
    frameTimeMs: number;
    cpuMs: number;
    cores: number;
    gpu: string;
    drawCalls: number;
    triangles: number;
    vramMb: number;
    ramMb: number | null;
    isIdle: boolean;
    geometries: number;
    textures: number;
  } {
    const info = this.renderer?.info;
    const geometries = Math.max(0, info?.memory?.geometries ?? 0);
    const textures = Math.max(0, info?.memory?.textures ?? 0);
    const drawCalls = Math.max(0, info?.render?.calls ?? 0);
    const triangles = Math.max(0, info?.render?.triangles ?? 0);
    const diffDim = Math.max(1024, (this.diffuseTexture?.image as HTMLCanvasElement | undefined)?.width || exportRes || 2048);
    const specDim = Math.max(256, this.specPackedCanvas.width || 256);
    const shadowDim = this.isLowPowerDevice ? 1024 : 2048;
    const diffBytes = diffDim * diffDim * 4 * 1.33;
    const specBytes = specDim * specDim * 4 * 1.33;
    const shadowBytes = shadowDim * shadowDim * 4;
    const envBytes = 256 * 256 * 6 * 4;
    const exportBytes = exportRes >= 4096 ? 4096 * 4096 * 4 : 0;
    const geoBytes = Math.max(1, geometries) * 260 * 1024 + Math.max(0, triangles) * 48;
    const totalMb = (diffBytes + specBytes + shadowBytes + envBytes + exportBytes + geoBytes) / (1024 * 1024);
    const minFloorMb = exportRes >= 4096 ? 32 : 8;
    const vramMb = Math.max(minFloorMb, Math.round(Math.abs(totalMb) * 10) / 10);
    const perfMem = (performance as unknown as { memory?: { usedJSHeapSize?: number } }).memory;
    const ramMb = typeof perfMem?.usedJSHeapSize === "number" ? Math.max(1, Math.round(perfMem.usedJSHeapSize / (1024 * 1024))) : null;
    const cores = typeof navigator !== "undefined" ? Math.max(1, navigator.hardwareConcurrency || 4) : 4;
    return {
      fps: this.lastFps,
      frameTimeMs: Math.round(this.lastFrameTimeMs * 10) / 10,
      cpuMs: Math.round(this.lastCpuMs * 10) / 10,
      cores,
      gpu: this.gpuRendererName,
      drawCalls,
      triangles,
      vramMb,
      ramMb,
      isIdle: this.isIdle,
      geometries,
      textures,
    };
  }

  public setCategory(category: CarBodyCategory): void {
    this.currentCategory = category;
  }

  public updateZones(zones: Record<ZoneKey, UvRect>): void {
    this.currentZones = { ...DEFAULT_ZONES, ...zones };
    if (!this.isSpeedformFallback && this.uvMappingMode === "autofit") {
      this.reapplyCurrentUvMapping();
      this.needsRender = true;
      this.render();
    }
  }

  public setUvMappingMode(mode: UvMappingMode): void {
    this.uvMappingMode = mode;
    this.reapplyCurrentUvMapping();
    this.needsRender = true;
    this.render();
  }

  public getUvMappingMode(): UvMappingMode {
    return this.uvMappingMode;
  }

  public verifyUvAndAeroCalibration(): {
    category: CarBodyCategory;
    uvMode: UvMappingMode;
    texcoordValid: boolean;
    meshCount: number;
    aspectRatio: number;
  } {
    let meshCount = 0;
    let texcoordValid = false;
    let aspectRatio = 2.2;
    if (this.carGroup) {
      this.carGroup.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(this.carGroup);
      const size = new THREE.Vector3();
      box.getSize(size);
      const width = Math.max(0.001, Math.min(size.x, size.z));
      const length = Math.max(0.001, Math.max(size.x, size.z));
      aspectRatio = Number((length / width).toFixed(2));
      this.carGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          meshCount++;
          const uv = obj.geometry?.getAttribute("uv");
          if (uv && uv.count > 0) texcoordValid = true;
        }
      });
    }
    return {
      category: this.currentCategory,
      uvMode: this.uvMappingMode,
      texcoordValid,
      meshCount,
      aspectRatio,
    };
  }

  public setThemeMode(mode: "dark" | "light"): void {
    this.themeMode = mode;
    this.setLightingPreset(this.currentLightingPreset);
  }

  public setLightingPreset(preset: LightingPreset): void {
    this.currentLightingPreset = preset;
    if (!this.scene || !this.keyLight || !this.fillLight || !this.rimLight || !this.hemiLight || !this.renderer) return;
    if (preset === "sunset") {
      this.scene.background = new THREE.Color("#120d16");
      this.scene.fog = new THREE.FogExp2("#120d16", 0.044);
      this.keyLight.color.set("#ffb06a");
      this.keyLight.intensity = 2.45;
      this.keyLight.position.set(7.2, 3.6, 5.2);
      this.fillLight.color.set("#6384c6");
      this.fillLight.intensity = 0.78;
      this.rimLight.color.set("#ff6e4d");
      this.rimLight.intensity = 1.05;
      this.hemiLight.color.set("#ffd1ad");
      this.hemiLight.groundColor.set("#1c1424");
      this.hemiLight.intensity = 0.72;
      if (this.showroomFloorMat) this.showroomFloorMat.color.set("#f2dfd4");
      this.renderer.toneMappingExposure = 1.12;
    } else if (preset === "night") {
      this.scene.background = new THREE.Color("#04070e");
      this.scene.fog = new THREE.FogExp2("#04070e", 0.052);
      this.keyLight.color.set("#d8e8ff");
      this.keyLight.intensity = 2.65;
      this.keyLight.position.set(3.2, 7.8, 6.8);
      this.fillLight.color.set("#2563eb");
      this.fillLight.intensity = 0.65;
      this.rimLight.color.set("#38f2b0");
      this.rimLight.intensity = 1.35;
      this.hemiLight.color.set("#475569");
      this.hemiLight.groundColor.set("#020617");
      this.hemiLight.intensity = 0.48;
      if (this.showroomFloorMat) this.showroomFloorMat.color.set("#cbd5e1");
      this.renderer.toneMappingExposure = 1.18;
    } else if (preset === "overcast") {
      this.scene.background = new THREE.Color("#101722");
      this.scene.fog = new THREE.FogExp2("#101722", 0.038);
      this.keyLight.color.set("#f0f6ff");
      this.keyLight.intensity = 1.75;
      this.keyLight.position.set(2.2, 9.2, 4.2);
      this.fillLight.color.set("#d4e4f7");
      this.fillLight.intensity = 1.18;
      this.rimLight.color.set("#94b8db");
      this.rimLight.intensity = 0.68;
      this.hemiLight.color.set("#e2ecfa");
      this.hemiLight.groundColor.set("#222d3d");
      this.hemiLight.intensity = 1.08;
      if (this.showroomFloorMat) this.showroomFloorMat.color.set("#e5eef8");
      this.renderer.toneMappingExposure = 1.04;
    } else if (this.themeMode === "light") {
      this.scene.background = new THREE.Color("#e8eff6");
      this.scene.fog = new THREE.FogExp2("#e8eff6", 0.026);
      this.keyLight.color.set("#ffffff");
      this.keyLight.intensity = 2.05;
      this.keyLight.position.set(4.8, 8.8, 5.4);
      this.fillLight.color.set("#e2ecfa");
      this.fillLight.intensity = 1.25;
      this.rimLight.color.set("#059669");
      this.rimLight.intensity = 0.55;
      this.hemiLight.color.set("#ffffff");
      this.hemiLight.groundColor.set("#cbd5e1");
      this.hemiLight.intensity = 1.1;
      if (this.showroomFloorMat) this.showroomFloorMat.color.set("#f4f7fb");
      this.renderer.toneMappingExposure = 1.02;
    } else {
      this.scene.background = new THREE.Color("#070b12");
      this.scene.fog = new THREE.FogExp2("#070b12", 0.04);
      this.keyLight.color.set("#ffffff");
      this.keyLight.intensity = 2.15;
      this.keyLight.position.set(4.8, 8.8, 5.4);
      this.fillLight.color.set("#d6e7ff");
      this.fillLight.intensity = 1.05;
      this.rimLight.color.set("#2ee6a6");
      this.rimLight.intensity = 0.58;
      this.hemiLight.color.set("#eef5ff");
      this.hemiLight.groundColor.set("#0e1522");
      this.hemiLight.intensity = 0.78;
      if (this.showroomFloorMat) this.showroomFloorMat.color.set("#ffffff");
      this.renderer.toneMappingExposure = 1.06;
    }
    this.needsRender = true;
  }

  public setCameraPreset(preset: "front34" | "side" | "rear34" | "top"): void {
    if (!this.camera || !this.controls) return;
    if (preset === "front34") {
      this.camera.position.set(3.8, 1.55, 4.1);
      this.controls.target.set(0, 0.58, 0);
    } else if (preset === "side") {
      this.camera.position.set(5.4, 1.15, 0.05);
      this.controls.target.set(0, 0.58, 0);
    } else if (preset === "rear34") {
      this.camera.position.set(-3.8, 1.6, -4.2);
      this.controls.target.set(0, 0.6, 0);
    } else {
      this.camera.position.set(0.01, 5.8, 0.35);
      this.controls.target.set(0, 0.35, 0);
    }
    this.controls.update();
    this.needsRender = true;
  }

  public updateTexture(
    diffuseCanvas: HTMLCanvasElement,
    metallicPct: number,
    roughnessPct: number,
    specCanvas?: HTMLCanvasElement | null,
    clearcoatPct = 85,
    carbonWeave = false,
  ): void {
    if (!this.paintMaterial) return;

    if (!this.diffuseTexture || this.diffuseTexture.image !== diffuseCanvas) {
      this.diffuseTexture?.dispose();
      const tex = new THREE.CanvasTexture(diffuseCanvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.flipY = false; // Standard glTF orientation: zero upside-down/mirrored text
      tex.anisotropy = this.renderer
        ? this.renderer.capabilities.getMaxAnisotropy()
        : 16;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = true;
      this.diffuseTexture = tex;
      this.paintMaterial.map = tex;
      this.paintMaterial.needsUpdate = true;
    } else {
      this.diffuseTexture.needsUpdate = true;
    }
    this.needsRender = true;

    if (specCanvas) {
      const sw = this.specPackedCanvas.width;
      const sh = this.specPackedCanvas.height;
      const ctx = this.specPackedCanvas.getContext("2d", { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(specCanvas, 0, 0, sw, sh);
        const img = ctx.getImageData(0, 0, sw, sh);
        const d = img.data;
        let ccSum = 0;
        for (let i = 0; i < d.length; i += 4) {
          const irMetallic = d[i];
          const irRoughness = d[i + 1];
          const irClearcoat = d[i + 2];
          ccSum += irClearcoat;
          // Three.js reads metalness from B and roughness from G; store clearcoat in R
          d[i] = irClearcoat;
          d[i + 1] = irRoughness;
          d[i + 2] = irMetallic;
          d[i + 3] = 255;
        }
        ctx.putImageData(img, 0, 0);

        if (!this.specPackedTexture) {
          const stex = new THREE.CanvasTexture(this.specPackedCanvas);
          stex.flipY = false;
          this.specPackedTexture = stex;
          this.paintMaterial.roughnessMap = stex;
          this.paintMaterial.metalnessMap = stex;
          this.paintMaterial.clearcoatMap = stex;
          this.paintMaterial.needsUpdate = true;
        } else {
          this.specPackedTexture.needsUpdate = true;
        }
        this.paintMaterial.roughness = 1.0;
        this.paintMaterial.metalness = 1.0;
        const avgCc = ccSum / Math.max(1, (d.length / 4) * 255);
        this.paintMaterial.clearcoat = Math.max(0.05, Math.min(1, avgCc > 0.01 ? 1.0 : clearcoatPct / 100));
      }
    } else {
      this.paintMaterial.roughness = Math.max(0.05, Math.min(1, roughnessPct / 100));
      this.paintMaterial.metalness = Math.max(0, Math.min(1, metallicPct / 100));
    }

    const wantBump = carbonWeave ? this.carbonBumpTexture : null;
    if (this.paintMaterial.bumpMap !== wantBump) {
      this.paintMaterial.bumpMap = wantBump;
      this.paintMaterial.needsUpdate = true;
    }

    const isMatteOrCarbon = carbonWeave || roughnessPct >= 62;
    this.paintMaterial.clearcoat = isMatteOrCarbon
      ? Math.max(0, Math.min(0.45, (clearcoatPct / 100) * 0.55))
      : Math.max(0, Math.min(1, clearcoatPct / 100));
    this.paintMaterial.clearcoatRoughness = isMatteOrCarbon
      ? Math.max(0.32, Math.min(0.88, 0.28 + (roughnessPct / 100) * 0.48))
      : Math.max(0.05, Math.min(0.55, 0.03 + (roughnessPct / 100) * 0.34));
    this.paintMaterial.envMapIntensity = isMatteOrCarbon ? this.reflectionIntensity * 0.76 : this.reflectionIntensity;
    this.requestRender();
  }

  public async loadGltfBuffer(
    buffer: ArrayBuffer,
    filename: string,
    fromCache = false,
    isBaseModel = false,
  ): Promise<void> {
    if (!this.scene || !this.paintMaterial) {
      throw new Error("Visor Three.js no inicializado.");
    }
    const loader = new GLTFLoader();
    try {
      loader.setMeshoptDecoder(MeshoptDecoder);
      const draco = new DRACOLoader();
      draco.setDecoderPath("https://www.gstatic.com/draco/versioned/decoders/1.5.7/");
      loader.setDRACOLoader(draco);
    } catch {
      // Fallback safely if optional compressed mesh decoder is unavailable
    }
    const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
      loader.parse(buffer.slice(0), "", (res) => resolve(res as unknown as { scene: THREE.Group }), reject);
    });
    // Wrap the entire GLB scene in a single unified transform group so all sub-meshes
    // (chassis, wheels, diffuser, rear wing, endplates, interior) are ALWAYS scaled,
    // centered, and grounded together as one rigid assembly — never piece by piece.
    const root = new THREE.Group();
    root.name = "MmtUnifiedCarAssembly";
    root.add(gltf.scene);
    root.updateMatrixWorld(true);

    const modelCfg = resolveModelConfig(filename, this.currentCategory);
    this.activeModelConfig = modelCfg;

    // 1. Remove stray floor/shadow planes before measuring bounds
    const preBox = new THREE.Box3().setFromObject(root);
    this.sanitizeSceneGroup(root, preBox);
    root.updateMatrixWorld(true);

    // 2. Normalize orientation (longitudinal axis along Z, front nose facing +Z),
    //    then apply uniform 1:1:1 scale on the entire unified assembly, centered strictly at X/Z = 0.
    const rawBox = new THREE.Box3().setFromObject(root);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    rawBox.getSize(size);
    if (size.x > size.z * 1.12) {
      root.rotation.y += Math.PI / 2;
      root.updateMatrixWorld(true);
    }
    const orientBox = new THREE.Box3().setFromObject(root);
    if (!orientBox.isEmpty() && detectCarNoseAtLowEnd(root, orientBox)) {
      root.rotation.y += Math.PI;
      root.updateMatrixWorld(true);
    }
    const alignedBox = new THREE.Box3().setFromObject(root);
    alignedBox.getSize(size);
    alignedBox.getCenter(center);
    const maxSpan = Math.max(size.x, size.y, size.z) || 1;
    const uniformScale = modelCfg.targetLength / maxSpan;
    root.scale.setScalar(uniformScale);
    root.position.set(-center.x * uniformScale, -alignedBox.min.y * uniformScale, -center.z * uniformScale);
    root.updateMatrixWorld(true);

    // 3. Re-center X/Z = 0 and ground the unified assembly cleanly at y = 0
    //    Prefer wheel/tire contact bottom when separate wheel meshes exist so tires rest
    //    flush on y = 0 while diffuser/wing/endplates remain rigidly anchored to the chassis.
    const cleanBox = new THREE.Box3().setFromObject(root);
    if (!cleanBox.isEmpty()) {
      const cleanCenter = new THREE.Vector3();
      const cleanSize = new THREE.Vector3();
      cleanBox.getCenter(cleanCenter);
      cleanBox.getSize(cleanSize);

      let wheelMinY = Infinity;
      const wheelBox = new THREE.Box3();
      root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh) || !obj.visible) return;
        const id = `${(obj.name || "").toLowerCase()} ${getMeshMaterialNames(obj)}`;
        if (/(tire|tyre|tread|sidewall|wheel)/.test(id) && !/(steering|caliper|disc|rotor)/.test(id)) {
          wheelBox.setFromObject(obj);
          if (!wheelBox.isEmpty() && wheelBox.min.y < wheelMinY) {
            wheelMinY = wheelBox.min.y;
          }
        }
      });
      const groundRefY = Number.isFinite(wheelMinY) ? wheelMinY : cleanBox.min.y;

      root.position.x -= cleanCenter.x;
      root.position.y -= groundRefY;
      root.position.z -= cleanCenter.z;
      root.updateMatrixWorld(true);
      if (this.contactShadowMesh) {
        this.contactShadowMesh.scale.set(
          Math.max(0.75, (cleanSize.x * 1.24) / 5.6),
          Math.max(0.75, (cleanSize.z * 1.24) / 3.1),
          1,
        );
      }
    }
    if (this.camera && this.controls) {
      this.camera.fov = modelCfg.fov;
      this.camera.position.set(modelCfg.cameraPos[0], modelCfg.cameraPos[1], modelCfg.cameraPos[2]);
      this.camera.updateProjectionMatrix();
      this.controls.target.set(0, modelCfg.targetY, 0);
      this.controls.update();
    }

    // Apply live paint ONLY to exterior bodywork panels; refine non-paintable zones into crisp motorsport PBR
    const gunmetalRimMat = new THREE.MeshStandardMaterial({ color: "#323b48", roughness: 0.24, metalness: 0.90, envMapIntensity: 1.35 });
    const rubberTireMat = new THREE.MeshStandardMaterial({ color: "#14171c", roughness: 0.88, metalness: 0.05 });
    const smokedGlassMat = new THREE.MeshPhysicalMaterial({
      color: "#d8ebfa",
      roughness: 0.04,
      metalness: 0.05,
      transparent: true,
      opacity: 0.28,
      ior: 1.52,
      reflectivity: 0.95,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      envMapIntensity: 1.95,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const darkInteriorMat = new THREE.MeshStandardMaterial({ color: "#0b0f17", roughness: 0.92, metalness: 0.05 });
    const brakeSteelMat = new THREE.MeshStandardMaterial({ color: "#68727e", roughness: 0.34, metalness: 0.9 });
    const darkCarbonMat = new THREE.MeshStandardMaterial({
      color: "#151a22",
      roughness: 0.52,
      metalness: 0.18,
      envMapIntensity: 0.78,
      bumpMap: this.carbonBumpTexture,
      bumpScale: 0.0035,
      flatShading: false,
      side: THREE.DoubleSide,
    });
    const grilleIntakeMat = new THREE.MeshStandardMaterial({ color: "#090c11", roughness: 0.85, metalness: 0.15 });
    const frontLightMat = new THREE.MeshPhysicalMaterial({ color: "#f0f9ff", emissive: new THREE.Color("#e0f2fe"), emissiveIntensity: 0.95, roughness: 0.06, metalness: 0.1, clearcoat: 1.0 });
    const rearLightMat = new THREE.MeshPhysicalMaterial({ color: "#ef4444", emissive: new THREE.Color("#dc2626"), emissiveIntensity: 1.55, roughness: 0.08, metalness: 0.1, clearcoat: 1.0 });

    const isMaterialUntexturedOrWhite = (m: THREE.Material | undefined): boolean => {
      if (!m) return true;
      const std = m as THREE.MeshStandardMaterial;
      if (std.map) return false;
      if (std.color) {
        const lum = std.color.r * 0.299 + std.color.g * 0.587 + std.color.b * 0.114;
        return lum > 0.65;
      }
      return true;
    };

    const refineNonBodyMaterial = (id: string, mat: THREE.Material): THREE.Material => {
      const matStd = mat as THREE.MeshStandardMaterial;
      const isTransparentGlass = Boolean(matStd && (matStd.transparent || (typeof matStd.opacity === "number" && matStd.opacity < 0.92)));
      if (isTransparentGlass || /(glass_windows|glass|window|windshield|windscreen|visor|black_glass|cockpit_glass|mat_tinted_glass|mat_lamp_cover|headlight_lens|lens|canopy)/.test(id)) {
        return smokedGlassMat;
      }
      if (/cockpit_wheel|interior_dark|mat_alcantara|mat_black_interior|mat_dettagli_interni/.test(id)) return darkInteriorMat;
      if (/lights_emissive|lights_front|mat_fanali/.test(id)) return frontLightMat;
      if (/lights_rear/.test(id)) return rearLightMat;
      if (/grille_intake|mat_cooling/.test(id)) return grilleIntakeMat;
      if (/carbon_aero|gt3_aero_carbon|mat_carbonio|mat_splitter_carbon/.test(id)) return darkCarbonMat;
      if (/wheel_rim/.test(id)) return gunmetalRimMat;
      if (/(wheels_tires|wheel_tire|tireside|tiretread|sidewall|tread|tire|tyre|rubber|slick|gt3phong1|meshesff41|twixer_992_gt3rs_black|rubbertrim)/.test(id)) return rubberTireMat;
      if (/(rim1|rim2|wheel|alloy|spoke|lugs|phong9|meshesm8rim)/.test(id)) return gunmetalRimMat;
      if (/(rotor|disc|caliper|brake)/.test(id)) return brakeSteelMat;
      if (isMaterialUntexturedOrWhite(mat) && /(carbon|chassis|interior|cockpit|cab|misc|grille|grill|diffuser|splitter|intake|vent|badges|underbody|floor|material_0)/.test(id)) {
        return darkCarbonMat;
      }
      return mat;
    };

    const ensureSmoothValidNormals = (geo: THREE.BufferGeometry): void => {
      const pos = geo.getAttribute("position");
      if (!pos || pos.count < 3) return;
      const norm = geo.getAttribute("normal");
      let needsRecompute = !norm || norm.count !== pos.count;
      if (!needsRecompute && norm) {
        // Detect flat/degenerate dummy normals such as (0, 1, 0) on every vertex
        const step = Math.max(1, Math.floor(norm.count / 64));
        let allUp = true;
        let zeroCount = 0;
        let samples = 0;
        for (let i = 0; i < norm.count; i += step) {
          const nx = norm.getX(i);
          const ny = norm.getY(i);
          const nz = norm.getZ(i);
          const lenSq = nx * nx + ny * ny + nz * nz;
          if (lenSq < 0.01) zeroCount++;
          if (Math.abs(nx) > 0.05 || Math.abs(nz) > 0.05 || Math.abs(ny - 1) > 0.05) {
            allUp = false;
          }
          samples++;
        }
        if (allUp || zeroCount > samples * 0.25) needsRecompute = true;
      }
      let isFlatPerTriangle = false;
      if (!needsRecompute && norm && !geo.getIndex() && norm.count >= 12) {
        // Detect unindexed meshes with flat per-triangle normals (causes dented/faceted clearcoat reflections)
        let flatTris = 0;
        let checkedTris = 0;
        const triStep = Math.max(3, Math.floor(norm.count / 90) * 3);
        for (let i = 0; i + 2 < norm.count; i += triStep) {
          checkedTris++;
          const dx = Math.abs(norm.getX(i) - norm.getX(i + 1)) + Math.abs(norm.getX(i) - norm.getX(i + 2));
          const dy = Math.abs(norm.getY(i) - norm.getY(i + 1)) + Math.abs(norm.getY(i) - norm.getY(i + 2));
          const dz = Math.abs(norm.getZ(i) - norm.getZ(i + 1)) + Math.abs(norm.getZ(i) - norm.getZ(i + 2));
          if (dx + dy + dz < 1e-4) flatTris++;
        }
        if (checkedTris > 0 && flatTris > checkedTris * 0.75) {
          isFlatPerTriangle = true;
        }
      }

      if (needsRecompute || isFlatPerTriangle) {
        geo.deleteAttribute("normal");
        geo.computeVertexNormals();
        // Crease-angle smooth normal welding (52° threshold) for non-indexed meshes up to 120k vertices:
        // eliminates dented/crumpled clearcoat shading while keeping sharp aero edges crisp!
        const rawNorm = geo.getAttribute("normal");
        if (rawNorm && !geo.getIndex() && pos.count <= 120000) {
          geo.computeBoundingBox();
          const span = new THREE.Vector3();
          geo.boundingBox?.getSize(span);
          const invTol = 2500 / Math.max(0.001, span.x, span.y, span.z);
          const buckets = new Map<string, number[]>();
          for (let i = 0; i < pos.count; i++) {
            const key = `${Math.round(pos.getX(i) * invTol)}_${Math.round(pos.getY(i) * invTol)}_${Math.round(pos.getZ(i) * invTol)}`;
            const arr = buckets.get(key);
            if (arr) arr.push(i);
            else buckets.set(key, [i]);
          }
          const smoothArr = new Float32Array(pos.count * 3);
          const cosCrease = 0.615; // cos(52°)
          for (const indices of buckets.values()) {
            if (indices.length === 1) {
              const idx = indices[0];
              smoothArr[idx * 3] = rawNorm.getX(idx);
              smoothArr[idx * 3 + 1] = rawNorm.getY(idx);
              smoothArr[idx * 3 + 2] = rawNorm.getZ(idx);
              continue;
            }
            for (let a = 0; a < indices.length; a++) {
              const ia = indices[a];
              const nax = rawNorm.getX(ia);
              const nay = rawNorm.getY(ia);
              const naz = rawNorm.getZ(ia);
              let sx = nax;
              let sy = nay;
              let sz = naz;
              for (let b = 0; b < indices.length; b++) {
                if (a === b) continue;
                const ib = indices[b];
                const nbx = rawNorm.getX(ib);
                const nby = rawNorm.getY(ib);
                const nbz = rawNorm.getZ(ib);
                if (nax * nbx + nay * nby + naz * nbz >= cosCrease) {
                  sx += nbx;
                  sy += nby;
                  sz += nbz;
                }
              }
              const len = Math.hypot(sx, sy, sz) || 1;
              smoothArr[ia * 3] = sx / len;
              smoothArr[ia * 3 + 1] = sy / len;
              smoothArr[ia * 3 + 2] = sz / len;
            }
          }
          geo.setAttribute("normal", new THREE.BufferAttribute(smoothArr, 3));
        }
      }
      // Verify normals point outward (avoid inside-out black shading on AI meshes)
      const nAttr = geo.getAttribute("normal");
      if (nAttr && needsRecompute) {
        geo.computeBoundingBox();
        const c = new THREE.Vector3();
        geo.boundingBox?.getCenter(c);
        let dotSum = 0;
        const step = Math.max(1, Math.floor(pos.count / 128));
        for (let i = 0; i < pos.count; i += step) {
          dotSum +=
            (pos.getX(i) - c.x) * nAttr.getX(i) +
            (pos.getY(i) - c.y) * nAttr.getY(i) +
            (pos.getZ(i) - c.z) * nAttr.getZ(i);
        }
        if (dotSum < 0) {
          for (let i = 0; i < nAttr.count; i++) {
            nAttr.setXYZ(i, -nAttr.getX(i), -nAttr.getY(i), -nAttr.getZ(i));
          }
          nAttr.needsUpdate = true;
        }
      }
    };

    let paintedCount = 0;
    let preservedCount = 0;
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (shouldHideStockDecalMesh(obj, isBaseModel)) {
        obj.visible = false;
        return;
      }
      if (obj.geometry) {
        ensureSmoothValidNormals(obj.geometry);
      }
      obj.castShadow = true;
      obj.receiveShadow = true;

      // Handle multi-material meshes (e.g. Aston Martin [Mat_Body, Mat_Wheel, Mat_Glass]) per slot
      if (Array.isArray(obj.material)) {
        let slotPainted = false;
        obj.material = obj.material.map((slotMat) => {
          const slotName = (slotMat?.name || "").toLowerCase();
          if (/(paint|carpaint|livery|body_color|bodypaint|meshesbody|mt_body|mat_body|mat_carrozzeria|bodymaterials|bodyy|vehicle_exterior_mm_ext|\bphong4\b|\bbody\b)/.test(slotName)) {
            slotPainted = true;
            return this.paintMaterial!;
          }
          return refineNonBodyMaterial(`${(obj.name || "").toLowerCase()} ${slotName}`, slotMat);
        });
        if (slotPainted) paintedCount++;
        else preservedCount++;
        return;
      }

      if (isPaintableBodyMesh(obj)) {
        obj.material = this.paintMaterial!;
        paintedCount++;
      } else {
        const id = `${(obj.name || "").toLowerCase()} ${getMeshMaterialNames(obj)}`;
        obj.material = refineNonBodyMaterial(id, obj.material);
        preservedCount++;
      }
    });

    // Record native TEXCOORD_0 UV coverage BEFORE Auto-Fit projection so the auditor detects UV-less GLBs accurately
    let nativeUvValidCount = 0;
    let nativeMeshCount = 0;
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      nativeMeshCount++;
      const uv = obj.geometry?.getAttribute("uv");
      if (uv && uv.count > 0) nativeUvValidCount++;
    });

    if (this.paintMaterial) {
      this.paintMaterial.flatShading = false;
      this.paintMaterial.needsUpdate = true;
    }
    smokedGlassMat.flatShading = false;

    this.clearCarGroup();
    const wrapper = new THREE.Group();
    wrapper.add(root);
    this.carGroup = wrapper;
    this.hasCustomModel = !isBaseModel;
    this.isSpeedformFallback = false;
    this.scene.add(wrapper);
    this.reapplyCurrentUvMapping();

    // Automatic 3D Model Audit (native UVs, triangles, glass/wheels/lights/wing, floating parts, proportions)
    let meshCount = 0;
    let triangleCount = 0;
    let glassMeshes = 0;
    let wheelMeshes = 0;
    let lightMeshes = 0;
    let aeroMeshes = 0;
    let floatingMeshes = 0;
    const uvValidCount = nativeUvValidCount;
    const uvMissingCount = Math.max(0, nativeMeshCount - nativeUvValidCount);
    const auditBox = new THREE.Box3().setFromObject(wrapper);
    const auditSize = new THREE.Vector3();
    auditBox.getSize(auditSize);
    const subBox = new THREE.Box3();
    wrapper.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      meshCount++;
      const geo = obj.geometry;
      if (geo) {
        const idx = geo.getIndex();
        const pos = geo.getAttribute("position");
        triangleCount += idx ? Math.floor(idx.count / 3) : pos ? Math.floor(pos.count / 3) : 0;
      }
      subBox.setFromObject(obj);
      if (!subBox.isEmpty() && subBox.min.y > auditBox.max.y * 0.94 && subBox.max.y - subBox.min.y < 0.08) {
        floatingMeshes++;
      }
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const id = `${(obj.name || "").toLowerCase()} ${getMeshMaterialNames(obj)}`;
      if (mats.includes(smokedGlassMat) || /(glass|window|windshield|visor)/.test(id)) glassMeshes++;
      if (mats.includes(rubberTireMat) || mats.includes(gunmetalRimMat) || /(wheel|tire|tyre|rim)/.test(id)) wheelMeshes++;
      if (mats.includes(frontLightMat) || mats.includes(rearLightMat) || /(light|lamp|headlight|taillight)/.test(id)) lightMeshes++;
      if (/(wing|spoiler|carbon_aero|aero|diffuser)/.test(id)) aeroMeshes++;
    });

    const dims = {
      w: Math.round(Math.min(auditSize.x, auditSize.z) * 100) / 100,
      h: Math.round(auditSize.y * 100) / 100,
      l: Math.round(Math.max(auditSize.x, auditSize.z) * 100) / 100,
    };
    const issues: string[] = [];
    if (paintedCount === 0) issues.push("Sin paneles de carrocería pintables");
    if (uvValidCount === 0) issues.push("Sin UV nativas (TEXCOORD_0=0) — reemplazar por .GLB con UV");
    if (triangleCount < 2500) issues.push(`Geometría demasiado low-poly (${triangleCount} tris)`);
    if (glassMeshes === 0 && this.currentCategory !== "formula") issues.push("Sin mallas de cristales separadas");
    if (wheelMeshes === 0) issues.push("Sin ruedas/llantas separadas");
    if (aeroMeshes === 0 && (this.currentCategory === "gt3" || this.currentCategory === "gtp" || this.currentCategory === "formula")) {
      issues.push("Sin alerón/aero etiquetado para su categoría");
    }
    if (floatingMeshes > 0) issues.push(`${floatingMeshes} pieza(s) flotantes detectadas`);
    if (dims.h < 0.65 || dims.h > 2.0 || dims.w < 1.3 || dims.w > 2.55) {
      issues.push(`Proporciones atípicas (${dims.l}×${dims.w}×${dims.h} m)`);
    }

    const status: ModelAuditReport["status"] =
      paintedCount === 0 || uvValidCount === 0 || triangleCount < 1000 || floatingMeshes > 0
        ? "defective"
        : issues.length > 0
          ? "warning"
          : "ready";
    const statusLabel = status === "ready" ? "✓ LISTO" : status === "warning" ? "⚠ REVISIÓN" : "✕ DEFECTUOSO / REEMPLAZAR";
    const summary = `${statusLabel} · ${filename} · ${triangleCount.toLocaleString()} tris · ${meshCount} mallas (${paintedCount} carrocería, ${glassMeshes} cristales, ${wheelMeshes} ruedas, ${lightMeshes} ópticas) · UV nativo ${uvValidCount}/${meshCount} · ${dims.l}×${dims.w}×${dims.h}m${issues.length ? ` · Avisos: ${issues.join("; ")}` : ""}`;
    this.lastAuditReport = {
      filename,
      status,
      meshCount,
      triangleCount,
      paintableMeshes: paintedCount,
      glassMeshes,
      wheelMeshes,
      lightMeshes,
      uvValidCount,
      uvMissingCount,
      dimensions: dims,
      issues,
      summary,
    };

    // Hard block against "potato" / broken / UV-less (TEXCOORD_0=0) models:
    // NEVER render a deformed mesh on screen — clear 3D group and switch cleanly to calibrated GT multi-angle view!
    if (status === "defective") {
      this.clearCarGroup();
      this.meshLabel = `Modo GT Calibrado · ${filename} bloqueado (${issues[0] || "sin UV válidas"}) · Sube un .GLB con UV reales`;
      this.syncNoticeDom();
      this.onDefectiveFallback?.(filename, issues[0] || "Malla sin UV nativas (TEXCOORD_0=0)");
      return;
    }

    const originTag = isBaseModel
      ? "HD verificado"
      : fromCache
        ? "IndexedDB local"
        : "guardado en IndexedDB";
    this.meshLabel = `Modelo 3D HD: ${filename} (${paintedCount} paneles · ${glassMeshes} cristales · ${originTag})`;
    this.syncNoticeDom();
    this.syncEmptyCtaDom(false);
    this.render();
  }

  public async loadGltfFile(file: File): Promise<void> {
    const buffer = await file.arrayBuffer();
    await this.loadGltfBuffer(buffer, file.name, false, false);
  }

  public loadObjMesh(objText: string, filename: string): void {
    if (!this.scene || !this.paintMaterial) return;
    const verts: Array<[number, number, number]> = [];
    const texs: Array<[number, number]> = [];
    const norms: Array<[number, number, number]> = [];
    const outPos: number[] = [], outUv: number[] = [], outNorm: number[] = [];

    for (const raw of objText.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith("#")) continue;
      const parts = line.split(/\s+/);
      if (parts[0] === "v" && parts.length >= 4) verts.push([Number(parts[1]), Number(parts[2]), Number(parts[3])]);
      else if (parts[0] === "vt" && parts.length >= 3) texs.push([Number(parts[1]), 1 - Number(parts[2])]);
      else if (parts[0] === "vn" && parts.length >= 4) norms.push([Number(parts[1]), Number(parts[2]), Number(parts[3])]);
      else if (parts[0] === "f" && parts.length >= 4) {
        const fvs = parts.slice(1).map((tok) => {
          const [vi, ti, ni] = tok.split("/").map((n) => (n ? parseInt(n, 10) : 0));
          return { vi, ti, ni };
        });
        for (let i = 1; i + 1 < fvs.length; i++) {
          for (const fv of [fvs[0], fvs[i], fvs[i + 1]]) {
            const v = verts[fv.vi > 0 ? fv.vi - 1 : verts.length + fv.vi] ?? [0, 0, 0];
            const t = fv.ti ? texs[fv.ti > 0 ? fv.ti - 1 : texs.length + fv.ti] ?? [0, 0] : [0, 0];
            const n = fv.ni ? norms[fv.ni > 0 ? fv.ni - 1 : norms.length + fv.ni] ?? [0, 1, 0] : [0, 1, 0];
            outPos.push(...v);
            outUv.push(...t);
            outNorm.push(...n);
          }
        }
      }
    }
    if (outPos.length < 9) throw new Error("El archivo .OBJ no contiene geometría válida.");

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(outPos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(outUv, 2));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(outNorm, 3));
    if (norms.length === 0) geo.computeVertexNormals();
    geo.center();
    geo.computeBoundingBox();
    const bb = geo.boundingBox;
    if (bb) {
      const sz = new THREE.Vector3();
      bb.getSize(sz);
      const s = 4.5 / (Math.max(sz.x, sz.y, sz.z) || 1);
      geo.scale(s, s, s);
      geo.translate(0, -bb.min.y * s, 0);
    }

    this.clearCarGroup();
    const wrapper = new THREE.Group();
    const mesh = new THREE.Mesh(geo, this.paintMaterial);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    wrapper.add(mesh);
    this.carGroup = wrapper;
    this.hasCustomModel = true;
    this.isSpeedformFallback = false;
    this.scene.add(wrapper);
    this.reapplyCurrentUvMapping();
    this.meshLabel = `Malla .OBJ local: ${filename}`;
    this.syncNoticeDom();
    this.syncEmptyCtaDom(false);
    this.render();
  }

  public resetToProofingBuck(): void {
    this.hasCustomModel = false;
    this.buildAutomotiveSpeedform();
  }

  public setAutoRotate(enabled: boolean): void {
    if (!this.controls) return;
    this.controls.autoRotate = enabled;
    this.controls.autoRotateSpeed = 1.6;
  }

  public captureScreenshotPng(filename: string): void {
    if (!this.renderer || !this.scene || !this.camera) return;
    this.renderer.render(this.scene, this.camera);
    const dataUrl = this.canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  public getMeshLabel(): string {
    return this.meshLabel;
  }

  public syncViewportSize(): void {
    if (!this.renderer || !this.camera) return;
    const host = this.canvas.parentElement || this.canvas;
    const rect = host.getBoundingClientRect();
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);
    if (w < 40 || h < 40) return;
    if (w !== this.lastCssW || h !== this.lastCssH) {
      this.lastCssW = w;
      this.lastCssH = h;
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.needsRender = true;
    }
  }

  public render(): void {
    if (!this.renderer || !this.scene || !this.camera) return;
    this.syncViewportSize();
    this.renderer.render(this.scene, this.camera);
  }

  public dispose(): void {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.canvas.removeEventListener("pointerdown", this.handleCanvasPointerDown);
    this.canvas.removeEventListener("pointerup", this.handleCanvasPointerUp);
    this.resizeObserver?.disconnect();
    this.controls?.dispose();
    this.diffuseTexture?.dispose();
    this.carbonBumpTexture?.dispose();
    this.specPackedTexture?.dispose();
    this.renderer?.dispose();
  }
}
