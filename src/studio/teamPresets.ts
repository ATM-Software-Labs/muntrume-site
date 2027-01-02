/**
 * Muntrume Motorsport · Local Team Presets Manager (IndexedDB / localStorage)
 * Pre-configured for official team entries:
 *   - #16 Ford Mustang GT3
 *   - #1  Porsche 911 GT3 R (992)
 *   - #22 McLaren 720S GT3 EVO
 * Stores base palette, safe MUNTRUME & Liveryhaus positions, dynamic-number metadata (never burning
 * duplicate numbers into textures), and supports 1-click cloning to any car via `migrateLayersToCar`.
 */
import type { StudioLayer } from "./layersStore";
import { migrateLayersToCar } from "./liveryAiCompiler";
import type { CarUvZonesManifest } from "../lib/uvSafePlacer";
import type { SpecFinishType } from "./specMap";

export type OfficialTeamPresetId = "mmt_16" | "mmt_1" | "mmt_22";

export interface TeamLiveryPreset {
  id: string;
  carNumber: string;
  label: string;
  carId: string;
  finish: SpecFinishType;
  palette: {
    primary: string;
    secondary: string;
    accent: string;
    numberSafeBg: string;
  };
  dynamicNumbersOnly: true;
  layers: StudioLayer[];
  updatedAt: string;
}

const STORAGE_TEAM_PRESETS_KEY = "mmt_skins_team_presets_v1";

function buildOfficialTeamLayers(presetId: OfficialTeamPresetId, primary: string, accent: string): StudioLayer[] {
  return [
    {
      id: `${presetId}-base`,
      name: `Base MMT (${primary})`,
      kind: "base",
      slot: null,
      blendMode: "source-over",
      opacity: 1,
      transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0, mirrorX: false },
      visible: true,
      locked: false,
      fillColor: primary,
      sourceTag: "mmt",
    },
    {
      id: `${presetId}-stripe`,
      name: "Franja Endurance MMT",
      kind: "stripe",
      slot: null,
      blendMode: "source-over",
      opacity: 0.92,
      transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: -12, mirrorX: false },
      visible: true,
      locked: false,
      stripeConfig: {
        type: "endurance-split",
        angle: -12,
        thickness: 0.075,
        position: 0.52,
        color: accent,
        secondaryColor: "#f8fafc",
      },
      sourceTag: "mmt",
    },
    {
      id: `${presetId}-mmt-sides`,
      name: "MUNTRUME Wordmark Blanco",
      kind: "sponsor",
      slot: "sides_lr",
      blendMode: "source-over",
      opacity: 1,
      transform: { x: 0, y: 0.049, scaleX: 0.88, scaleY: 0.88, rotation: 0, mirrorX: false },
      visible: true,
      locked: false,
      src: "/assets/brand/muntrume-racing-wordmark-light.svg",
      assetWidth: 1200,
      assetHeight: 220,
      assetFile: "muntrume-racing-wordmark-light.svg",
      sourceTag: "mmt",
    },
    {
      id: `${presetId}-mmt-hood`,
      name: "Escudo MMT Color",
      kind: "sponsor",
      slot: "hood",
      blendMode: "source-over",
      opacity: 1,
      transform: { x: 0, y: 0.036, scaleX: 0.82, scaleY: 0.82, rotation: 0, mirrorX: false },
      visible: true,
      locked: false,
      src: "/assets/brand/muntrume-escudo-color.png",
      assetWidth: 1024,
      assetHeight: 1024,
      assetFile: "muntrume-escudo-color.png",
      sourceTag: "mmt",
    },
    {
      id: `${presetId}-lh-wing`,
      name: "liveryhaus cuts and lines white and coral",
      kind: "sponsor",
      slot: "rear_wing",
      blendMode: "source-over",
      opacity: 1,
      transform: { x: 0, y: 0, scaleX: 0.88, scaleY: 0.88, rotation: 0, mirrorX: false },
      visible: true,
      locked: false,
      src: "/assets/sponsors/liveryhaus/1-wordmark/liveryhaus-cuts-and-lines-white-and-coral.svg",
      assetWidth: 7111,
      assetHeight: 935,
      assetFile: "1-wordmark/liveryhaus-cuts-and-lines-white-and-coral.svg",
      sourceTag: "liveryhaus",
    },
  ];
}

