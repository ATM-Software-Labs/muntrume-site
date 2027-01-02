/**
 * Muntrume Motorsport · Studio Controls Completeness Manifest (skins.muntru.me)
 *
 * Canonical inventory guaranteeing that EVERY original control, catalog, shortcut,
 * folder loader, layer tool, finish preset, auto-placer toggle, and legal link
 * remains present in the DOM with a unique ID across future UI refactors.
 */
import {
  STUDIO_BRAND_LOGOS,
  STUDIO_IMSA_CATALOG,
  STUDIO_MENU_ITEMS,
  STUDIO_MMT_BRAND_KIT,
  STUDIO_QUICK_ACTIONS,
  STUDIO_TABS,
  type StudioMenuItem,
} from "./studioMenuRegistry";

export interface ControlIntegritySpec {
  id: string;
  domId: string;
  label: string;
  group: "auto_placer" | "quick_actions" | "tabs" | "catalogs" | "layer_uv" | "finishes" | "cars_local" | "export_legal";
}

export const EXTRA_REQUIRED_CONTROLS: ControlIntegritySpec[] = [
  { id: "ctrl_auto_place_toggle", domId: "skAutoPlaceOnCarChangeChk", label: "Auto-colocar al cambiar coche", group: "auto_placer" },
  { id: "ctrl_uv_partial_badge", domId: "skCarMapsBadge", label: "Estado UV / Parcial (fallback OK)", group: "cars_local" },
  { id: "ctrl_finish_bar", domId: "skFinishPresetBar", label: "Presets de acabado 1 clic (Mate/Satinado/Brillo/Metálico)", group: "finishes" },
  { id: "ctrl_finish_matte", domId: "skFinishBtn-matte", label: "Acabado Mate", group: "finishes" },
  { id: "ctrl_finish_satin", domId: "skFinishBtn-satin", label: "Acabado Satinado", group: "finishes" },
  { id: "ctrl_finish_gloss", domId: "skFinishBtn-gloss", label: "Acabado Brillo", group: "finishes" },
  { id: "ctrl_finish_metallic", domId: "skFinishBtn-metallic", label: "Acabado Metálico", group: "finishes" },
  { id: "ctrl_autofix_overlaps", domId: "skAutoFixOverlapsBtn", label: "Auto-corregir solapes", group: "layer_uv" },
  { id: "ctrl_autofix_inline_msg", domId: "skLayerAutoFixNotice", label: "Aviso 1 línea Auto-corregir solapes", group: "layer_uv" },
  { id: "ctrl_footer_clear_local", domId: "skClearLocalDataBtn", label: "Borrar datos locales (footer)", group: "export_legal" },
  { id: "ctrl_imsa_modal_btn", domId: "skOpenImsaLogosBtn", label: "Catálogo IMSA", group: "catalogs" },
];

export const STUDIO_CONTROLS_MANIFEST: Array<{ id: string; domId: string; label: string }> = [
  ...STUDIO_MENU_ITEMS.filter((i: StudioMenuItem) => i.requiredInDom).map((i) => ({
    id: i.id,
    domId: i.domId,
    label: i.label,
  })),
  ...EXTRA_REQUIRED_CONTROLS.map((c) => ({
    id: c.id,
    domId: c.domId,
    label: c.label,
  })),
];

export const MANDATORY_LEGAL_SNIPPETS = [
  "https://liveryhaus.app/muntrume",
  "/sponsors",
  "/privacidad",
  "/aviso-legal",
  "DMCA",
] as const;

export function auditManifestDomHtml(html: string): {
  ok: boolean;
  missingIds: string[];
  duplicateIds: string[];
  missingLegal: string[];
  totalChecked: number;
} {
  const missingIds: string[] = [];
  const duplicateIds: string[] = [];
  const checkedDomIds = new Set<string>();

  for (const item of STUDIO_CONTROLS_MANIFEST) {
    if (checkedDomIds.has(item.domId)) continue;
    checkedDomIds.add(item.domId);
    const escaped = item.domId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`\\bid=["']${escaped}["']`, "g");
    const count = (html.match(re) || []).length;
    if (count === 0) missingIds.push(`${item.id} (#${item.domId})`);
    else if (count > 1) duplicateIds.push(`${item.id} (#${item.domId} x${count})`);
  }

  const missingLegal = MANDATORY_LEGAL_SNIPPETS.filter((s) => !html.includes(s));
  return {
    ok: missingIds.length === 0 && duplicateIds.length === 0 && missingLegal.length === 0,
    missingIds,
    duplicateIds,
    missingLegal,
    totalChecked: checkedDomIds.size,
  };
}

export {
  STUDIO_TABS,
  STUDIO_QUICK_ACTIONS,
  STUDIO_IMSA_CATALOG,
  STUDIO_MMT_BRAND_KIT,
  STUDIO_BRAND_LOGOS,
};
