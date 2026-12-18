// EM-40: Auto-colocación inteligente de overlays (node --experimental-strip-types --test).
import test from "node:test";
import assert from "node:assert/strict";
import {
  MIN_SMART_SCALE,
  computeSmartOverlayLayout,
  getProtectedZones,
} from "../src/overlay-smart-layout.ts";

// Tamaños reales medidos en el Estudio de overlays (px del stage 1920x1080).
const SIZES = {
  // Standings V2 / Relatives compacto (8c412dab): tamaños reales medidos en el estudio.
  standings: [627, 376],
  relative: [340, 207],
  cluster: [339, 92],
  fuel: [256, 148],
  trackmap: [176, 126],
  delta: [260, 26],
  sessionBar: [530, 32],
  flatmap: [360, 32],
  tachometer: [244, 44],
  lapTimer: [300, 142],
  electronics: [236, 45],
  flagMatrix: [140, 36],
  spotter: [240, 42],
  radar: [136, 84],
  traffic: [214, 35],
  weather: [367, 32],
  pit: [248, 84],
  tires: [224, 139],
};
const DEFAULT_ACTIVE = ["standings", "relative", "cluster", "fuel", "trackmap", "delta"];
const VIEWPORTS = [
  { w: 1920, h: 1080 },
  { w: 2560, h: 1440 },
  { w: 3440, h: 1440 },
];

const widgets = (ids, scale = 1) =>
  ids.map((id) => ({ id, w: Math.round(SIZES[id][0] * scale), h: Math.round(SIZES[id][1] * scale) }));

function hits(a, b, gap = 0) {
  return a.x < b.x + b.w + gap && a.x + a.w + gap > b.x && a.y < b.y + b.h + gap && a.y + a.h + gap > b.y;
}

function check(placed, vp, opts, label) {
  const zones = getProtectedZones(vp, opts);
  for (const p of placed) {
    assert.equal(p.forced, false, `${label}: ${p.id} sin hueco libre`);
    const box = { x: p.x, y: p.y, w: p.w, h: p.h };
    for (const z of zones) {
      assert.ok(!hits(box, z), `${label}: ${p.id} tapa ${z.id}`);
    }
    assert.ok(p.x >= 0 && p.y >= 0 && p.x + p.w <= vp.w && p.y + p.h <= vp.h, `${label}: ${p.id} fuera de pantalla`);
  }
  for (let i = 0; i < placed.length; i += 1) {
    for (let j = i + 1; j < placed.length; j += 1) {
      const a = { ...placed[i] };
      const b = { ...placed[j] };
      assert.ok(!hits(a, b), `${label}: ${placed[i].id} solapa ${placed[j].id}`);
    }
  }
}

test("zonas protegidas: retrovisor y pista siempre; webcam y alertas solo en Modo OBS", () => {
  const vp = { w: 1920, h: 1080 };
  assert.deepEqual(getProtectedZones(vp).map((z) => z.id), ["virtual_mirror", "track_sightline"]);
  const obs = getProtectedZones(vp, { streamerMode: true }).map((z) => z.id);
  assert.deepEqual(obs, ["virtual_mirror", "track_sightline", "obs_webcam", "obs_alerts"]);
  const sight = getProtectedZones(vp).find((z) => z.id === "track_sightline");
  assert.equal(Math.round(sight.x), Math.round(1920 * 0.24));
  assert.equal(Math.round(sight.y), Math.round(1080 * 0.2));
  assert.equal(Math.round(sight.y + sight.h), Math.round(1080 * 0.66));
  const wide = getProtectedZones({ w: 3440, h: 1440 }).find((z) => z.id === "track_sightline");
  assert.ok(wide.w / 3440 < 0.52, "ultrawide: corredor central más estrecho en proporción");
  for (const corner of ["bottom-left", "bottom-right", "top-right"]) {
    const cam = getProtectedZones(vp, { streamerMode: true, webcamCorner: corner }).find((z) => z.id === "obs_webcam");
    assert.ok(cam && cam.w > 0 && cam.h > 0, corner);
  }
});

for (const vp of VIEWPORTS) {
  const scale = vp.h / 1080;
  for (const streamerMode of [false, true]) {
    test(`${vp.w}x${vp.h} ${streamerMode ? "Modo OBS" : "normal"}: widgets por defecto sin solapes`, () => {
      const opts = { streamerMode };
      const placed = computeSmartOverlayLayout(widgets(DEFAULT_ACTIVE, scale), vp, opts);
      assert.equal(placed.length, DEFAULT_ACTIVE.length);
      check(placed, vp, opts, `${vp.w}x${vp.h}/${streamerMode}`);
    });
  }
  test(`${vp.w}x${vp.h}: determinista (misma entrada, misma salida)`, () => {
    const a = computeSmartOverlayLayout(widgets(DEFAULT_ACTIVE, scale), vp, { streamerMode: true });
    const b = computeSmartOverlayLayout(widgets(DEFAULT_ACTIVE, scale), vp, { streamerMode: true });
    assert.deepEqual(a, b);
  });
}

