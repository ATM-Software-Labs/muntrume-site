export interface LibraryDecalItem {
  id: string;
  label: string;
  group: "team" | "series" | "brand";
  src: string;
  defaultScale?: number;
}

const WORKER_LOGO_BASE = "https://api.muntru.me/api/skins/sponsor-logo";

export const TEAM_DECALS: LibraryDecalItem[] = [
  { id: "mmt-escudo-vector", label: "Escudo MMT Oficial", group: "team", src: "/assets/skins/team/muntrume-escudo-vector.svg", defaultScale: 0.065 },
  { id: "mmt-wordmark-light", label: "Muntrume Blanco", group: "team", src: "/assets/skins/team/muntrume-wordmark-light.svg", defaultScale: 0.11 },
  { id: "mmt-wordmark-dark", label: "Muntrume Oscuro", group: "team", src: "/assets/skins/team/muntrume-wordmark-dark.svg", defaultScale: 0.11 },
  { id: "mmt-mono-white", label: "Monograma Blanco", group: "team", src: "/assets/skins/team/muntrume-mono-white.svg", defaultScale: 0.06 },
  { id: "mmt-monogram-mtm", label: "Monograma MTM", group: "team", src: "/assets/skins/team/muntrume-monogram-mtm.svg", defaultScale: 0.065 },
  { id: "mmt-telemetry-badge", label: "Badge Telemetría MMT", group: "team", src: "/assets/skins/team/muntrume-telemetry-badge.svg", defaultScale: 0.08 },
  {
    id: "mmt-atm-software-labs",
    label: "ATM Software Labs",
    group: "team",
    src: "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 96"><rect width="420" height="96" rx="14" fill="#0b1120"/><rect x="4" y="4" width="412" height="88" rx="11" fill="none" stroke="#38bdf8" stroke-width="3"/><text x="210" y="47" text-anchor="middle" font-family="Arial Black,sans-serif" font-size="34" font-weight="900" fill="#ffffff" letter-spacing="4">ATM</text><text x="210" y="75" text-anchor="middle" font-family="Arial,sans-serif" font-size="16" font-weight="700" fill="#38bdf8" letter-spacing="3">SOFTWARE LABS</text></svg>'),
    defaultScale: 0.11,
  },
  {
    id: "mmt-etoro-clean",
    label: "eToro",
    group: "team",
    src: "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 96"><rect width="320" height="96" rx="16" fill="#0d1b12"/><text x="160" y="64" text-anchor="middle" font-family="Arial,sans-serif" font-size="52" font-weight="800" fill="#10b981" letter-spacing="1">eToro</text></svg>'),
    defaultScale: 0.1,
  },
];

// Manual series, sim-platform & class decals served cleanly from Cloudflare Worker (outside GitHub, zero auto-insert).
export const SERIES_DECALS: LibraryDecalItem[] = [
  { id: "ser-iracing", label: "iRacing", group: "series", src: `${WORKER_LOGO_BASE}/iracing-official`, defaultScale: 0.095 },
  { id: "ser-trading-paints", label: "Trading Paints", group: "series", src: `${WORKER_LOGO_BASE}/trading-paints`, defaultScale: 0.105 },
  { id: "ser-imsa", label: "IMSA", group: "series", src: `${WORKER_LOGO_BASE}/imsa-official`, defaultScale: 0.095 },
  { id: "ser-imsa-gtp", label: "IMSA GTP", group: "series", src: `${WORKER_LOGO_BASE}/imsa-gtp`, defaultScale: 0.095 },
  { id: "ser-imsa-gtd-pro", label: "IMSA GTD PRO", group: "series", src: `${WORKER_LOGO_BASE}/imsa-gtd-pro`, defaultScale: 0.095 },
  { id: "ser-imsa-gtd", label: "IMSA GTD", group: "series", src: `${WORKER_LOGO_BASE}/imsa-gtd`, defaultScale: 0.095 },
  { id: "ser-gt3", label: "GT3", group: "series", src: `${WORKER_LOGO_BASE}/gt3-class`, defaultScale: 0.085 },
  { id: "ser-gtwc", label: "GT World Challenge", group: "series", src: `${WORKER_LOGO_BASE}/gtwc-series`, defaultScale: 0.105 },
  { id: "ser-wec", label: "FIA WEC", group: "series", src: `${WORKER_LOGO_BASE}/fia-wec-series`, defaultScale: 0.095 },
  { id: "ser-gt4", label: "GT4", group: "series", src: `${WORKER_LOGO_BASE}/gt4-class`, defaultScale: 0.085 },
  { id: "ser-lmp2", label: "LMP2", group: "series", src: `${WORKER_LOGO_BASE}/lmp2-class`, defaultScale: 0.09 },
  { id: "ser-tcr", label: "TCR", group: "series", src: `${WORKER_LOGO_BASE}/tcr-class`, defaultScale: 0.085 },
  { id: "ser-nascar", label: "NASCAR", group: "series", src: `${WORKER_LOGO_BASE}/nascar-series`, defaultScale: 0.095 },
  { id: "ser-formula", label: "Formula", group: "series", src: `${WORKER_LOGO_BASE}/formula-class`, defaultScale: 0.09 },
];

