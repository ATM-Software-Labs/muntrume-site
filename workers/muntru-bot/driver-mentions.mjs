/**
 * Muntrume Motorsport · Driver Discord Mentions Mapper & Feeds Dedup Guard (0 extra bindings).
 *
 * Maps iRacing driver names / aliases to Discord User IDs so #races messages emit
 * real `<@id>` mentions with `allowed_mentions: { parse: [], users: [...] }`.
 */

export const DRIVER_DISCORD_MAP = Object.freeze([
  {
    iracingName: "Alberto Trujillo",
    aliases: ["Alberto Trujillo II", "Alberto T", "jostrume_16", "atrumin16"],
    displayName: "Alberto Trujillo",
    discordUserId: "1056428300588818432",
  },
  {
    iracingName: "Mateo Berbis",
    aliases: ["Mateo B", "materbis", "materbis '-'", "materberis.1."],
    displayName: "Mateo Berbis",
    // Fill with Mateo's real Discord User ID (Developer Mode -> Copy User ID)
    discordUserId: "",
  },
]);

function normalize(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/['"`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Finds a driver entry by iRacing name or alias.
 */
export function findDriverEntry(nameOrAlias, map = DRIVER_DISCORD_MAP) {
  const needle = normalize(nameOrAlias);
  if (!needle) return null;
  for (const entry of map) {
    if (normalize(entry.iracingName) === needle) return entry;
    if (normalize(entry.displayName) === needle) return entry;
    if (Array.isArray(entry.aliases) && entry.aliases.some((a) => normalize(a) === needle)) {
      return entry;
    }
  }
  return null;
}

/**
 * Returns `<@id>` if the driver has a configured Discord User ID, otherwise plain displayName.
 */
export function resolveDriverMention(nameOrAlias, map = DRIVER_DISCORD_MAP) {
  const entry = findDriverEntry(nameOrAlias, map);
  if (!entry) return String(nameOrAlias || "").trim();
  if (entry.discordUserId && /^\d{15,22}$/.test(entry.discordUserId)) {
    return `<@${entry.discordUserId}>`;
  }
  return entry.displayName;
}

/**
 * Replaces known driver names/aliases in a #races message with `<@id>` mentions
 * and returns a safe `allowed_mentions: { parse: [], users: [...] }` payload.
 */
export function formatRaceMentions(text, map = DRIVER_DISCORD_MAP) {
  let content = String(text || "");
  const users = new Set();

  for (const entry of map) {
    if (!entry.discordUserId || !/^\d{15,22}$/.test(entry.discordUserId)) continue;
    const candidates = [entry.iracingName, entry.displayName, ...(entry.aliases || [])]
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);

    for (const alias of candidates) {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`(?<![<@\\w])${escaped}(?![>\\w])`, "gi");
      if (re.test(content)) {
        content = content.replace(re, `<@${entry.discordUserId}>`);
        users.add(entry.discordUserId);
      }
    }
  }

  return {
    content,
    allowed_mentions: {
      parse: [],
      users: [...users],
    },
  };
}

/**
 * Simple change-detection guard for "Feeds · estado" so unchanged snapshots are suppressed.
 */
export function shouldPostFeedsStatus(previousSignature, nextSignature) {
  const prev = String(previousSignature || "").trim();
  const next = String(nextSignature || "").trim();
  if (!next) return false;
  return prev !== next;
}
