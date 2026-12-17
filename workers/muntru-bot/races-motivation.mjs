import { withRacesTranslateButton } from "./races-translate.mjs";
/**
 * Short motivational messages for #races (REST only, 0 D1 reads).
 * Spanish by default (explicit RACES_LANG = en / ca only), no repetition of recent phrases, strict cooldown and daily cap.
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
    "Primera vuelta con cabeza: la carrera no se gana en la curva 1, pero se puede perder.",
    "Ritmo de carrera, no de clasificación. Neumáticos cuidados hasta la bandera.",
    "Respirad en las rectas, concentración en las frenadas. Paso a paso.",
    "Cero incidentes también es un resultado. Sumar limpio es sumar para el equipo.",
  ],
  en: [
    "Good pace today. Every clean lap counts, keep it up.",
    "Consistency beats heroics: hit your braking points and the lap time follows.",
    "If you race today, stay calm at the start and give room in turn one.",
    "One tidy stint is worth more than ten laps on the edge. Let's go, team.",
    "Check pressures and fuel before heading out. The small things decide races.",
    "Solid work this week. Into the next session calm and precise.",
    "Lap one with your head: you can't win the race in turn one, but you can lose it.",
    "Race pace, not quali pace. Look after the tyres until the flag.",
    "Breathe on the straights, focus on the braking zones. One step at a time.",
    "Zero incidents is a result too. Clean points are team points.",
  ],
  ca: [
    "Bon ritme avui. Cada volta neta suma, continueu així.",
    "Constància abans que heroïcitats: frenada al seu lloc i el crono arriba sol.",
    "Si avui toca cursa, cap fred a la sortida i respecte al primer revolt.",
    "Un stint ben fet val més que deu voltes al límit. Som-hi, equip.",
    "Reviseu pressions i combustible abans de sortir. El petit també decideix.",
    "Bona feina aquesta setmana. Cap a la propera sessió amb calma i precisió.",
    "Primera volta amb cap: la cursa no es guanya al primer revolt, però s'hi pot perdre.",
    "Ritme de cursa, no de classificació. Pneumàtics cuidats fins a la bandera.",
    "Respireu a les rectes, concentració a les frenades. Pas a pas.",
    "Zero incidents també és un resultat. Sumar net és sumar per a l'equip.",
  ],
};
export const LANGS = ["es", "en", "ca"];

export function madridDayKey(ms) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date(ms));
}

/** Picks language by rotation and a phrase not used recently. recent: array of "lang:index". */
export function racesMotivationLang(env = {}) {
  const base = String((env && env.RACES_LANG) || "").trim().toLowerCase().split(/[-_]/)[0];
  return LANGS.includes(base) ? base : "es";
}

/** Picks a phrase in one fixed language (#races default: Spanish) not used recently. */
export function pickPhrase(state = {}, rand = Math.random, lang = "es") {
  const recent = Array.isArray(state.recent) ? state.recent : [];
  lang = LANGS.includes(lang) ? lang : "es";
  const usedIdx = new Set(recent.map((k) => String(k).split(":")[1])); // same phrase in another language counts as used
  const strict = PHRASES[lang].map((_, i) => lang + ":" + i).filter((k) => !recent.includes(k) && !usedIdx.has(k.split(":")[1]));
  const pool = strict.length ? strict : PHRASES[lang].map((_, i) => lang + ":" + i).filter((k) => !recent.includes(k));
  const fallback = PHRASES[lang].map((_, i) => lang + ":" + i);
  const list = pool.length ? pool : fallback;
  const key = list[Math.floor(rand() * list.length)];
  const idx = Number(key.split(":")[1]);
  return { key, lang, text: PHRASES[lang][idx] };
}

/**
 * n distinct phrases in one language for the race sessions of a post, avoiding the recent keys
 * (deterministic order from rand). Returns [{ key, text }].
 */
export function pickSessionPhrases(lang, n, recent = [], rand = Math.random) {
  const l = PHRASES[lang] ? lang : "es";
  const all = PHRASES[l].map((_, i) => l + ":" + i);
  const usedIdx = new Set(recent.map((k) => String(k).split(":")[1]));
  const strict = all.filter((k) => !recent.includes(k) && !usedIdx.has(k.split(":")[1]));
  const fresh = strict.length >= n ? strict : all.filter((k) => !recent.includes(k));
  const pool = (fresh.length >= n ? fresh : [...fresh, ...all.filter((k) => !fresh.includes(k))]).slice();
  const out = [];
  while (out.length < n && pool.length) {
    const k = pool.splice(Math.floor(rand() * pool.length), 1)[0];
    out.push({ key: k, text: PHRASES[l][Number(k.split(":")[1])] });
  }
  return out;
}

/** Adds phrase keys to the recent list (no daily count change). One storage write. */
export async function recordPhraseKeys(store, keys = []) {
  if (!store || !keys.length) return 0;
  const state = (await store.get(MOTIVATION_KEY)) || {};
  const recent = [...(Array.isArray(state.recent) ? state.recent : []), ...keys].slice(-RECENT_KEEP);
  await store.put(MOTIVATION_KEY, { ...state, recent });
  return 1;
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
export async function maybeSendRacesMotivation({ env = {}, api, store, now = () => Date.now(), rand = Math.random, dryRun = false, log = () => {}, channelBusy = null, timeoutMs = 6000, explicit = false }) {
  if (env.RACES_MOTIVATION_ENABLED === "0") return { ok: true, skipped: true, reason: "disabled", writes: 0 };
  const channelId = String(env.RACES_MOTIVATION_CHANNEL_ID || RACES_CHANNEL_ID);
  if (channelId === String(env.GENERAL_CHANNEL_ID || "1188239583478022167")) return { ok: false, skipped: true, reason: "general_blocked", writes: 0 };
  const t = now();
  const state = (store && (await store.get(MOTIVATION_KEY))) || {};
  const gate = canSend(state, t);
  if (!gate.ok) return { ok: true, skipped: true, reason: gate.reason, writes: 0 };
  if (!explicit && typeof channelBusy === "function" && (await channelBusy(channelId, t))) return { ok: true, skipped: true, reason: "channel_gap", writes: 0 }; // another automated post just went out in #races
  const pick = pickPhrase(state, rand, racesMotivationLang(env));
  if (dryRun) return { ok: true, dryRun: true, lang: pick.lang, text: pick.text, writes: 0 };
  let timer;
  const res = await Promise.race([
    Promise.resolve().then(() => api("POST", "/channels/" + channelId + "/messages", { content: pick.text, allowed_mentions: { parse: [] }, components: withRacesTranslateButton([]) })).catch(() => ({ ok: false, status: 0 })),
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
  return { ok: true, sent: true, action: "sent", channelId, lang: pick.lang, messageId: res.data && res.data.id, writes: 1 };
}
