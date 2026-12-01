import type { ZoneKey } from "../lib/skins/types";

export type SponsorSeriesOrigin =
  | "GT World Challenge"
  | "iRacing"
  | "IMSA"
  | "FIA WEC"
  | "Neumáticos y Lubricantes"
  | "Frenos y Técnica"
  | "Automoción y Tech";

export interface IracingSponsor40Item {
  id: string;
  name: string;
  seriesOrigin: SponsorSeriesOrigin;
  suggestedZone: ZoneKey;
  mirrorSides?: boolean;
  defaultScale: number;
}

/**
 * Extended catalog of 128 real motorsport, endurance, GT, simracing, tire, lubricant,
 * braking, technical, and automotive brands (zero duplicates, zero fake placeholder badges).
 * Users upload their own PNG/SVG/WEBP logo files locally into IndexedDB (0 server quota).
 */
export const IRACING_SPONSORS_40: IracingSponsor40Item[] = [
  // ── 1. GT World Challenge Europe (gt-world-challenge-europe.com/about/partners) ──
  { id: "gtwc-aws", name: "AWS", seriesOrigin: "GT World Challenge", suggestedZone: "rearWing", defaultScale: 0.16 },
  { id: "gtwc-pirelli", name: "Pirelli", seriesOrigin: "GT World Challenge", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14 },
  { id: "gtwc-rowe", name: "ROWE Motor Oil", seriesOrigin: "GT World Challenge", suggestedZone: "hood", defaultScale: 0.15 },
  { id: "gtwc-gullwing", name: "Gullwing Racing Insurance", seriesOrigin: "GT World Challenge", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14 },
  { id: "gtwc-tmperf", name: "TM Performance", seriesOrigin: "GT World Challenge", suggestedZone: "frontBumper", mirrorSides: true, defaultScale: 0.13 },
  { id: "gtwc-stx", name: "STX Motorhomes", seriesOrigin: "GT World Challenge", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14 },
  { id: "gtwc-spark", name: "Spark Model", seriesOrigin: "GT World Challenge", suggestedZone: "rearBumper", defaultScale: 0.13 },
  { id: "gtwc-sro", name: "SRO Motorsports Group", seriesOrigin: "GT World Challenge", suggestedZone: "frontBumper", defaultScale: 0.13 },
  { id: "gtwc-acc", name: "Assetto Corsa Competizione", seriesOrigin: "GT World Challenge", suggestedZone: "rearWing", defaultScale: 0.15 },
  { id: "gtwc-racb", name: "RACB", seriesOrigin: "GT World Challenge", suggestedZone: "frontBumper", defaultScale: 0.12 },
  { id: "gtwc-fanatec", name: "Fanatec", seriesOrigin: "GT World Challenge", suggestedZone: "rearWing", defaultScale: 0.16 },
  { id: "gtwc-elf", name: "Elf Racing Fuel", seriesOrigin: "GT World Challenge", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.13 },

  // ── 2. iRacing & Simracing Ecosystem (iracing.com/partners/) ──────────────────
  { id: "ir-iracing", name: "iRacing", seriesOrigin: "iRacing", suggestedZone: "rearWing", defaultScale: 0.16 },
  { id: "ir-fia", name: "FIA", seriesOrigin: "iRacing", suggestedZone: "frontBumper", defaultScale: 0.12 },
  { id: "ir-nascar", name: "NASCAR", seriesOrigin: "iRacing", suggestedZone: "hood", defaultScale: 0.15 },
  { id: "ir-indycar", name: "INDYCAR", seriesOrigin: "iRacing", suggestedZone: "rearWing", defaultScale: 0.15 },
  { id: "ir-woo", name: "World of Outlaws", seriesOrigin: "iRacing", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14 },
  { id: "ir-nlr", name: "Next Level Racing", seriesOrigin: "iRacing", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14 },
  { id: "ir-thrustmaster", name: "Thrustmaster", seriesOrigin: "iRacing", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14 },
  { id: "ir-dallara", name: "Dallara", seriesOrigin: "iRacing", suggestedZone: "frontBumper", defaultScale: 0.13 },
  { id: "ir-smi", name: "Speedway Motorsports", seriesOrigin: "iRacing", suggestedZone: "rearBumper", defaultScale: 0.14 },
  { id: "ir-tradingpaints", name: "Trading Paints", seriesOrigin: "iRacing", suggestedZone: "rearBumper", defaultScale: 0.14 },
  { id: "ir-garage61", name: "Garage 61", seriesOrigin: "iRacing", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.13 },
  { id: "ir-vrs", name: "Virtual Racing School (VRS)", seriesOrigin: "iRacing", suggestedZone: "hood", defaultScale: 0.14 },
  { id: "ir-simucube", name: "Simucube", seriesOrigin: "iRacing", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14 },
  { id: "ir-heusinkveld", name: "Heusinkveld", seriesOrigin: "iRacing", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14 },
  { id: "ir-moza", name: "MOZA Racing", seriesOrigin: "iRacing", suggestedZone: "hood", defaultScale: 0.15 },
  { id: "ir-asetek", name: "Asetek SimSports", seriesOrigin: "iRacing", suggestedZone: "rearWing", defaultScale: 0.15 },
  { id: "ir-simagic", name: "Simagic", seriesOrigin: "iRacing", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14 },
  { id: "ir-cubecontrols", name: "Cube Controls", seriesOrigin: "iRacing", suggestedZone: "frontBumper", defaultScale: 0.13 },
  { id: "ir-logitechg", name: "Logitech G", seriesOrigin: "iRacing", suggestedZone: "hood", defaultScale: 0.15 },
  { id: "ir-simlab", name: "Sim-Lab", seriesOrigin: "iRacing", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14 },
  { id: "ir-trakracer", name: "Trak Racer", seriesOrigin: "iRacing", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14 },
  { id: "ir-coachdave", name: "Coach Dave Academy", seriesOrigin: "iRacing", suggestedZone: "rearBumper", defaultScale: 0.14 },

  // ── 3. IMSA (imsa.com/partners + distintivos manuales IMSA sin recuadro blanco) ──
  { id: "imsa-official", name: "IMSA Oficial", seriesOrigin: "IMSA", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14 },
  { id: "imsa-gtp", name: "IMSA GTP", seriesOrigin: "IMSA", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14 },
  { id: "imsa-gtd-pro", name: "IMSA GTD PRO", seriesOrigin: "IMSA", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14 },
  { id: "imsa-gtd", name: "IMSA GTD", seriesOrigin: "IMSA", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14 },
  { id: "imsa-lmp2", name: "IMSA LMP2", seriesOrigin: "IMSA", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14 },
  { id: "imsa-weathertech", name: "WeatherTech", seriesOrigin: "IMSA", suggestedZone: "hood", defaultScale: 0.16 },
  { id: "imsa-michelin", name: "Michelin", seriesOrigin: "IMSA", suggestedZone: "frontBumper", mirrorSides: true, defaultScale: 0.13 },
  { id: "imsa-vpracing", name: "VP Racing", seriesOrigin: "IMSA", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.13 },
  { id: "imsa-brembo", name: "Brembo", seriesOrigin: "IMSA", suggestedZone: "frontBumper", mirrorSides: true, defaultScale: 0.12 },
  { id: "imsa-amd", name: "AMD", seriesOrigin: "IMSA", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.13 },
  { id: "imsa-oracle", name: "Oracle", seriesOrigin: "IMSA", suggestedZone: "rearWing", defaultScale: 0.16 },
  { id: "imsa-omp", name: "OMP", seriesOrigin: "IMSA", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.12 },
  { id: "imsa-hagerty", name: "Hagerty", seriesOrigin: "IMSA", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.13 },
  { id: "imsa-netjets", name: "NetJets", seriesOrigin: "IMSA", suggestedZone: "hood", defaultScale: 0.15 },
  { id: "imsa-gainbridge", name: "Gainbridge", seriesOrigin: "IMSA", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14 },
  { id: "imsa-racingoptics", name: "Racing Optics", seriesOrigin: "IMSA", suggestedZone: "frontBumper", defaultScale: 0.12 },
  { id: "imsa-tsm", name: "TSM Model", seriesOrigin: "IMSA", suggestedZone: "rearBumper", defaultScale: 0.13 },
  { id: "imsa-whelen", name: "Whelen Engineering", seriesOrigin: "IMSA", suggestedZone: "hood", defaultScale: 0.15 },
  { id: "imsa-konicaminolta", name: "Konica Minolta", seriesOrigin: "IMSA", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.15 },
  { id: "imsa-penske", name: "Team Penske", seriesOrigin: "IMSA", suggestedZone: "rearWing", defaultScale: 0.15 },
  { id: "imsa-prattmiller", name: "Pratt Miller", seriesOrigin: "IMSA", suggestedZone: "frontBumper", defaultScale: 0.13 },
  { id: "imsa-aoracing", name: "AO Racing", seriesOrigin: "IMSA", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14 },
  { id: "imsa-pfaff", name: "Pfaff Motorsports", seriesOrigin: "IMSA", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14 },

  // ── 4. FIA WEC & Endurance (fiawec.com/en/page/partenaires-1) ─────────────────
  { id: "wec-rolex", name: "Rolex", seriesOrigin: "FIA WEC", suggestedZone: "hood", defaultScale: 0.15 },
  { id: "wec-totalenergies", name: "TotalEnergies", seriesOrigin: "FIA WEC", suggestedZone: "hood", defaultScale: 0.15 },
  { id: "wec-dhl", name: "DHL", seriesOrigin: "FIA WEC", suggestedZone: "rearWing", defaultScale: 0.16 },
  { id: "wec-goodyear", name: "Goodyear", seriesOrigin: "FIA WEC", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14 },
  { id: "wec-crowdstrike", name: "CrowdStrike", seriesOrigin: "FIA WEC", suggestedZone: "hood", defaultScale: 0.15 },
  { id: "wec-motul", name: "Motul", seriesOrigin: "FIA WEC", suggestedZone: "frontBumper", mirrorSides: true, defaultScale: 0.13 },
  { id: "wec-bosch", name: "Bosch", seriesOrigin: "FIA WEC", suggestedZone: "frontBumper", defaultScale: 0.13 },
  { id: "wec-fiawec", name: "FIA WEC", seriesOrigin: "FIA WEC", suggestedZone: "rearBumper", defaultScale: 0.14 },
  { id: "wec-lemans", name: "24H Le Mans (ACO)", seriesOrigin: "FIA WEC", suggestedZone: "roof", defaultScale: 0.14 },
  { id: "wec-richardmille", name: "Richard Mille", seriesOrigin: "FIA WEC", suggestedZone: "hood", defaultScale: 0.14 },
  { id: "wec-afcorse", name: "AF Corse", seriesOrigin: "FIA WEC", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14 },
  { id: "wec-ironlynx", name: "Iron Lynx", seriesOrigin: "FIA WEC", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14 },
  { id: "wec-teamwrt", name: "Team WRT", seriesOrigin: "FIA WEC", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14 },
  { id: "wec-manthey", name: "Manthey Racing", seriesOrigin: "FIA WEC", suggestedZone: "rearWing", defaultScale: 0.15 },

  // ── 5. Neumáticos y Lubricantes ───────────────────────────────────────────────
  { id: "tl-bridgestone", name: "Bridgestone", seriesOrigin: "Neumáticos y Lubricantes", suggestedZone: "frontBumper", mirrorSides: true, defaultScale: 0.13 },
  { id: "tl-dunlop", name: "Dunlop", seriesOrigin: "Neumáticos y Lubricantes", suggestedZone: "frontBumper", mirrorSides: true, defaultScale: 0.13 },
  { id: "tl-yokohama", name: "Yokohama", seriesOrigin: "Neumáticos y Lubricantes", suggestedZone: "frontBumper", mirrorSides: true, defaultScale: 0.13 },
  { id: "tl-hankook", name: "Hankook", seriesOrigin: "Neumáticos y Lubricantes", suggestedZone: "rearWing", defaultScale: 0.15 },
  { id: "tl-falken", name: "Falken Tire", seriesOrigin: "Neumáticos y Lubricantes", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14 },
  { id: "tl-toyo", name: "Toyo Tires", seriesOrigin: "Neumáticos y Lubricantes", suggestedZone: "frontBumper", mirrorSides: true, defaultScale: 0.13 },
  { id: "tl-continental", name: "Continental", seriesOrigin: "Neumáticos y Lubricantes", suggestedZone: "frontBumper", mirrorSides: true, defaultScale: 0.13 },
  { id: "tl-kumho", name: "Kumho Tire", seriesOrigin: "Neumáticos y Lubricantes", suggestedZone: "frontBumper", mirrorSides: true, defaultScale: 0.13 },
  { id: "tl-bfgoodrich", name: "BFGoodrich", seriesOrigin: "Neumáticos y Lubricantes", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14 },
  { id: "tl-mobil1", name: "Mobil 1", seriesOrigin: "Neumáticos y Lubricantes", suggestedZone: "hood", defaultScale: 0.15 },
  { id: "tl-castrol", name: "Castrol EDGE", seriesOrigin: "Neumáticos y Lubricantes", suggestedZone: "hood", defaultScale: 0.15 },
  { id: "tl-shell", name: "Shell V-Power", seriesOrigin: "Neumáticos y Lubricantes", suggestedZone: "hood", defaultScale: 0.15 },
  { id: "tl-liquimoly", name: "Liqui Moly", seriesOrigin: "Neumáticos y Lubricantes", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14 },
  { id: "tl-petronas", name: "Petronas", seriesOrigin: "Neumáticos y Lubricantes", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.15 },
  { id: "tl-gulf", name: "Gulf Oil", seriesOrigin: "Neumáticos y Lubricantes", suggestedZone: "hood", defaultScale: 0.15 },
  { id: "tl-valvoline", name: "Valvoline", seriesOrigin: "Neumáticos y Lubricantes", suggestedZone: "hood", defaultScale: 0.15 },
  { id: "tl-ravenol", name: "Ravenol", seriesOrigin: "Neumáticos y Lubricantes", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14 },
  { id: "tl-redline", name: "Red Line Oil", seriesOrigin: "Neumáticos y Lubricantes", suggestedZone: "frontBumper", defaultScale: 0.13 },
  { id: "tl-repsol", name: "Repsol", seriesOrigin: "Neumáticos y Lubricantes", suggestedZone: "hood", defaultScale: 0.15 },
  { id: "tl-sunoco", name: "Sunoco Race Fuels", seriesOrigin: "Neumáticos y Lubricantes", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14 },

  // ── 6. Frenos, Suspensión, Llantas y Equipamiento Técnico ─────────────────────
  { id: "ft-apracing", name: "AP Racing", seriesOrigin: "Frenos y Técnica", suggestedZone: "frontBumper", mirrorSides: true, defaultScale: 0.12 },
  { id: "ft-alcon", name: "Alcon Brakes", seriesOrigin: "Frenos y Técnica", suggestedZone: "frontBumper", mirrorSides: true, defaultScale: 0.12 },
  { id: "ft-endless", name: "Endless", seriesOrigin: "Frenos y Técnica", suggestedZone: "frontBumper", mirrorSides: true, defaultScale: 0.12 },
  { id: "ft-ferodo", name: "Ferodo Racing", seriesOrigin: "Frenos y Técnica", suggestedZone: "frontBumper", mirrorSides: true, defaultScale: 0.12 },
  { id: "ft-pagid", name: "Pagid Racing", seriesOrigin: "Frenos y Técnica", suggestedZone: "frontBumper", mirrorSides: true, defaultScale: 0.12 },
  { id: "ft-ohlins", name: "Öhlins", seriesOrigin: "Frenos y Técnica", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.12 },
  { id: "ft-bilstein", name: "Bilstein", seriesOrigin: "Frenos y Técnica", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.13 },
  { id: "ft-kw", name: "KW Suspensions", seriesOrigin: "Frenos y Técnica", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.13 },
  { id: "ft-multimatic", name: "Multimatic", seriesOrigin: "Frenos y Técnica", suggestedZone: "rearBumper", defaultScale: 0.14 },
  { id: "ft-bbs", name: "BBS Motorsport", seriesOrigin: "Frenos y Técnica", suggestedZone: "frontBumper", mirrorSides: true, defaultScale: 0.12 },
  { id: "ft-ozracing", name: "OZ Racing", seriesOrigin: "Frenos y Técnica", suggestedZone: "frontBumper", mirrorSides: true, defaultScale: 0.12 },
  { id: "ft-enkei", name: "Enkei", seriesOrigin: "Frenos y Técnica", suggestedZone: "frontBumper", mirrorSides: true, defaultScale: 0.12 },
  { id: "ft-sparco", name: "Sparco", seriesOrigin: "Frenos y Técnica", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.13 },
  { id: "ft-alpinestars", name: "Alpinestars", seriesOrigin: "Frenos y Técnica", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.13 },
  { id: "ft-sabelt", name: "Sabelt", seriesOrigin: "Frenos y Técnica", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.12 },
  { id: "ft-recaro", name: "Recaro", seriesOrigin: "Frenos y Técnica", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.13 },
  { id: "ft-bell", name: "Bell Racing", seriesOrigin: "Frenos y Técnica", suggestedZone: "roof", defaultScale: 0.12 },
  { id: "ft-stilo", name: "Stilo", seriesOrigin: "Frenos y Técnica", suggestedZone: "roof", defaultScale: 0.12 },
  { id: "ft-arai", name: "Arai Helmet", seriesOrigin: "Frenos y Técnica", suggestedZone: "roof", defaultScale: 0.12 },
  { id: "ft-schuberth", name: "Schuberth", seriesOrigin: "Frenos y Técnica", suggestedZone: "roof", defaultScale: 0.12 },
  { id: "ft-akrapovic", name: "Akrapovič", seriesOrigin: "Frenos y Técnica", suggestedZone: "rearBumper", defaultScale: 0.14 },
  { id: "ft-motec", name: "MoTeC", seriesOrigin: "Frenos y Técnica", suggestedZone: "frontBumper", defaultScale: 0.12 },

  // ── 7. Automoción, Bebidas, Relojería y Tecnología ────────────────────────────
  { id: "at-nvidia", name: "NVIDIA", seriesOrigin: "Automoción y Tech", suggestedZone: "rearWing", defaultScale: 0.16 },
  { id: "at-intel", name: "Intel", seriesOrigin: "Automoción y Tech", suggestedZone: "hood", defaultScale: 0.14 },
  { id: "at-redbull", name: "Red Bull", seriesOrigin: "Automoción y Tech", suggestedZone: "hood", defaultScale: 0.16 },
  { id: "at-monster", name: "Monster Energy", seriesOrigin: "Automoción y Tech", suggestedZone: "hood", defaultScale: 0.16 },
  { id: "at-martini", name: "Martini Racing", seriesOrigin: "Automoción y Tech", suggestedZone: "hood", defaultScale: 0.15 },
  { id: "at-tagheuer", name: "TAG Heuer", seriesOrigin: "Automoción y Tech", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.13 },
  { id: "at-tissot", name: "Tissot", seriesOrigin: "Automoción y Tech", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.13 },
  { id: "at-oakley", name: "Oakley", seriesOrigin: "Automoción y Tech", suggestedZone: "frontBumper", defaultScale: 0.13 },
  { id: "at-puma", name: "Puma Motorsport", seriesOrigin: "Automoción y Tech", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.13 },
  { id: "at-playstation", name: "PlayStation", seriesOrigin: "Automoción y Tech", suggestedZone: "rearWing", defaultScale: 0.15 },
  { id: "at-granturismo", name: "Gran Turismo", seriesOrigin: "Automoción y Tech", suggestedZone: "rearWing", defaultScale: 0.15 },
  { id: "at-mercedesamg", name: "Mercedes-AMG", seriesOrigin: "Automoción y Tech", suggestedZone: "hood", defaultScale: 0.15 },
  { id: "at-ferrari", name: "Ferrari", seriesOrigin: "Automoción y Tech", suggestedZone: "hood", defaultScale: 0.14 },
  { id: "at-porsche", name: "Porsche Motorsport", seriesOrigin: "Automoción y Tech", suggestedZone: "rearWing", defaultScale: 0.16 },
  { id: "at-bmwm", name: "BMW M Motorsport", seriesOrigin: "Automoción y Tech", suggestedZone: "hood", defaultScale: 0.15 },
  { id: "at-audisport", name: "Audi Sport", seriesOrigin: "Automoción y Tech", suggestedZone: "hood", defaultScale: 0.15 },
  { id: "at-lamborghini", name: "Lamborghini Squadra Corse", seriesOrigin: "Automoción y Tech", suggestedZone: "hood", defaultScale: 0.15 },
  { id: "at-mclaren", name: "McLaren Racing", seriesOrigin: "Automoción y Tech", suggestedZone: "rearWing", defaultScale: 0.15 },
  { id: "at-astonmartin", name: "Aston Martin Racing", seriesOrigin: "Automoción y Tech", suggestedZone: "rearWing", defaultScale: 0.15 },
  { id: "at-toyotagazooracing", name: "Toyota Gazoo Racing", seriesOrigin: "Automoción y Tech", suggestedZone: "hood", defaultScale: 0.15 },
];

