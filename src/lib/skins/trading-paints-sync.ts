/**
 * Additive client bridge for `skins.muntru.me` -> `#designs-and-liveries` via `bot.muntru.me/api/liveries/publish`.
 * Keeps `src/lib/skins/studio-app.ts` 100% untouched, stores 0 secrets in client, and uses 0 Cloudflare D1 reads.
 */

const PUBLISH_ENDPOINT = "https://bot.muntru.me/api/liveries/publish";

function readSelectedCarLabel(): string {
  const sel = document.getElementById("skCarSelect") as HTMLSelectElement | null;
  if (sel && sel.selectedOptions && sel.selectedOptions[0]) {
    return sel.selectedOptions[0].textContent?.trim() || sel.value || "iRacing";
  }
  return "iRacing";
}

function readLiveryTitle(): string {
  const nameInput =
    (document.getElementById("skProjectName") as HTMLInputElement | null) ||
    (document.getElementById("skLiveryTitle") as HTMLInputElement | null);
  const val = nameInput?.value?.trim();
  return val || `Livery ${readSelectedCarLabel()}`;
}

function mountTradingPaintsPublishBox(): void {
  if (document.getElementById("skDesignsPublishBox")) return;
  const anchor =
    document.getElementById("skTradingPaintsGuide") ||
    document.getElementById("skExportTgaBtn")?.parentElement;
  if (!anchor) return;

  const box = document.createElement("div");
  box.id = "skDesignsPublishBox";
  box.style.cssText =
    "margin-top:12px;padding:12px;border-radius:10px;border:1px solid rgba(148,163,184,0.25);background:rgba(15,23,42,0.45);display:grid;gap:8px;";

  box.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
      <strong style="font-size:12.5px;">Publicar en #designs-and-liveries (Discord)</strong>
      <span style="font-size:11px;opacity:.75;">Deduplicado · 0 D1</span>
    </div>
    <div style="display:grid;grid-template-columns:1fr auto;gap:6px;">
      <input
        id="skTpShowroomUrl"
        type="url"
        placeholder="https://www.tradingpaints.com/showroom/view/..."
        style="min-width:0;padding:7px 10px;border-radius:8px;border:1px solid rgba(148,163,184,0.28);background:rgba(2,6,23,0.65);color:inherit;font-size:12px;"
      />
      <select
        id="skTpSeriesSelect"
        aria-label="Serie"
        style="padding:7px 10px;border-radius:8px;border:1px solid rgba(148,163,184,0.28);background:rgba(2,6,23,0.65);color:inherit;font-size:12px;"
      >
        <option value="GT Sprint">GT Sprint</option>
        <option value="IMSA">IMSA</option>
        <option value="GT4">GT4</option>
      </select>
    </div>
    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
      <button
        type="button"
        id="skPublishDesignsBtn"
        class="sk-btn sk-btn-sm"
        style="cursor:pointer;"
      >
        Publicar ficha en #designs-and-liveries
      </button>
      <span id="skPublishDesignsStatus" style="font-size:11.5px;opacity:.85;"></span>
    </div>
  `;

  anchor.insertAdjacentElement("afterend", box);

  const btn = document.getElementById("skPublishDesignsBtn") as HTMLButtonElement | null;
  const statusEl = document.getElementById("skPublishDesignsStatus") as HTMLElement | null;
  const urlInput = document.getElementById("skTpShowroomUrl") as HTMLInputElement | null;
  const seriesSel = document.getElementById("skTpSeriesSelect") as HTMLSelectElement | null;

  btn?.addEventListener("click", async () => {
    if (!statusEl || !btn) return;
    const tpUrl = urlInput?.value?.trim() || "";
    if (tpUrl && !/^https:\/\/(?:www\.)?tradingpaints\.com\//i.test(tpUrl)) {
      statusEl.textContent = "Introduce una URL válida de tradingpaints.com (o déjalo vacío).";
      return;
    }
    btn.disabled = true;
    statusEl.textContent = "Publicando en #designs-and-liveries...";
    try {
      const res = await fetch(PUBLISH_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          car: readSelectedCarLabel(),
          title: readLiveryTitle(),
          series: seriesSel?.value || "GT Sprint",
          tradingPaintsUrl: tpUrl || undefined,
          mode: "skins.muntru.me",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (data?.ok && data?.skipped && data?.reason === "duplicate_livery") {
        statusEl.textContent = "Ya estaba publicada en #designs-and-liveries (sin duplicar).";
      } else if (data?.ok && data?.updated) {
        statusEl.textContent = "Ficha actualizada en #designs-and-liveries con el enlace de Trading Paints.";
      } else if (data?.ok && data?.published) {
        statusEl.textContent = "Publicada en #designs-and-liveries.";
      } else {
        statusEl.textContent = `No se pudo publicar (${data?.reason || data?.error || res.status}).`;
      }
    } catch {
      statusEl.textContent = "Error de conexión con bot.muntru.me.";
    } finally {
      btn.disabled = false;
    }
  });
}

export function initTradingPaintsSync(): void {
  mountTradingPaintsPublishBox();
  // Also re-mount if the Export tab re-renders #skTradingPaintsGuide dynamically
  const exportBtn = document.getElementById("skExportTgaBtn");
  if (exportBtn && exportBtn.dataset.tpSyncBound !== "1") {
    exportBtn.dataset.tpSyncBound = "1";
    exportBtn.addEventListener("click", () => {
      window.setTimeout(mountTradingPaintsPublishBox, 250);
    });
  }
}
