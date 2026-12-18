import {
  cleanLapDisplay,
  computeBopScoreAndTier,
  filterLapsByScope,
  formatDeltaSec,
  normalizeTrackKey,
  selectBestLapsByCategoryBrand,
  type BopBestLap,
  type BopLapRecord,
  type BopTimeScope,
} from "./bop-scoring";

type SortMode = "az" | "time";

let cachedLaps: BopLapRecord[] = [];
let cachedFallbackBest: Record<string, BopBestLap> | undefined;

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

function renderSectionForTrack(section: HTMLElement, requestedTrack?: string): void {
  const cat = section.getAttribute("data-cat") || "";
  if (!cat) return;

  const scope: BopTimeScope = section.getAttribute("data-scope") === "history" ? "history" : "season";
  let scopedLaps = filterLapsByScope(cachedLaps, scope);
  const targetTrack = requestedTrack !== undefined ? requestedTrack : section.getAttribute("data-track") || "";
  let sel = selectBestLapsByCategoryBrand(
    scopedLaps,
    { [cat]: targetTrack },
    scope === "history" && !requestedTrack ? cachedFallbackBest : undefined,
  );
  // Season without any lap for this category: show the latest lap Muntru Bot recorded (histórico) instead of a calendar circuit.
  let historyFallback = false;
  if (scope === "season" && (sel.tracksByCat[cat] || []).length === 0) {
    const histSel = selectBestLapsByCategoryBrand(cachedLaps, { [cat]: targetTrack }, undefined);
    if ((histSel.tracksByCat[cat] || []).length > 0) {
      sel = histSel;
      historyFallback = true;
    }
  }
  const { bestByCatBrand, fastestByCat, selectedTrackByCat, tracksByCat } = sel;
  void historyFallback;

  const trackList = tracksByCat[cat] || [];
  const resolvedTrack =
    selectedTrackByCat[cat] || (trackList.length > 0 ? trackList[0].label : scope === "season" ? "Sin registro 2027 S1" : "Sin circuito activo");
  const resolvedKey = normalizeTrackKey(resolvedTrack);
  section.setAttribute("data-track", resolvedTrack);

  const trackTextEl = section.querySelector<HTMLElement>("[data-active-track-text]");
  if (trackTextEl) trackTextEl.textContent = resolvedTrack;
  const note = section.querySelector<HTMLElement>("[data-history-note]");
  if (note) note.classList.toggle("is-hidden", !historyFallback);
  const cardTrack = document.querySelector<HTMLElement>('[data-cat-track="' + cat + '"]');
  if (cardTrack) cardTrack.textContent = resolvedTrack;
  const cardCount = document.querySelector<HTMLElement>('[data-cat-count="' + cat + '"]');
  if (cardCount) {
    const rows = section.querySelectorAll<HTMLElement>(".bop-row");
    const timed = Array.from(rows).filter((r) => Boolean(bestByCatBrand[cat + "::" + (r.getAttribute("data-brand") || "")])).length;
    cardCount.textContent = timed + "/" + rows.length + " marcas con vuelta";
  }

  const picker = section.querySelector<HTMLElement>("[data-track-picker]");
  const select = section.querySelector<HTMLSelectElement>("[data-track-select]");
  if (picker && select) {
    if (trackList.length > 0) {
      picker.classList.remove("is-hidden");
      const currentKey = select.value;
      const sig = trackList.map((t) => `${t.key}:${t.brandCount}`).join("|");
      if (select.dataset.sig !== sig) {
        select.dataset.sig = sig;
        select.innerHTML = trackList
          .map(
            (t) =>
              `<option value="${t.key}">${t.label} (${t.brandCount} ${t.brandCount === 1 ? "marca" : "marcas"})</option>`,
          )
          .join("");
      }
      const matchOpt = trackList.find((t) => t.key === resolvedKey) || trackList.find((t) => t.key === currentKey) || trackList[0];
      if (matchOpt) select.value = matchOpt.key;
    } else {
      picker.classList.add("is-hidden");
    }
  }

  const ref = fastestByCat[cat] || null;
  const badge = section.querySelector<HTMLElement>(".bop-ref-badge");
  if (badge) {
    const target = badge.querySelector<HTMLElement>("[data-ref-text]") || badge;
    if (ref) {
      target.textContent = `Ref. ${cat} (3.4k iR): ${cleanLapDisplay(ref.lapFormatted, ref.lapMs)}`;
      badge.style.color = "#34d399";
      badge.style.borderColor = "rgba(16,185,129,0.45)";
    } else {
      target.textContent = "Ref. semana: sin registro";
      badge.style.color = "";
      badge.style.borderColor = "";
    }
  }

  const accent = section.style.getPropertyValue("--cat-accent") || "#10B981";
  section.querySelectorAll<HTMLElement>(".bop-row").forEach((row) => {
    const brand = row.getAttribute("data-brand") || "";
    const hit = bestByCatBrand[`${cat}::${brand}`];
    const lapCell = row.querySelector<HTMLElement>(".bop-lap-cell");
    const deltaCell = row.querySelector<HTMLElement>(".bop-delta-cell");
    const scoreCell = row.querySelector<HTMLElement>("[data-score-cell]");
    const tierCell = row.querySelector<HTMLElement>("[data-tier-cell]");

    row.classList.remove("is-ref-row");

    if (hit && lapCell) {
      row.setAttribute("data-lap-ms", String(hit.lapMs));
      lapCell.textContent = cleanLapDisplay(hit.lapFormatted, hit.lapMs);
      lapCell.classList.add("is-live");

      if (ref) {
        const diffSec = (hit.lapMs - ref.lapMs) / 1000;
        const { deltaText, isRef } = formatDeltaSec(diffSec);
        const { bopScore, bopTier } = computeBopScoreAndTier(diffSec);

        if (deltaCell) {
          deltaCell.classList.remove("is-ref", "is-gap");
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
      return;
    }

    // No lap for this brand on the selected track: reset cleanly without leaking previous track values
    row.setAttribute("data-lap-ms", "");
    if (lapCell) {
      lapCell.textContent = "Sin registro";
      lapCell.classList.remove("is-live");
    }
    if (deltaCell) {
      deltaCell.classList.remove("is-ref", "is-gap");
      deltaCell.textContent = "—";
    }
    const baseScore = Number(row.getAttribute("data-base-score"));
    if (scoreCell) {
      if (Number.isFinite(baseScore) && baseScore > 0) {
        const width = Math.max(12, Math.min(100, baseScore));
        scoreCell.innerHTML = `
          <div class="bop-score-cell">
            <span class="bop-score">${baseScore}</span>
            <span class="bop-bar-wrap" aria-hidden="true">
              <span class="bop-bar-fill" style="width:${width}%;background:${accent};"></span>
            </span>
          </div>`;
      } else {
        scoreCell.textContent = "—";
      }
    }
    const baseTier = (row.getAttribute("data-base-tier") || "").trim();
    if (tierCell) {
      tierCell.innerHTML = baseTier
        ? `<span class="bop-tier-pill is-tier-${baseTier.toLowerCase()}">${baseTier}</span>`
        : "—";
    }
  });

  if (section.getAttribute("data-sort") === "time") {
    sortSectionRows(section, "time");
  }
}

function bindControls(): void {
  document.querySelectorAll<HTMLElement>(".bop-section").forEach((section) => {
    section.querySelectorAll<HTMLButtonElement>(".bop-sort-btn").forEach((btn) => {
      if (btn.dataset.bound === "1") return;
      btn.dataset.bound = "1";
      btn.addEventListener("click", () => {
        const mode = btn.getAttribute("data-sort-mode") === "time" ? "time" : "az";
        sortSectionRows(section, mode);
      });
    });

    const select = section.querySelector<HTMLSelectElement>("[data-track-select]");
    if (select && select.dataset.bound !== "1") {
      select.dataset.bound = "1";
      select.addEventListener("change", () => {
        renderSectionForTrack(section, select.value);
      });
    }

    section.querySelectorAll<HTMLButtonElement>(".bop-scope-btn").forEach((btn) => {
      if (btn.dataset.bound === "1") return;
      btn.dataset.bound = "1";
      btn.addEventListener("click", () => {
        const nextScope: BopTimeScope = btn.getAttribute("data-scope-mode") === "history" ? "history" : "season";
        section.setAttribute("data-scope", nextScope);
        section.querySelectorAll<HTMLButtonElement>(".bop-scope-btn").forEach((b) => {
          const active = b.getAttribute("data-scope-mode") === nextScope;
          b.classList.toggle("is-active", active);
          b.setAttribute("aria-pressed", active ? "true" : "false");
        });
        renderSectionForTrack(section, "");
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

  const stat = document.getElementById("bopDiscordStat");
  if (stat && Number(data.parsedLapsCount) > 0) {
    const gCount = Number(data.guildCount || 1);
    stat.textContent = `Mejores vueltas agregadas de Muntru Bot (${data.parsedLapsCount} registros · ${gCount} ${gCount === 1 ? "servidor" : "servidores"}, 0 D1).`;
  }

  cachedLaps = Array.isArray(data.laps) ? data.laps : [];
  cachedFallbackBest = data.bestByCategoryBrand;

  // Fresh payload: pick each category's most recent bot track instead of the pre-rendered one.
  document.querySelectorAll<HTMLElement>(".bop-section[data-cat]").forEach((section) => {
    renderSectionForTrack(section, "");
  });
}

export function initBopHydration(): void {
  bindControls();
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