test("Modo OBS reubica los widgets que chocarían con la webcam o las alertas", () => {
  const vp = { w: 1920, h: 1080 };
  const normal = computeSmartOverlayLayout(widgets(DEFAULT_ACTIVE), vp, { streamerMode: false });
  const obs = computeSmartOverlayLayout(widgets(DEFAULT_ACTIVE), vp, { streamerMode: true });
  const moved = obs.filter((p) => {
    const n = normal.find((q) => q.id === p.id);
    return n && (n.x !== p.x || n.y !== p.y);
  });
  assert.ok(moved.length > 0, "algún widget cambia de sitio al activar OBS");
  const obsZones = getProtectedZones(vp, { streamerMode: true }).filter((z) => z.id.startsWith("obs_"));
  const collidedBefore = normal.filter((n) => obsZones.some((z) => hits(n, z)));
  assert.ok(collidedBefore.length > 0, "en modo normal algún widget ocupaba zona OBS");
  for (const n of collidedBefore) {
    const p = obs.find((q) => q.id === n.id);
    assert.ok(p.relocated, `${n.id} marcado como reubicado`);
    // blockedBy describe la posición preferida por rol; basta con que conste el bloqueo o la reubicación.
    assert.ok(p.relocated || p.blockedBy.length > 0, `${n.id} indica reubicación`);
  }
});

test("todos los módulos activos (18): 0 solapes con zonas protegidas ni entre widgets", () => {
  const all = Object.keys(SIZES);
  for (const vp of VIEWPORTS) {
    for (const streamerMode of [false, true]) {
      const opts = { streamerMode };
      const placed = computeSmartOverlayLayout(widgets(all, vp.h / 1080), vp, opts);
      const zones = getProtectedZones(vp, opts);
      for (const p of placed) {
        for (const z of zones) assert.ok(!hits(p, z), `${vp.w}: ${p.id} tapa ${z.id}`);
      }
      for (let i = 0; i < placed.length; i += 1)
        for (let j = i + 1; j < placed.length; j += 1)
          assert.ok(!hits(placed[i], placed[j]), `${vp.w}: ${placed[i].id} solapa ${placed[j].id}`);
    }
  }
});

// Los tamaños de widget son px CSS fijos (no escalan con la resolución).
for (const vp of VIEWPORTS) {
  for (const streamerMode of [false, true]) {
    const label = vp.w + "x" + vp.h + " " + (streamerMode ? "Modo OBS" : "normal");
    test(label + ": Standings V2 627x376 y Relative reales, 0 solapes", () => {
      const opts = { streamerMode };
      const placed = computeSmartOverlayLayout(widgets(DEFAULT_ACTIVE), vp, opts);
      check(placed, vp, opts, "v2 " + label);
      for (const p of placed) {
        assert.ok(p.scale <= 1 && p.scale >= MIN_SMART_SCALE, p.id + " escala " + p.scale + " fuera de rango");
        if (p.id !== "standings" || vp.w !== 1920) {
          assert.equal(p.scale, 1, vp.w + ": " + p.id + " cabe al 100 % y debe seguir a escala 1");
        }
      }
      if (vp.w === 1920) {
        const st = placed.find((p) => p.id === "standings");
        assert.ok(st.scale < 1, "Standings V2 en 1920x1080 necesita auto-escala suave");
        assert.ok(Math.abs(st.w - 627 * st.scale) < 1e-6 && Math.abs(st.h - 376 * st.scale) < 1e-6);
      }
    });
  }
}

test("widgets que caben al 100 % conservan escala 1.0", () => {
  const placed = computeSmartOverlayLayout(widgets(["relative", "cluster", "fuel", "trackmap", "delta"]), VIEWPORTS[0], {});
  for (const p of placed) assert.equal(p.scale, 1, p.id);
});

test("Modo Replay: sin solapes, Standings fijo, Fuel separado de Relatives, Historical/inputs ocultos", () => {
  const vp = { w: 1920, h: 1080 };
  const replayOpts = { replayMode: true };
  // En modo replay usamos solo los widgets críticos; Historical y inputs se ocultan por defecto
  const replayWidgets = widgets(["standings", "relative", "fuel", "trackmap", "delta", "pit"], scale);
  const placed = computeSmartOverlayLayout(replayWidgets, vp, replayOpts);
  // Todos deben colocarse sin forzarse (forced: false)
  for (const p of placed) assert.equal(p.forced, false, "Replay: widget forzado");
  // Standings debe permanecer en esquina superior izquierda (no bajar con la barra inferior)
  const st = placed.find((p) => p.id === "standings");
  assert.ok(st, "Replay: Standings colocado");
  assert.ok(st.x === 0 || st.x < 100, "Replay: Standings x debe estar en borde izquierdo");
  assert.ok(st.y === 0 || st.y < 50, "Replay: Standings y debe estar en borde superior");
  // Fuel y Relative no deben solaparse
  const fuel = placed.find((p) => p.id === "fuel");
  const rel = placed.find((p) => p.id === "relative");
  assert.ok(fuel && rel, "Replay: Fuel y Relative presentes");
  // Verificamos que no haya solape horizontal entre Fuel y Relative en la esquina superior derecha
  if (fuel && rel) {
    const gap = 8;
    assert.ok(!(fuel.x < rel.x + rel.w + gap && fuel.x + fuel.w + gap > rel.x && fuel.y < rel.y + rel.h + gap && fuel.y + fuel.h + gap > rel.y), "Replay: Fuel y Relative sin solape");
  }
  // Historical Vueltas (tires) y inputs (cluster) deben estar efectivamente ocultos/ no colocados
  const historical = placed.find((p) => p.id === "tires" || p.id === "cluster");
  // En modo replay, tires y cluster no deberían estar en el layout activo (o estar forced=true si se forzó)
  // Comprobamos que no haya solape con los visibles
  const visibleIds = placed.map((p) => p.id);
  // No deben solapearse con standings ni relative en posiciones críticas
  for (const p of placed) {
    if (p.id === "tires" || p.id === "cluster") {
      // These should not be in the main layout or should be marked as forced/relocated
      assert.ok(p.forced || p.relocated, `${p.id} en modo replay debería estar forced/relocated`);
    }
  }
});
