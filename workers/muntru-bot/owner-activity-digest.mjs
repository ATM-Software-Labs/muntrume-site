/**
 * Muntru Bot · Merged daily + weekly owner digest (0 D1 reads).
 * Sends ONLY when there was real activity: new pilots onboarded, new laps per track/car,
 * or BoP/build changes for GT3, GT4 and Porsche Cup. Reuses the existing daily owner summary
 * counters instead of sending a second DM. Hour and on/off live in DO storage.
 */
import { sendOwnerDmText, isOwnerUser, OWNER_EMBED_ACCENT, OWNER_EMBED_WARN, formatOwnerFooterStamp } from "./owner-dm.mjs";
import { madridHour, madridDate, OWNER_DIGEST_HOUR_MADRID } from "./owner-digest.mjs";

export const DIGEST_SETTINGS_KEY = "owner_activity_digest_settings_v1";
export const DIGEST_ACTIVITY_KEY = "owner_activity_digest_v1";
export const DIGEST_LAST_KEY = "owner_activity_digest_last_v1";
export const DEFAULT_DIGEST_HOUR = OWNER_DIGEST_HOUR_MADRID;

export function emptyActivity(nowMs = Date.now()) {
  return {
    since: new Date(nowMs).toISOString(),
    pilots: [],
    laps: {},
    bop: [],
    builds: [],
  };
}

export function defaultDigestSettings() {
  return { enabled: true, hour: DEFAULT_DIGEST_HOUR };
}

export async function loadDigestSettings(store) {
  const raw = store ? await store.get(DIGEST_SETTINGS_KEY).catch(() => null) : null;
  const base = defaultDigestSettings();
  if (!raw || typeof raw !== "object") return base;
  const hour = Number(raw.hour);
  return {
    enabled: raw.enabled !== false,
    hour: Number.isFinite(hour) ? Math.max(0, Math.min(23, hour)) : base.hour,
  };
}

export async function saveDigestSettings(store, patch = {}) {
  const cur = await loadDigestSettings(store);
  const next = {
    enabled: patch.enabled === undefined ? cur.enabled : Boolean(patch.enabled),
    hour: patch.hour === undefined ? cur.hour : Math.max(0, Math.min(23, Number(patch.hour) || 0)),
  };
  if (store) await store.put(DIGEST_SETTINGS_KEY, next);
  return next;
}

function normalizeActivity(raw, nowMs) {
  const base = emptyActivity(nowMs);
  if (!raw || typeof raw !== "object") return base;
  return {
    since: raw.since || base.since,
    pilots: Array.isArray(raw.pilots) ? raw.pilots.slice(0, 40) : [],
    laps: raw.laps && typeof raw.laps === "object" ? { ...raw.laps } : {},
    bop: Array.isArray(raw.bop) ? raw.bop.slice(0, 20) : [],
    builds: Array.isArray(raw.builds) ? raw.builds.slice(0, 20) : [],
  };
}

export async function loadActivity(store, nowMs = Date.now()) {
  return normalizeActivity(store ? await store.get(DIGEST_ACTIVITY_KEY).catch(() => null) : null, nowMs);
}

export async function saveActivity(store, activity) {
  if (store) await store.put(DIGEST_ACTIVITY_KEY, activity);
}

export async function recordOnboardedPilot(store, { displayName, category, language } = {}) {
  const a = await loadActivity(store);
  a.pilots.push({
    displayName: String(displayName || "piloto").slice(0, 32),
    category: String(category || "-").slice(0, 32),
    language: String(language || "-").slice(0, 8),
  });
  await saveActivity(store, a);
  return a;
}

export async function recordNewLaps(store, records = []) {
  const a = await loadActivity(store);
  for (const rec of records) {
    const key = String(rec.track || "?") + " / " + String(rec.car || rec.brand || "?");
    a.laps[key] = (Number(a.laps[key]) || 0) + 1;
  }
  await saveActivity(store, a);
  return a;
}

