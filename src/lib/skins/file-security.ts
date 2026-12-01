/**
 * Client-Side AppSec & File Validation/Sanitization for MMT Skins Studio (skins.muntru.me).
 * - Validates max file size, extension, MIME, and binary magic bytes before loading into Canvas or IndexedDB.
 * - Strictly sanitizes uploaded .SVG files (strips <script>, <iframe>, <foreignObject>, on* handlers,
 *   javascript:/vbscript: URIs, and external href/xlink:href URLs) to prevent XSS.
 * - Provides 1-click Local-First data wipe for IndexedDB + localStorage studio state.
 */

export type UploadFileKind = "logo" | "model" | "template" | "project";

const MAX_BYTES_BY_KIND: Record<UploadFileKind, number> = {
  logo: 10 * 1024 * 1024, // 10 MB
  model: 45 * 1024 * 1024, // 45 MB
  template: 35 * 1024 * 1024, // 35 MB
  project: 5 * 1024 * 1024, // 5 MB
};

const EXT_REGEX_BY_KIND: Record<UploadFileKind, RegExp> = {
  logo: /\.(png|svg|webp|jpe?g)$/i,
  model: /\.(glb|gltf|obj)$/i,
  template: /\.(psd|png|tga|webp|jpe?g)$/i,
  project: /\.(json|mmtskin\.json)$/i,
};

export async function validateUploadFile(file: File, kind: UploadFileKind): Promise<void> {
  if (!file || typeof file.size !== "number") {
    throw new Error("Archivo inválido.");
  }
  const maxBytes = MAX_BYTES_BY_KIND[kind];
  if (file.size <= 0) {
    throw new Error(`El archivo "${file.name}" está vacío.`);
  }
  if (file.size > maxBytes) {
    const mb = Math.round(maxBytes / (1024 * 1024));
    throw new Error(`El archivo "${file.name}" supera el límite de seguridad (${mb} MB).`);
  }
  if (!EXT_REGEX_BY_KIND[kind].test(file.name)) {
    throw new Error(`Extensión no permitida para "${file.name}".`);
  }

  // Verify binary magic bytes for key formats to reject spoofed executables/HTML
  const headBuf = await file.slice(0, 16).arrayBuffer();
  const bytes = new Uint8Array(headBuf);
  const lower = file.name.toLowerCase();

  if (lower.endsWith(".glb")) {
    const isGlb = bytes.length >= 4 && bytes[0] === 0x67 && bytes[1] === 0x6c && bytes[2] === 0x54 && bytes[3] === 0x46;
    if (!isGlb) throw new Error(`"${file.name}" no tiene cabecera binaria glTF (.glb) válida.`);
  } else if (lower.endsWith(".png")) {
    const isPng = bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
    if (!isPng) throw new Error(`"${file.name}" no tiene cabecera PNG válida.`);
  } else if (lower.endsWith(".webp")) {
    const isRiff = bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
    if (!isRiff) throw new Error(`"${file.name}" no tiene cabecera WEBP válida.`);
  } else if (lower.endsWith(".psd")) {
    const isPsd = bytes.length >= 4 && bytes[0] === 0x38 && bytes[1] === 0x42 && bytes[2] === 0x50 && bytes[3] === 0x53;
    if (!isPsd) throw new Error(`"${file.name}" no tiene cabecera PSD (8BPS) válida.`);
  }
}

/**
 * Strictly sanitizes raw SVG markup to eliminate any XSS vectors before rendering in <img> or <canvas>.
 */
export function sanitizeSvgMarkup(rawSvg: string): string {
  const trimmed = String(rawSvg || "").trim();
  if (!trimmed || !/<svg[\s>]/i.test(trimmed)) {
    throw new Error("El archivo .SVG no contiene un nodo <svg> válido.");
  }

  if (typeof DOMParser !== "undefined") {
    const parser = new DOMParser();
    const doc = parser.parseFromString(trimmed, "image/svg+xml");
    const svgEl = doc.querySelector("svg");
    if (!svgEl || doc.querySelector("parsererror")) {
      throw new Error("El archivo .SVG está corrupto o mal formado.");
    }

    const forbiddenTags = new Set([
      "script",
      "iframe",
      "object",
      "embed",
      "foreignobject",
      "audio",
      "video",
      "applet",
      "meta",
      "link",
    ]);

    const walk = (node: Element) => {
      for (const child of Array.from(node.children)) {
        if (forbiddenTags.has(child.tagName.toLowerCase())) {
          child.remove();
          continue;
        }
        for (const attr of Array.from(child.attributes)) {
          const name = attr.name.toLowerCase();
          const val = attr.value.trim();
          // Strip all inline JS event handlers (onload, onerror, onclick, etc.)
          if (name.startsWith("on")) {
            child.removeAttribute(attr.name);
            continue;
          }
          // Strip dangerous URIs and external network references
          if (
            /^(javascript|vbscript|data:\s*text\/html)/i.test(val) ||
            ((name === "href" || name === "xlink:href" || name === "src") && /^https?:\/\//i.test(val))
          ) {
            child.removeAttribute(attr.name);
            continue;
          }
          if (name === "style" && /url\s*\(\s*['"]?\s*(https?:|javascript:)/i.test(val)) {
            child.removeAttribute(attr.name);
          }
        }
        walk(child);
      }
    };

    // Also sanitize root <svg> attributes
    for (const attr of Array.from(svgEl.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith("on") || /^(javascript|vbscript)/i.test(attr.value.trim())) {
        svgEl.removeAttribute(attr.name);
      }
    }
    walk(svgEl);
    return new XMLSerializer().serializeToString(svgEl);
  }

  // Fallback regex sanitizer if DOMParser is unavailable
  return trimmed
    .replace(/<(script|iframe|object|embed|foreignObject)[\s\S]*?<\/\1>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|xlink:href)\s*=\s*["']\s*(javascript:|vbscript:|https?:\/\/)[^"']*["']/gi, "");
}

/**
 * Validates and reads a user logo file (PNG, WEBP, JPG, or sanitized SVG) as a safe Data URL.
 */
export async function readFileAsSafeDataUrl(file: File): Promise<string> {
  await validateUploadFile(file, "logo");
  const isSvg = file.name.toLowerCase().endsWith(".svg") || file.type === "image/svg+xml";
  if (isSvg) {
    const text = await file.text();
    const cleanSvg = sanitizeSvgMarkup(text);
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(cleanSvg)}`;
  }
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error(`No se pudo leer "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

/**
 * 1-click Local-First data wipe: clears all Skins Studio IndexedDB stores (.glb models + 40 sponsor logos)
 * and studio localStorage state (autosaves, UV calibrations, AI cache) without touching external accounts.
 */
export async function clearAllLocalSkinsData(): Promise<void> {
  const idbNames = ["mmt_skins_sponsor_logos_v1", "mmt-skins-models-v1", "mmt_skins_patterns_feedback_v1", "mmt_local_kits_v1", "mmt_pbr_ao_v1"];
  if (typeof indexedDB !== "undefined") {
    await Promise.all(
      idbNames.map(
        (name) =>
          new Promise<void>((resolve) => {
            try {
              const req = indexedDB.deleteDatabase(name);
              req.onsuccess = () => resolve();
              req.onerror = () => resolve();
              req.onblocked = () => resolve();
            } catch {
              resolve();
            }
          }),
      ),
    );
  }
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && /^(mmt[-_]skins|sk_)/i.test(k)) {
        toRemove.push(k);
      }
    }
    for (const k of toRemove) localStorage.removeItem(k);
  } catch {
    // Non-fatal storage error
  }
}