export const DEFAULT_MMT_TEAM_PRESETS: TeamLiveryPreset[] = [
  {
    id: "mmt_16",
    carNumber: "16",
    label: "#16 Mustang GT3 · MMT Oficial",
    carId: "ford_mustang_gt3",
    finish: "matte",
    palette: { primary: "#090f15", secondary: "#122620", accent: "#10b981", numberSafeBg: "#090d12" },
    dynamicNumbersOnly: true,
    layers: buildOfficialTeamLayers("mmt_16", "#090f15", "#10b981"),
    updatedAt: "2027-01-02",
  },
  {
    id: "mmt_1",
    carNumber: "1",
    label: "#1 Porsche 911 GT3 R · Endurance",
    carId: "porsche_911_gt3_r",
    finish: "satin",
    palette: { primary: "#0b1714", secondary: "#152f27", accent: "#00e699", numberSafeBg: "#090d12" },
    dynamicNumbersOnly: true,
    layers: buildOfficialTeamLayers("mmt_1", "#0b1714", "#00e699"),
    updatedAt: "2027-01-02",
  },
  {
    id: "mmt_22",
    carNumber: "22",
    label: "#22 McLaren 720S GT3 · Carbono",
    carId: "mclaren_720s_gt3_evo",
    finish: "metallic",
    palette: { primary: "#0b0e14", secondary: "#16202a", accent: "#10b981", numberSafeBg: "#090d12" },
    dynamicNumbersOnly: true,
    layers: buildOfficialTeamLayers("mmt_22", "#0b0e14", "#10b981"),
    updatedAt: "2027-01-02",
  },
];

export function loadTeamPresets(): TeamLiveryPreset[] {
  try {
    const raw = localStorage.getItem(STORAGE_TEAM_PRESETS_KEY);
    if (!raw) return DEFAULT_MMT_TEAM_PRESETS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_MMT_TEAM_PRESETS;
    const byId = new Map<string, TeamLiveryPreset>(DEFAULT_MMT_TEAM_PRESETS.map((p) => [p.id, p]));
    for (const item of parsed) {
      if (item && typeof item.id === "string" && Array.isArray(item.layers)) {
        byId.set(item.id, item as TeamLiveryPreset);
      }
    }
    return Array.from(byId.values());
  } catch {
    return DEFAULT_MMT_TEAM_PRESETS;
  }
}

export function saveTeamPreset(preset: TeamLiveryPreset): TeamLiveryPreset[] {
  const list = loadTeamPresets().filter((p) => p.id !== preset.id);
  const next = [{ ...preset, dynamicNumbersOnly: true as const, updatedAt: new Date().toISOString().slice(0, 10) }, ...list];
  try {
    localStorage.setItem(STORAGE_TEAM_PRESETS_KEY, JSON.stringify(next));
  } catch {
    /* ignore quota */
  }
  return next;
}

export function cloneTeamPresetToCar(
  preset: TeamLiveryPreset,
  targetCarId: string,
  targetZones: CarUvZonesManifest,
): { preset: TeamLiveryPreset; summary: string } {
  const mig = migrateLayersToCar(preset.layers, preset.carId, targetCarId, targetZones, 0.15);
  const cloned: TeamLiveryPreset = {
    ...preset,
    id: `${preset.id}_${targetCarId}_${Date.now().toString(36)}`,
    label: `#${preset.carNumber} ${targetZones.displayName}`,
    carId: targetCarId,
    dynamicNumbersOnly: true,
    layers: mig.layers,
    updatedAt: new Date().toISOString().slice(0, 10),
  };
  return { preset: cloned, summary: mig.summary };
}
