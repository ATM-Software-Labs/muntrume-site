/**
 * Muntrume Motorsport · Guided Skins Assistant & Local Command Parser.
 * Standalone, zero-dependency, guest-first module (no external calls, no secrets).
 */

export type SkinsLang = "es" | "ca" | "en" | "fr" | "pt" | "it" | "de";

export interface CommandResult {
  ok: boolean;
  command: string;
  action: "fix" | "guides_off" | "styles_audit" | "alpha_check" | "spec_bypass" | "bleed" | "check_car" | "help";
  value?: string | number;
  message: string;
  undoable: boolean;
}

export const AMG_GHOST_LINES_COPY: Record<SkinsLang, { title: string; summary: string; steps: string[] }> = {
  es: {
    title: "Líneas amarillas fantasma en Mercedes-AMG GT3 (2020)",
    summary: "Oculta capas guía, expande el color base fuera de las islas UV y limpia el canal alpha antes de exportar a .tga.",
    steps: [
      "Oculta Wireframe, UV Grid y cualquier máscara amarilla.",
      "Expande el color base 4–8 px fuera de cada isla UV (bleed).",
      "Revisa el canal alpha residual y mipmaps en el .tga (24/32 bits).",
      "Verifica el spec map en la misma resolución (2048 o 4096).",
    ],
  },
  ca: {
    title: "Línies grogues fantasma en Mercedes-AMG GT3 (2020)",
    summary: "Amaga les capes guia, expandeix el color base fora de les illes UV i neteja el canal alpha abans d'exportar a .tga.",
    steps: [
      "Amaga Wireframe, UV Grid i qualsevol màscara groga.",
      "Expandeix el color base 4–8 px fora de cada illa UV (bleed).",
      "Revisa el canal alpha residual i els mipmaps al .tga (24/32 bits).",
      "Verifica el spec map a la mateixa resolució (2048 o 4096).",
    ],
  },
  en: {
    title: "Ghost yellow lines on Mercedes-AMG GT3 (2020)",
    summary: "Hide guide layers, bleed the base color outside UV islands, and clean residual alpha before exporting to .tga.",
    steps: [
      "Hide Wireframe, UV Grid, and any yellow mask layers.",
      "Bleed the base color 4–8 px outside each UV island.",
      "Check residual alpha channel and mipmaps in the .tga (24/32-bit).",
      "Confirm the spec map matches the same resolution (2048 or 4096).",
    ],
  },
  fr: {
    title: "Lignes jaunes fantômes sur Mercedes-AMG GT3 (2020)",
    summary: "Masquez les calques guides, étendez la couleur de base hors des îlots UV et nettoyez le canal alpha avant l'export .tga.",
    steps: [
      "Masquez Wireframe, UV Grid et tout masque jaune.",
      "Étendez la couleur de base de 4–8 px autour de chaque îlot UV (bleed).",
      "Vérifiez le canal alpha résiduel et les mipmaps du .tga (24/32 bits).",
      "Vérifiez que la spec map a la même résolution (2048 ou 4096).",
    ],
  },
  pt: {
    title: "Linhas amarelas fantasma no Mercedes-AMG GT3 (2020)",
    summary: "Oculte camadas guia, expanda a cor base fora das ilhas UV e limpe o canal alpha antes de exportar para .tga.",
    steps: [
      "Oculte Wireframe, UV Grid e qualquer máscara amarela.",
      "Expanda a cor base 4–8 px fora de cada ilha UV (bleed).",
      "Verifique o canal alpha residual e mipmaps no .tga (24/32 bits).",
      "Confirme se o spec map está na mesma resolução (2048 ou 4096).",
    ],
  },
  it: {
    title: "Linee gialle fantasma su Mercedes-AMG GT3 (2020)",
    summary: "Nascondi i livelli guida, estendi il colore base fuori dalle isole UV e pulisci il canale alpha prima di esportare in .tga.",
    steps: [
      "Nascondi Wireframe, UV Grid e qualsiasi maschera gialla.",
      "Estendi il colore base di 4–8 px fuori da ogni isola UV (bleed).",
      "Controlla il canale alpha residuo e i mipmap nel .tga (24/32 bit).",
      "Verifica che la spec map abbia la stessa risoluzione (2048 o 4096).",
    ],
  },
  de: {
    title: "Gelbe Geisterlinien beim Mercedes-AMG GT3 (2020)",
    summary: "Blende Hilfsebenen aus, erweitere die Grundfarbe über UV-Inseln hinaus und bereinige den Alpha-Kanal vor dem .tga-Export.",
    steps: [
      "Wireframe, UV Grid und gelbe Maskenebenen ausblenden.",
      "Grundfarbe 4–8 px über jede UV-Insel hinaus erweitern (Bleed).",
      "Restlichen Alpha-Kanal und Mipmaps in der .tga-Datei (24/32 Bit) prüfen.",
      "Sicherstellen, dass die Spec Map dieselbe Auflösung hat (2048 oder 4096).",
    ],
  },
};

export function parseSkinsCommand(raw: string): CommandResult {
  const input = String(raw || "").trim();
  const lower = input.toLowerCase();

  if (lower === "/fix" || lower === "/fix yellow-lines") {
    return {
      ok: true,
      command: input,
      action: "fix",
      message: "Auto-diagnóstico Mercedes-AMG GT3 listo: ocultar 'Car Patterns' / 'Wireframe' / 'Turn Off Before Exporting', limpiar Layer Styles heredados, aplicar bleed 6 px y revisar Alpha/spec map.",
      undoable: true,
    };
  }
  if (lower === "/guides off") {
    return { ok: true, command: input, action: "guides_off", message: "Capas guía marcadas como ocultas antes de exportar.", undoable: true };
  }
  if (lower === "/styles audit") {
    return { ok: true, command: input, action: "styles_audit", message: "Revisión de estilos completada: comprueba sombras/trazos ocultos en capas de color.", undoable: false };
  }
  if (lower === "/alpha check") {
    return { ok: true, command: input, action: "alpha_check", message: "Verificación alpha programada: usa 24 bits opaco si no necesitas transparencia.", undoable: false };
  }
  if (lower === "/spec bypass") {
    return { ok: true, command: input, action: "spec_bypass", message: "Spec map omitido temporalmente para aislar artefactos en el diffuse.", undoable: true };
  }
  if (lower.indexOf("/bleed ") === 0) {
    const px = parseInt(input.slice(7).trim(), 10);
    if (isNaN(px) || px < 0 || px > 32) {
      return { ok: false, command: input, action: "bleed", message: "Uso: /bleed <0-32> (recomendado: 4 a 8 px).", undoable: false };
    }
    return { ok: true, command: input, action: "bleed", value: px, message: `Bleed configurado a ${px} px en bordes de isla UV.`, undoable: true };
  }
  if (lower.indexOf("/check ") === 0) {
    const carId = input.slice(7).trim();
    if (!carId) {
      return { ok: false, command: input, action: "check_car", message: "Uso: /check <car-id>.", undoable: false };
    }
    const isAmg = /mercedes|amg/i.test(carId);
    const msg = isAmg
      ? `${carId}: activa /guides off, /bleed 6 y /alpha check antes de exportar .tga.`
      : `${carId}: revisa resolución 2048/4096 y oculta guías antes de exportar .tga.`;
    return { ok: true, command: input, action: "check_car", value: carId, message: msg, undoable: false };
  }

  return {
    ok: false,
    command: input,
    action: "help",
    message: "Comandos: /fix, /guides off, /styles audit, /alpha check, /spec bypass, /bleed <px>, /check <car-id>.",
    undoable: false,
  };
}
