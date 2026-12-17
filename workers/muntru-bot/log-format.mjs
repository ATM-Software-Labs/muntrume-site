/**
 * Muntru Bot · Markdown summary formatter for logs posted in the staff log channel (0 D1 reads).
 *
 * Output shape:
 *   ### <short title>
 *   <DD/MM · HH:MM CET|CEST>
 *   **Estado:** <status>
 *   - **Key:** value
 */

export const DISCORD_CONTENT_LIMIT = 2000;
const SAFE_LIMIT = 1950;

const ISO_RE = /\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?\b/g;
const SECRET_RE = /\b(?:Bearer\s+\S+|Bot\s+[A-Za-z0-9._-]{20,}|[A-Za-z0-9_-]{24}\.[A-Za-z0-9_-]{6}\.[A-Za-z0-9_-]{27,}|gh[pousr]_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9]{20,})\b/g;

export function formatMadridStamp(at = Date.now()) {
  const ms = at instanceof Date ? at.getTime() : typeof at === "string" ? Date.parse(at) : Number(at);
  const d = new Date(Number.isFinite(ms) ? ms : Date.now());
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZoneName: "short" }).formatToParts(d);
  const g = (t) => parts.find((p) => p.type === t)?.value || "";
  const tz = /GMT\+2|CEST/.test(g("timeZoneName")) ? "CEST" : "CET";
  return g("day") + "/" + g("month") + " · " + g("hour") + ":" + g("minute") + " " + tz;
}

/** Removes raw ISO timestamps and anything that looks like a credential. */
export function scrubLogText(s) {
  return String(s ?? "").replace(ISO_RE, (m) => formatMadridStamp(m)).replace(SECRET_RE, "[oculto]").replace(/[ \t]+\n/g, "\n");
}

function clip(text, limit = SAFE_LIMIT) {
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit - 2);
  const nl = cut.lastIndexOf("\n");
  return (nl > limit * 0.5 ? cut.slice(0, nl) : cut).trimEnd() + "\n…";
}

/**
 * Builds a Markdown summary.
 * items: array of [key, value] or { key, value }; empty values are dropped.
 */
