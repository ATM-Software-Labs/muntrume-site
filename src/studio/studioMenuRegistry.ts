/**
 * Muntrume Motorsport · Skins Studio Menu & Feature Registry (skins.muntru.me)
 *
 * Single source of truth with strict unique IDs & DOM IDs so NO previous or new
 * feature, button, logo, catalog, or action can ever be duplicated or silently dropped.
 */
import { makeCleanImsaBadgeSvg, makeImsaClassBadgeSvg, makeOfficialIracingNoseBadgeSvg } from "../lib/skins/series-kits";

export type StudioTabId = "logos" | "layers" | "cars_export";

export interface StudioTabDef {
  id: StudioTabId;
  domId: string;
  panelDomId: string;
  label: string;
  shortLabel: string;
  keywords: string[];
}

export interface StudioQuickActionDef {
  id: string;
  domId: string;
  label: string;
  shortLabel: string;
  title: string;
  keywords: string[];
}

export interface StudioMenuItem {
  id: string;
  domId: string;
  tab: StudioTabId | "global";
  section: string;
  label: string;
  keywords: string[];
  requiredInDom: boolean;
  dynamicInLayerPane?: boolean;
}

export interface StudioCatalogAssetDef {
  id: string;
  name: string;
  group: string;
  file: string;
  url: string;
  format: "svg" | "png";
  width: number;
  height: number;
  proportion: "square-icon" | "wordmark" | "wide-banner";
  contrast: "dark-bg" | "light-bg" | "neutral";
  recommendedSlot: "hood" | "sides_lr" | "rear_wing" | "bumpers" | "windshield";
  source: "mmt" | "imsa" | "brand";
  keywords: string[];
}

export interface GlobalSearchResult {
  id: string;
  kind: "action" | "tab" | "control" | "asset" | "car" | "layer";
  label: string;
  subtitle: string;
  tab: StudioTabId | "global";
  domId?: string;
  assetId?: string;
  assetSource?: "liveryhaus" | "mmt" | "imsa" | "brand";
  carId?: string;
  layerId?: string;
}

