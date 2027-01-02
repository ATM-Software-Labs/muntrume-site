/**
 * Muntrume Motorsport · Full Parity Controls Inventory (skins.muntru.me)
 *
 * Every interactive control in the minimalist 3-tab + sub-chips panel carries a unique
 * `data-control-id` and `id` registered here so anti-regression tests fail immediately
 * if ANY original or new control is dropped or duplicated.
 */

export type ParityTabId = "logos" | "layers" | "cars_export";

export interface ParityControlItem {
  controlId: string;
  domId: string;
  tab: ParityTabId | "topbar";
  section: string;
  label: string;
  keywords: string[];
  /** True for controls rendered dynamically only when a layer is selected */
  dynamicInActiveLayer?: boolean;
}

export const PARITY_TABS: Array<{ id: ParityTabId; domId: string; panelId: string; controlId: string; label: string }> = [
  { id: "logos", domId: "skTabBtn-logos", panelId: "skCompactTab-logos", controlId: "tab.logos", label: "Logos y Liveryhaus" },
  { id: "layers", domId: "skTabBtn-layers", panelId: "skCompactTab-layers", controlId: "tab.layers", label: "Capas y UV" },
  { id: "cars_export", domId: "skTabBtn-cars_export", panelId: "skCompactTab-cars_export", controlId: "tab.cars_export", label: "Coches y Export" },
];

