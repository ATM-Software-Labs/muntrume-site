/**
 * Markup cleanup for the HTML/XML that iRacing embeds in setup files and garage exports.
 * Every step here is mirrored 1:1 in src-tauri/src/sto_parser.rs (same order, same patterns).
 */

const ENTITY_MAP: Readonly<Record<string, string>> = {
  lt: "<",
  gt: ">",
  quot: "\"",
  apos: "'",
  nbsp: " ",
  deg: "\u00b0",
  amp: "&",
};

const ENTITY_RE = /&(#[xX][0-9a-fA-F]{1,6}|#[0-9]{1,7}|[a-zA-Z]{2,8});/g;

export function decodeEntities(input: string): string {
  return input.replace(ENTITY_RE, (match: string, body: string) => {
    if (body.startsWith("#")) {
      const isHex = body[1] === "x" || body[1] === "X";
      const cp = isHex ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff)) {
        return String.fromCodePoint(cp);
      }
      return match;
    }
    const v = ENTITY_MAP[body.toLowerCase()];
    return v ?? match;
  });
}

const COMMENT_RE = /<!--[\s\S]*?-->/g;
const SCRIPT_RE = /<script\b[^>]*>[\s\S]*?<\/script\s*>/gi;
const STYLE_RE = /<style\b[^>]*>[\s\S]*?<\/style\s*>/gi;
const CDATA_RE = /<!\[CDATA\[([\s\S]*?)\]\]>/g;
const XML_PARAM_RE = /<[A-Za-z][\w:-]*\b[^>]*?\bname\s*=\s*"([^"]*)"[^>]*?\bvalue\s*=\s*"([^"]*)"[^>]*>/gi;
const BR_RE = /<br\s*\/?>/gi;
const BLOCK_RE = /<\/?(?:p|div|tr|h[1-6]|li|table|ul|ol|section)\b[^>]*>/gi;
const CELL_RE = /<\/t[dh]\s*>/gi;
const TAG_RE = /<[^>]*>/g;

/** Strips tags while keeping the line structure ("label: value" per line). */
export function stripMarkup(html: string): string {
  let s = html;
  s = s.replace(COMMENT_RE, "");
  s = s.replace(SCRIPT_RE, "");
  s = s.replace(STYLE_RE, "");
  s = s.replace(CDATA_RE, "$1");
  s = s.replace(XML_PARAM_RE, "\n$1: $2\n");
  s = s.replace(BR_RE, "\n");
  s = s.replace(BLOCK_RE, "\n");
  s = s.replace(CELL_RE, "\t");
  s = s.replace(TAG_RE, "");
  s = decodeEntities(s);
  return s;
}

/** Lowercase, everything that is not [a-z0-9] becomes a single space. */
export function normalizeLabel(label: string): string {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** Lowercase, collapse whitespace, trim. */
export function normalizeText(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

/** Collapse whitespace, trim (case preserved). */
export function collapseWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}