export async function recordBopOrBuildChange(store, { kind = "bop", label } = {}) {
  const a = await loadActivity(store);
  const line = String(label || "").slice(0, 80);
  if (!line) return a;
  const bucket = kind === "build" ? a.builds : a.bop;
  if (!bucket.includes(line)) bucket.push(line);
  await saveActivity(store, a);
  return a;
}

export function hasRealActivity(activity) {
  const a = normalizeActivity(activity);
  const lapTotal = Object.values(a.laps).reduce((n, v) => n + (Number(v) || 0), 0);
  return a.pilots.length > 0 || lapTotal > 0 || a.bop.length > 0 || a.builds.length > 0;
}

function pad(label, width = 10) {
  const s = String(label);
  return s.length >= width ? s : s + " ".repeat(width - s.length);
}

export function formatActivityDigest(activity, { weekly = false, extraLines = [] } = {}) {
  const a = normalizeActivity(activity);
  const lines = [weekly ? "Resumen semanal" : "Resumen diario"];
  if (a.pilots.length) {
    lines.push(pad("Altas") + String(a.pilots.length));
    for (const p of a.pilots.slice(0, 6)) {
      lines.push("  " + p.displayName + "  " + p.category + "  " + p.language);
    }
  }
  const lapEntries = Object.entries(a.laps).filter(([, n]) => Number(n) > 0).sort((x, y) => y[1] - x[1]);
  if (lapEntries.length) {
    const total = lapEntries.reduce((n, [, v]) => n + Number(v), 0);
    lines.push(pad("Vueltas") + String(total));
    for (const [k, n] of lapEntries.slice(0, 8)) lines.push("  " + k + "  " + n);
  }
  if (a.bop.length) {
    lines.push(pad("BoP") + String(a.bop.length));
    for (const b of a.bop.slice(0, 4)) lines.push("  " + b);
  }
  if (a.builds.length) {
    lines.push(pad("Builds") + String(a.builds.length));
    for (const b of a.builds.slice(0, 4)) lines.push("  " + b);
  }
  for (const extra of extraLines) {
    if (extra) lines.push(String(extra).slice(0, 120));
  }
  return lines.join("\n").slice(0, 1900);
}

function madridWeekday(ms) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", weekday: "short" }).format(new Date(ms));
}

/** Minimalist Discord Embed for daily/weekly owner digest (inline-code counters, <= 5 visual lines, zero emojis). */
export function buildActivityDigestEmbed(activity, { weekly = false, gateway = null, membersJoined = 0, errors = 0, nowMs = Date.now() } = {}) {
  const a = normalizeActivity(activity, nowMs);
  const fields = [];
  const lapEntries = Object.entries(a.laps).filter(([, n]) => Number(n) > 0).sort((x, y) => y[1] - x[1]);
  const lapTotal = lapEntries.reduce((n, [, v]) => n + Number(v), 0);

  if (lapEntries.length) {
    const [topKey, topN] = lapEntries[0];
    const [topTrack, topCar] = String(topKey).split(" / ");
    fields.push({ name: "Pista", value: String(topTrack || "—").slice(0, 100), inline: true });
    fields.push({ name: "Coche", value: String(topCar || "—").slice(0, 100), inline: true });
    fields.push({ name: "Vueltas", value: `\`${lapTotal}\`` + (lapEntries.length > 1 ? ` (top \`${topN}\`)` : ""), inline: true });
  } else {
    fields.push({ name: "Vueltas", value: "`0`", inline: true });
  }

  if (a.pilots.length || membersJoined > 0) {
    const count = Math.max(a.pilots.length, Number(membersJoined) || 0);
    const names = a.pilots.slice(0, 3).map((p) => p.displayName).join(", ");
    fields.push({ name: "Altas", value: `\`${count}\`` + (names ? ` · ${names}` : ""), inline: true });
  }

  if (a.bop.length || a.builds.length) {
    const items = [...a.bop.slice(0, 2), ...a.builds.slice(0, 2)].join(" · ");
    fields.push({ name: "BoP / Builds", value: `\`${a.bop.length + a.builds.length}\` · ${items.slice(0, 90)}`, inline: true });
  }

  const gwText = gateway ? (gateway.connected ? "`ONLINE`" : "`SLEEP`") : "`STANDBY`";
  fields.push({ name: "Gateway", value: errors > 0 ? `${gwText} · err \`${errors}\`` : gwText, inline: true });

  return {
    title: weekly ? "Resumen semanal · Muntru Bot" : "Resumen diario · Muntru Bot",
    color: errors > 0 ? OWNER_EMBED_WARN : OWNER_EMBED_ACCENT,
    fields: fields.slice(0, 6),
    footer: { text: formatOwnerFooterStamp(nowMs) },
  };
}