export function formatLogSummary({ title, at = Date.now(), status = null, items = [], notes = [] } = {}) {
  const lines = ["### " + scrubLogText(title || "Resumen").replace(/^#+\s*/, "").trim(), formatMadridStamp(at)];
  if (status) lines.push("**Estado:** " + scrubLogText(status).trim());
  const rows = [];
  for (const it of items) {
    const [k, v] = Array.isArray(it) ? it : [it?.key, it?.value];
    if (v === null || v === undefined || v === "") continue;
    rows.push("- **" + scrubLogText(k).replace(/\*\*/g, "").trim() + ":** " + scrubLogText(v).replace(/\n+/g, " · ").trim());
  }
  if (rows.length) lines.push(...rows);
  for (const n of notes) if (n) lines.push(scrubLogText(n));
  return clip(lines.join("\n"));
}

/**
 * Converts an existing plain-text report (title line, optional ISO, "•" bullets) into the Markdown summary shape.
 * Keeps the original wording; only the layout changes.
 */
export function toMarkdownLog(text, { at = Date.now(), status = null } = {}) {
  const raw = String(text || "").split("\n").map((l) => l.trim()).filter(Boolean);
  if (!raw.length) return formatLogSummary({ title: "Resumen", at, status });
  let title = raw.shift().replace(/\s*\((?:\d{4}-\d{2}-\d{2}T[^)]*)\)\s*$/, "").replace(/:\s*$/, "");
  const items = [];
  const notes = [];
  for (const l of raw) {
    const body = l.replace(/^[•·]\s*/, "");
    const m = body.match(/^([^:]{2,60}):\s*(.+)$/);
    if (m) items.push([m[1], m[2]]);
    else notes.push("- " + body);
  }
  return formatLogSummary({ title, at, status, items, notes });
}

export const TASK_LABELS = Object.freeze({
  newsletter: "Boletín", ownerDigest: "Resumen al propietario", dailyDigest: "Resumen diario", radar: "Radar",
  serverHealth: "Salud del servidor", bopLaps: "BoP / vueltas", weeklyBriefing: "Briefing semanal", setupsUpdates: "Novedades de setups",
  racesMotivation: "Mensaje motivador en RACES", racePhrases: "Frases por carrera en RACES", raceSession: "Sesiones en RACES", setupsStatus: "Estado de setups",
  automatedStatus: "Estado de feeds", communityDigest: "Recursos en COMMUNITY", guidesHotlaps: "Guías y hotlap", appUpdates: "Novedades MMT Sync", iracingNews: "Noticias iRacing", reminders: "Recordatorios",
});

const REASON_ES = {
  cooldown: "en espera", no_new_items: "sin novedades", batching_minor_items: "agrupando novedades menores", already_posted: "ya publicado",
  channel_gap: "pausa del canal", daily_cap: "tope diario", disabled: "desactivado", already_done_today: "ya hecho hoy", max_attempts: "máximo de intentos",
  retry_gap: "reintento en espera", missing_secret: "falta configuración", no_content: "sin contenido", channel_blocked: "canal bloqueado",
};

/** True when a task result is real activity (sent/updated something) or a relevant failure. Skips and no-ops are not activity. */
export function isTaskActivity(r) {
  if (r === null || r === undefined) return false;
  if (typeof r !== "object") return typeof r === "number" ? r > 0 : !!r;
  if (r.skipped) return false;
  if (r.action === "skip" || r.action === "skipped" || r.action === "unchanged") return false;
  if (r.error || r.ok === false || r.action === "failed" || /failed$/.test(String(r.action || ""))) return true;
  if (r.dryRun) return false;
  if (typeof r.sent === "number") return r.sent > 0;
  if (r.sent === false) return false;
  if (r.ok === true && r.messageId) return true;
  if (r.action === "sent" || r.action === "triggered" || r.action === "posted" || r.action === "updated" || r.action === "created") return true;
  if (r.skipped === false && r.ok === true) return true; // radar / briefing / setups updates report skipped:false only when they posted
  return false;
}

function describeResult(r) {
  if (typeof r !== "object" || r === null) return String(r);
  if (r.error) return "Error: " + String(r.error).slice(0, 120);
  const failed = r.ok === false || r.action === "failed";
  if (failed) {
    const st = Number(r.status) || 0;
    return "Error" + (st ? " (HTTP " + st + ")" : "") + (r.reason && r.reason !== "send_failed" ? " · " + (REASON_ES[r.reason] || r.reason) : "");
  }
  const bits = [];
  if (typeof r.sent === "number") bits.push(r.sent + " enviados");
  else if (r.lang) bits.push("publicado (" + String(r.lang).toUpperCase() + ")");
  else if (r.action === "updated") bits.push("actualizado");
  else if (r.newCount) bits.push("publicado · " + r.newCount + " novedades");
  else bits.push(r.messageId || r.ok === true ? "enviado" : "hecho");
  if (r.channelId) bits.push("<#" + r.channelId + ">");
  return bits.join(" · ");
}

/** Markdown summary of a scheduled run, or null when nothing real happened (no spam). */
export function formatTasksSummary(results = {}, { at = Date.now(), title = "Tareas programadas" } = {}) {
  // serverHealth already posts its own report to the log channel; only its failures are repeated here.
  const entries = Object.entries(results || {}).filter(([name, r]) => isTaskActivity(r) && !(name === "serverHealth" && r && r.botLogMessageId));
  if (!entries.length) return null;
  const failed = entries.filter(([, r]) => typeof r === "object" && (r.error || r.ok === false || r.action === "failed")).length;
  const items = entries.map(([name, r]) => [TASK_LABELS[name] || name, describeResult(r)]);
  const skipped = Object.keys(results || {}).length - entries.length;
  if (skipped > 0) items.push(["Sin cambios", skipped + (skipped === 1 ? " tarea omitida" : " tareas omitidas")]);
  const status = failed ? (failed === entries.length ? "Error" : "Con avisos (" + failed + ")") : "OK";
  return formatLogSummary({ title, at, status, items });
}
