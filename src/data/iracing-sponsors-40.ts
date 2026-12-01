import type { ZoneKey } from "../lib/skins/types";

export type SponsorSeriesOrigin = "GT World Challenge" | "iRacing" | "IMSA" | "FIA WEC";

export interface IracingSponsor40Item {
  id: string;
  name: string;
  seriesOrigin: SponsorSeriesOrigin;
  suggestedZone: ZoneKey;
  mirrorSides?: boolean;
  defaultScale: number;
}

export const IRACING_SPONSORS_40: IracingSponsor40Item[] = [
  // ── GT World Challenge Europe (gt-world-challenge-europe.com/about/partners) ──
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

  // ── iRacing (iracing.com/partners/) ─────────────────────────────────────────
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

  // ── IMSA (imsa.com/partners) ────────────────────────────────────────────────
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

  // ── FIA WEC (fiawec.com/en/page/partenaires-1) ─────────────────────────────
  { id: "wec-rolex", name: "Rolex", seriesOrigin: "FIA WEC", suggestedZone: "hood", defaultScale: 0.15 },
  { id: "wec-totalenergies", name: "TotalEnergies", seriesOrigin: "FIA WEC", suggestedZone: "hood", defaultScale: 0.15 },
  { id: "wec-dhl", name: "DHL", seriesOrigin: "FIA WEC", suggestedZone: "rearWing", defaultScale: 0.16 },
  { id: "wec-goodyear", name: "Goodyear", seriesOrigin: "FIA WEC", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14 },
  { id: "wec-crowdstrike", name: "CrowdStrike", seriesOrigin: "FIA WEC", suggestedZone: "hood", defaultScale: 0.15 },
  { id: "wec-motul", name: "Motul", seriesOrigin: "FIA WEC", suggestedZone: "frontBumper", mirrorSides: true, defaultScale: 0.13 },
  { id: "wec-bosch", name: "Bosch", seriesOrigin: "FIA WEC", suggestedZone: "frontBumper", defaultScale: 0.13 },
  { id: "wec-fiawec", name: "FIA WEC", seriesOrigin: "FIA WEC", suggestedZone: "rearBumper", defaultScale: 0.14 },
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