export async function runActivityDigest({
  env = {},
  store,
  api,
  counters = null,
  snapshots = async () => ({}),
  mode = "scheduled",
  weekly = false,
  now = () => Date.now(),
  log = () => {},
} = {}) {
  const settings = await loadDigestSettings(store);
  if (!settings.enabled && mode === "scheduled") return { ok: true, action: "skip", reason: "disabled" };
  const t = now();
  const last = store ? await store.get(DIGEST_LAST_KEY).catch(() => null) : null;
  if (mode === "scheduled") {
    if (madridHour(t) < settings.hour) return { ok: true, action: "skip", reason: "not_time" };
    const day = madridDate(t);
    if (weekly) {
      if (madridWeekday(t) !== "Mon") return { ok: true, action: "skip", reason: "not_monday" };
      if (last && last.weeklyDate === day) return { ok: true, action: "skip", reason: "already_sent_week" };
    } else if (last && last.dailyDate === day) {
      return { ok: true, action: "skip", reason: "already_sent_today" };
    }
  }

  const activity = await loadActivity(store, t);
  if (!hasRealActivity(activity) && mode === "scheduled") {
    if (store) {
      await store.put(DIGEST_LAST_KEY, {
        ...(last || {}),
        dailyDate: weekly ? (last && last.dailyDate) || null : madridDate(t),
        weeklyDate: weekly ? madridDate(t) : (last && last.weeklyDate) || null,
        skippedQuiet: true,
        at: new Date(t).toISOString(),
      });
    }
    return { ok: true, action: "skip", reason: "no_activity" };
  }
  if (!hasRealActivity(activity) && mode === "manual") {
    return { ok: true, action: "skip", reason: "no_activity" };
  }

  const extraLines = [];
  let membersJoined = 0;
  let errors = 0;
  if (counters && typeof counters.load === "function") {
    const c = await counters.load();
    membersJoined = Number(c.membersJoined || 0);
    errors = Number(c.errors || 0);
    if (membersJoined) extraLines.push(pad("Miembros") + "+" + membersJoined);
    if (errors) extraLines.push(pad("Errores") + String(errors));
  }
  const snap = await snapshots().catch(() => ({}));
  if (snap && snap.gateway) extraLines.push(pad("Gateway") + (snap.gateway.connected ? "conectado" : "desconectado"));

  const content = formatActivityDigest(activity, { weekly, extraLines });
  const embed = buildActivityDigestEmbed(activity, {
    weekly,
    gateway: snap && snap.gateway ? snap.gateway : null,
    membersJoined,
    errors,
    nowMs: t,
  });
  const res = await sendOwnerDmText({
    api, env, store, content, embed,
    kind: weekly ? "digest:weekly" : "digest:daily",
    cooldownMs: 0,
    bypassMute: mode === "manual",
    bypassRate: mode === "manual",
    now,
  });
  if (!res.ok) {
    log({ msg: "activity_digest_failed", reason: res.reason });
    return { ok: false, action: "error", reason: res.reason };
  }
  if (store) {
    await saveActivity(store, emptyActivity(t));
    if (counters && typeof counters.reset === "function") await counters.reset();
    await store.put(DIGEST_LAST_KEY, {
      dailyDate: weekly ? (last && last.dailyDate) || madridDate(t) : madridDate(t),
      weeklyDate: weekly ? madridDate(t) : (last && last.weeklyDate) || null,
      sentAt: new Date(t).toISOString(),
      mode,
      weekly,
    });
  }
  log({ msg: "activity_digest_sent", weekly, mode });
  return { ok: true, action: "sent", content, embed };
}

