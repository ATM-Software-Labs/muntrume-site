/**
 * Muntrume Motorsport · Daily owner DM summary & lightweight DO self-learning (0 D1 reads).
 *
 * Tracks daily server activity inside GatewayBot's Durable Object storage (never D1):
 *   - messages per channel, commands used, Muntrume AI queries, top asked topics, active members
 * Sends one minimalist Spanish DM per 24h to the owner (DISCORD_OWNER_USER_ID or auto-located
 * "Alberto Trujillo II" in guild 1188239582865661992), with strict 24h anti-duplicate & dry-run support.
 */

import { suppressLinkPreviews } from "../../discord-bot/inactivity-watcher.mjs";

const SNOWFLAKE_RE = /^\d{15,22}$/;
const TOPIC_PATTERNS = [
  ["setups", /\b(setup|setups|reglaje|reglajes|balance|presi[oó]n|tyre|tire|arb)\b/i],
  ["endurance", /\b(endurance|resistencia|stint|stints|relevo|lemans|le mans|daytona|spa 24)\b/i],
  ["fuel", /\b(fuel|combustible|consumo|lift|coast|litros|parada|pit)\b/i],
  ["iracing", /\b(iracing|patch|parche|season|temporada|bop|irating|sr|safety rating)\b/i],
  ["gt3", /\b(gt3|porsche|ferrari|bmw|mclaren|mercedes|audi|aston|lamborghini|corvette)\b/i],
  ["gtp", /\b(gtp|lmdh|lmp2|963|cadillac|acura|prototype|prototipo)\b/i],
  ["skins", /\b(skin|skins|livery|liveries|pintura|dise[ñn]o|tga|psd)\b/i],
  ["telemetry", /\b(telemetr[ií]a|telemetry|overlay|mmt sync|trail braking|vuelta|lap)\b/i],
  ["calendar", /\b(calendario|calendar|horario|semana|week|evento|special event)\b/i],
  ["alonso", /\b(alonso|imola|valencia|consejo|radio)\b/i],
];

export function dateKeyUtc(ms = Date.now()) {
  return new Date(ms).toISOString().slice(0, 10);
}

export function extractTopics(text) {
  const s = String(text || "");
  if (!s) return [];
  const hits = [];
  for (const [name, rx] of TOPIC_PATTERNS) {
    if (rx.test(s)) hits.push(name);
  }
  return hits;
}

function emptyStats(day) {
  return {
    day,
    messagesByChannel: {},
    commandsUsed: {},
    aiQueries: 0,
    topics: {},
    unresolvedQuestions: [],
    activeUsers: [],
    lastSentDate: null,
  };
}

function topEntries(mapObj, limit = 5) {
  return Object.entries(mapObj || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit);
}

/** Formats the minimalist Spanish daily DM report with <url> no-preview formatting. */
export function formatDailyDigest(stats, { botUrl = "https://bot.muntru.me", origin = "https://muntru.me" } = {}) {
  const site = String(origin || "https://muntru.me").replace(/\/+$/, "");
  const bot = String(botUrl || "https://bot.muntru.me").replace(/\/+$/, "");
  const totalMsgs = Object.values(stats.messagesByChannel || {}).reduce((a, b) => a + b, 0);
  const totalCmds = Object.values(stats.commandsUsed || {}).reduce((a, b) => a + b, 0);
  const topCh = topEntries(stats.messagesByChannel, 4).map(([id, n]) => `<#${id}> (${n})`).join(" · ") || "sin actividad";
  const topCmd = topEntries(stats.commandsUsed, 5).map(([k, n]) => `\`/${k}\` (${n})`).join(" · ") || "ninguno";
  const topTopics = topEntries(stats.topics, 5).map(([k, n]) => `${k} (${n})`).join(" · ") || "sin temas destacados";
  const unresolvedList = (stats.unresolvedQuestions || []).slice(0, 4).map((q) => `«${q}»`).join(" · ") || "ninguna";

  const lines = [
    `**Parte diario · Muntru Bot** (${stats.day})`,
    `• **Actividad:** ${totalMsgs} mensajes · ${(stats.activeUsers || []).length} miembros activos`,
    `• **Canales activos:** ${topCh}`,
    `• **Comandos (${totalCmds}):** ${topCmd}`,
    `• **Consultas Muntrume AI:** ${stats.aiQueries || 0}`,
    `• **Temas más consultados (autoaprendizaje):** ${topTopics}`,
    `• **Dudas sin respuesta clara:** ${unresolvedList}`,
    `Estado: <${bot}/status> · IA: <https://ai.muntru.me> · Web: <${site}/bot/>`,
  ];
  return suppressLinkPreviews(lines.join("\n"));
}

