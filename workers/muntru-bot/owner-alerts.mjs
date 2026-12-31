/**
 * Muntru Bot · Compact owner alerts by DM (0 D1 reads).
 * Events: onboarding complete, onboarding unfinished 24h, laps/bop-laps/G61 sync fail, new team record.
 * Format: no emojis, max 4 lines, labels padded so values align. PII limited to the listed fields.
 */
import {
  sendOwnerDmText,
  isOwnerOrTeamAdmin,
  setOwnerMute,
  loadOwnerDmState,
  muteStatus,
  OWNER_EMBED_ACCENT,
  OWNER_EMBED_DARK,
  OWNER_EMBED_WARN,
  formatOwnerFooterStamp,
} from "./owner-dm.mjs";
import { hasCompletedOnboarding, hasLanguageRole, hasInterestRole, memberRoleIds, LANGUAGE_ROLES, ONBOARD_ROLE_LABELS } from "./welcome-guide.mjs";
import { SELF_ROLES } from "./self-roles.mjs";
import { formatLapTimeMs } from "./bop-laps.mjs";

export const ONBOARD_PENDING_KEY = "onboard_pending_v1";
export const ONBOARD_DONE_KEY = "onboard_alerted_v1";
export const TEAM_RECORDS_KEY = "team_records_alerted_v1";
export const ALERT_COOLDOWN_MS = 20_000;
const LABEL_W = 10;

export function padLabel(label, width = LABEL_W) {
  const s = String(label || "");
  return s.length >= width ? s : s + " ".repeat(width - s.length);
}

export function formatAlertLines(title, rows) {
  const lines = [String(title || "").slice(0, 80)];
  for (const [label, value] of rows || []) {
    if (lines.length >= 4) break;
    lines.push(padLabel(label) + String(value == null || value === "" ? "-" : value).slice(0, 80));
  }
  return lines.join("\n");
}

export function displayNameOf(member, user) {
  const nick = member && member.nick ? String(member.nick).trim() : "";
  const globalName = user && user.global_name ? String(user.global_name).trim() : "";
  const name = nick || globalName;
  return name ? name.slice(0, 32) : "piloto";
}

export function languageOfRoles(roles = []) {
  const ids = new Set((roles || []).map(String));
  if (ids.has(LANGUAGE_ROLES.en.id) && ids.has(LANGUAGE_ROLES.es.id)) return "ES+EN";
  if (ids.has(LANGUAGE_ROLES.en.id)) return "EN";
  if (ids.has(LANGUAGE_ROLES.es.id)) return "ES";
  return "-";
}

export function favouriteCategoryOf(roles = [], prefs = null) {
  if (prefs && prefs.cls) return String(prefs.cls).slice(0, 24);
  const ids = new Set((roles || []).map(String));
  const hits = [];
  for (const role of SELF_ROLES) {
    if (ids.has(role.id)) hits.push(ONBOARD_ROLE_LABELS[role.key] || role.label);
  }
  return hits.length ? hits.slice(0, 3).join(", ") : "-";
}

export function optionalIracingId(prefs = null, nick = "") {
  if (prefs && (prefs.iracingId || prefs.iracing_id)) return String(prefs.iracingId || prefs.iracing_id).slice(0, 16);
  const m = String(nick || "").match(/\b(\d{4,8})\b/);
  return m ? m[1] : "-";
}

export function buildOnboardingCompleteAlert({ displayName, iracingId = "-", category = "-", language = "-" } = {}) {
  return formatAlertLines("Alta lista", [
    ["Piloto", displayName || "piloto"],
    ["iRacing", iracingId || "-"],
    ["Categoria", category || "-"],
    ["Idioma", language || "-"],
  ]);
}

export function buildOnboardingStaleAlert({ displayName, missing = "-" } = {}) {
  return formatAlertLines("Onboarding 24h", [
    ["Piloto", displayName || "piloto"],
    ["Falta", missing || "-"],
  ]);
}

export function buildLapsFailAlert({ source = "bop-laps", detail = "error" } = {}) {
  return formatAlertLines("Fallo vueltas", [
    ["Origen", source],
    ["Detalle", String(detail || "error").slice(0, 80)],
  ]);
}