export const DIGEST_COMMAND = {
  name: "digest",
  description: "Owner: enviar o configurar el resumen por DM",
  description_localizations: { "en-US": "Owner: send or configure the DM digest", "en-GB": "Owner: send or configure the DM digest" },
  default_member_permissions: "0",
  contexts: [0, 1],
  integration_types: [0],
  options: [
    { type: 1, name: "now", description: "Enviar el resumen ahora si hay actividad" },
    { type: 1, name: "status", description: "Ver hora y si el resumen esta activo" },
    {
      type: 1, name: "hora", description: "Cambiar la hora de Madrid (0-23)",
      options: [{ type: 4, name: "hora", description: "Hora Europe/Madrid", required: true, min_value: 0, max_value: 23 }],
    },
    {
      type: 1, name: "activo", description: "Activar o desactivar el resumen automatico",
      options: [{
        type: 3, name: "estado", description: "on u off", required: true,
        choices: [{ name: "on", value: "on" }, { name: "off", value: "off" }],
      }],
    },
  ],
};

function langOf(interaction) {
  const loc = String(interaction?.locale || "es").toLowerCase();
  return loc.startsWith("en") ? "en" : "es";
}

export async function handleDigestInteraction(interaction, { env = {}, store = null, runNow = null } = {}) {
  if (!interaction || interaction.type !== 2 || String(interaction.data?.name || "") !== "digest") return null;
  const L = langOf(interaction);
  const uid = String(interaction.member?.user?.id || interaction.user?.id || "");
  if (!isOwnerUser(uid, env) && String(env.OWNER_USER_ID || "") !== uid) {
    // Owner-only: also accept resolved owner later; Team Admin is not enough for /digest now.
    const owner = String(env.OWNER_USER_ID || env.DISCORD_OWNER_USER_ID || "");
    if (!owner || uid !== owner) {
      return { response: { type: 4, data: { flags: 64, content: L === "en" ? "Owner only." : "Solo el owner.", allowed_mentions: { parse: [] } } } };
    }
  }
  const opts = Array.isArray(interaction.data?.options) ? interaction.data.options : [];
  const sub = opts[0] && opts[0].type === 1 ? opts[0] : { name: "status" };
  const name = String(sub.name || "status");
  if (name === "now") {
    if (typeof runNow !== "function") {
      return { response: { type: 4, data: { flags: 64, content: L === "en" ? "Digest unavailable." : "Resumen no disponible.", allowed_mentions: { parse: [] } } } };
    }
    const r = await runNow();
    const content = r && r.action === "sent"
      ? (L === "en" ? "Digest sent." : "Resumen enviado.")
      : (L === "en" ? "No digest: " + (r && r.reason ? r.reason : "skip") : "Sin resumen: " + (r && r.reason ? r.reason : "skip"));
    return { response: { type: 4, data: { flags: 64, content, allowed_mentions: { parse: [] } } } };
  }
  if (name === "hora") {
    const hour = Number((sub.options || []).find((o) => o.name === "hora")?.value);
    const s = await saveDigestSettings(store, { hour });
    return { response: { type: 4, data: { flags: 64, content: (L === "en" ? "Digest hour: " : "Hora del resumen: ") + s.hour + " Europe/Madrid", allowed_mentions: { parse: [] } } } };
  }
  if (name === "activo") {
    const estado = String((sub.options || []).find((o) => o.name === "estado")?.value || "on");
    const s = await saveDigestSettings(store, { enabled: estado === "on" });
    return { response: { type: 4, data: { flags: 64, content: (L === "en" ? "Digest " : "Resumen ") + (s.enabled ? "on" : "off"), allowed_mentions: { parse: [] } } } };
  }
  const s = await loadDigestSettings(store);
  const content = (L === "en" ? "Digest status" : "Estado del resumen") + "\n" + pad("Hora") + s.hour + " Madrid\n" + pad("Activo") + (s.enabled ? "on" : "off");
  return { response: { type: 4, data: { flags: 64, content, allowed_mentions: { parse: [] } } } };
}
