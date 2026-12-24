/**
 * MMT Sync — Car Brand SVG Helper
 * Resolves carPath to official manufacturer SVG icon matching muntru.me.
 */

import { getCarBrandInfo } from "../brand-logos";

const brandSvgCache = new Map<string, string>();

export function getCarBrandSvg(carPath: string, size: number = 14, carScreenName?: string): string {
  const cacheKey = `${carPath || ""}|${carScreenName || ""}|${size}`;
  const cached = brandSvgCache.get(cacheKey);
  if (cached) return cached;

  const brand = getCarBrandInfo(carPath || "", carScreenName);
  const w = 22;
  const h = 14;
  const sizedSvg = brand.svg.replace(
    /<svg\b([^>]*)>/i,
    (_m, attrs: string) => {
      const cleanAttrs = attrs.replace(/\s*(width|height|style|class)="[^"]*"/gi, "");
      return `<svg${cleanAttrs} class="mmt-brand-svg-el" width="${w}" height="${h}" shape-rendering="geometricPrecision" style="width:100%;height:100%;display:block;object-fit:contain;color:var(--mmt-logo-color,${brand.color})">`;
    },
  );
  const html = `<span class="mmt-brand-svg" style="display:inline-flex;align-items:center;justify-content:center;width:${w}px;height:${h}px;flex-shrink:0;overflow:hidden;color:var(--mmt-logo-color,${brand.color})" title="${brand.name}">${sizedSvg}</span>`;
  if (brandSvgCache.size > 256) brandSvgCache.clear();
  brandSvgCache.set(cacheKey, html);
  return html;
}