export const CONTROLS_INVENTORY: ParityControlItem[] = [
  // ─── Fixed Top Bar (Always Visible) ───
  { controlId: "topbar.search", domId: "skGlobalMenuSearch", tab: "topbar", section: "Barra fija", label: "Búsqueda global (logos, sponsors, coches, capas, acciones)", keywords: ["buscar", "search", "esc"] },
  { controlId: "topbar.clear_badges", domId: "skCompactClearBadgesBtn", tab: "topbar", section: "Barra fija", label: "Vaciar insignias", keywords: ["vaciar", "insignias", "limpiar"] },
  { controlId: "topbar.relocate_free", domId: "skAutoPlaceSelectedBtn", tab: "topbar", section: "Barra fija", label: "Reubicar libre", keywords: ["reubicar", "libre", "autoplace"] },
  { controlId: "topbar.autofix_uv", domId: "skQuickAutoFixUvBtn", tab: "topbar", section: "Barra fija", label: "Auto-fix UV", keywords: ["auto-fix", "autofix", "uv"] },
  { controlId: "topbar.undo", domId: "skQuickUndoBtn", tab: "topbar", section: "Barra fija", label: "Undo", keywords: ["undo", "deshacer"] },
  { controlId: "topbar.redo", domId: "skQuickRedoBtn", tab: "topbar", section: "Barra fija", label: "Redo", keywords: ["redo", "rehacer"] },
  { controlId: "topbar.uv_status_badge", domId: "skTopUvStatusBadge", tab: "topbar", section: "Barra fija", label: "Estado UV (X/6 mapas + OK/Aviso)", keywords: ["mapas", "uv", "ok", "aviso"] },
  { controlId: "topbar.paint_bar", domId: "skTopPaintBar", tab: "topbar", section: "Barra fija", label: "Pintura base rápida (Primary / Secondary / Accent)", keywords: ["pintura", "color", "primary", "secondary", "accent"] },

  // ─── 3 Fixed Tabs ───
  ...PARITY_TABS.map((t) => ({
    controlId: t.controlId,
    domId: t.domId,
    tab: t.id,
    section: "Pestañas",
    label: t.label,
    keywords: [t.label.toLowerCase()],
  })),

  // ─── Tab 1: Logos y Liveryhaus (Sub-chips + Fijados + IMSA + MMT + Marcas + Liveryhaus ZIP) ───
  { controlId: "logos.jump_pinned", domId: "skJump-pinned", tab: "logos", section: "Sub-chips", label: "Fijados", keywords: ["fijados", "slots", "auto"] },
  { controlId: "logos.jump_imsa", domId: "skJump-imsa", tab: "logos", section: "Sub-chips", label: "IMSA & Series", keywords: ["imsa", "series", "gtd", "gtp", "wec"] },
  { controlId: "logos.jump_mmt", domId: "skJump-mmt", tab: "logos", section: "Sub-chips", label: "MMT · eToro · ATM", keywords: ["mmt", "etoro", "atm", "brand kit"] },
  { controlId: "logos.jump_brands", domId: "skJump-brands", tab: "logos", section: "Sub-chips", label: "Marcas", keywords: ["marcas", "fabricantes", "porsche", "ferrari"] },
  { controlId: "logos.jump_liveryhaus", domId: "skJump-liveryhaus", tab: "logos", section: "Sub-chips", label: "Liveryhaus ZIP", keywords: ["liveryhaus", "zip", "102"] },

  { controlId: "logos.auto_place_toggle", domId: "skAutoPlaceOnCarChangeChk", tab: "logos", section: "Fijados", label: "Auto-colocar al cambiar coche", keywords: ["auto-colocar", "defecto"] },
  { controlId: "logos.safe_guides_toggle", domId: "skShowSafeGuidesChk", tab: "logos", section: "Fijados", label: "Guías >=15%", keywords: ["guias", "15%", "safe-zone"] },
  { controlId: "logos.multi_layer_toggle", domId: "skAllowMultiSlotChk", tab: "logos", section: "Fijados", label: "Multi-capa", keywords: ["multi-capa", "apilar"] },
  { controlId: "logos.slots_grid", domId: "skCompactSlotsGrid", tab: "logos", section: "Fijados", label: "Slots fijos UV", keywords: ["slots", "capo", "puertas", "aleron"] },
  { controlId: "logos.density_clean", domId: "skAutoLayoutCleanBtn", tab: "logos", section: "Maquetación", label: "Clean / Factory", keywords: ["clean", "factory"] },
  { controlId: "logos.density_endurance", domId: "skAutoLayoutEnduranceBtn", tab: "logos", section: "Maquetación", label: "Team Endurance", keywords: ["endurance", "team"] },
  { controlId: "logos.density_full", domId: "skAutoLayoutFullBtn", tab: "logos", section: "Maquetación", label: "Full Grid", keywords: ["full grid"] },
  { controlId: "logos.shuffle_positions", domId: "skShuffleSponsorsBtn", tab: "logos", section: "Maquetación", label: "Re-barajar posiciones", keywords: ["re-barajar", "shuffle"] },
  { controlId: "logos.restore_anchors", domId: "skRestoreAnchorsBtn", tab: "logos", section: "Maquetación", label: "Restaurar anclaje de plantilla", keywords: ["restaurar", "anclaje"] },

  { controlId: "logos.src_liveryhaus", domId: "skSrcBtn-liveryhaus", tab: "logos", section: "Fuentes", label: "Liveryhaus ZIP (102 archivos)", keywords: ["liveryhaus", "zip", "102"] },
  { controlId: "logos.src_mmt", domId: "skSrcBtn-mmt", tab: "logos", section: "Fuentes", label: "MMT · eToro · ATM", keywords: ["mmt", "etoro", "atm"] },
  { controlId: "logos.src_imsa", domId: "skSrcBtn-imsa", tab: "logos", section: "Fuentes", label: "IMSA & Series", keywords: ["imsa", "gt3", "gt4", "gtp", "gtwc", "wec"] },
  { controlId: "logos.src_brand", domId: "skSrcBtn-brand", tab: "logos", section: "Fuentes", label: "Marcas (coche activo primero)", keywords: ["marcas", "bmw", "ferrari", "porsche"] },
  { controlId: "logos.quick_mmt", domId: "skQuickAddMmtLogoBtn", tab: "logos", section: "Atajos MMT", label: "+ MMT", keywords: ["mmt", "logo"] },
  { controlId: "logos.quick_web", domId: "skQuickAddWebBtn", tab: "logos", section: "Atajos MMT", label: "+ muntru.me", keywords: ["muntru.me", "web"] },
  { controlId: "logos.quick_letters", domId: "skDecalTeamTextOnlyBtn", tab: "logos", section: "Atajos MMT", label: "+ Letras", keywords: ["letras", "wordmark"] },
  { controlId: "logos.open_imsa_modal", domId: "skOpenImsaLogosBtn", tab: "logos", section: "Atajos MMT", label: "Catálogo IMSA", keywords: ["imsa", "catalogo"] },
  { controlId: "logos.contrast_filter", domId: "skSponsorZipContrast", tab: "logos", section: "Filtros", label: "Filtro de contraste", keywords: ["contraste", "oscuro", "claro"] },
  { controlId: "logos.family_filter", domId: "skSponsorZipFamily", tab: "logos", section: "Filtros", label: "Filtro de familia", keywords: ["familia", "grupo"] },
  { controlId: "logos.all_formats_toggle", domId: "skShowAllFormatsChk", tab: "logos", section: "Filtros", label: "Ver todos los formatos", keywords: ["formatos", "png", "svg"] },
  { controlId: "logos.ai_pack_3", domId: "skGeneratePack3Btn", tab: "logos", section: "Chatbot Pack", label: "Generar Pack 3 variantes", keywords: ["pack", "3 variantes", "chatbot"] },

  // ─── Tab 2: Capas y UV ───
  { controlId: "layers.jump_paint", domId: "skJump-paint", tab: "layers", section: "Sub-chips", label: "Pintura", keywords: ["pintura", "paint_base", "color", "hex"] },
  { controlId: "layers.jump_add", domId: "skJump-add", tab: "layers", section: "Sub-chips", label: "Añadir", keywords: ["texto", "subir", "catalogo"] },
  { controlId: "layers.jump_active", domId: "skJump-active", tab: "layers", section: "Sub-chips", label: "Capa activa", keywords: ["z-index", "blend", "escala", "ratio"] },
  { controlId: "layers.jump_finish", domId: "skJump-finish", tab: "layers", section: "Sub-chips", label: "Acabado", keywords: ["mate", "satinado", "brillo", "metalico"] },
  { controlId: "layers.jump_visibility", domId: "skJump-visibility", tab: "layers", section: "Sub-chips", label: "Visibilidad", keywords: ["base", "sponsors", "dorsales"] },
  { controlId: "layers.jump_stickers", domId: "skJump-stickers", tab: "layers", section: "Sub-chips", label: "Stickers", keywords: ["graficos", "stickers", "vectoriales"] },

  { controlId: "layers.paint_base", domId: "skSecPaintBase", tab: "layers", section: "Pintura Base", label: "Capa paint_base (Primary, Secondary, Accent, HEX, Swatches)", keywords: ["paint_base", "primary", "secondary", "accent", "hex"] },
  { controlId: "paint.primary_picker", domId: "skColorPrimary", tab: "layers", section: "Pintura Base", label: "Selector Primary", keywords: ["primary", "color"] },
  { controlId: "paint.primary_hex", domId: "skPaintPrimaryHex", tab: "layers", section: "Pintura Base", label: "HEX Primary", keywords: ["hex", "primary"] },
  { controlId: "paint.secondary_picker", domId: "skColorSecondary", tab: "layers", section: "Pintura Base", label: "Selector Secondary", keywords: ["secondary", "color"] },
  { controlId: "paint.secondary_hex", domId: "skPaintSecondaryHex", tab: "layers", section: "Pintura Base", label: "HEX Secondary", keywords: ["hex", "secondary"] },
  { controlId: "paint.accent_picker", domId: "skColorAccent", tab: "layers", section: "Pintura Base", label: "Selector Accent", keywords: ["accent", "color"] },
  { controlId: "paint.accent_hex", domId: "skPaintAccentHex", tab: "layers", section: "Pintura Base", label: "HEX Accent", keywords: ["hex", "accent"] },
  { controlId: "paint.imported_base_mode", domId: "skImportedBaseModeSelect", tab: "layers", section: "Pintura Base", label: "Modo base con skin importada (Pintura+Decals / Solo imagen / Fantasma 30%)", keywords: ["imported_base", "fantasma", "multiply"] },

  { controlId: "layers.custom_zone", domId: "skCustomZoneSelect", tab: "layers", section: "Añadir", label: "Zona visible destino", keywords: ["zona", "capo", "laterales"] },
  { controlId: "layers.text_input", domId: "skCustomTextInput", tab: "layers", section: "Añadir", label: "Campo texto personalizado", keywords: ["texto", "piloto"] },
  { controlId: "layers.add_text_btn", domId: "skAddTextDecal", tab: "layers", section: "Añadir", label: "+ Texto", keywords: ["+ texto", "decal"] },
  { controlId: "layers.upload_png_svg", domId: "skUploadLogoInput", tab: "layers", section: "Añadir", label: "+ Subir PNG/SVG", keywords: ["subir", "png", "svg"] },
  { controlId: "layers.open_sponsors_catalog", domId: "skOpenSponsorsModalBtn", tab: "layers", section: "Añadir", label: "+ Catálogo Sponsors", keywords: ["catalogo", "sponsors", "128"] },
  { controlId: "layers.rot_0", domId: "skSafeRot0Btn", tab: "layers", section: "Rotación", label: "0°", keywords: ["0", "rotar"] },
  { controlId: "layers.rot_m90", domId: "skSafeRotM90Btn", tab: "layers", section: "Rotación", label: "-90°", keywords: ["-90", "rotar"] },
  { controlId: "layers.rot_p90", domId: "skSafeRotP90Btn", tab: "layers", section: "Rotación", label: "+90°", keywords: ["+90", "rotar"] },
  { controlId: "layers.rot_180", domId: "skSafeRot180Btn", tab: "layers", section: "Rotación", label: "180°", keywords: ["180", "rotar"] },
  { controlId: "layers.safe_mirror", domId: "skSafeMirrorLogoBtn", tab: "layers", section: "Rotación", label: "↔ Espejo seguro", keywords: ["espejo", "seguro", "mirror"] },
  { controlId: "layers.active_host", domId: "skCompactActiveLayerHost", tab: "layers", section: "Capa activa", label: "Inspector de capa (Z-index, blendMode, Visible, Quitar, Escala, Pos X/Y, Espejar X, Bloquear ratio, semáforo)", keywords: ["z-index", "blendMode", "escala", "ratio", "semaforo"] },
  { controlId: "layers.finish_bar", domId: "skFinishPresetBar", tab: "layers", section: "Acabado", label: "Presets de acabado (Mate/Satinado/Brillo/Metálico)", keywords: ["mate", "satinado", "brillo", "metalico"] },
  { controlId: "layers.autofix_overlaps", domId: "skAutoFixOverlapsBtn", tab: "layers", section: "Acabado", label: "Auto-corregir solapes", keywords: ["auto-corregir", "solapes"] },
  { controlId: "layers.parametric_layouts", domId: "skParametricLayoutsDetails", tab: "layers", section: "Acabado", label: "Bases / Layouts paramétricos", keywords: ["split_aero", "endurance_band", "heritage_stripes", "stealth_accent"] },
  { controlId: "layers.group_visibility", domId: "skLayerGroupVisBar", tab: "layers", section: "Visibilidad", label: "Visibilidad de capas (Base/Sponsors/Dorsales)", keywords: ["visibilidad", "base", "sponsors", "dorsales"] },
  { controlId: "layers.vector_stickers", domId: "skVectorStickersDetails", tab: "layers", section: "Stickers", label: "Gráficos y Stickers Vectoriales", keywords: ["graficos", "stickers", "vectoriales"] },

  // Dynamic controls inside active layer panel (verified when layer selected)
  { controlId: "layers.active.visible", domId: "skLayerVisibleChk", tab: "layers", section: "Capa activa", label: "Visible", keywords: ["visible"], dynamicInActiveLayer: true },
  { controlId: "layers.active.remove", domId: "skLayerRemoveBtn", tab: "layers", section: "Capa activa", label: "Quitar", keywords: ["quitar", "borrar"], dynamicInActiveLayer: true },
  { controlId: "layers.active.scale", domId: "skLayerScaleRange", tab: "layers", section: "Capa activa", label: "Escala", keywords: ["escala"], dynamicInActiveLayer: true },
  { controlId: "layers.active.pos_x", domId: "skLayerPosXRange", tab: "layers", section: "Capa activa", label: "Pos X", keywords: ["pos x"], dynamicInActiveLayer: true },
  { controlId: "layers.active.pos_y", domId: "skLayerPosYRange", tab: "layers", section: "Capa activa", label: "Pos Y", keywords: ["pos y"], dynamicInActiveLayer: true },
  { controlId: "layers.active.blend", domId: "skLayerBlendSelect", tab: "layers", section: "Capa activa", label: "blendMode", keywords: ["blendMode"], dynamicInActiveLayer: true },
  { controlId: "layers.active.flip_x", domId: "skLayerFlipXChk", tab: "layers", section: "Capa activa", label: "Voltear texto (flipText)", keywords: ["flipText", "espejar x"], dynamicInActiveLayer: true },
  { controlId: "layers.active.mirror_sym", domId: "skLayerMirrorSymChk", tab: "layers", section: "Capa activa", label: "Simetría coche L/R (mirrorX)", keywords: ["simetria", "mirrorX", "l/r"], dynamicInActiveLayer: true },
  { controlId: "layers.active.tint", domId: "skLayerTintColor", tab: "layers", section: "Capa activa", label: "Color/Tint (SVG/monogramas)", keywords: ["tint", "color", "svg"], dynamicInActiveLayer: true },
  { controlId: "layers.active.bring_front", domId: "skLayerBringFrontBtn", tab: "layers", section: "Capa activa", label: "Traer al frente", keywords: ["frente", "zIndex"], dynamicInActiveLayer: true },
  { controlId: "layers.active.send_back", domId: "skLayerSendBackBtn", tab: "layers", section: "Capa activa", label: "Enviar atrás", keywords: ["atras", "zIndex"], dynamicInActiveLayer: true },
  { controlId: "layers.active.lock_ratio", domId: "skLayerLockRatioChk", tab: "layers", section: "Capa activa", label: "Bloquear ratio", keywords: ["bloquear ratio", "aspect"], dynamicInActiveLayer: true },
  { controlId: "layers.active.traffic", domId: "skCollisionTrafficLight", tab: "layers", section: "Capa activa", label: "Semáforo de colisión", keywords: ["semaforo", "colision"], dynamicInActiveLayer: true },

  // ─── Tab 3: Coches y Export ───
  { controlId: "cars_export.jump_cars", domId: "skJump-cars", tab: "cars_export", section: "Sub-chips", label: "Coches", keywords: ["coches", "roster", "porsche", "ferrari"] },
  { controlId: "cars_export.jump_local", domId: "skJump-local", tab: "cars_export", section: "Sub-chips", label: "Plantillas", keywords: ["carpeta", "zip", "plantillas"] },
  { controlId: "cars_export.jump_official", domId: "skJump-official", tab: "cars_export", section: "Sub-chips", label: "Oficial 1:1", keywords: ["elementos oficiales", "1:1"] },
  { controlId: "cars_export.jump_recent", domId: "skJump-recent", tab: "cars_export", section: "Sub-chips", label: "Últimas", keywords: ["ultimas", "skins", "indexeddb"] },
  { controlId: "cars_export.jump_export", domId: "skJump-export", tab: "cars_export", section: "Sub-chips", label: "Exportar", keywords: ["2048", "4096", "tga", "png"] },

  { controlId: "cars.disc_sports", domId: "skDiscBtn-sports_car", tab: "cars_export", section: "Coches", label: "Sports Car", keywords: ["sports car", "gt3", "cup", "porsche_911_cup_992_2", "ferrari_296_gt3"] },
  { controlId: "cars.disc_formula", domId: "skDiscBtn-formula", tab: "cars_export", section: "Coches", label: "Formula", keywords: ["formula"] },
  { controlId: "cars.disc_oval", domId: "skDiscBtn-oval", tab: "cars_export", section: "Coches", label: "Oval", keywords: ["oval"] },
  { controlId: "cars.disc_dirt", domId: "skDiscBtn-dirt", tab: "cars_export", section: "Coches", label: "Dirt", keywords: ["dirt"] },
  { controlId: "cars.select", domId: "skCompactCarSelect", tab: "cars_export", section: "Coches", label: "Selector de coche activo", keywords: ["coche", "porsche_911_cup_992_2", "ferrari_296_gt3"] },
  { controlId: "cars.load_folder", domId: "skLoadLocalKitsFolderBtn", tab: "cars_export", section: "Plantillas", label: "Cargar Carpeta (iRacing-Skins-Plantillas)", keywords: ["cargar carpeta", "iracing-skins-plantillas"] },
  { controlId: "cars.fallback_folder", domId: "skLoadFallbackKitsFolderBtn", tab: "cars_export", section: "Plantillas", label: "Completar desde otra carpeta", keywords: ["completar", "otra carpeta"] },
  { controlId: "cars.import_zip", domId: "skSponsorZipInput", tab: "cars_export", section: "Plantillas", label: "Importar ZIP", keywords: ["importar zip", "sponsor"] },
  { controlId: "cars.official_1to1", domId: "skOfficialKitSection", tab: "cars_export", section: "Oficial 1:1", label: "Elementos Oficiales (1:1)", keywords: ["elementos oficiales", "1:1"] },
  { controlId: "cars.kit_add_all", domId: "skKitAddAll", tab: "cars_export", section: "Oficial 1:1", label: "+ Añadir Paquete Oficial Completo (1:1)", keywords: ["paquete oficial"] },
  { controlId: "cars.recent_skins", domId: "skRecentSkinsList", tab: "cars_export", section: "Últimas", label: "Mis últimas skins (IndexedDB)", keywords: ["ultimas skins", "indexeddb"] },
  { controlId: "cars.clear_local", domId: "skExportClearLocalDataBtn", tab: "cars_export", section: "Últimas", label: "Borrar datos locales", keywords: ["borrar datos locales"] },

  { controlId: "export.resolution", domId: "skSponsorExportRes", tab: "cars_export", section: "Exportar", label: "2048×2048 / 4096×4096", keywords: ["2048", "4096"] },
  { controlId: "export.png", domId: "skSponsorExportPngBtn", tab: "cars_export", section: "Exportar", label: "Aplanar PNG", keywords: ["aplanar png", "png"] },
  { controlId: "export.tga", domId: "skSponsorExportTgaBtn", tab: "cars_export", section: "Exportar", label: "Aplanar TGA", keywords: ["aplanar tga", "tga"] },
  { controlId: "export.spec_chk", domId: "skIncludeSpecMapChk", tab: "cars_export", section: "Exportar", label: "Incluir car_spec", keywords: ["car_spec", "spec"] },
  { controlId: "export.tp_zip", domId: "skExportTradingPaintsZipBtn", tab: "cars_export", section: "Exportar", label: "ZIP Trading Paints", keywords: ["zip", "trading paints"] },
  { controlId: "export.checklist", domId: "skExportUvChecklist", tab: "cars_export", section: "Exportar", label: "Checklist validación UV", keywords: ["checklist", "validacion"] },
  { controlId: "export.legal_partners", domId: "skExportLegalPartnersBox", tab: "cars_export", section: "Legal", label: "Pie legal y liveryhaus.app/muntrume", keywords: ["liveryhaus", "sponsors", "rgpd", "dmca"] },
];

