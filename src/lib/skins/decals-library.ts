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

const svgDataUri = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

const IMSA_LIGHT_SVG = svgDataUri(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 340 104"><polygon points="14,10 330,10 318,94 6,94" fill="#0b1120" fill-opacity="0.9" stroke="#ffffff" stroke-width="3.5"/><polygon points="18,14 48,14 38,90 10,90" fill="#dc2626"/><polygon points="52,14 68,14 58,90 42,90" fill="#2563eb"/><text x="192" y="59" text-anchor="middle" fill="#ffffff" font-family="Arial Black,Inter,Arial,sans-serif" font-style="italic" font-weight="900" font-size="46" letter-spacing="5">IMSA</text><text x="192" y="82" text-anchor="middle" fill="#cbd5e1" font-family="Inter,Arial,sans-serif" font-weight="800" font-size="13" letter-spacing="5">SPORTSCAR SERIES</text></svg>',
);

const IMSA_EMERALD_SVG = svgDataUri(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 340 104"><polygon points="14,10 330,10 318,94 6,94" fill="#090d14" stroke="#00e699" stroke-width="4"/><polygon points="18,14 50,14 40,90 10,90" fill="#00e699"/><polygon points="54,14 68,14 58,90 44,90" fill="#dc2626"/><text x="192" y="59" text-anchor="middle" fill="#ffffff" font-family="Arial Black,Inter,Arial,sans-serif" font-style="italic" font-weight="900" font-size="46" letter-spacing="5">IMSA</text><text x="192" y="82" text-anchor="middle" fill="#00e699" font-family="Inter,Arial,sans-serif" font-weight="800" font-size="13" letter-spacing="5">ENDURANCE · MMT</text></svg>',
);

const makeImsaClassSvg = (cls: string, accent: string) =>
  svgDataUri(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 104"><polygon points="14,10 348,10 336,94 6,94" fill="#090d14" stroke="${accent}" stroke-width="3.5"/><polygon points="18,14 140,14 130,90 10,90" fill="${accent}"/><text x="75" y="64" text-anchor="middle" fill="#090d14" font-family="Arial Black,Inter,Arial,sans-serif" font-style="italic" font-weight="900" font-size="34" letter-spacing="2">IMSA</text><text x="240" y="64" text-anchor="middle" fill="#ffffff" font-family="Arial Black,Inter,Arial,sans-serif" font-style="italic" font-weight="900" font-size="30" letter-spacing="2">${cls}</text></svg>`,
  );

// Manual series, sim-platform & class decals (clean local SVG for IMSA + Worker logos for other series).
export const SERIES_DECALS: LibraryDecalItem[] = [
  { id: "ser-iracing", label: "iRacing", group: "series", src: `${WORKER_LOGO_BASE}/iracing-official`, defaultScale: 0.095 },
  { id: "ser-trading-paints", label: "Trading Paints", group: "series", src: `${WORKER_LOGO_BASE}/trading-paints`, defaultScale: 0.105 },
  { id: "ser-imsa", label: "IMSA (Claro)", group: "series", src: IMSA_LIGHT_SVG, defaultScale: 0.095 },
  { id: "ser-imsa-emerald", label: "IMSA (Oscuro / Esmeralda)", group: "series", src: IMSA_EMERALD_SVG, defaultScale: 0.095 },
  { id: "ser-imsa-gtp", label: "IMSA GTP", group: "series", src: makeImsaClassSvg("GTP", "#ef4444"), defaultScale: 0.095 },
  { id: "ser-imsa-gtd-pro", label: "IMSA GTD PRO", group: "series", src: makeImsaClassSvg("GTD PRO", "#dc2626"), defaultScale: 0.095 },
  { id: "ser-imsa-gtd", label: "IMSA GTD", group: "series", src: makeImsaClassSvg("GTD", "#00e699"), defaultScale: 0.095 },
  { id: "ser-gt3", label: "GT3", group: "series", src: `${WORKER_LOGO_BASE}/gt3-class`, defaultScale: 0.085 },
  { id: "ser-gtwc", label: "GT World Challenge", group: "series", src: `${WORKER_LOGO_BASE}/gtwc-series`, defaultScale: 0.105 },
  { id: "ser-wec", label: "FIA WEC", group: "series", src: `${WORKER_LOGO_BASE}/fia-wec-series`, defaultScale: 0.095 },
  { id: "ser-gt4", label: "GT4", group: "series", src: `${WORKER_LOGO_BASE}/gt4-class`, defaultScale: 0.085 },
  { id: "ser-lmp2", label: "LMP2", group: "series", src: `${WORKER_LOGO_BASE}/lmp2-class`, defaultScale: 0.09 },
  { id: "ser-tcr", label: "TCR", group: "series", src: `${WORKER_LOGO_BASE}/tcr-class`, defaultScale: 0.085 },
  { id: "ser-nascar", label: "NASCAR", group: "series", src: `${WORKER_LOGO_BASE}/nascar-series`, defaultScale: 0.095 },
  { id: "ser-formula", label: "Formula", group: "series", src: `${WORKER_LOGO_BASE}/formula-class`, defaultScale: 0.09 },
];

