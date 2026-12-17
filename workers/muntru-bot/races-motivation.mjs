/**
 * Short motivational messages for #races (REST only, 0 D1 reads).
 * ES / EN / CA rotation, no repetition of recent phrases, strict cooldown and daily cap.
 * Storage is written ONLY when a message is actually sent.
 */
export const RACES_CHANNEL_ID = "1374758830977712148";
export const MOTIVATION_KEY = "races_motivation_v1";
export const COOLDOWN_MS = 7 * 3600_000; // minimum 7 h between sends
export const MAX_PER_DAY = 1;            // strict daily cap
export const RECENT_KEEP = 8;

export const PHRASES = {
  es: [
    "Buen ritmo hoy. Cada vuelta limpia suma, seguid así.",
    "Constancia antes que heroísmo: frenada en su sitio y el crono llega solo.",
    "Si hoy toca carrera, cabeza fría en la salida y respeto en la primera curva.",
    "Un stint bien hecho vale más que diez vueltas al límite. Vamos, equipo.",
    "Revisad presiones y combustible antes de salir. Lo pequeño también decide.",
    "Buen trabajo esta semana. A por la siguiente sesión con calma y precisión.",
  ],
  en: [
    "Good pace today. Every clean lap counts, keep it up.",
    "Consistency beats heroics: hit your braking points and the lap time follows.",
    "If you race today, stay calm at the start and give room in turn one.",
    "One tidy stint is worth more than ten laps on the edge. Let's go, team.",
    "Check pressures and fuel before heading out. The small things decide races.",
    "Solid work this week. Into the next session calm and precise.",
  ],
  ca: [
    "Bon ritme avui. Cada volta neta suma, continueu així.",
    "Constància abans que heroïcitats: frenada al seu lloc i el crono arriba sol.",
    "Si avui toca cursa, cap fred a la sortida i respecte al primer revolt.",
    "Un stint ben fet val més que deu voltes al límit. Som-hi, equip.",
    "Reviseu pressions i combustible abans de sortir. El petit també decideix.",
    "Bona feina aquesta setmana. Cap a la propera sessió amb calma i precisió.",
  ],
};
export const LANGS = ["es", "en", "ca"];

export function madridDayKey(ms) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date(ms));
}

/** Picks language by rotation and a phrase not used recently. recent: array of "lang:index". */
export function pickPhrase(state = {}, rand = Math.random) {
  const recent = Array.isArray(state.recent) ? state.recent : [];
  const lastLang = state.lastLang;
  const order = LANGS.filter((l) => l !== lastLang);
  const lang = order[Math.floor(rand() * order.length)] || LANGS[0];
  const pool = PHRASES[lang].map((_, i) => lang + ":" + i).filter((k) => !recent.includes(k));
  const fallback = PHRASES[lang].map((_, i) => lang + ":" + i);
  const list = pool.length ? pool : fallback;
  const key = list[Math.floor(rand() * list.length)];
  const idx = Number(key.split(":")[1]);
  return { key, lang, text: PHRASES[lang][idx] };
}

export function canSend(state = {}, nowMs = Date.now()) {
  if (state.lastSentMs && nowMs - state.lastSentMs < COOLDOWN_MS) return { ok: false, reason: "cooldown" };
  if (state.day === madridDayKey(nowMs) && (state.count || 0) >= MAX_PER_DAY) return { ok: false, reason: "daily_cap" };
  return { ok: true };
}

/**
 * Sends one motivational message to #races if cooldown and daily cap allow.
 * Never reacts to incoming messages (scheduler-only), so it cannot loop.
 */
export async function maybeSendRacesMotivation({ env = {}, api, store, now = () => Date.now(), rand = Math.random, dryRun = false, log = () => {}, channelBusy = null, timeoutMs = 6000 }) {
  if (env.RACES_MOTIVATION_ENABLED === "0") return { ok: true, skipped: true, reason: "disabled", writes: 0 };
  const channelId = String(env.RACES_MOTIVATION_CHANNEL_ID || RACES_CHANNEL_ID);
  if (channelId === String(env.GENERAL_CHANNEL_ID || "1188239583478022167")) return { ok: false, skipped: true, reason: "general_blocked", writes: 0 };
  const t = now();
  const state = (store && (await store.get(MOTIVATION_KEY))) || {};
  const gate = canSend(state, t);
  if (!gate.ok) return { ok: true, skipped: true, reason: gate.reason, writes: 0 };
  if (typeof channelBusy === "function" && (await channelBusy(channelId, t))) return { ok: true, skipped: true, reason: "channel_gap", writes: 0 }; // another automated post just went out in #races
  const pick = pickPhrase(state, rand);
  if (dryRun) return { ok: true, dryRun: true, lang: pick.lang, text: pick.text, writes: 0 };
  let timer;
  const res = await Promise.race([
    Promise.resolve().then(() => api("POST", "/channels/" + channelId + "/messages", { content: pick.text, allowed_mentions: { parse: [] } })).catch(() => ({ ok: false, status: 0 })),
    new Promise((r) => { timer = setTimeout(() => r({ ok: false, status: 0 }), timeoutMs); }),
  ]).finally(() => clearTimeout(timer)); // short bound: never hangs, never retries
  if (!res || !res.ok) { log({ msg: "races_motivation_failed", status: res && res.status }); return { ok: false, reason: "discord_" + (res && res.status), writes: 0 }; }
  const day = madridDayKey(t);
  const next = {
    lastSentMs: t,
    day,
    count: state.day === day ? (state.count || 0) + 1 : 1,
    lastLang: pick.lang,
    recent: [...(Array.isArray(state.recent) ? state.recent : []), pick.key].slice(-RECENT_KEEP),
  };
  await store.put(MOTIVATION_KEY, next);
  return { ok: true, sent: true, lang: pick.lang, messageId: res.data && res.data.id, writes: 1 };
}
