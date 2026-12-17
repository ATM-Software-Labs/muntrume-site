/**
 * Pure, zero-DOM helpers for Guided AI Livery Direction & Safe Logo Placement (0 D1 reads, 100% local/free).
 */

export const GUIDED_STYLES = Object.freeze({
  endurance: "Endurance oscuro carbono stealth con líneas limpias de resistencia",
  gtSprint: "GT Sprint agresivo de competición con contraste alto y cortes rápidos",
  factory: "Prototipo oficial de fábrica minimalista y elegante",
  heritage: "Clásico heritage motorsport con franjas limpias y pinstripes",
  aeroCarbon: "Carbono técnico expuesto con acentos aerodinámicos en pasos de rueda",
});

export const GUIDED_PALETTES = Object.freeze({
  muntrume: { label: "Muntrume Verde", base: "#0b1118", accent: "#00e699", secondary: "#f8fafc", desc: "negro obsidiana, verde esmeralda #00E699 y blanco limpio" },
  gtSprint: { label: "GT Sprint Rojo", base: "#0d1117", accent: "#e1251b", secondary: "#f8fafc", desc: "antracita oscuro, rojo GT Sprint #E1251B y blanco" },
  imsaBlue: { label: "IMSA Azul", base: "#0a1220", accent: "#0057b8", secondary: "#38bdf8", desc: "azul noche, azul IMSA #0057B8 y celeste técnico" },
  carbonWhite: { label: "Carbono & Blanco", base: "#111827", accent: "#f8fafc", secondary: "#94a3b8", desc: "carbono mate oscuro, blanco perla y plata" },
  goldObsidian: { label: "Oro & Obsidiana", base: "#090d12", accent: "#f59e0b", secondary: "#fef3c7", desc: "negro profundo con detalles dorado satinado" },
});

export const GUIDED_ZONES = Object.freeze({
  diagonals: "franjas diagonales rápidas de capó a pasos de rueda",
  centerSplit: "franja central limpia en capó/techo y laterales despejados para dorsales",
  aeroCuts: "cortes aerodinámicos marcando aletas, faldones y alerón trasero",
  minimal: "zonas amplias y limpias sin sobrecarga visual",
});

/**
 * Builds a concise, structured prompt for local free vector AI or optional free AI layer.
 */
export function buildGuidedLiveryPrompt({
  style = "endurance",
  palette = "muntrume",
  zones = "centerSplit",
  textOnlyNoLogo = false,
  customNote = "",
} = {}) {
  const sDesc = GUIDED_STYLES[style] || GUIDED_STYLES.endurance;
  const pObj = GUIDED_PALETTES[palette] || GUIDED_PALETTES.muntrume;
  const zDesc = GUIDED_ZONES[zones] || GUIDED_ZONES.centerSplit;
  const branding = textOnlyNoLogo
    ? "solo letras limpias del equipo (MUNTRUME MOTORSPORT / muntru.me), sin icono ni logo gráfico"
    : "espacio limpio reservado para logos del equipo y dorsal sin solapes";
  const extra = String(customNote || "").replace(/\bhymo\b/gi, "").trim();
  const parts = [
    `${sDesc}`,
    `paleta ${pObj.desc}`,
    `concepto de zonas: ${zDesc}`,
    branding,
  ];
  if (extra) parts.push(extra);
  return parts.join(", ") + ".";
}

/**
 * Normalizes logo/text rotation to [-180, 180] and guarantees text layers NEVER get horizontally mirrored
 * (preventing backwards/inverted lettering on left/right sides of the car).
 */
export function normalizeSafeLogoTransform({
  x = 0.5,
  y = 0.5,
  rotation = 0,
  flipX = false,
  isTextOrWordmark = true,
} = {}) {
  let rot = Number(rotation) || 0;
  rot = ((rot + 180) % 360 + 360) % 360 - 180;
  if (rot === -180) rot = 180;
  const clampedX = Math.max(0.02, Math.min(0.98, Number(x) || 0.5));
  const clampedY = Math.max(0.02, Math.min(0.98, Number(y) || 0.5));
  return {
    x: Number(clampedX.toFixed(4)),
    y: Number(clampedY.toFixed(4)),
    rotation: Math.round(rot),
    // Text/wordmarks MUST never mirror horizontally so lettering stays readable on both sides
    flipX: isTextOrWordmark ? false : Boolean(flipX),
  };
}

/**
 * Mirrors a decal's X position across the car centerline (L <-> R) while keeping text upright and readable.
 */
export function mirrorLogoPositionSafely({
  x = 0.25,
  y = 0.5,
  rotation = 0,
  isTextOrWordmark = true,
} = {}) {
  const mirroredX = 1 - (Number(x) || 0.5);
  const mirroredRot = isTextOrWordmark ? -Number(rotation || 0) : Number(rotation || 0);
  return normalizeSafeLogoTransform({
    x: mirroredX,
    y,
    rotation: mirroredRot,
    flipX: !isTextOrWordmark,
    isTextOrWordmark,
  });
}
