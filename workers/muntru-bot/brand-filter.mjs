/** Shared shop-name filter for radar, briefing and guide videos. 0 D1 reads. */
const EXTERNAL_BRAND_RE = /\b(hymo|vrs|cda|coach\s*dave|grid\s*and\s*go|p1doks|majors\s*garage|apex\s*racing\s*academy)\b/i;

export function isExternalBrandText(text) {
  return EXTERNAL_BRAND_RE.test(String(text || ""));
}