function makeVectorBadgeSvg(title: string, sub: string, accent: string, bg = "#090d14", fg = "#f8fafc"): string {
  const safeTitle = title.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const safeSub = sub.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 380 112" width="760" height="224">` +
    `<rect x="4" y="4" width="372" height="104" rx="12" fill="${bg}" stroke="${accent}" stroke-width="4.5"/>` +
    `<rect x="12" y="14" width="8" height="84" rx="3" fill="${accent}"/>` +
    `<text x="200" y="${safeSub ? 58 : 70}" text-anchor="middle" font-family="Arial Black,Impact,sans-serif" font-style="italic" font-size="${safeTitle.length > 14 ? 26 : 36}" font-weight="900" letter-spacing="2" fill="${fg}">${safeTitle}</text>` +
    (safeSub
      ? `<text x="200" y="86" text-anchor="middle" font-family="Arial,sans-serif" font-size="14" font-weight="700" letter-spacing="3.5" fill="${accent}">${safeSub}</text>`
      : "") +
    `</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// 1. Exact 3 Fixed Tabs (Minimalist Full Parity with Sub-Chips)
export const STUDIO_TABS: StudioTabDef[] = [
  {
    id: "logos",
    domId: "skTabBtn-logos",
    panelDomId: "skCompactTab-logos",
    label: "Logos y Liveryhaus",
    shortLabel: "Logos",
    keywords: ["logos", "liveryhaus", "fijados", "slots", "sponsors", "imsa", "mmt", "etoro", "atm", "marcas", "brand kit"],
  },
  {
    id: "layers",
    domId: "skTabBtn-layers",
    panelDomId: "skCompactTab-layers",
    label: "Capas y UV",
    shortLabel: "Capas/UV",
    keywords: ["capas", "uv", "z-index", "blend", "opacidad", "ratio", "texto", "subir", "stickers", "rotacion", "espejo", "semaforo", "acabado"],
  },
  {
    id: "cars_export",
    domId: "skTabBtn-cars_export",
    panelDomId: "skCompactTab-cars_export",
    label: "Coches y Export",
    shortLabel: "Coches/Export",
    keywords: ["coches", "roster", "porsche", "ferrari", "formula", "oval", "dirt", "plantillas", "carpeta", "zip", "indexeddb", "oficiales", "exportar", "tga", "png", "2048", "4096", "car_spec", "trading paints", "legal", "dmca", "rgpd"],
  },
];

// 2. Always-Visible Quick Actions Bar
export const STUDIO_QUICK_ACTIONS: StudioQuickActionDef[] = [
  {
    id: "qa_clear_badges",
    domId: "skCompactClearBadgesBtn",
    label: "Vaciar insignias",
    shortLabel: "Vaciar insignias",
    title: "Vacía todas las insignias y sponsors en 1 clic",
    keywords: ["vaciar", "insignias", "limpiar", "borrar", "sponsors", "clear"],
  },
  {
    id: "qa_relocate_free",
    domId: "skAutoPlaceSelectedBtn",
    label: "✦ Reubicar libre",
    shortLabel: "✦ Reubicar libre",
    title: "Reubica el logo o capa seleccionada en zona visible libre sin tapar dorsales",
    keywords: ["reubicar", "libre", "autoplace", "mover", "dorsal", "zona"],
  },
  {
    id: "qa_autofix_uv",
    domId: "skQuickAutoFixUvBtn",
    label: "Auto-fix UV",
    shortLabel: "Auto-fix UV",
    title: "Corrige automáticamente safe-zone >= 15 %, dorsales y wordmarks espejados",
    keywords: ["autofix", "auto-fix", "uv", "corregir", "safe-zone", "colision"],
  },
  {
    id: "qa_undo",
    domId: "skQuickUndoBtn",
    label: "Undo",
    shortLabel: "Undo",
    title: "Deshacer último cambio (Ctrl+Z)",
    keywords: ["undo", "deshacer", "ctrl+z", "atras"],
  },
  {
    id: "qa_redo",
    domId: "skQuickRedoBtn",
    label: "Redo",
    shortLabel: "Redo",
    title: "Rehacer cambio (Ctrl+Y)",
    keywords: ["redo", "rehacer", "ctrl+y", "adelante"],
  },
];

// 3. Complete IMSA & Series Catalog (16 required badges — 100% local zero-404 SVG)
export const STUDIO_IMSA_CATALOG: StudioCatalogAssetDef[] = [
  { id: "ser-imsa-light", name: "IMSA (Claro)", group: "IMSA", file: "imsa-claro.svg", url: makeCleanImsaBadgeSvg("light"), format: "svg", width: 680, height: 208, proportion: "wordmark", contrast: "light-bg", recommendedSlot: "bumpers", source: "imsa", keywords: ["imsa", "claro", "sportscar"] },
  { id: "ser-imsa-emerald", name: "IMSA (Oscuro / Esmeralda)", group: "IMSA", file: "imsa-oscuro-esmeralda.svg", url: makeCleanImsaBadgeSvg("emerald"), format: "svg", width: 680, height: 208, proportion: "wordmark", contrast: "dark-bg", recommendedSlot: "bumpers", source: "imsa", keywords: ["imsa", "oscuro", "esmeralda", "endurance"] },
  { id: "ser-imsa-gtd-pro", name: "IMSA GTD PRO", group: "IMSA", file: "imsa-gtd-pro.svg", url: makeImsaClassBadgeSvg("gtd-pro"), format: "svg", width: 680, height: 208, proportion: "wordmark", contrast: "dark-bg", recommendedSlot: "sides_lr", source: "imsa", keywords: ["imsa", "gtd pro", "gt3"] },
  { id: "ser-imsa-gtd", name: "IMSA GTD", group: "IMSA", file: "imsa-gtd.svg", url: makeImsaClassBadgeSvg("gtd"), format: "svg", width: 680, height: 208, proportion: "wordmark", contrast: "dark-bg", recommendedSlot: "sides_lr", source: "imsa", keywords: ["imsa", "gtd", "gt3"] },
  { id: "ser-imsa-gtp", name: "IMSA GTP", group: "IMSA", file: "imsa-gtp.svg", url: makeImsaClassBadgeSvg("gtp"), format: "svg", width: 680, height: 208, proportion: "wordmark", contrast: "dark-bg", recommendedSlot: "sides_lr", source: "imsa", keywords: ["imsa", "gtp", "hypercar"] },
  { id: "ser-iracing-nose", name: "iRacing Oficial (Morro)", group: "iRacing", file: "iracing-oficial-morro.svg", url: makeOfficialIracingNoseBadgeSvg(), format: "svg", width: 560, height: 144, proportion: "wordmark", contrast: "dark-bg", recommendedSlot: "bumpers", source: "imsa", keywords: ["iracing", "oficial", "morro", "nose"] },
  { id: "ser-iracing", name: "iRacing", group: "iRacing", file: "iracing-wordmark.svg", url: makeVectorBadgeSvg("iRACING", "OFFICIAL SIM", "#2563eb", "#090d14", "#ffffff"), format: "svg", width: 760, height: 224, proportion: "wordmark", contrast: "dark-bg", recommendedSlot: "windshield", source: "imsa", keywords: ["iracing", "sim"] },
  { id: "ser-trading-paints", name: "Trading Paints", group: "iRacing", file: "trading-paints.svg", url: makeVectorBadgeSvg("TRADING PAINTS", "CUSTOM LIVERY", "#00e699", "#090d14", "#ffffff"), format: "svg", width: 760, height: 224, proportion: "wordmark", contrast: "dark-bg", recommendedSlot: "rear_wing", source: "imsa", keywords: ["trading paints", "tp"] },
  { id: "ser-gt3", name: "GT3", group: "Series y Clases", file: "gt3-class.svg", url: makeVectorBadgeSvg("GT3", "CLASS", "#10b981", "#090d14", "#ffffff"), format: "svg", width: 760, height: 224, proportion: "wordmark", contrast: "dark-bg", recommendedSlot: "sides_lr", source: "imsa", keywords: ["gt3", "clase"] },
  { id: "ser-gtwc", name: "GTWC (GT World Challenge)", group: "Series y Clases", file: "gtwc-series.svg", url: makeVectorBadgeSvg("GTWC", "GT WORLD CHALLENGE", "#ef4444", "#090d14", "#ffffff"), format: "svg", width: 760, height: 224, proportion: "wordmark", contrast: "dark-bg", recommendedSlot: "windshield", source: "imsa", keywords: ["gtwc", "sro", "gt world challenge"] },
  { id: "ser-wec", name: "FIA WEC", group: "Series y Clases", file: "fia-wec.svg", url: makeVectorBadgeSvg("FIA WEC", "ENDURANCE", "#0ea5e9", "#090d14", "#ffffff"), format: "svg", width: 760, height: 224, proportion: "wordmark", contrast: "dark-bg", recommendedSlot: "sides_lr", source: "imsa", keywords: ["fia", "wec", "le mans", "endurance"] },
  { id: "ser-gt4", name: "GT4", group: "Series y Clases", file: "gt4-class.svg", url: makeVectorBadgeSvg("GT4", "CLASS", "#38bdf8", "#090d14", "#ffffff"), format: "svg", width: 760, height: 224, proportion: "wordmark", contrast: "dark-bg", recommendedSlot: "sides_lr", source: "imsa", keywords: ["gt4", "clase"] },
  { id: "ser-lmp2", name: "LMP2", group: "Series y Clases", file: "lmp2-class.svg", url: makeVectorBadgeSvg("LMP2", "PROTOTYPE", "#3b82f6", "#090d14", "#ffffff"), format: "svg", width: 760, height: 224, proportion: "wordmark", contrast: "dark-bg", recommendedSlot: "sides_lr", source: "imsa", keywords: ["lmp2", "prototipo"] },
  { id: "ser-tcr", name: "TCR", group: "Series y Clases", file: "tcr-class.svg", url: makeVectorBadgeSvg("TCR", "TOURING CAR", "#f97316", "#090d14", "#ffffff"), format: "svg", width: 760, height: 224, proportion: "wordmark", contrast: "dark-bg", recommendedSlot: "sides_lr", source: "imsa", keywords: ["tcr", "turismo"] },
  { id: "ser-nascar", name: "NASCAR", group: "Series y Clases", file: "nascar-series.svg", url: makeVectorBadgeSvg("NASCAR", "OVAL SERIES", "#eab308", "#090d14", "#ffffff"), format: "svg", width: 760, height: 224, proportion: "wordmark", contrast: "dark-bg", recommendedSlot: "bumpers", source: "imsa", keywords: ["nascar", "oval", "stock"] },
  { id: "ser-formula", name: "Formula", group: "Series y Clases", file: "formula-series.svg", url: makeVectorBadgeSvg("FORMULA", "OPEN WHEEL", "#e11d48", "#090d14", "#ffffff"), format: "svg", width: 760, height: 224, proportion: "wordmark", contrast: "dark-bg", recommendedSlot: "hood", source: "imsa", keywords: ["formula", "open wheel", "f3", "f4"] },
];

const ATM_SOFTWARE_LABS_SVG = makeVectorBadgeSvg("ATM", "SOFTWARE LABS", "#38bdf8", "#0b1120", "#ffffff");
const ETORO_PARTNER_SVG = makeVectorBadgeSvg("eToro", "RACING PARTNER", "#22c55e", "#07140d", "#ffffff");
const TELEMETRY_BADGE_SVG = makeVectorBadgeSvg("MMT SYNC", "60 HZ TELEMETRY", "#00e699", "#090d14", "#ffffff");

// 4. Complete Brand Kit MMT (All required MMT + ATM Software Labs + eToro + Telemetry Badge)
export const STUDIO_MMT_BRAND_KIT: StudioCatalogAssetDef[] = [
  { id: "mmt-escudo-oficial", name: "Escudo MMT Oficial", group: "Escudo MMT", file: "muntrume-escudo-vector.svg", url: "/assets/brand/muntrume-escudo-vector.svg", format: "svg", width: 1024, height: 1024, proportion: "square-icon", contrast: "neutral", recommendedSlot: "hood", source: "mmt", keywords: ["escudo", "mmt", "oficial", "heraldico"] },
  { id: "mmt-escudo-color", name: "Escudo MMT Color", group: "Escudo MMT", file: "muntrume-escudo-color.png", url: "/assets/brand/muntrume-escudo-color.png", format: "png", width: 1024, height: 1024, proportion: "square-icon", contrast: "neutral", recommendedSlot: "hood", source: "mmt", keywords: ["escudo", "mmt", "color"] },
  { id: "mmt-escudo-white", name: "Escudo MMT Blanco", group: "Escudo MMT", file: "muntrume-escudo-mono-white.svg", url: "/assets/brand/muntrume-escudo-mono-white.svg", format: "svg", width: 1024, height: 1024, proportion: "square-icon", contrast: "dark-bg", recommendedSlot: "hood", source: "mmt", keywords: ["escudo", "blanco"] },
  { id: "mmt-escudo-black", name: "Escudo MMT Negro", group: "Escudo MMT", file: "muntrume-escudo-mono-black.svg", url: "/assets/brand/muntrume-escudo-mono-black.svg", format: "svg", width: 1024, height: 1024, proportion: "square-icon", contrast: "light-bg", recommendedSlot: "hood", source: "mmt", keywords: ["escudo", "negro"] },
  { id: "mmt-wordmark-light", name: "Muntrume Blanco", group: "Wordmark", file: "muntrume-racing-wordmark-light.svg", url: "/assets/brand/muntrume-racing-wordmark-light.svg", format: "svg", width: 1200, height: 220, proportion: "wide-banner", contrast: "dark-bg", recommendedSlot: "rear_wing", source: "mmt", keywords: ["muntrume", "blanco", "wordmark", "letras"] },
  { id: "mmt-wordmark-dark", name: "Muntrume Oscuro", group: "Wordmark", file: "muntrume-racing-wordmark-dark.svg", url: "/assets/brand/muntrume-racing-wordmark-dark.svg", format: "svg", width: 1200, height: 220, proportion: "wide-banner", contrast: "light-bg", recommendedSlot: "rear_wing", source: "mmt", keywords: ["muntrume", "oscuro", "wordmark", "letras"] },
  { id: "mmt-full-light", name: "MUNTRUME MOTORSPORT Claro", group: "Wordmark", file: "muntrume-racing-full-emerald-light.svg", url: "/assets/brand/muntrume-racing-full-emerald-light.svg", format: "svg", width: 1200, height: 320, proportion: "wide-banner", contrast: "dark-bg", recommendedSlot: "sides_lr", source: "mmt", keywords: ["muntrume", "motorsport", "claro", "full"] },
  { id: "mmt-full-dark", name: "MUNTRUME MOTORSPORT Oscuro", group: "Wordmark", file: "muntrume-racing-full-emerald-dark.svg", url: "/assets/brand/muntrume-racing-full-emerald-dark.svg", format: "svg", width: 1200, height: 320, proportion: "wide-banner", contrast: "light-bg", recommendedSlot: "sides_lr", source: "mmt", keywords: ["muntrume", "motorsport", "oscuro", "full"] },
  { id: "mmt-mono-white", name: "Monograma Blanco", group: "Monograma", file: "muntrume-mono-white.svg", url: "/assets/brand/muntrume-mono-white.svg", format: "svg", width: 800, height: 420, proportion: "wordmark", contrast: "dark-bg", recommendedSlot: "hood", source: "mmt", keywords: ["monograma", "blanco", "mmt"] },
  { id: "mmt-monogram-mtm", name: "Monograma MTM", group: "Monograma", file: "muntrume-monogram-mtm.svg", url: "/assets/brand/muntrume-monogram-mtm.svg", format: "svg", width: 800, height: 420, proportion: "wordmark", contrast: "dark-bg", recommendedSlot: "hood", source: "mmt", keywords: ["monograma", "mtm"] },
  { id: "mmt-telemetry-badge", name: "Badge Telemetría MMT", group: "Ecosistema MMT", file: "muntrume-telemetry-badge.svg", url: TELEMETRY_BADGE_SVG, format: "svg", width: 760, height: 224, proportion: "wordmark", contrast: "dark-bg", recommendedSlot: "bumpers", source: "mmt", keywords: ["badge", "telemetria", "mmt sync", "60hz"] },
  { id: "mmt-atm-software-labs", name: "ATM Software Labs", group: "Ecosistema MMT", file: "atm-software-labs.svg", url: ATM_SOFTWARE_LABS_SVG, format: "svg", width: 760, height: 224, proportion: "wordmark", contrast: "dark-bg", recommendedSlot: "sides_lr", source: "mmt", keywords: ["atm", "software", "labs"] },
  { id: "mmt-etoro", name: "eToro", group: "Ecosistema MMT", file: "etoro-partner.svg", url: ETORO_PARTNER_SVG, format: "svg", width: 760, height: 224, proportion: "wordmark", contrast: "dark-bg", recommendedSlot: "sides_lr", source: "mmt", keywords: ["etoro", "partner"] },
  { id: "mmt-domain-light", name: "muntru.me Blanco", group: "Dominio y Visor", file: "muntrume-domain-light.svg", url: "/assets/brand/muntrume-domain-light.svg", format: "svg", width: 1200, height: 200, proportion: "wide-banner", contrast: "dark-bg", recommendedSlot: "bumpers", source: "mmt", keywords: ["muntru.me", "web", "dominio", "blanco"] },
  { id: "mmt-domain-dark", name: "muntru.me Oscuro", group: "Dominio y Visor", file: "muntrume-domain-dark.svg", url: "/assets/brand/muntrume-domain-dark.svg", format: "svg", width: 1200, height: 200, proportion: "wide-banner", contrast: "light-bg", recommendedSlot: "bumpers", source: "mmt", keywords: ["muntru.me", "web", "dominio", "oscuro"] },
  { id: "mmt-visor-light", name: "Parabrisas MUNTRUME Claro", group: "Dominio y Visor", file: "muntrume-visor-strip-light.svg", url: "/assets/brand/muntrume-visor-strip-light.svg", format: "svg", width: 1600, height: 220, proportion: "wide-banner", contrast: "dark-bg", recommendedSlot: "windshield", source: "mmt", keywords: ["parabrisas", "visor", "claro"] },
];

// 5. Complete Brand Logos (22 required manufacturers, active car prioritized first)
export const STUDIO_BRAND_LOGOS: Array<{
  id: string;
  name: string;
  file: string;
  url: string;
  keywords: string[];
  contrast: "dark-bg" | "light-bg" | "neutral";
}> = [
  { id: "brand-bmw", name: "BMW M", file: "logo-bmw.svg", url: "/assets/skins/brands/logo-bmw.svg", keywords: ["bmw", "m4", "m8", "m hybrid", "g82", "m2"], contrast: "neutral" },
  { id: "brand-ford", name: "Ford Mustang GT3", file: "logo-ford.svg", url: "/assets/skins/brands/logo-ford.svg", keywords: ["ford", "mustang"], contrast: "neutral" },
  { id: "brand-ferrari", name: "Ferrari", file: "logo-ferrari.svg", url: "/assets/skins/brands/logo-ferrari.svg", keywords: ["ferrari", "296", "488", "499p"], contrast: "neutral" },
  { id: "brand-porsche", name: "Porsche", file: "logo-porsche.svg", url: "/assets/skins/brands/logo-porsche.svg", keywords: ["porsche", "911", "992", "gt3 r", "cayman", "963", "cup"], contrast: "neutral" },
  { id: "brand-mercedes", name: "Mercedes-AMG", file: "logo-mercedes.svg", url: "/assets/skins/brands/logo-mercedes.svg", keywords: ["mercedes", "amg"], contrast: "dark-bg" },
  { id: "brand-audi", name: "Audi Sport", file: "logo-audi.svg", url: "/assets/skins/brands/logo-audi.svg", keywords: ["audi", "r8", "rs3"], contrast: "dark-bg" },
  { id: "brand-lamborghini", name: "Lamborghini", file: "logo-lambo.svg", url: "/assets/skins/brands/logo-lambo.svg", keywords: ["lamborghini", "huracan"], contrast: "neutral" },
  { id: "brand-lamborghini-temerario", name: "Lamborghini Temerario GT3", file: "logo-lambo-temerario.svg", url: makeVectorBadgeSvg("TEMERARIO GT3", "LAMBORGHINI SQUADRA CORSE", "#eab308", "#090d14", "#ffffff"), keywords: ["temerario"], contrast: "dark-bg" },
  { id: "brand-mclaren", name: "McLaren", file: "logo-mclaren.svg", url: "/assets/skins/brands/logo-mclaren.svg", keywords: ["mclaren", "720s", "570s", "mp4"], contrast: "neutral" },
  { id: "brand-aston", name: "Aston Martin", file: "logo-aston.svg", url: "/assets/skins/brands/logo-aston.svg", keywords: ["aston", "vantage", "valkyrie"], contrast: "dark-bg" },
  { id: "brand-corvette", name: "Corvette Z06 GT3.R", file: "logo-chevy.svg", url: "/assets/skins/brands/logo-chevy.svg", keywords: ["chevrolet", "corvette", "z06", "camaro"], contrast: "neutral" },
  { id: "brand-acura", name: "Acura", file: "logo-acura.svg", url: "/assets/skins/brands/logo-acura.svg", keywords: ["acura", "arx", "nsx"], contrast: "dark-bg" },
  { id: "brand-cadillac", name: "Cadillac", file: "logo-cadillac.svg", url: "/assets/skins/brands/logo-cadillac.svg", keywords: ["cadillac", "v-series"], contrast: "neutral" },
  { id: "brand-dallara", name: "Dallara", file: "logo-dallara.svg", url: "/assets/skins/brands/logo-dallara.svg", keywords: ["dallara", "p217", "f3", "ir18", "dw12"], contrast: "neutral" },
  { id: "brand-ligier", name: "Ligier", file: "logo-ligier.svg", url: "/assets/skins/brands/logo-ligier.svg", keywords: ["ligier", "js p320", "lmp3"], contrast: "neutral" },
  { id: "brand-honda", name: "Honda", file: "logo-honda.svg", url: "/assets/skins/brands/logo-honda.svg", keywords: ["honda", "civic", "sf23"], contrast: "neutral" },
  { id: "brand-hyundai", name: "Hyundai N", file: "logo-hyundai.svg", url: "/assets/skins/brands/logo-hyundai.svg", keywords: ["hyundai", "elantra", "veloster"], contrast: "dark-bg" },
  { id: "brand-mazda", name: "Mazda", file: "logo-mazda.svg", url: "/assets/skins/brands/logo-mazda.svg", keywords: ["mazda", "mx-5", "mx5"], contrast: "dark-bg" },
  { id: "brand-toyota", name: "Toyota Gazoo", file: "logo-toyota.svg", url: "/assets/skins/brands/logo-toyota.svg", keywords: ["toyota", "gazoo", "gr86", "supra", "camry"], contrast: "neutral" },
  { id: "brand-superformula", name: "Super Formula", file: "logo-superformula.svg", url: makeVectorBadgeSvg("SUPER FORMULA", "SF23 · JAPAN", "#e11d48", "#090d14", "#ffffff"), keywords: ["super formula", "sf23", "sfl"], contrast: "dark-bg" },
  { id: "brand-ray", name: "Ray", file: "logo-ray.svg", url: makeVectorBadgeSvg("RAY FF1600", "FORMULA FORD", "#38bdf8", "#090d14", "#ffffff"), keywords: ["ray", "ff1600"], contrast: "dark-bg" },
];

// 6. Complete DOM Component & Action Registry (Single Source of Truth for Regression Tests + Instant Search)
export const STUDIO_MENU_ITEMS: StudioMenuItem[] = [
  // Global header
  { id: "global_search", domId: "skGlobalMenuSearch", tab: "global", section: "Buscador", label: "Buscador global del estudio", keywords: ["buscar", "search", "filtrar", "esc"], requiredInDom: true },
  { id: "top_uv_status_badge", domId: "skTopUvStatusBadge", tab: "global", section: "Estado UV", label: "Estado UV compacto (X/6 mapas + OK/Aviso)", keywords: ["mapas", "uv", "ok", "aviso", "estado"], requiredInDom: true },
  ...STUDIO_QUICK_ACTIONS.map((qa) => ({
    id: qa.id,
    domId: qa.domId,
    tab: "global" as const,
    section: "Acciones rápidas",
    label: qa.label,
    keywords: qa.keywords,
    requiredInDom: true,
  })),
  ...STUDIO_TABS.map((t) => ({
    id: `tab_${t.id}`,
    domId: t.domId,
    tab: t.id,
    section: "Pestañas",
    label: t.label,
    keywords: t.keywords,
    requiredInDom: true,
  })),

  // Tab 1: Logos y Liveryhaus
  { id: "auto_layout_clean", domId: "skAutoLayoutCleanBtn", tab: "logos", section: "Maquetación rápida", label: "Perfil Clean / Factory (1 clic)", keywords: ["clean", "factory", "maquetacion", "1 clic", "auto"], requiredInDom: true },
  { id: "auto_layout_endurance", domId: "skAutoLayoutEnduranceBtn", tab: "logos", section: "Maquetación rápida", label: "Perfil Team Endurance (1 clic)", keywords: ["endurance", "team", "maquetacion", "1 clic"], requiredInDom: true },
  { id: "auto_layout_full", domId: "skAutoLayoutFullBtn", tab: "logos", section: "Maquetación rápida", label: "Perfil Full Grid (1 clic)", keywords: ["full grid", "maquetacion", "todos los slots"], requiredInDom: true },
  { id: "auto_layout_shuffle", domId: "skShuffleSponsorsBtn", tab: "logos", section: "Maquetación rápida", label: "Re-barajar posiciones", keywords: ["re-barajar", "shuffle", "posiciones", "huecos"], requiredInDom: true },
  { id: "auto_layout_restore_anchors", domId: "skRestoreAnchorsBtn", tab: "logos", section: "Maquetación rápida", label: "Restaurar anclaje de plantilla", keywords: ["restaurar", "anclaje", "anchor", "plantilla"], requiredInDom: true },
  { id: "ai_pack_3_variants", domId: "skGeneratePack3Btn", tab: "logos", section: "Chatbot Pack", label: "Generar Pack 3 variantes (Principal / Oscura / Limpia)", keywords: ["pack", "3 variantes", "chatbot", "principal", "nocturna", "limpia"], requiredInDom: true },
  { id: "slots_grid", domId: "skCompactSlotsGrid", tab: "logos", section: "Slots fijos", label: "Slots fijos UV (Capó, Laterales, Alerón, Paragolpes, Parabrisas)", keywords: ["slots", "capo", "laterales", "aleron", "paragolpes", "parabrisas"], requiredInDom: true },
  { id: "slots_safe_guides_toggle", domId: "skShowSafeGuidesChk", tab: "logos", section: "Slots fijos", label: "Guías >=15%", keywords: ["guias", "15%", "safe-zone"], requiredInDom: true },
  { id: "slots_multi_toggle", domId: "skAllowMultiSlotChk", tab: "logos", section: "Slots fijos", label: "Toggle Multi-capa por slot", keywords: ["multi-capa", "apilar", "reemplazo", "slot"], requiredInDom: true },
  { id: "src_liveryhaus", domId: "skSrcBtn-liveryhaus", tab: "logos", section: "Catálogos", label: "Paquete ZIP Liveryhaus (102 archivos)", keywords: ["liveryhaus", "zip", "sponsor", "102"], requiredInDom: true },
  { id: "src_mmt", domId: "skSrcBtn-mmt", tab: "logos", section: "Catálogos", label: "MMT · eToro · ATM (Brand Kit)", keywords: ["mmt", "brand kit", "escudo", "atm", "etoro", "monograma", "telemetria"], requiredInDom: true },
  { id: "src_imsa", domId: "skSrcBtn-imsa", tab: "logos", section: "Catálogos", label: "Catálogo IMSA y Series (16 insignias)", keywords: ["imsa", "gtd", "gtp", "gtwc", "wec", "iracing", "trading paints", "nascar", "formula"], requiredInDom: true },
  { id: "src_brand", domId: "skSrcBtn-brand", tab: "logos", section: "Catálogos", label: "Logos de Marca (coche activo primero)", keywords: ["marca", "bmw", "ferrari", "porsche", "mustang", "temerario", "corvette", "super formula", "ray"], requiredInDom: true },
  { id: "mmt_quick_logo", domId: "skQuickAddMmtLogoBtn", tab: "logos", section: "Atajos MMT", label: "+ MMT (Atajo Brand Kit)", keywords: ["mmt", "atajo", "logo"], requiredInDom: true },
  { id: "mmt_quick_web", domId: "skQuickAddWebBtn", tab: "logos", section: "Atajos MMT", label: "+ muntru.me (Atajo dominio)", keywords: ["muntru.me", "web", "dominio"], requiredInDom: true },
  { id: "mmt_quick_letters", domId: "skDecalTeamTextOnlyBtn", tab: "logos", section: "Atajos MMT", label: "+ Letras MUNTRUME", keywords: ["letras", "wordmark", "texto"], requiredInDom: true },
  { id: "liveryhaus_all_formats", domId: "skShowAllFormatsChk", tab: "logos", section: "Filtros", label: "Ver todos los formatos (PNG/SVG)", keywords: ["formatos", "png", "svg", "duplicados", "ver todos"], requiredInDom: true },
  { id: "slot_contrast_filter", domId: "skSponsorZipContrast", tab: "logos", section: "Filtros", label: "Filtro de contraste UV", keywords: ["contraste", "oscuro", "claro", "luminancia"], requiredInDom: true },

  // Tab 2: Capas y UV
  { id: "layer_add_text_input", domId: "skCustomTextInput", tab: "layers", section: "Añadir capa", label: "Texto personalizado", keywords: ["texto", "escribir", "piloto"], requiredInDom: true },
  { id: "layer_add_text_btn", domId: "skAddTextDecal", tab: "layers", section: "Añadir capa", label: "+ Texto", keywords: ["+ texto", "añadir texto", "decal"], requiredInDom: true },
  { id: "layer_upload_logo", domId: "skUploadLogoInput", tab: "layers", section: "Añadir capa", label: "+ Subir PNG/SVG", keywords: ["subir", "png", "svg", "logo propio"], requiredInDom: true },
  { id: "sponsors_modal_btn", domId: "skOpenSponsorsModalBtn", tab: "layers", section: "Añadir capa", label: "+ Catálogo Sponsors", keywords: ["catalogo", "128", "sponsors", "modal"], requiredInDom: true },
  { id: "layer_safe_mirror_btn", domId: "skSafeMirrorLogoBtn", tab: "layers", section: "Giro y Espejo", label: "↔ Espejo seguro (L/R sin invertir texto)", keywords: ["espejo", "seguro", "mirror", "wordmark"], requiredInDom: true },
  { id: "layer_rot_0", domId: "skSafeRot0Btn", tab: "layers", section: "Giro y Espejo", label: "Rotación 0°", keywords: ["0", "rotar", "angulo"], requiredInDom: true },
  { id: "layer_rot_m90", domId: "skSafeRotM90Btn", tab: "layers", section: "Giro y Espejo", label: "Rotación -90°", keywords: ["-90", "rotar"], requiredInDom: true },
  { id: "layer_rot_p90", domId: "skSafeRotP90Btn", tab: "layers", section: "Giro y Espejo", label: "Rotación +90°", keywords: ["+90", "rotar"], requiredInDom: true },
  { id: "layer_rot_180", domId: "skSafeRot180Btn", tab: "layers", section: "Giro y Espejo", label: "Rotación 180°", keywords: ["180", "rotar"], requiredInDom: true },
  { id: "layer_active_host", domId: "skCompactActiveLayerHost", tab: "layers", section: "Pila de capas", label: "Inspector de capa (Z-index, blendMode, ratio, opacidad, semáforo)", keywords: ["z-index", "blend", "opacidad", "ratio", "semaforo", "pila", "capas"], requiredInDom: true },
  { id: "layer_vis_groups", domId: "skLayerGroupVisBar", tab: "layers", section: "Visibilidad", label: "Visibilidad (Base / Sponsors / Dorsales)", keywords: ["visibilidad", "base", "sponsors", "dorsales", "franjas", "spec map"], requiredInDom: true },
  { id: "layer_parametric_layouts", domId: "skParametricLayoutsDetails", tab: "layers", section: "Layouts paramétricos", label: "Bases / Layouts paramétricos (Split Aero, Endurance Band, Heritage, Stealth)", keywords: ["layout", "parametrico", "split_aero", "endurance_band", "heritage_stripes", "stealth_accent", "acabado"], requiredInDom: true },
  { id: "layer_vector_stickers", domId: "skVectorStickersDetails", tab: "layers", section: "Stickers", label: "Gráficos y Stickers Vectoriales", keywords: ["graficos", "stickers", "vectoriales", "stamps"], requiredInDom: true },

  // Tab 3: Coches y Export
  { id: "cars_disc_sports", domId: "skDiscBtn-sports_car", tab: "cars_export", section: "Roster iRacing", label: "Disciplina Sports Car (Cup 992.2 / Ferrari 296 GT3)", keywords: ["sports car", "gt3", "cup", "porsche_911_cup_992_2", "ferrari_296_gt3"], requiredInDom: true },
  { id: "cars_disc_formula", domId: "skDiscBtn-formula", tab: "cars_export", section: "Roster iRacing", label: "Disciplina Formula", keywords: ["formula", "f3", "f4", "sf23", "indy"], requiredInDom: true },
  { id: "cars_disc_oval", domId: "skDiscBtn-oval", tab: "cars_export", section: "Roster iRacing", label: "Disciplina Oval", keywords: ["oval", "nascar", "arca"], requiredInDom: true },
  { id: "cars_disc_dirt", domId: "skDiscBtn-dirt", tab: "cars_export", section: "Roster iRacing", label: "Disciplina Dirt", keywords: ["dirt", "rallycross", "sprint"], requiredInDom: true },
  { id: "cars_select", domId: "skCompactCarSelect", tab: "cars_export", section: "Roster iRacing", label: "Selector de coche activo", keywords: ["coche", "seleccionar", "modelo"], requiredInDom: true },
  { id: "local_load_kits", domId: "skLoadLocalKitsFolderBtn", tab: "cars_export", section: "Local", label: "Cargar Carpeta de Plantillas y Decals (iRacing-Skins-Plantillas)", keywords: ["carpeta", "plantillas", "decals", "iracing-skins-plantillas"], requiredInDom: true },
  { id: "local_fallback_kits", domId: "skLoadFallbackKitsFolderBtn", tab: "cars_export", section: "Local", label: "Completar desde otra carpeta", keywords: ["completar", "otra carpeta", "fallback"], requiredInDom: true },
  { id: "local_import_zip", domId: "skSponsorZipInput", tab: "cars_export", section: "Local", label: "Importar ZIP de sponsor", keywords: ["importar", "zip", "sponsor", "liveryhaus"], requiredInDom: true },
  { id: "local_import_skin", domId: "skImportEditableSkinInput", tab: "cars_export", section: "Local", label: "Importar skin existente (.png / .tga / .zip)", keywords: ["importar", "skin", "tga", "png", "base editable"], requiredInDom: true },
  { id: "local_official_1to1", domId: "skOfficialKitSection", tab: "cars_export", section: "Elementos Oficiales (1:1)", label: "Elementos Oficiales del Coche (1:1)", keywords: ["elementos oficiales", "1:1", "guia uv", "cascaron", "decal coche"], requiredInDom: true },
  { id: "local_kit_add_all", domId: "skKitAddAll", tab: "cars_export", section: "Elementos Oficiales (1:1)", label: "+ Añadir Paquete Oficial Completo (1:1)", keywords: ["paquete oficial", "1:1", "kit"], requiredInDom: true },
  { id: "local_recent_skins", domId: "skRecentSkinsList", tab: "cars_export", section: "IndexedDB", label: "Mis últimas skins (IndexedDB)", keywords: ["ultimas", "skins", "indexeddb", "guardar", "recientes"], requiredInDom: true },
  { id: "local_clear_data", domId: "skExportClearLocalDataBtn", tab: "cars_export", section: "IndexedDB", label: "Borrar datos locales", keywords: ["borrar", "datos locales", "reset", "indexeddb"], requiredInDom: true },
  { id: "export_res", domId: "skSponsorExportRes", tab: "cars_export", section: "Exportar", label: "Resolución 2048×2048 / 4096×4096", keywords: ["2048", "4096", "resolucion", "2k", "4k"], requiredInDom: true },
  { id: "export_png", domId: "skSponsorExportPngBtn", tab: "cars_export", section: "Exportar", label: "Aplanar PNG", keywords: ["aplanar", "png", "descargar"], requiredInDom: true },
  { id: "export_tga", domId: "skSponsorExportTgaBtn", tab: "cars_export", section: "Exportar", label: "Aplanar TGA", keywords: ["aplanar", "tga", "trading paints", "iracing"], requiredInDom: true },
  { id: "export_spec_chk", domId: "skIncludeSpecMapChk", tab: "cars_export", section: "Exportar", label: "Incluir car_spec (.tga)", keywords: ["car_spec", "spec", "metalizado", "roughness"], requiredInDom: true },
  { id: "export_spec_btn", domId: "skExportSpecQuickBtn", tab: "cars_export", section: "Exportar", label: "Descargar car_spec.tga", keywords: ["car_spec", "spec", "descargar"], requiredInDom: true },
  { id: "export_tp_zip", domId: "skExportTradingPaintsZipBtn", tab: "cars_export", section: "Exportar", label: "ZIP Trading Paints (car + car_spec + meta)", keywords: ["zip", "trading paints", "pack"], requiredInDom: true },
  { id: "export_uv_checklist", domId: "skExportUvChecklist", tab: "cars_export", section: "Validación UV", label: "Checklist de validación UV", keywords: ["checklist", "validacion", "uv", "dorsal", "safe-zone"], requiredInDom: true },
  { id: "export_legal_partners", domId: "skExportLegalPartnersBox", tab: "cars_export", section: "Legal y Partners", label: "Pie legal y partners (liveryhaus.app/muntrume, /sponsors, RGPD, DMCA)", keywords: ["liveryhaus", "sponsors", "rgpd", "privacidad", "dmca", "legal"], requiredInDom: true },
];

export function validateMenuRegistry(): { ok: boolean; duplicateIds: string[]; duplicateDomIds: string[] } {
  const seenIds = new Set<string>();
  const seenDomIds = new Set<string>();
  const duplicateIds: string[] = [];
  const duplicateDomIds: string[] = [];

  for (const item of STUDIO_MENU_ITEMS) {
    if (seenIds.has(item.id)) duplicateIds.push(item.id);
    seenIds.add(item.id);
    if (seenDomIds.has(item.domId)) duplicateDomIds.push(item.domId);
    seenDomIds.add(item.domId);
  }
  return { ok: duplicateIds.length === 0 && duplicateDomIds.length === 0, duplicateIds, duplicateDomIds };
}

function norm(s: string): string {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function searchStudioMenu(
  rawQuery: string,
  ctx: {
    assets?: Array<{ id: string; name: string; group?: string; source: "liveryhaus" | "mmt" | "imsa" | "brand" }>;
    cars?: Array<{ carId: string; displayName: string; subcategory?: string; discipline?: string }>;
    layers?: Array<{ id: string; name: string; kind: string; slot?: string | null }>;
  } = {},
): GlobalSearchResult[] {
  const q = norm(rawQuery);
  if (!q) return [];
  const out: GlobalSearchResult[] = [];

  // 1. Quick actions & registered UI controls
  for (const item of STUDIO_MENU_ITEMS) {
    const hay = norm(`${item.label} ${item.section} ${item.keywords.join(" ")}`);
    if (hay.includes(q)) {
      out.push({
        id: `ctrl:${item.id}`,
        kind: item.tab === "global" ? "action" : "control",
        label: item.label,
        subtitle: item.section,
        tab: item.tab,
        domId: item.domId,
      });
    }
  }

  // 2. Active layers
  for (const l of ctx.layers || []) {
    if (norm(`${l.name} ${l.kind} ${l.slot || ""}`).includes(q)) {
      out.push({
        id: `layer:${l.id}`,
        kind: "layer",
        label: l.name,
        subtitle: `Capa · ${l.kind}`,
        tab: "layers",
        layerId: l.id,
      });
    }
  }

  // 3. Cars
  for (const c of ctx.cars || []) {
    if (norm(`${c.displayName} ${c.carId} ${c.subcategory || ""} ${c.discipline || ""}`).includes(q)) {
      out.push({
        id: `car:${c.carId}`,
        kind: "car",
        label: c.displayName,
        subtitle: `Coche · ${c.subcategory || c.discipline || "iRacing"}`,
        tab: "cars_export",
        carId: c.carId,
      });
    }
  }

  // 4. Assets (IMSA, MMT, Brand, Liveryhaus)
  for (const a of ctx.assets || []) {
    if (norm(`${a.name} ${a.group || ""} ${a.source}`).includes(q)) {
      out.push({
        id: `asset:${a.source}:${a.id}`,
        kind: "asset",
        label: a.name,
        subtitle: `Logo · ${a.source.toUpperCase()}${a.group ? ` (${a.group})` : ""}`,
        tab: "logos",
        assetId: a.id,
        assetSource: a.source,
      });
    }
  }

  return out.slice(0, 24);
}