// ─────────────────────────────────────────────────────────────────────────────
// Local IndexedDB Store for User-Uploaded Sponsor Logos (PNG / SVG / WEBP)
// Zero server storage, zero quota cost, persists across reloads.
// ─────────────────────────────────────────────────────────────────────────────
const SPONSOR_IDB_NAME = "mmt_skins_sponsor_logos_v1";
const SPONSOR_IDB_STORE = "logos";

function openSponsorIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB no disponible"));
      return;
    }
    const req = indexedDB.open(SPONSOR_IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SPONSOR_IDB_STORE)) {
        db.createObjectStore(SPONSOR_IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Error abriendo IndexedDB"));
  });
}

export async function saveSponsorLogoToIdb(sponsorId: string, dataUrl: string): Promise<void> {
  const db = await openSponsorIdb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SPONSOR_IDB_STORE, "readwrite");
    tx.objectStore(SPONSOR_IDB_STORE).put(dataUrl, sponsorId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Error guardando logo"));
  });
}

export async function deleteSponsorLogoFromIdb(sponsorId: string): Promise<void> {
  const db = await openSponsorIdb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SPONSOR_IDB_STORE, "readwrite");
    tx.objectStore(SPONSOR_IDB_STORE).delete(sponsorId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Error eliminando logo"));
  });
}

export async function loadAllSponsorLogosFromIdb(): Promise<Record<string, string>> {
  try {
    const db = await openSponsorIdb();
    return await new Promise<Record<string, string>>((resolve) => {
      const tx = db.transaction(SPONSOR_IDB_STORE, "readonly");
      const store = tx.objectStore(SPONSOR_IDB_STORE);
      const out: Record<string, string> = {};
      const cursorReq = store.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          if (typeof cursor.value === "string") {
            out[String(cursor.key)] = cursor.value;
          }
          cursor.continue();
        } else {
          resolve(out);
        }
      };
      cursorReq.onerror = () => resolve(out);
    });
  } catch {
    return {};
  }
}