export function validateControlsInventory(): {
  ok: boolean;
  duplicateControlIds: string[];
  duplicateDomIds: string[];
} {
  const seenCtrl = new Set<string>();
  const seenDom = new Set<string>();
  const duplicateControlIds: string[] = [];
  const duplicateDomIds: string[] = [];

  for (const item of CONTROLS_INVENTORY) {
    if (seenCtrl.has(item.controlId)) duplicateControlIds.push(item.controlId);
    seenCtrl.add(item.controlId);
    if (seenDom.has(item.domId)) duplicateDomIds.push(item.domId);
    seenDom.add(item.domId);
  }
  return {
    ok: duplicateControlIds.length === 0 && duplicateDomIds.length === 0,
    duplicateControlIds,
    duplicateDomIds,
  };
}

export function auditDomParity(html: string): {
  ok: boolean;
  missingControlIds: string[];
  duplicateControlIds: string[];
  missingDomIds: string[];
  duplicateDomIds: string[];
  staticChecked: number;
} {
  const missingControlIds: string[] = [];
  const duplicateControlIds: string[] = [];
  const missingDomIds: string[] = [];
  const duplicateDomIds: string[] = [];
  let staticChecked = 0;

  for (const item of CONTROLS_INVENTORY) {
    if (item.dynamicInActiveLayer) continue;
    staticChecked++;
    const escCtrl = item.controlId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const ctrlRe = new RegExp(`data-control-id=["']${escCtrl}["']`, "g");
    const ctrlCount = (html.match(ctrlRe) || []).length;
    if (ctrlCount === 0) missingControlIds.push(item.controlId);
    else if (ctrlCount > 1) duplicateControlIds.push(`${item.controlId} (x${ctrlCount})`);

    const escDom = item.domId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const domRe = new RegExp(`\\bid=["']${escDom}["']`, "g");
    const domCount = (html.match(domRe) || []).length;
    if (domCount === 0) missingDomIds.push(item.domId);
    else if (domCount > 1) duplicateDomIds.push(`${item.domId} (x${domCount})`);
  }

  return {
    ok:
      missingControlIds.length === 0 &&
      duplicateControlIds.length === 0 &&
      missingDomIds.length === 0 &&
      duplicateDomIds.length === 0,
    missingControlIds,
    duplicateControlIds,
    missingDomIds,
    duplicateDomIds,
    staticChecked,
  };
}