// Manual manufacturer & per-car decals served cleanly from Cloudflare Worker (outside GitHub, zero auto-insert).
export const BRAND_DECALS: LibraryDecalItem[] = [
  { id: "brand-ford", label: "Ford Mustang GT3", group: "brand", src: `${WORKER_LOGO_BASE}/brand-ford`, defaultScale: 0.09 },
  { id: "brand-ferrari", label: "Ferrari", group: "brand", src: `${WORKER_LOGO_BASE}/brand-ferrari`, defaultScale: 0.09 },
  { id: "brand-porsche", label: "Porsche", group: "brand", src: `${WORKER_LOGO_BASE}/brand-porsche`, defaultScale: 0.09 },
  { id: "brand-bmw", label: "BMW M", group: "brand", src: `${WORKER_LOGO_BASE}/brand-bmw`, defaultScale: 0.09 },
  { id: "brand-mercedes", label: "Mercedes-AMG", group: "brand", src: `${WORKER_LOGO_BASE}/brand-mercedes`, defaultScale: 0.095 },
  { id: "brand-audi", label: "Audi Sport", group: "brand", src: `${WORKER_LOGO_BASE}/brand-audi`, defaultScale: 0.09 },
  { id: "brand-lamborghini", label: "Lamborghini", group: "brand", src: `${WORKER_LOGO_BASE}/brand-lamborghini`, defaultScale: 0.095 },
  { id: "brand-mclaren", label: "McLaren", group: "brand", src: `${WORKER_LOGO_BASE}/brand-mclaren`, defaultScale: 0.09 },
  { id: "brand-astonmartin", label: "Aston Martin", group: "brand", src: `${WORKER_LOGO_BASE}/brand-astonmartin`, defaultScale: 0.095 },
  { id: "brand-chevrolet", label: "Chevrolet Corvette", group: "brand", src: `${WORKER_LOGO_BASE}/brand-chevrolet`, defaultScale: 0.095 },
  { id: "brand-acura", label: "Acura", group: "brand", src: `${WORKER_LOGO_BASE}/brand-acura`, defaultScale: 0.09 },
  { id: "brand-cadillac", label: "Cadillac", group: "brand", src: `${WORKER_LOGO_BASE}/brand-cadillac`, defaultScale: 0.095 },
  { id: "brand-dallara", label: "Dallara", group: "brand", src: `${WORKER_LOGO_BASE}/brand-dallara`, defaultScale: 0.09 },
  { id: "brand-ligier", label: "Ligier", group: "brand", src: `${WORKER_LOGO_BASE}/brand-ligier`, defaultScale: 0.09 },
  { id: "brand-honda", label: "Honda", group: "brand", src: `${WORKER_LOGO_BASE}/brand-honda`, defaultScale: 0.09 },
  { id: "brand-hyundai", label: "Hyundai N", group: "brand", src: `${WORKER_LOGO_BASE}/brand-hyundai`, defaultScale: 0.09 },
  { id: "brand-mazda", label: "Mazda", group: "brand", src: `${WORKER_LOGO_BASE}/brand-mazda`, defaultScale: 0.09 },
  { id: "brand-toyota", label: "Toyota Gazoo", group: "brand", src: `${WORKER_LOGO_BASE}/brand-toyota`, defaultScale: 0.095 },
  { id: "brand-superformula", label: "Super Formula", group: "brand", src: `${WORKER_LOGO_BASE}/brand-superformula`, defaultScale: 0.095 },
  { id: "brand-ray", label: "Ray", group: "brand", src: `${WORKER_LOGO_BASE}/brand-ray`, defaultScale: 0.085 },
];