function inlineCode(v) {
  const s = String(v == null || v === "" ? "—" : v).replace(/`/g, "").trim();
  return "`" + s.slice(0, 80) + "`";
}

/** Builds a minimalist Discord Embed (zero emojis, structured fields, max 5 fields, UTC/CET footer). */
export function buildAlertEmbed(title, rows, { color = OWNER_EMBED_ACCENT, nowMs = Date.now() } = {}) {
  const fields = [];
  for (const [name, value, mono = false] of rows || []) {
    if (fields.length >= 5) break;
    const raw = value == null || value === "" ? "—" : String(value).slice(0, 120);
    fields.push({ name: String(name || "Info").slice(0, 40), value: mono ? inlineCode(raw) : raw, inline: true });
  }
  return {
    title: String(title || "Aviso · Muntru Bot").slice(0, 100),
    color,
    fields,
    footer: { text: formatOwnerFooterStamp(nowMs) },
  };
}

export function buildTeamRecordAlert({ track = "-", car = "-", lap = "-" } = {}) {
  return formatAlertLines("Record equipo", [
    ["Pista", track],
    ["Coche", car],
    ["Tiempo", lap],
  ]);
}

export function buildTeamRecordEmbed({ track = "—", car = "—", lap = "—", lapsCount = 1, gateway = "ONLINE", nowMs = Date.now() } = {}) {
  return buildAlertEmbed(
    "Récord de equipo",
    [
      ["Pista", track, false],
      ["Coche", car, false],
      ["Tiempo", lap, true],
      ["Vueltas", String(Math.max(1, Number(lapsCount) || 1)), true],
      ["Gateway", String(gateway || "ONLINE").toUpperCase(), true],
    ],
    { color: OWNER_EMBED_ACCENT, nowMs },
  );
}

export function buildOnboardingCompleteEmbed({ displayName, iracingId = "—", category = "—", language = "—", nowMs = Date.now() } = {}) {
  return buildAlertEmbed(
    "Alta completada",
    [
      ["Piloto", displayName || "piloto", false],
      ["iRacing", iracingId || "—", true],
      ["Categoría", category || "—", false],
      ["Idioma", language || "—", true],
    ],
    { color: OWNER_EMBED_ACCENT, nowMs },
  );
}

export function buildOnboardingStaleEmbed({ displayName, missing = "—", nowMs = Date.now() } = {}) {
  return buildAlertEmbed(
    "Onboarding pendiente (24h)",
    [
      ["Piloto", displayName || "piloto", false],
      ["Falta", missing || "—", true],
    ],
    { color: OWNER_EMBED_DARK, nowMs },
  );
}

export function buildLapsFailEmbed({ source = "bop-laps", detail = "error", nowMs = Date.now() } = {}) {
  return buildAlertEmbed(
    "Fallo de sincronización",
    [
      ["Origen", source, true],
      ["Detalle", String(detail || "error").slice(0, 100), false],
    ],
    { color: OWNER_EMBED_WARN, nowMs },
  );
}

export function missingOnboardingBits(roles = []) {
  const miss = [];
  if (!hasLanguageRole(roles)) miss.push("idioma");
  if (!hasInterestRole(roles)) miss.push("rol");
  return miss.join(" + ") || "-";
}

async function loadMap(store, key) {
  const raw = store ? await store.get(key).catch(() => null) : null;
  return raw && typeof raw === "object" ? { ...raw } : {};
}

export async function notePendingOnboarding({ store, userId, displayName, roles = [], nowMs = Date.now() } = {}) {
  if (!store || !userId) return null;
  if (hasCompletedOnboarding({ roles, user: { bot: false } })) return null;
  const pending = await loadMap(store, ONBOARD_PENDING_KEY);
  const id = String(userId);
  if (!pending[id]) {
    pending[id] = { displayName: String(displayName || "piloto").slice(0, 32), joinedAt: nowMs, roles: (roles || []).map(String) };
  } else {
    pending[id].displayName = String(displayName || pending[id].displayName || "piloto").slice(0, 32);
    pending[id].roles = (roles || pending[id].roles || []).map(String);
  }
  await store.put(ONBOARD_PENDING_KEY, pending);
  return pending[id];
}

export async function markOnboardingAlerted(store, userId) {
  if (!store || !userId) return;
  const done = await loadMap(store, ONBOARD_DONE_KEY);
  done[String(userId)] = Date.now();
  await store.put(ONBOARD_DONE_KEY, done);
  const pending = await loadMap(store, ONBOARD_PENDING_KEY);
  if (pending[String(userId)]) {
    delete pending[String(userId)];
    await store.put(ONBOARD_PENDING_KEY, pending);
  }
}

export async function alreadyAlertedOnboarding(store, userId) {
  const done = await loadMap(store, ONBOARD_DONE_KEY);
  return Boolean(done[String(userId)]);
}

export async function sendOwnerAlert({ api, env, store, content = "", embed = null, kind = "alert", now } = {}) {
  return sendOwnerDmText({ api, env, store, content, embed, kind, cooldownMs: ALERT_COOLDOWN_MS, now });
}

export async function alertOnboardingComplete({ api, env, store, member, user, prefs = null, now } = {}) {
  const userId = String(user?.id || member?.user?.id || "");
  if (!userId) return { ok: false, reason: "no_user" };
  const roles = memberRoleIds(member);
  if (!hasCompletedOnboarding({ ...(member || {}), roles, user: user || member?.user })) return { ok: true, skipped: true, reason: "incomplete" };
  if (await alreadyAlertedOnboarding(store, userId)) return { ok: true, skipped: true, reason: "already" };
  const info = {
    displayName: displayNameOf(member, user || member?.user),
    iracingId: optionalIracingId(prefs, member?.nick),
    category: favouriteCategoryOf(roles, prefs),
    language: languageOfRoles(roles),
  };
  const nowMs = typeof now === "function" ? now() : Date.now();
  const content = buildOnboardingCompleteAlert(info);
  const embed = buildOnboardingCompleteEmbed({ ...info, nowMs });
  const res = await sendOwnerAlert({ api, env, store, content, embed, kind: "alert:onboard", now });
  if (res.ok) await markOnboardingAlerted(store, userId);
  return res;
}

export async function sweepStaleOnboarding({ api, env, store, nowMs = Date.now(), maxAgeMs = 24 * 60 * 60 * 1000 } = {}) {
  const pending = await loadMap(store, ONBOARD_PENDING_KEY);
  const sent = [];
  for (const [userId, row] of Object.entries(pending)) {
    if (!row || nowMs - Number(row.joinedAt || 0) < maxAgeMs) continue;
    if (row.staleAlerted) continue;
    const info = {
      displayName: row.displayName || "piloto",
      missing: missingOnboardingBits(row.roles || []),
    };
    const content = buildOnboardingStaleAlert(info);
    const embed = buildOnboardingStaleEmbed({ ...info, nowMs });
    const res = await sendOwnerAlert({ api, env, store, content, embed, kind: "alert:stale:" + userId, now: () => nowMs });
    if (res.ok) {
      pending[userId] = { ...row, staleAlerted: true };
      sent.push(userId);
    }
  }
  if (store) await store.put(ONBOARD_PENDING_KEY, pending);
  return { ok: true, sent: sent.length };
}

export async function alertLapsFailure({ api, env, store, source, detail, now } = {}) {
  const nowMs = typeof now === "function" ? now() : Date.now();
  return sendOwnerAlert({
    api, env, store,
    content: buildLapsFailAlert({ source, detail }),
    embed: buildLapsFailEmbed({ source, detail, nowMs }),
    kind: "alert:laps",
    now,
  });
}

export function listNewTeamRecords(prevSnapshot = {}, currSnapshot = {}) {
  const out = [];
  const prev = prevSnapshot && typeof prevSnapshot === "object" ? prevSnapshot : {};
  for (const [key, brands] of Object.entries(currSnapshot || {})) {
    const prevTrack = prev[key] || {};
    const [category, ...trackParts] = String(key).split(":");
    const track = trackParts.join(":") || key;
    for (const [brand, lapMs] of Object.entries(brands || {})) {
      if (!Number.isFinite(lapMs) || lapMs <= 0) continue;
      const prevMs = Number(prevTrack[brand]);
      if (!Number.isFinite(prevMs) || lapMs < prevMs) {
        out.push({
          key: key + ":" + brand,
          category,
          track,
          car: brand,
          lapMs,
          lap: typeof formatLapTimeMs === "function" ? formatLapTimeMs(lapMs) : String(lapMs),
        });
      }
    }
  }
  return out;
}

export async function alertNewTeamRecords({ api, env, store, prevSnapshot, currSnapshot, now } = {}) {
  const fresh = listNewTeamRecords(prevSnapshot, currSnapshot);
  const seen = await loadMap(store, TEAM_RECORDS_KEY);
  const sent = [];
  const nowMs = typeof now === "function" ? now() : Date.now();
  for (const rec of fresh) {
    const stamp = rec.key + ":" + rec.lapMs;
    if (seen[stamp]) continue;
    const res = await sendOwnerAlert({
      api, env, store,
      content: buildTeamRecordAlert({ track: rec.track, car: rec.car, lap: rec.lap }),
      embed: buildTeamRecordEmbed({ track: rec.track, car: rec.car, lap: rec.lap, lapsCount: fresh.length, gateway: "ONLINE", nowMs }),
      kind: "alert:record",
      now,
    });
    if (res.ok) {
      seen[stamp] = Date.now();
      sent.push(rec);
    }
  }
  if (store) await store.put(TEAM_RECORDS_KEY, seen);
  return { ok: true, sent };
}

export const ALERTS_COMMAND = {
  name: "alerts",
  name_localizations: { "en-US": "alerts", "en-GB": "alerts" },
  description: "Owner: silenciar o ver avisos por DM",
  description_localizations: { "en-US": "Owner: mute or inspect DM alerts", "en-GB": "Owner: mute or inspect DM alerts" },
  default_member_permissions: "0",
  contexts: [0, 1],
  integration_types: [0],
  options: [
    {
      type: 1, name: "mute", description: "Silenciar avisos durante N minutos",
      options: [{ type: 4, name: "minutos", description: "Minutos de silencio (0 = reactivar)", required: true, min_value: 0, max_value: 10080 }],
    },
    { type: 1, name: "status", description: "Ver silencio, limite y ultimo envio" },
  ],
};

function subcommand(interaction) {
  const opts = Array.isArray(interaction?.data?.options) ? interaction.data.options : [];
  return opts[0] && opts[0].type === 1 ? opts[0] : null;
}

function langOf(interaction) {
  const loc = String(interaction?.locale || interaction?.guild_locale || "es").toLowerCase();
  return loc.startsWith("en") ? "en" : "es";
}

export async function handleAlertsInteraction(interaction, { env = {}, store = null, now = () => Date.now() } = {}) {
  if (!interaction || interaction.type !== 2 || String(interaction.data?.name || "") !== "alerts") return null;
  const L = langOf(interaction);
  if (!isOwnerOrTeamAdmin(interaction, env)) {
    return { response: { type: 4, data: { flags: 64, content: L === "en" ? "Owner or Team Admin only." : "Solo el owner o Team Admin.", allowed_mentions: { parse: [] } } } };
  }
  const sub = subcommand(interaction);
  const name = sub ? String(sub.name) : "status";
  if (name === "mute") {
    const mins = Number((sub.options || []).find((o) => o.name === "minutos")?.value);
    const r = await setOwnerMute({ store, minutes: mins, now });
    const content = r.minutes > 0
      ? (L === "en" ? "Alerts muted for " + r.minutes + " min." : "Avisos silenciados durante " + r.minutes + " min.")
      : (L === "en" ? "Alerts unmuted." : "Avisos reactivados.");
    return { response: { type: 4, data: { flags: 64, content, allowed_mentions: { parse: [] } } } };
  }
  const state = await loadOwnerDmState(store);
  const mute = muteStatus(state, now());
  const lines = L === "en"
    ? [
      "Alerts status",
      padLabel("Mute") + (mute.muted ? mute.remainingMin + " min left" : "off"),
      padLabel("Sends") + String((state.sends || []).length) + " / 10 min",
    ]
    : [
      "Estado de avisos",
      padLabel("Silencio") + (mute.muted ? mute.remainingMin + " min restantes" : "apagado"),
      padLabel("Envios") + String((state.sends || []).length) + " / 10 min",
    ];
  return { response: { type: 4, data: { flags: 64, content: lines.join("\n"), allowed_mentions: { parse: [] } } } };
}

export function afterOnboardingRoles(interaction, assignedLang = null, assignedInterest = false) {
  const roles = new Set(memberRoleIds(interaction?.member));
  if (assignedLang === "es") roles.add(LANGUAGE_ROLES.es.id);
  if (assignedLang === "en") roles.add(LANGUAGE_ROLES.en.id);
  if (assignedInterest) {
    const values = Array.isArray(interaction?.data?.values) ? interaction.data.values : [];
    for (const key of values) {
      const entry = SELF_ROLES.find((r) => r.key === key);
      if (entry) roles.add(entry.id);
    }
  }
  return [...roles];
}
