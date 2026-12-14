import {
  computeBopScoreAndTier,
  formatDeltaSec,
  selectBestLapsByCategoryBrand,
  type BopBestLap,
  type BopLapRecord,
} from "./bop-scoring";

type SortMode = "az" | "time";

function sortSectionRows(section: HTMLElement, mode: SortMode): void {
  section.setAttribute("data-sort", mode);
  section.querySelectorAll<HTMLButtonElement>(".bop-sort-btn").forEach((btn) => {
    const active = btn.getAttribute("data-sort-mode") === mode;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  });

  const tbody = section.querySelector<HTMLTableSectionElement>("tbody");
  if (!tbody) return;
  const rows = Array.from(tbody.querySelectorAll<HTMLTableRowElement>(".bop-row"));

  rows.sort((a, b) => {
    if (mode === "time") {
      const aMs = Number(a.getAttribute("data-lap-ms"));
      const bMs = Number(b.getAttribute("data-lap-ms"));
      const aHas = Number.isFinite(aMs) && aMs > 0;
      const bHas = Number.isFinite(bMs) && bMs > 0;
      if (aHas && bHas && aMs !== bMs) return aMs - bMs;
      if (aHas !== bHas) return aHas ? -1 : 1;
    }
    const aBrand = a.getAttribute("data-brand") || "";
    const bBrand = b.getAttribute("data-brand") || "";
    const cmpBrand = aBrand.localeCompare(bBrand, "es");
    if (cmpBrand !== 0) return cmpBrand;
    const aCar = a.getAttribute("data-car") || "";
    const bCar = b.getAttribute("data-car") || "";
    return aCar.localeCompare(bCar, "es");
  });

  rows.forEach((r) => tbody.appendChild(r));
}

function bindSortControls(): void {
  document.querySelectorAll<HTMLElement>(".bop-section").forEach((section) => {
    section.querySelectorAll<HTMLButtonElement>(".bop-sort-btn").forEach((btn) => {
      if (btn.dataset.bound === "1") return;
      btn.dataset.bound = "1";
      btn.addEventListener("click", () => {
        const mode = btn.getAttribute("data-sort-mode") === "time" ? "time" : "az";
        sortSectionRows(section, mode);
      });
    });
  });
}

function applyBopPayload(data: {
  guildCount?: number;
  parsedLapsCount?: number;
  laps?: BopLapRecord[];
  bestByCategoryBrand?: Record<string, BopBestLap>;
}): void {
  const guildEl = document.getElementById("bopGuildCount");
  if (guildEl && Number(data.guildCount) > 0) {
    const n = Number(data.guildCount);
    guildEl.textContent = `${n} ${n === 1 ? "servidor" : "servidores"}`;
  }

  const activeTracksByCat: Record<string, string> = {};
  document.querySelectorAll<HTMLElement>(".bop-section[data-cat]").forEach((sec) => {
    const cat = sec.getAttribute("data-cat") || "";
    const trk = sec.getAttribute("data-track") || "";
    if (cat) activeTracksByCat[cat] = trk;
  });

  const laps = Array.isArray(data.laps) ? data.laps : [];
  const { bestByCatBrand, fastestByCat } = selectBestLapsByCategoryBrand(
    laps,
    activeTracksByCat,
    data.bestByCategoryBrand,
  );

  const stat = document.getElementById("bopDiscordStat");
  if (stat && Number(data.parsedLapsCount) > 0) {
    const gCount = Number(data.guildCount || 1);
    stat.textContent = `Mejores vueltas agregadas de Muntru Bot (${data.parsedLapsCount} registros · ${gCount} ${gCount === 1 ? "servidor" : "servidores"}, 0 D1).`;
  }

  document.querySelectorAll<HTMLElement>(".bop-ref-badge").forEach((badge) => {
    const cat = badge.getAttribute("data-ref-cat") || "";
    const ref = fastestByCat[cat];
    if (ref) {
      const target = badge.querySelector<HTMLElement>("[data-ref-text]") || badge;
      target.textContent = `Ref. ${cat} (3.4k iR): ${ref.lapFormatted}`;
      badge.style.color = "#34d399";
      badge.style.borderColor = "rgba(16,185,129,0.45)";
    }
  });

  document.querySelectorAll<HTMLElement>(".bop-section[data-cat]").forEach((section) => {
    const accent = section.style.getPropertyValue("--cat-accent") || "#10B981";
    section.querySelectorAll<HTMLElement>(".bop-row").forEach((row) => {
      const cat = row.getAttribute("data-cat") || "";
      const brand = row.getAttribute("data-brand") || "";
      const hit = bestByCatBrand[`${cat}::${brand}`];
      const ref = fastestByCat[cat];
      const lapCell = row.querySelector<HTMLElement>(".bop-lap-cell");
      const deltaCell = row.querySelector<HTMLElement>(".bop-delta-cell");
      const scoreCell = row.querySelector<HTMLElement>("[data-score-cell]");
      const tierCell = row.querySelector<HTMLElement>("[data-tier-cell]");

      if (!hit || !lapCell) return;

      row.setAttribute("data-lap-ms", String(hit.lapMs));
      lapCell.textContent = `${hit.lapFormatted}${hit.variant ? ` (${hit.variant})` : ""}`;
      lapCell.classList.add("is-live");

      if (ref) {
        const diffSec = (hit.lapMs - ref.lapMs) / 1000;
        const { deltaText, isRef } = formatDeltaSec(diffSec);
        const { bopScore, bopTier } = computeBopScoreAndTier(diffSec);

        if (deltaCell) {
          deltaCell.classList.remove("is-ref", "is-gap");
          row.classList.remove("is-ref-row");
          deltaCell.innerHTML = `<span class="bop-delta-pill">${deltaText}</span>`;
          deltaCell.classList.add(isRef ? "is-ref" : "is-gap");
          if (isRef) row.classList.add("is-ref-row");
        }

        if (scoreCell) {
          const width = Math.max(12, Math.min(100, bopScore));
          scoreCell.innerHTML = `
            <div class="bop-score-cell">
              <span class="bop-score">${bopScore}</span>
              <span class="bop-bar-wrap" aria-hidden="true">
                <span class="bop-bar-fill" style="width:${width}%;background:${accent};"></span>
              </span>
            </div>`;
        }

        if (tierCell) {
          tierCell.innerHTML = `<span class="bop-tier-pill is-tier-${bopTier.toLowerCase()}">${bopTier}</span>`;
        }
      }
    });

    if (section.getAttribute("data-sort") === "time") {
      sortSectionRows(section, "time");
    }
  });
}

export function initBopHydration(): void {
  bindSortControls();
  fetch("https://bot.muntru.me/api/bop/public", { mode: "cors" })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)
    .then((liveData) => {
      if (liveData && (Array.isArray(liveData.laps) || liveData.bestByCategoryBrand)) {
        applyBopPayload(liveData);
        return;
      }
      return fetch("/data/bop-laps-snapshot.json")
        .then((r) => (r.ok ? r.json() : null))
        .then((snap) => {
          if (snap) applyBopPayload(snap);
        })
        .catch(() => {});
    });
}
