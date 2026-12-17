/**
 * Additive browser controller for Guided AI Livery Direction, Safe Logo Placement & Free iRacing Export
 * on skins.muntru.me. Does NOT modify studio-app.ts (0 D1 reads, 100% local/free).
 */
import {
  buildGuidedLiveryPrompt,
  mirrorLogoPositionSafely,
  normalizeSafeLogoTransform,
} from "./guided-ai-core.mjs";

function setInputValue(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null, val: string) {
  if (!el) return;
  el.value = val;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

function findRotationInput(): HTMLInputElement | null {
  const editor = document.getElementById("skDecalEditor");
  if (!editor) return null;
  const candidates = Array.from(editor.querySelectorAll<HTMLInputElement>("input[type='range'], input[type='number']"));
  return (
    candidates.find((inp) => {
      const label = (inp.closest("label")?.textContent || inp.getAttribute("aria-label") || inp.id || "").toLowerCase();
      return /rot|ángul|angul|deg|giro/.test(label) || (Number(inp.min) <= -180 && Number(inp.max) >= 180);
    }) || null
  );
}

function findPosXInput(): HTMLInputElement | null {
  const editor = document.getElementById("skDecalEditor");
  if (!editor) return null;
  const candidates = Array.from(editor.querySelectorAll<HTMLInputElement>("input[type='range'], input[type='number']"));
  return (
    candidates.find((inp) => {
      const label = (inp.closest("label")?.textContent || inp.getAttribute("aria-label") || inp.id || "").toLowerCase();
      return /\bx\b|horiz|pos.*x/.test(label);
    }) || null
  );
}

export function initGuidedAiAssistant() {
  const root = document.getElementById("mmtSkinsStudio");
  if (!root || root.dataset.guidedAiReady === "1") return;
  root.dataset.guidedAiReady = "1";

  const styleSel = document.getElementById("skGuidedStyle") as HTMLSelectElement | null;
  const paletteSel = document.getElementById("skGuidedPalette") as HTMLSelectElement | null;
  const zonesSel = document.getElementById("skGuidedZones") as HTMLSelectElement | null;
  const textOnlyChk = document.getElementById("skGuidedTextOnly") as HTMLInputElement | null;
  const applyGuidedBtn = document.getElementById("skGuidedApplyBtn") as HTMLButtonElement | null;
  const applyGuidedAiBtn = document.getElementById("skGuidedApplyAiBtn") as HTMLButtonElement | null;
  const teamTextOnlyBtn = document.getElementById("skQuickAddTeamTextBtn") as HTMLButtonElement | null;
  const statusEl = document.getElementById("skGuidedStatus");

  const setStatus = (msg: string) => {
    if (statusEl) statusEl.textContent = msg;
  };

  const buildAndFillPrompt = () => {
    const promptEl = document.getElementById("skGeminiPrompt") as HTMLTextAreaElement | null;
    const includeLogosChk = document.getElementById("skAiIncludeLogos") as HTMLInputElement | null;
    const textOnly = Boolean(textOnlyChk?.checked);
    const prompt = buildGuidedLiveryPrompt({
      style: styleSel?.value || "endurance",
      palette: paletteSel?.value || "muntrume",
      zones: zonesSel?.value || "centerSplit",
      textOnlyNoLogo: textOnly,
      customNote: "",
    });
    setInputValue(promptEl, prompt);
    if (includeLogosChk) {
      includeLogosChk.checked = !textOnly;
      includeLogosChk.dispatchEvent(new Event("change", { bubbles: true }));
    }
    return { prompt, textOnly };
  };

  applyGuidedBtn?.addEventListener("click", () => {
    const { textOnly } = buildAndFillPrompt();
    const vecBtn = document.getElementById("skVectorFreeBtn") as HTMLButtonElement | null;
    vecBtn?.click();
    setStatus(textOnly ? "Dirección aplicada en local (solo letras del equipo, 0 coste)." : "Dirección aplicada en local (vector libre, 0 coste).");
  });

  applyGuidedAiBtn?.addEventListener("click", () => {
    buildAndFillPrompt();
    const aiBtn = document.getElementById("skGeminiDesignBtn") as HTMLButtonElement | null;
    aiBtn?.click();
    setStatus("Prompt guiado enviado a capa IA gratuita.");
  });

  // 1-click Team Lettering without icon/logo
  const addTeamLettering = () => {
    const textInp = document.getElementById("skCustomTextInput") as HTMLInputElement | null;
    const colorInp = document.getElementById("skCustomTextColor") as HTMLInputElement | null;
    const addBtn = document.getElementById("skAddTextDecal") as HTMLButtonElement | null;
    if (textInp) setInputValue(textInp, "MUNTRUME MOTORSPORT");
    if (colorInp) setInputValue(colorInp, "#f8fafc");
    addBtn?.click();
    setStatus("Letras MUNTRUME MOTORSPORT añadidas sin icono en zona libre.");
  };
  teamTextOnlyBtn?.addEventListener("click", addTeamLettering);
  document.getElementById("skDecalTeamTextOnlyBtn")?.addEventListener("click", addTeamLettering);

  // Quick Rotation presets (0, -90, +90, 180) with safe normalization
  document.querySelectorAll<HTMLButtonElement>("[data-safe-rot]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetRot = Number(btn.dataset.safeRot || "0");
      const safe = normalizeSafeLogoTransform({ rotation: targetRot, isTextOrWordmark: true });
      const rotInp = findRotationInput();
      if (rotInp) {
        setInputValue(rotInp, String(safe.rotation));
        setStatus(`Rotación ajustada a ${safe.rotation}° (texto protegido sin inversión).`);
      } else {
        setStatus("Selecciona primero un logo o texto en la lista de capas para rotarlo.");
      }
    });
  });

  // Safe Mirror L <-> R without inverting text lettering
  document.getElementById("skSafeMirrorLogoBtn")?.addEventListener("click", () => {
    const xInp = findPosXInput();
    const rotInp = findRotationInput();
    if (!xInp) {
      setStatus("Selecciona primero un logo o texto en la lista de capas para aplicar espejo seguro.");
      return;
    }
    const maxVal = Number(xInp.max || "1") || 1;
    const normX = maxVal > 1 ? Number(xInp.value || "0") / maxVal : Number(xInp.value || "0.5");
    const curRot = rotInp ? Number(rotInp.value || "0") : 0;
    const mirrored = mirrorLogoPositionSafely({ x: normX, rotation: curRot, isTextOrWordmark: true });
    const nextX = maxVal > 1 ? Math.round(mirrored.x * maxVal) : mirrored.x;
    setInputValue(xInp, String(nextX));
    if (rotInp) setInputValue(rotInp, String(mirrored.rotation));
    setStatus(`Espejo seguro aplicado (X=${Math.round(mirrored.x * 100)}%, rotación ${mirrored.rotation}°, texto legible).`);
  });

  // Free iRacing Quick Export & Studio 3D Preview shortcuts
  document.getElementById("skQuickExportTgaBtn")?.addEventListener("click", () => {
    (document.getElementById("skExportTgaBtn") as HTMLButtonElement | null)?.click();
  });
  document.getElementById("skQuickExportSpecBtn")?.addEventListener("click", () => {
    (document.getElementById("skExportSpecBtn") as HTMLButtonElement | null)?.click();
  });
  document.getElementById("skQuickStudioPreviewBtn")?.addEventListener("click", () => {
    (document.querySelector<HTMLButtonElement>('[data-view-mode="3d"]'))?.click();
  });
}
