/**
 * Unique team roster. Identity is custId, then slug, then dorsal, then normalized name.
 * Rendering must consume this list; do not concatenate ratings + profiles.
 */

export function normalizeName(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function normalizeDorsal(value) {
  if (value === null || value === undefined || value === "") return "";
  const match = String(value).match(/(\d+)/);
  return match ? String(Number(match[1])) : "";
}

export function driverCustId(driver) {
  const raw = driver?.custId ?? driver?.cust_id;
  if (raw === null || raw === undefined || raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function driverSlug(driver) {
  return String(driver?.slug || "").trim().toLowerCase();
}

export function driverKeys(driver) {
  const keys = [];
  const custId = driverCustId(driver);
  const slug = driverSlug(driver);
  const dorsal = normalizeDorsal(driver?.dorsal ?? driver?.number);
  const name = normalizeName(driver?.fullName || driver?.name || driver?.shortName);
  if (custId !== null) keys.push("cust:" + custId);
  if (slug) keys.push("slug:" + slug);
  if (dorsal) keys.push("num:" + dorsal);
  if (name) keys.push("name:" + name);
  return keys;
}

export function primaryDriverKey(driver) {
  return driverKeys(driver)[0] || "";
}

function indexByKeys(list) {
  const map = new Map();
  for (const item of list) {
    for (const key of driverKeys(item)) {
      if (!map.has(key)) map.set(key, item);
    }
  }
  return map;
}

function findMatch(index, driver) {
  for (const key of driverKeys(driver)) {
    if (index.has(key)) return index.get(key);
  }
  return null;
}

function slugFromName(name) {
  return normalizeName(name).replace(/\s+/g, "") || "";
}

/**
 * Keep the first record for each stable identity. Later copies are dropped.
 */
export function dedupeDrivers(list) {
  const seen = new Set();
  const out = [];
  for (const driver of Array.isArray(list) ? list : []) {
    if (!driver || typeof driver !== "object") continue;
    const keys = driverKeys(driver);
    if (!keys.length) continue;
    if (keys.some((key) => seen.has(key))) continue;
    keys.forEach((key) => seen.add(key));
    out.push(driver);
  }
  return out;
}

export function findDuplicateDrivers(list) {
  const seen = new Map();
  const duplicates = [];
  for (const driver of Array.isArray(list) ? list : []) {
    const keys = driverKeys(driver);
    const hit = keys.find((key) => seen.has(key));
    if (hit) {
      duplicates.push({
        key: hit,
        first: seen.get(hit),
        duplicate: driver,
      });
      continue;
    }
    keys.forEach((key) => seen.set(key, driver));
  }
  return duplicates;
}

export function assertUniqueRoster(list, label = "roster") {
  const duplicates = findDuplicateDrivers(list);
  if (duplicates.length) {
    const detail = duplicates
      .map((row) => {
        const a = row.first?.fullName || row.first?.name || row.first?.slug;
        const b = row.duplicate?.fullName || row.duplicate?.name || row.duplicate?.slug;
        return `${row.key}: ${a} / ${b}`;
      })
      .join("; ");
    throw new Error(`${label} has duplicate drivers (${detail})`);
  }
  return list;
}

function realText(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  if (/^(n\/a|na|none|null|undefined|—|-|–|s\/n|rookie\s*\/\s*1)$/i.test(text)) return "";
  return text;
}

function realNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function formatDorsal(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  if (/^#\d+$/.test(raw)) return raw;
  const n = normalizeDorsal(raw);
  return n ? "#" + n : "";
}

function licenseLetter(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  const match = text.match(/^(?:class\s*)?([abcdpr]|wc|pro|rookie)$/i);
  if (!match) return "";
  const letter = match[1].toUpperCase();
  return letter === "ROOKIE" ? "R" : letter;
}

/**
 * Merge profile roster + ratings snapshot into one unique list.
 * Profiles keep page identity; ratings fill license / iRating / SR when real.
 */
export function mergeRoster(profiles, ratings) {
  const uniqueProfiles = dedupeDrivers(profiles);
  const uniqueRatings = dedupeDrivers(ratings);
  const ratingIndex = indexByKeys(uniqueRatings);
  const usedRatings = new Set();
  const roster = [];

  for (const profile of uniqueProfiles) {
    const rating = findMatch(ratingIndex, {
      ...profile,
      name: profile.fullName || profile.name,
      number: profile.dorsal ?? profile.number,
    });
    if (rating) usedRatings.add(rating);
    const slug = driverSlug(profile);
    const license = licenseLetter(rating?.license);
    const irating = realNumber(rating?.irating);
    const sr = realNumber(rating?.sr);
    roster.push({
      id: primaryDriverKey(profile) || slug,
      slug,
      custId: driverCustId(profile) ?? driverCustId(rating),
      fullName: realText(profile.fullName || profile.name),
      name: realText(profile.name || profile.shortName || profile.fullName),
      role: realText(profile.role),
      dorsal: formatDorsal(profile.dorsal ?? profile.number ?? rating?.number),
      license,
      sr: sr !== null && sr > 0 ? sr : null,
      irating: irating !== null && irating > 0 ? irating : null,
      profileHref: slug ? "/drivers/" + slug + "/" : "",
      memberType: profile.memberType === "staff" ? "staff" : "driver",
    });
  }

  for (const rating of uniqueRatings) {
    if (usedRatings.has(rating)) continue;
    const name = realText(rating.fullName || rating.name);
    const slug = driverSlug(rating) || slugFromName(name);
    const license = licenseLetter(rating.license);
    const irating = realNumber(rating.irating);
    const sr = realNumber(rating.sr);
    roster.push({
      id: primaryDriverKey(rating) || slug || normalizeName(name),
      slug,
      custId: driverCustId(rating),
      fullName: name,
      name,
      role: realText(rating.role),
      dorsal: formatDorsal(rating.number ?? rating.dorsal),
      license,
      sr: sr !== null && sr > 0 ? sr : null,
      irating: irating !== null && irating > 0 ? irating : null,
      profileHref: "",
      memberType: "driver",
    });
  }

  return assertUniqueRoster(dedupeDrivers(roster), "merged roster");
}

export function rosterBySlug(roster, slug) {
  const key = String(slug || "").trim().toLowerCase();
  return (roster || []).find((row) => row.slug === key) || null;
}