/**
 * Creates a lightweight daily-digest & self-learning tracker backed by DO storage (0 D1 reads).
 */
export function createDailyDigest({
  env = {},
  api,
  store,
  aiSummaryProvider = null,
  now = () => Date.now(),
  log = (o) => console.log(JSON.stringify(o)),
} = {}) {
  const enabled = env.DAILY_DIGEST_ENABLED === "1";
  const dryRunDefault = env.DAILY_DIGEST_DRY_RUN !== "0";
  const targetHourUtc = Math.max(0, Math.min(23, Number(env.DAILY_DIGEST_HOUR_UTC ?? 20) || 20));
  const ownerQuery = String(env.DISCORD_OWNER_QUERY || "Alberto Trujillo II").trim();
  const guildId = String(env.DISCORD_GUILD_ID || "1188239582865661992").trim();
  const botUrl = String(env.BOT_PUBLIC_URL || env.PUBLIC_BOT_ORIGIN || "https://bot.muntru.me").replace(/\/+$/, "");
  const origin = String(env.PUBLIC_SITE_ORIGIN || "https://muntru.me").replace(/\/+$/, "");

  let mem = null;
  let dirty = false;
  let lastPersistMs = 0;
  const persistIntervalMs = Math.max(0, Number(env.DAILY_DIGEST_PERSIST_MS ?? 300_000));

  async function loadStats() {
    if (!mem) {
      mem = (store && (await store.get("dailyStats"))) || emptyStats(dateKeyUtc(now()));
    }
    return mem;
  }

  async function saveStats(st, { force = false } = {}) {
    mem = st;
    dirty = true;
    const tNow = now();
    if (!store) return;
    if (force || persistIntervalMs === 0 || lastPersistMs === 0 || tNow - lastPersistMs >= persistIntervalMs) {
      await store.put("dailyStats", st);
      dirty = false;
      lastPersistMs = tNow;
    }
  }

  async function flush() {
    if (!dirty || !mem || !store) return false;
    await store.put("dailyStats", mem);
    dirty = false;
    lastPersistMs = now();
    return true;
  }

  async function recordMessage(msg) {
    if (!msg || !msg.author || msg.author.bot === true || msg.webhook_id) return;
    const st = await loadStats();
    const chId = String(msg.channel_id || "");
    if (chId) st.messagesByChannel[chId] = (st.messagesByChannel[chId] || 0) + 1;
    const uid = String(msg.author.id || "");
    if (uid && !st.activeUsers.includes(uid) && st.activeUsers.length < 500) st.activeUsers.push(uid);
    for (const t of extractTopics(msg.content)) {
      st.topics[t] = (st.topics[t] || 0) + 1;
    }
    await saveStats(st, { force: false });
  }

  async function recordCommand({ name, userId, query, isAi = false, unresolved = false } = {}) {
    const st = await loadStats();
    if (!Array.isArray(st.unresolvedQuestions)) st.unresolvedQuestions = [];
    if (name) st.commandsUsed[name] = (st.commandsUsed[name] || 0) + 1;
    if (isAi) st.aiQueries = (st.aiQueries || 0) + 1;
    const uid = String(userId || "");
    if (uid && !st.activeUsers.includes(uid) && st.activeUsers.length < 500) st.activeUsers.push(uid);
    for (const t of extractTopics(query)) {
      st.topics[t] = (st.topics[t] || 0) + 1;
    }
    if (unresolved && query) {
      const cleanQ = String(query).replace(/\s+/g, " ").trim().slice(0, 90);
      if (cleanQ && !st.unresolvedQuestions.includes(cleanQ)) {
        st.unresolvedQuestions.unshift(cleanQ);
        if (st.unresolvedQuestions.length > 10) st.unresolvedQuestions.length = 10;
      }
    }
    await saveStats(st);
  }

  async function resolveOwnerId() {
    const explicit = String(env.DISCORD_OWNER_USER_ID || "").trim();
    if (SNOWFLAKE_RE.test(explicit)) return explicit;
    const cached = store ? await store.get("dailyOwnerId") : null;
    if (cached && SNOWFLAKE_RE.test(String(cached))) return String(cached);
    if (!api || !SNOWFLAKE_RE.test(guildId)) return null;
    const res = await api("GET", `/guilds/${guildId}/members/search?query=${encodeURIComponent(ownerQuery)}&limit=5`);
    if (!res || !res.ok || !Array.isArray(res.data)) return null;
    const targetLow = ownerQuery.toLowerCase();
    const match = res.data.find((m) => {
      const names = [m?.nick, m?.user?.global_name, m?.user?.username].filter(Boolean).map((s) => String(s).toLowerCase());
      return names.some((n) => n === targetLow || n.includes(targetLow));
    }) || res.data[0];
    const id = match && match.user && match.user.id ? String(match.user.id) : null;
    if (id && SNOWFLAKE_RE.test(id) && store) await store.put("dailyOwnerId", id);
    return id;
  }

  async function maybeSendDaily({ force = false, dryRun } = {}) {
    if (!enabled && !force) return { ok: true, action: "skip", reason: "disabled" };
    const tNow = now();
    const today = dateKeyUtc(tNow);
    const hourUtc = new Date(tNow).getUTCHours();
    const st = await loadStats();

    if (!force && st.lastSentDate === today) {
      return { ok: true, action: "skip", reason: "already_sent_today" };
    }
    if (!force && hourUtc < targetHourUtc) {
      return { ok: true, action: "skip", reason: "before_target_hour" };
    }

    const ownerId = await resolveOwnerId();
    if (!ownerId) {
      return { ok: false, action: "skip", reason: "owner_not_found" };
    }

    const effectiveDry = dryRun !== undefined ? Boolean(dryRun) : dryRunDefault;
    const mergedTopics = { ...(st.topics || {}) };
    const mergedUnresolved = [...(st.unresolvedQuestions || [])];
    if (typeof aiSummaryProvider === "function") {
      try {
        const aiSum = await aiSummaryProvider();
        if (aiSum && aiSum.ok) {
          for (const item of aiSum.topTopics || []) {
            if (item && item.topic) mergedTopics[item.topic] = (mergedTopics[item.topic] || 0) + Number(item.count || 1);
          }
          for (const q of aiSum.unresolved || []) {
            if (q && !mergedUnresolved.includes(q)) mergedUnresolved.push(q);
          }
        }
      } catch {}
    }
    const content = formatDailyDigest({ ...st, topics: mergedTopics, unresolvedQuestions: mergedUnresolved.slice(0, 6), day: today }, { botUrl, origin });

    if (effectiveDry) {
      const next = emptyStats(today);
      next.lastSentDate = today;
      await saveStats(next);
      log({ msg: "daily_digest_dry_run", ownerId, day: today });
      return { ok: true, action: "dry_run", ownerId, day: today, content };
    }

    const dm = await api("POST", "/users/@me/channels", { recipient_id: ownerId });
    const sent = dm && dm.ok && dm.data && dm.data.id
      ? await api("POST", `/channels/${dm.data.id}/messages`, { content, flags: 4, allowed_mentions: { parse: [] } })
      : dm;
    if (!sent || !sent.ok) {
      log({ msg: "daily_digest_failed", status: sent ? sent.status : 0 });
      return { ok: false, action: "error", reason: "dm_failed", status: sent ? sent.status : 0 };
    }

    const next = emptyStats(today);
    next.lastSentDate = today;
    await saveStats(next, { force: true });
    log({ msg: "daily_digest_sent", ownerId, day: today });
    return { ok: true, action: "sent", ownerId, day: today, content };
  }

  async function snapshot() {
    const st = await loadStats();
    return {
      enabled,
      dryRun: dryRunDefault,
      hourUtc: targetHourUtc,
      day: st.day,
      messages: Object.values(st.messagesByChannel || {}).reduce((a, b) => a + b, 0),
      commands: Object.values(st.commandsUsed || {}).reduce((a, b) => a + b, 0),
      aiQueries: st.aiQueries || 0,
      activeUsers: (st.activeUsers || []).length,
      topTopics: topEntries(st.topics, 3).map(([k]) => k),
      lastSentDate: st.lastSentDate,
    };
  }

  return { recordMessage, recordCommand, resolveOwnerId, maybeSendDaily, snapshot, flush };
}