const LAMBO_TEMERARIO_SVG = svgDataUri(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 380 96"><polygon points="12,10 368,10 356,86 6,86" fill="#090d14" stroke="#22c55e" stroke-width="3.5"/><polygon points="16,14 34,14 24,82 10,82" fill="#22c55e"/><text x="200" y="52" text-anchor="middle" fill="#ffffff" font-family="Arial Black,Inter,Arial,sans-serif" font-style="italic" font-weight="900" font-size="30" letter-spacing="3">TEMERARIO GT3</text><text x="200" y="75" text-anchor="middle" fill="#22c55e" font-family="Inter,Arial,sans-serif" font-weight="800" font-size="13" letter-spacing="5">LAMBORGHINI SQUADRA CORSE</text></svg>',
);

const CORVETTE_GT3_SVG = svgDataUri(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 380 96"><polygon points="12,10 368,10 356,86 6,86" fill="#090d14" stroke="#facc15" stroke-width="3.5"/><polygon points="16,14 34,14 24,82 10,82" fill="#facc15"/><text x="200" y="52" text-anchor="middle" fill="#ffffff" font-family="Arial Black,Inter,Arial,sans-serif" font-style="italic" font-weight="900" font-size="30" letter-spacing="3">CORVETTE Z06 GT3.R</text><text x="200" y="75" text-anchor="middle" fill="#facc15" font-family="Inter,Arial,sans-serif" font-weight="800" font-size="13" letter-spacing="5">CHEVROLET MOTORSPORT</text></svg>',
);

// Manual manufacturer & per-car decals (crisp local SVGs for Lamborghini/Chevrolet + Worker logos for other brands).
const LAMBO_SHIELD_SVG = svgDataUri(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 68"><path d="M12 10 L34 5 L56 10 L54 41 C54 52 34 62 34 62 C34 62 14 52 14 41 Z" fill="#0b0f16" stroke="#eab308" stroke-width="3.2"/><path d="M23 44 L31 24 L37 31 L44 22 L46 44 Z" fill="#eab308"/><text x="136" y="42" text-anchor="middle" fill="#f8fafc" font-family="Arial Black,Impact,sans-serif" font-weight="900" font-size="19" letter-spacing="1.4">LAMBORGHINI</text></svg>`
);

const CHEVY_BOWTIE_SVG = svgDataUri(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 68"><path d="M10 26 L28 26 L31 18 L47 18 L44 26 L62 26 L56 42 L38 42 L35 50 L19 50 L22 42 L4 42 Z" fill="#eab308" stroke="#f8fafc" stroke-width="2.4"/><text x="142" y="41" text-anchor="middle" fill="#f8fafc" font-family="Arial Black,Impact,sans-serif" font-weight="900" font-size="19" letter-spacing="1.4">CHEVROLET</text></svg>`
);

export const BRAND_DECALS: LibraryDecalItem[] = [
  { id: "brand-ford", label: "Ford Mustang GT3", group: "brand", src: `${WORKER_LOGO_BASE}/brand-ford`, defaultScale: 0.09 },
  { id: "brand-ferrari", label: "Ferrari", group: "brand", src: `${WORKER_LOGO_BASE}/brand-ferrari`, defaultScale: 0.09 },
  { id: "brand-porsche", label: "Porsche", group: "brand", src: `${WORKER_LOGO_BASE}/brand-porsche`, defaultScale: 0.09 },
  { id: "brand-bmw", label: "BMW M", group: "brand", src: `${WORKER_LOGO_BASE}/brand-bmw`, defaultScale: 0.09 },
  { id: "brand-mercedes", label: "Mercedes-AMG", group: "brand", src: `${WORKER_LOGO_BASE}/brand-mercedes`, defaultScale: 0.095 },
  { id: "brand-audi", label: "Audi Sport", group: "brand", src: `${WORKER_LOGO_BASE}/brand-audi`, defaultScale: 0.09 },
  { id: "brand-lamborghini", label: "Lamborghini", group: "brand", src: LAMBO_SHIELD_SVG, defaultScale: 0.095 },
  { id: "brand-lamborghini-temerario", label: "Lamborghini Temerario GT3", group: "brand", src: LAMBO_TEMERARIO_SVG, defaultScale: 0.11 },
  { id: "brand-mclaren", label: "McLaren", group: "brand", src: `${WORKER_LOGO_BASE}/brand-mclaren`, defaultScale: 0.09 },
  { id: "brand-astonmartin", label: "Aston Martin", group: "brand", src: `${WORKER_LOGO_BASE}/brand-astonmartin`, defaultScale: 0.095 },
  { id: "brand-chevrolet", label: "Chevrolet", group: "brand", src: CHEVY_BOWTIE_SVG, defaultScale: 0.095 },
  { id: "brand-corvette-gt3", label: "Chevrolet Corvette Z06 GT3.R", group: "brand", src: CORVETTE_GT3_SVG, defaultScale: 0.11 },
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
