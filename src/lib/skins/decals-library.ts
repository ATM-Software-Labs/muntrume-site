import { sponsorLogoUrl, teamAssetUrl } from "./assets-config";
import { makeCleanImsaBadgeSvg, makeImsaClassBadgeSvg, makeOfficialIracingNoseBadgeSvg } from "./series-kits";

export interface LibraryDecalItem {
  id: string;
  label: string;
  group: "team" | "series" | "brand";
  src: string;
  defaultScale?: number;
}

const ATM_SOFTWARE_LABS_SVG =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 96"><rect width="420" height="96" rx="14" fill="#0b1120"/><rect x="4" y="4" width="412" height="88" rx="11" fill="none" stroke="#38bdf8" stroke-width="3"/><text x="210" y="47" text-anchor="middle" font-family="Arial Black,sans-serif" font-size="34" font-weight="900" fill="#ffffff" letter-spacing="4">ATM</text><text x="210" y="75" text-anchor="middle" font-family="Arial,sans-serif" font-size="16" font-weight="700" fill="#38bdf8" letter-spacing="3">SOFTWARE LABS</text></svg>',
  );

// Own-brand assets (Muntrume Motorsport / MMT & ATM Software Labs) stay local; third-party decals resolve via private Worker.
export const TEAM_DECALS: LibraryDecalItem[] = [
  { id: "mmt-escudo-vector", label: "Escudo MMT Oficial", group: "team", src: teamAssetUrl("muntrume-escudo-vector.svg"), defaultScale: 0.065 },
  { id: "mmt-wordmark-light", label: "Muntrume Blanco", group: "team", src: teamAssetUrl("muntrume-wordmark-light.svg"), defaultScale: 0.11 },
  { id: "mmt-wordmark-dark", label: "Muntrume Oscuro", group: "team", src: teamAssetUrl("muntrume-wordmark-dark.svg"), defaultScale: 0.11 },
  { id: "mmt-mono-white", label: "Monograma Blanco", group: "team", src: teamAssetUrl("muntrume-mono-white.svg"), defaultScale: 0.06 },
  { id: "mmt-monogram-mtm", label: "Monograma MTM", group: "team", src: teamAssetUrl("muntrume-monogram-mtm.svg"), defaultScale: 0.065 },
  { id: "mmt-telemetry-badge", label: "Badge Telemetría MMT", group: "team", src: teamAssetUrl("muntrume-telemetry-badge.svg"), defaultScale: 0.08 },
  { id: "mmt-atm-software-labs", label: "ATM Software Labs", group: "team", src: ATM_SOFTWARE_LABS_SVG, defaultScale: 0.11 },
  { id: "mmt-etoro-clean", label: "eToro", group: "team", src: sponsorLogoUrl("etoro-clean"), defaultScale: 0.1 },
];

export const SERIES_DECALS: LibraryDecalItem[] = [
  { id: "ser-iracing", label: "iRacing", group: "series", src: makeOfficialIracingNoseBadgeSvg(), defaultScale: 0.095 },
  { id: "ser-trading-paints", label: "Trading Paints", group: "series", src: sponsorLogoUrl("trading-paints"), defaultScale: 0.105 },
  { id: "ser-imsa", label: "IMSA (Claro)", group: "series", src: makeCleanImsaBadgeSvg("light"), defaultScale: 0.095 },
  { id: "ser-imsa-emerald", label: "IMSA (Oscuro / Esmeralda)", group: "series", src: makeCleanImsaBadgeSvg("emerald"), defaultScale: 0.095 },
  { id: "ser-imsa-gtp", label: "IMSA GTP", group: "series", src: makeImsaClassBadgeSvg("gtp"), defaultScale: 0.095 },
  { id: "ser-imsa-gtd-pro", label: "IMSA GTD PRO", group: "series", src: makeImsaClassBadgeSvg("gtd-pro"), defaultScale: 0.095 },
  { id: "ser-imsa-gtd", label: "IMSA GTD", group: "series", src: makeImsaClassBadgeSvg("gtd"), defaultScale: 0.095 },
  { id: "ser-gt3", label: "GT3", group: "series", src: sponsorLogoUrl("gt3-class"), defaultScale: 0.085 },
  { id: "ser-gtwc", label: "GT World Challenge", group: "series", src: sponsorLogoUrl("gtwc-series"), defaultScale: 0.105 },
  { id: "ser-wec", label: "FIA WEC", group: "series", src: sponsorLogoUrl("fia-wec-series"), defaultScale: 0.095 },
  { id: "ser-gt4", label: "GT4", group: "series", src: sponsorLogoUrl("gt4-class"), defaultScale: 0.085 },
  { id: "ser-lmp2", label: "LMP2", group: "series", src: sponsorLogoUrl("lmp2-class"), defaultScale: 0.09 },
  { id: "ser-tcr", label: "TCR", group: "series", src: sponsorLogoUrl("tcr-class"), defaultScale: 0.085 },
  { id: "ser-nascar", label: "NASCAR", group: "series", src: sponsorLogoUrl("nascar-series"), defaultScale: 0.095 },
  { id: "ser-formula", label: "Formula", group: "series", src: sponsorLogoUrl("formula-class"), defaultScale: 0.09 },
];

