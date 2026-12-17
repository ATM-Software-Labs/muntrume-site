/**
 * Muntru Bot · Garage 61 helpers (pure, 0 Cloudflare D1 reads, no storage writes).
 *
 * - Detects Garage 61 session links and lap stats (best lap, average lap, incidents, laps) in a message
 *   (content, embed title / description / fields).
 * - Formats a short, sober session summary in ES / EN / CA with a link to open the session.
 * - Mention utility: "@Muntru Bot g61 <link>" answers with the summary or a one-line how-to (never a FAQ menu).
 */

export const G61_ORIGIN = "https://garage61.net";
export const G61_URL_RE = /https?:\/\/(?:www\.)?garage61\.net\/[^\s<>()\]]+/i;
const LAP_RE = "(\\d{1,2}:[0-5]\\d[.,]\\d{2,3}|\\d{2,3}[.,]\\d{3})";

export const G61_TEXT = Object.freeze({
  es: { open: "Abrir sesión", best: "Mejor vuelta", avg: "Media", inc: "Incidentes", laps: "Vueltas", link: "Pega el enlace de la sesión de Garage 61 (garage61.net) y resumo mejor vuelta, media e incidentes.", team: "Los setups del equipo se sincronizan en Garage 61 (Muntrume Motorsport).", none: "Sin datos de vuelta en el mensaje." },
  en: { open: "Open session", best: "Best lap", avg: "Average", inc: "Incidents", laps: "Laps", link: "Paste the Garage 61 session link (garage61.net) and I'll summarise best lap, average and incidents.", team: "Team setups sync through Garage 61 (Muntrume Motorsport).", none: "No lap data in the message." },
  ca: { open: "Obrir sessió", best: "Millor volta", avg: "Mitjana", inc: "Incidents", laps: "Voltes", link: "Enganxa l'enllaç de la sessió de Garage 61 (garage61.net) i resumeixo millor volta, mitjana i incidents.", team: "Els setups de l'equip se sincronitzen a Garage 61 (Muntrume Motorsport).", none: "Sense dades de volta al missatge." },
});

const langOf = (lang) => (G61_TEXT[lang] ? lang : "es");

/** All text of a Discord message (content + embeds) in one string. */
export function messageText(msg) {
  if (typeof msg === "string") return msg;
  const parts = [String((msg && msg.content) || "")];
  for (const e of Array.isArray(msg && msg.embeds) ? msg.embeds : []) {
    if (!e) continue;
    if (e.url) parts.push(String(e.url));
    if (e.title) parts.push(String(e.title));
    if (e.description) parts.push(String(e.description));
    for (const f of Array.isArray(e.fields) ? e.fields : []) parts.push(String((f && f.name) || "") + ": " + String((f && f.value) || ""));
  }
  return parts.join("\n");
}

export function normalizeLap(s) {
  if (!s) return null;
  const v = String(s).replace(",", ".");
  if (/^\d{2,3}\.\d{3}$/.test(v)) { const sec = Number(v); const m = Math.floor(sec / 60); return m ? m + ":" + (sec - m * 60).toFixed(3).padStart(6, "0") : v; }
  return v;
}

/** Extracts Garage 61 data from a message or text. Returns null when there is no Garage 61 link nor G61 stats. */
export function parseGarage61(msg) {
  const text = messageText(msg);
  const url = (text.match(G61_URL_RE) || [])[0] || null;
  const grab = (re) => { const m = text.match(re); return m ? m[1] : null; };
  const bestLap = normalizeLap(grab(new RegExp("(?:best\\s*lap|mejor\\s*vuelta|millor\\s*volta|fastest(?:\\s*lap)?)\\s*[:=]?\\s*" + LAP_RE, "i")));
  const avgLap = normalizeLap(grab(new RegExp("(?:avg|average|media|promedio|mitjana)(?:\\s*lap|\\s*vuelta|\\s*volta)?\\s*[:=]?\\s*" + LAP_RE, "i")));
  const incRaw = grab(/(?:incidents?|incidentes?|incid[eè]ncies)\s*[:=]?\s*(\d{1,3})\b/i) || grab(/\b(\d{1,2})x\b/i);
  const lapsRaw = grab(/(?:laps|vueltas|voltes)\s*[:=]?\s*(\d{1,3})\b/i);
  const isG61 = Boolean(url) || /garage\s*61/i.test(text);
  if (!isG61) return null;
  return { url, bestLap, avgLap, incidents: incRaw != null ? Number(incRaw) : null, laps: lapsRaw != null ? Number(lapsRaw) : null };
}

/** Short summary (max ~300 chars). Link wrapped in <> so it never unfurls a big preview. */
export function formatGarage61Summary(data, lang = "es") {
  const t = G61_TEXT[langOf(lang)];
  if (!data) return t.link;
  const stats = [];
  if (data.bestLap) stats.push(t.best + " " + data.bestLap);
  if (data.avgLap) stats.push(t.avg + " " + data.avgLap);
  if (data.incidents != null) stats.push(t.inc + " " + data.incidents + "x");
  if (data.laps != null) stats.push(t.laps + " " + data.laps);
  const head = "**Garage 61**" + (data.url ? " · [" + t.open + "](<" + data.url + ">)" : "");
  return (head + "\n" + (stats.length ? stats.join(" · ") : (data.url ? t.none : t.link))).slice(0, 400);
}

/** One compact line for a race reply (empty when there is nothing useful). */
export function garage61Line(data, lang = "es") {
  if (!data || (!data.url && !data.bestLap && !data.avgLap)) return "";
  const t = G61_TEXT[langOf(lang)];
  const bits = [];
  if (data.bestLap) bits.push(t.best + " " + data.bestLap);
  if (data.avgLap) bits.push(t.avg + " " + data.avgLap);
  if (data.url) bits.push("[Garage 61](<" + data.url + ">)");
  return bits.join(" · ");
}

/** True when a message asks about Garage 61 (mention utility). */
export function isGarage61Request(text) {
  return /\bgarage\s*61\b|\bg61\b|garage61\.net/i.test(String(text || ""));
}

/** Reply for "@Muntru Bot g61 ..." : summary when the message has data, else one-line how-to. */
export function buildGarage61Reply(msg, lang = "es") {
  const data = parseGarage61(msg);
  const t = G61_TEXT[langOf(lang)];
  if (data && (data.url || data.bestLap || data.avgLap)) return formatGarage61Summary(data, lang);
  return t.link + " " + t.team;
}
