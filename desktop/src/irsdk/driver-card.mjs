/**
 * Pure driver stats & Kapps-style 1200x675 SVG card generator.
 * Zero dependencies. Freezes visible iRating in race; shadowIrDelta is internal-only.
 */

export const MMT_DRIVER_CARDS = Object.freeze({
  "#16": Object.freeze({ dorsal: "#16", name: "Alberto Trujillo", car: "Ford Mustang GT3", category: "GT3", baseIr: 3532, sr: "A 3.90" }),
  "#1": Object.freeze({ dorsal: "#1", name: "Mateo Berbis", car: "Porsche 911 GT3 R", category: "GT3", baseIr: 4120, sr: "A 4.15" }),
  "#22": Object.freeze({ dorsal: "#22", name: "Eduardo", car: "McLaren 720S GT3", category: "GT3", baseIr: 3180, sr: "A 3.65" }),
});

function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildDriverProfile(input = {}) {
  const preset = input.dorsal ? MMT_DRIVER_CARDS[String(input.dorsal)] : null;
  const baseIr = Number.isFinite(Number(input.baseIr)) ? Math.round(Number(input.baseIr)) : preset?.baseIr ?? 0;
  const validLaps = Math.max(0, Math.floor(Number(input.validLaps) || 0));
  const confidencePct = Math.min(100, Math.round(validLaps >= 5 ? 92 : validLaps >= 2 ? 64 : 28));
  const classPaceDeltaSec = Number.isFinite(Number(input.classPaceDeltaSec))
    ? Number(Number(input.classPaceDeltaSec).toFixed(3))
    : null;

  return {
    dorsal: String(input.dorsal || preset?.dorsal || "#--"),
    name: String(input.name || preset?.name || "Driver"),
    car: String(input.car || preset?.car || "GT3"),
    category: String(input.category || preset?.category || "GT3"),
    irRatingDisplay: baseIr, // frozen in race
    visibleDelta: 0,
    sr: String(input.sr || preset?.sr || "A 3.00"),
    classPaceDeltaSec,
    confidencePct,
    shadowIrDelta: Number.isFinite(Number(input.shadowIrDelta)) ? Math.round(Number(input.shadowIrDelta)) : 0,
  };
}

export function renderKappsCardSvg(input = {}) {
  const p = buildDriverProfile(input);
  const paceStr = p.classPaceDeltaSec === null
    ? "±0.000s"
    : `${p.classPaceDeltaSec >= 0 ? "+" : ""}${p.classPaceDeltaSec.toFixed(3)}s`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675" viewBox="0 0 1200 675" role="img" aria-label="${esc(p.name)} driver card">
  <rect width="1200" height="675" rx="28" fill="#0b0f17"/>
  <rect x="0" y="0" width="12" height="675" fill="#00e699"/>
  <text x="64" y="96" font-family="ui-monospace,Consolas,monospace" font-size="28" font-weight="800" fill="#00e699">${esc(p.dorsal)} · ${esc(p.category)}</text>
  <text x="64" y="182" font-family="system-ui,Segoe UI,sans-serif" font-size="68" font-weight="800" fill="#f8fafc">${esc(p.name)}</text>
  <text x="64" y="238" font-family="system-ui,Segoe UI,sans-serif" font-size="30" fill="#94a3b8">${esc(p.car)}</text>
  <rect x="64" y="310" width="320" height="170" rx="18" fill="#131926" stroke="#1e293b" stroke-width="2"/>
  <text x="92" y="358" font-family="ui-monospace,Consolas,monospace" font-size="22" fill="#94a3b8">iRATING (LOCKED)</text>
  <text x="92" y="438" font-family="ui-monospace,Consolas,monospace" font-size="64" font-weight="800" fill="#f8fafc">${p.irRatingDisplay}</text>
  <rect x="424" y="310" width="320" height="170" rx="18" fill="#131926" stroke="#1e293b" stroke-width="2"/>
  <text x="452" y="358" font-family="ui-monospace,Consolas,monospace" font-size="22" fill="#94a3b8">SAFETY RATING</text>
  <text x="452" y="438" font-family="ui-monospace,Consolas,monospace" font-size="64" font-weight="800" fill="#38bdf8">${esc(p.sr)}</text>
  <rect x="784" y="310" width="352" height="170" rx="18" fill="#131926" stroke="#1e293b" stroke-width="2"/>
  <text x="812" y="358" font-family="ui-monospace,Consolas,monospace" font-size="22" fill="#94a3b8">CLASS PACE · CONF.</text>
  <text x="812" y="430" font-family="ui-monospace,Consolas,monospace" font-size="48" font-weight="800" fill="#fbbf24">${esc(paceStr)}</text>
  <text x="812" y="464" font-family="ui-monospace,Consolas,monospace" font-size="22" fill="#94a3b8">Confianza: ${p.confidencePct}%</text>
  <text x="64" y="612" font-family="ui-monospace,Consolas,monospace" font-size="24" fill="#64748b">muntru.me · MMT Sync v0.9.0 · Open Overlay HUD</text>
</svg>`;
}