export const BRAND_DECALS: LibraryDecalItem[] = [
  { id: "brand-ford", label: "Ford Mustang GT3", group: "brand", src: sponsorLogoUrl("brand-ford"), defaultScale: 0.09 },
  { id: "brand-ferrari", label: "Ferrari", group: "brand", src: sponsorLogoUrl("brand-ferrari"), defaultScale: 0.09 },
  { id: "brand-porsche", label: "Porsche", group: "brand", src: sponsorLogoUrl("brand-porsche"), defaultScale: 0.09 },
  { id: "brand-bmw", label: "BMW M", group: "brand", src: sponsorLogoUrl("brand-bmw"), defaultScale: 0.09 },
  { id: "brand-mercedes", label: "Mercedes-AMG", group: "brand", src: sponsorLogoUrl("brand-mercedes"), defaultScale: 0.095 },
  { id: "brand-audi", label: "Audi Sport", group: "brand", src: sponsorLogoUrl("brand-audi"), defaultScale: 0.09 },
  { id: "brand-lamborghini", label: "Lamborghini", group: "brand", src: sponsorLogoUrl("brand-lamborghini"), defaultScale: 0.095 },
  { id: "brand-lamborghini-temerario", label: "Lamborghini Temerario GT3", group: "brand", src: sponsorLogoUrl("brand-lamborghini-temerario"), defaultScale: 0.11 },
  { id: "brand-mclaren", label: "McLaren", group: "brand", src: sponsorLogoUrl("brand-mclaren"), defaultScale: 0.09 },
  { id: "brand-astonmartin", label: "Aston Martin", group: "brand", src: sponsorLogoUrl("brand-astonmartin"), defaultScale: 0.095 },
  { id: "brand-chevrolet", label: "Chevrolet", group: "brand", src: sponsorLogoUrl("brand-chevrolet"), defaultScale: 0.095 },
  { id: "brand-corvette-gt3", label: "Chevrolet Corvette Z06 GT3.R", group: "brand", src: sponsorLogoUrl("brand-corvette-gt3"), defaultScale: 0.11 },
  { id: "brand-acura", label: "Acura", group: "brand", src: sponsorLogoUrl("brand-acura"), defaultScale: 0.09 },
  { id: "brand-cadillac", label: "Cadillac", group: "brand", src: sponsorLogoUrl("brand-cadillac"), defaultScale: 0.095 },
  { id: "brand-dallara", label: "Dallara", group: "brand", src: sponsorLogoUrl("brand-dallara"), defaultScale: 0.09 },
  { id: "brand-ligier", label: "Ligier", group: "brand", src: sponsorLogoUrl("brand-ligier"), defaultScale: 0.09 },
  { id: "brand-honda", label: "Honda", group: "brand", src: sponsorLogoUrl("brand-honda"), defaultScale: 0.09 },
  { id: "brand-hyundai", label: "Hyundai N", group: "brand", src: sponsorLogoUrl("brand-hyundai"), defaultScale: 0.09 },
  { id: "brand-mazda", label: "Mazda", group: "brand", src: sponsorLogoUrl("brand-mazda"), defaultScale: 0.09 },
  { id: "brand-toyota", label: "Toyota Gazoo", group: "brand", src: sponsorLogoUrl("brand-toyota"), defaultScale: 0.095 },
  { id: "brand-superformula", label: "Super Formula", group: "brand", src: sponsorLogoUrl("brand-superformula"), defaultScale: 0.095 },
  { id: "brand-ray", label: "Ray", group: "brand", src: sponsorLogoUrl("brand-ray"), defaultScale: 0.085 },
];
