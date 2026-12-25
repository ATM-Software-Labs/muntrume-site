/**
 * Pure normalizer/validator for iRacing car_3d_kits/master_kits_index.json -> skins.muntru.me.
 * Zero dependencies, never invents missing file paths or modifies protected files.
 */

export const MAX_LOGICAL_SLOTS = 40;

function canonicalSlugFamily(slug) {
  return String(slug || "")
    .toLowerCase()
    .replace(/_2(?=_|$)/g, "")
    .replace(/911r|992r/g, "9xxr")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
}

export function detectSlugConflicts(kits = []) {
  const seen = new Map();
  const exactDuplicates = [];
  const familyMap = new Map();

  for (const kit of Array.isArray(kits) ? kits : []) {
    const slug = String(kit?.slug || kit?.car_slug || kit?.id || "").trim();
    if (!slug) continue;

    if (seen.has(slug)) {
      exactDuplicates.push({ slug, first: seen.get(slug), duplicate: slug });
    } else {
      seen.set(slug, slug);
    }

    const fam = canonicalSlugFamily(slug);
    if (!familyMap.has(fam)) familyMap.set(fam, new Set());
    familyMap.get(fam).add(slug);
  }

  const nearVariants = [];
  for (const [family, memberSet] of familyMap.entries()) {
    if (memberSet.size > 1) {
      nearVariants.push({ family, members: Array.from(memberSet).sort() });
    }
  }

  return { exactDuplicates, nearVariants };
}

export function buildLogicalSlots(kit = {}, maxSlots = MAX_LOGICAL_SLOTS) {
  const limit = Math.max(1, Math.min(MAX_LOGICAL_SLOTS, Number(maxSlots) || MAX_LOGICAL_SLOTS));
  const slots = [];
  const pushFrom = (arr, source) => {
    if (!Array.isArray(arr)) return;
    for (const item of arr) {
      if (slots.length >= limit) break;
      const ref = typeof item === "string" ? item : item?.path || item?.file || item?.id || "";
      if (!ref) continue;
      slots.push({
        index: slots.length,
        source,
        ref: String(ref),
      });
    }
  };

  pushFrom(kit.brand_decals, "brand_decals");
  pushFrom(kit.imsa_decals, "imsa_decals");
  pushFrom(kit.series_number_blocks, "series_number_blocks");
  return slots;
}

export function normalizeMasterKits(rawIndex, options = {}) {
  const kits = Array.isArray(rawIndex)
    ? rawIndex
    : Array.isArray(rawIndex?.kits)
      ? rawIndex.kits
      : [];
  const minCroppedLogos = Number.isFinite(Number(options.minCroppedLogos)) ? Number(options.minCroppedLogos) : 2;
  const resolveBrandLogoSvg = typeof options.resolveBrandLogoSvg === "function" ? options.resolveBrandLogoSvg : () => "";

  const conflicts = detectSlugConflicts(kits);
  const missingPbr = [];
  const lowCroppedLogos = [];
  const normalized = [];

  for (const kit of kits) {
    const slug = String(kit?.slug || kit?.car_slug || kit?.id || "").trim();
    if (!slug) continue;

    if (kit?.pbr_maps == null) {
      missingPbr.push(slug);
    }
    const croppedCount = Number(kit?.cropped_logos_count) || 0;
    if (croppedCount < minCroppedLogos) {
      lowCroppedLogos.push({ slug, cropped_logos_count: croppedCount });
    }

    const existingSvg = String(kit?.brand_logo_svg || "").trim();
    const brandLogoSvg = existingSvg || String(resolveBrandLogoSvg(kit) || "").trim();

    normalized.push({
      slug,
      family: canonicalSlugFamily(slug),
      brand_logo_svg: brandLogoSvg,
      usedLogoFallback: !existingSvg && Boolean(brandLogoSvg),
      hasPbrMaps: kit?.pbr_maps != null,
      cropped_logos_count: croppedCount,
      slots: buildLogicalSlots(kit, options.maxSlots),
    });
  }

  return {
    totalKits: normalized.length,
    conflicts,
    missingPbr,
    lowCroppedLogos,
    kits: normalized,
  };
}
