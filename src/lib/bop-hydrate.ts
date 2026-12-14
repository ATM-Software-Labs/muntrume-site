export function initBopHydration(): void {
  fetch("https://bot.muntru.me/api/bop/public", { mode: "cors" })
    .then((r) => (r.ok ? r.json() : null))
    .then((data: any) => {
      if (!data) return;

      const guildEl = document.getElementById("bopGuildCount");
      if (guildEl && Number(data.guildCount) > 0) {
        const n = Number(data.guildCount);
        guildEl.textContent = `${n} ${n === 1 ? "servidor" : "servidores"}`;
      }

      const laps = Array.isArray(data.laps) ? data.laps : [];
      const bestByCatBrand: Record<string, { lapMs: number; lapFormatted: string; variant?: string }> =
        data.bestByCategoryBrand && typeof data.bestByCategoryBrand === "object"
          ? { ...data.bestByCategoryBrand }
          : {};
      const fastestByCat: Record<string, { lapMs: number; lapFormatted: string }> = {};

      laps.forEach((l: any) => {
        const cat = String(l.category || "GT3");
        const raw = String(l.rawLower || "");
        if (cat === "GT3" && /\b(valkyrie|lmh|499p|963|v-series|hybrid|arx)\b/i.test(raw)) return;
        if (cat === "GT3" && raw && !raw.includes("monza")) return;
        const key = `${cat}::${l.brand || ""}`;
        if (!bestByCatBrand[key] || l.lapMs < bestByCatBrand[key].lapMs) bestByCatBrand[key] = l;
      });

      Object.entries(bestByCatBrand).forEach(([key, hit]) => {
        const cat = key.split("::")[0] || "GT3";
        if (!hit || !Number.isFinite(hit.lapMs)) return;
        if (!fastestByCat[cat] || hit.lapMs < fastestByCat[cat].lapMs) {
          fastestByCat[cat] = { lapMs: hit.lapMs, lapFormatted: hit.lapFormatted };
        }
      });

      const stat = document.getElementById("bopDiscordStat");
      if (stat && data.parsedLapsCount > 0) {
        const gCount = Number(data.guildCount || 1);
        stat.textContent = `Mejores vueltas agregadas de Muntru Bot (${data.parsedLapsCount} registros · ${gCount} ${gCount === 1 ? "servidor" : "servidores"}, 0 D1).`;
      }

      document.querySelectorAll<HTMLElement>(".bop-ref-badge").forEach((badge) => {
        const cat = badge.getAttribute("data-ref-cat") || "";
        const ref = fastestByCat[cat];
        if (ref) {
          badge.textContent = `Ref. ${cat} (3.4k iR): ${ref.lapFormatted}`;
          badge.style.color = "#34d399";
          badge.style.borderColor = "rgba(16,185,129,0.45)";
        }
      });

      document.querySelectorAll<HTMLElement>(".bop-row").forEach((row) => {
        const cat = row.getAttribute("data-cat") || "";
        const brand = row.getAttribute("data-brand") || "";
        const hit = bestByCatBrand[`${cat}::${brand}`];
        const ref = fastestByCat[cat];
        const lapCell = row.querySelector<HTMLElement>(".bop-lap-cell");
        const deltaCell = row.querySelector<HTMLElement>(".bop-delta-cell");
        if (hit && lapCell) {
          lapCell.textContent = `${hit.lapFormatted}${hit.variant ? ` (${hit.variant})` : ""}`;
          lapCell.classList.add("is-live");
          if (deltaCell && ref) {
            const diffSec = (hit.lapMs - ref.lapMs) / 1000;
            deltaCell.classList.remove("is-ref", "is-gap");
            row.classList.remove("is-ref-row");
            if (diffSec <= 0.0005) {
              deltaCell.innerHTML = `<span class="bop-delta-pill">REF</span>`;
              deltaCell.classList.add("is-ref");
              row.classList.add("is-ref-row");
            } else {
              deltaCell.innerHTML = `<span class="bop-delta-pill">+${diffSec.toFixed(3)}s</span>`;
              deltaCell.classList.add("is-gap");
            }
          }
        }
      });
    })
    .catch(() => {});
}
