/**
 * Muntru Bot · Welcome / come-back invitation, immediate opt-out and natural promotion (ES / EN / CA).
 *
 * Anti-spam contract:
 * - At most ONE invitation per person, ever. No follow-ups or reminders (kind "followup" is always refused).
 * - Opt-out is immediate and permanent: once optedOut is true, no invite, follow-up or promo is sent again
 *   (central guard canSend + a REST guard used by the Gateway api()).
 * - Invitations only go by DM; if DMs are closed the attempt is recorded and nothing is posted in channels.
 * - Never in #general.
 * - State lives in memory + the EXISTING Gateway Durable Object storage (key "invite_registry_v1").
 *   0 Cloudflare D1 reads.
 *
 * Language: Discord does not let bots read profile bios, so the language comes from the user's own earlier
 * messages seen by the bot (lang hints), then the Discord locale when the payload has it, then Spanish.
 */

import { detectTeamLang, normalizeLang, createPhrasePicker } from "./team-voice.mjs";

export const INVITE_REGISTRY_KEY = "invite_registry_v1";
export const MAX_REGISTRY_USERS = 3000;
export const PROMO_USER_COOLDOWN_MS = 24 * 60 * 60_000;

/** Verified with curl (HTTP 200) on 2026-12-15. */
export const LINKS = Object.freeze({
  docs: "https://muntru.me/docs/",
  bot: "https://bot.muntru.me/",
  setups: "https://muntru.me/setups/",
  site: "https://muntru.me/",
});

function norm(text) {
  return String(text || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/<@!?\d+>/g, " ")
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, " ")
    .replace(/['\u2019]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Explicit refusals: count wherever the opt-out check runs (DM, reply to the invite, mention of the bot).
const STRONG_OPT_OUT = [
  /\bno me interesa(n)?\b/, /\bno estoy interesad[oa]\b/, /\bno interesad[oa]\b/, /\bno,? gracias\b/, /\bno muchas gracias\b/,
  /\bdejalo\b/, /\bdejame (en paz|tranquil[oa])\b/, /\bno me escrib(as|ais|an)( mas)?\b/, /\bno me (mandes|envies|mandeis) (mas )?(nada|mensajes)\b/,
  /\bno quiero (mas )?(mensajes|invitaciones|nada)\b/, /\b(darme|dame|me doy) de baja\b/, /\bno me molestes\b/,
  /\bnot interested\b/, /\bno thanks?\b/, /\bno thank you\b/, /\bunsubscribe\b/, /\bopt ?out\b/, /\bstop (messaging|texting|sending|writing)( me)?\b/,
  /\b(dont|do not) (message|dm|text|contact|write to) me\b/, /\bleave me alone\b/, /\bnot for me\b/, /\bno interest\b/,
];
// Bare one-word refusals: ONLY valid as a reply to the invitation (DM reply or reply to the invite message).
const BARE_OPT_OUT = /^(no+|nop+e?|nah+|paso|pass|stop|para|basta|nunca|never|baja)( gracias| thanks?)?$/;

/**
 * True when the text is a refusal / unsubscribe. A bare "no" / "paso" / "stop" only counts when
 * isInviteReply is true, never as general chat.
 */
export function isOptOut(text, lang = null, { isInviteReply = false } = {}) {
  const t = norm(text);
  if (!t) return false;
  if (t.length > 160) return false; // long messages are conversation, not a refusal
  if (STRONG_OPT_OUT.some((re) => re.test(t))) return true;
  return BARE_OPT_OUT.test(t) ? Boolean(isInviteReply) : false;
}

const INVITE_TEXT = {
  join: {
    es: [
      "¡Hola{name}! Bienvenido a Muntrume Motorsport. Si te apetece correr con nosotros, aquí tienes cómo empezar: {docs}",
      "¡Buenas{name}! Qué bien verte por Muntrume Motorsport. Lo básico para arrancar está aquí: {docs}",
    ],
    en: [
      "Hi{name}! Welcome to Muntrume Motorsport. If you fancy racing with us, here's how to get started: {docs}",
      "Hey{name}! Good to have you at Muntrume Motorsport. The basics to get going are here: {docs}",
    ],
  },
  comeback: {
    es: [
      "¡Hola{name}! Si algún día te apetece volver a Muntrume Motorsport, tienes la puerta abierta. Cómo volver, paso a paso: {docs}",
      "¡Buenas{name}! Te echamos de menos en Muntrume Motorsport. Si quieres volver, aquí lo tienes explicado: {docs}",
    ],
    en: [
      "Hi{name}! If you ever feel like coming back to Muntrume Motorsport, the door's open. How to rejoin, step by step: {docs}",
      "Hey{name}! We miss you at Muntrume Motorsport. If you'd like to come back, it's all explained here: {docs}",
    ],
  },
};

const INVITE_GUIDE = {
  es: "Si no sabes cómo: 1) abre la guía de arriba, 2) entra en el servidor y elige tu rol, 3) escríbeme en un canal del equipo o usa /ayuda. Cómo pedirme ayuda: {bot}\nSi no te interesa, responde \"no\" y no te vuelvo a escribir.",
  en: "Not sure how? 1) open the guide above, 2) join the server and pick your role, 3) message me in a team channel or use /ayuda. How to ask me for help: {bot}\nNot interested? Just reply \"no\" and I won't message you again.",
};

/** Short, no-pressure invitation with the guide and the opt-out hint (ES or EN only). */
export function buildInviteMessage({ lang = "es", kind = "join", name = "", variant = 0 } = {}) {
  const l = lang === "en" ? "en" : "es";
  const k = kind === "comeback" ? "comeback" : "join";
  const bank = INVITE_TEXT[k][l];
  const lead = bank[Math.abs(Number(variant) || 0) % bank.length];
  const nm = name ? " " + String(name).replace(/[@<>#*_\x60~|]/g, "").slice(0, 32) : "";
  const content = lead.replace("{name}", nm).replace("{docs}", LINKS.docs) + "\n" + INVITE_GUIDE[l].replace("{bot}", LINKS.bot);
  return { content, lang: l, kind: k };
}

/** Picks ES/EN for the invitation: earlier messages (hint) > Discord locale > Spanish. */
export function resolveInviteLang({ hint = null, locale = null } = {}) {
  if (hint === "en" || hint === "es") return hint;
  if (hint === "ca") return "es";
  const loc = String(locale || "").toLowerCase();
  if (loc.startsWith("en")) return "en";
  return "es";
}

/**
 * Per-user registry: { invitedAt, inviteMessageId, dmChannelId, inviteStatus, optedOut, optedOutAt, lang, langHint, promoAt }.
 */
export function createInviteRegistry({ store = null, now = () => Date.now() } = {}) {
  let users = null;
  const dmToUser = new Map();
  async function load() {
    if (users) return users;
    users = {};
    if (store) {
      try { const saved = await store.get(INVITE_REGISTRY_KEY); if (saved && typeof saved === "object") users = saved; } catch {}
    }
    for (const [uid, rec] of Object.entries(users)) if (rec && rec.dmChannelId) dmToUser.set(String(rec.dmChannelId), uid);
    return users;
  }
  async function save() {
    if (!store) return;
    const ids = Object.keys(users);
    if (ids.length > MAX_REGISTRY_USERS) {
      // Opted-out and invited users are never dropped; only plain language hints are trimmed.
      const droppable = ids.filter((id) => !users[id].optedOut && !users[id].invitedAt);
      for (const id of droppable.slice(0, ids.length - MAX_REGISTRY_USERS)) delete users[id];
    }
    try { await store.put(INVITE_REGISTRY_KEY, users); } catch {}
  }
  const rec = (uid) => (users[String(uid)] ||= {});
  async function get(uid) { await load(); return users[String(uid)] ? { ...users[String(uid)] } : null; }
  function isOptedOutSync(uid) { return Boolean(users && users[String(uid)] && users[String(uid)].optedOut); }
  /** Central guard for anything the bot sends TO a person on its own initiative. */
  async function canSend(uid, kind = "invite") {
    await load();
    const r = users[String(uid)] || {};
    if (r.optedOut) return { ok: false, reason: "opted_out" };
    if (kind === "followup" || kind === "reminder") return { ok: false, reason: "no_followups" };
    if (kind === "invite" && r.invitedAt) return { ok: false, reason: "already_invited" };
    if (kind === "promo" && r.promoAt && now() - r.promoAt < PROMO_USER_COOLDOWN_MS) return { ok: false, reason: "promo_cooldown" };
    return { ok: true };
  }
  async function markInvited(uid, { messageId = null, dmChannelId = null, status = "sent", lang = null, source = null } = {}) {
    await load();
    const r = rec(uid);
    Object.assign(r, { invitedAt: now(), inviteMessageId: messageId, dmChannelId, inviteStatus: status, lang, source });
    if (dmChannelId) dmToUser.set(String(dmChannelId), String(uid));
    await save();
  }
  async function markOptedOut(uid) {
    await load();
    const r = rec(uid);
    if (r.optedOut) return false;
    r.optedOut = true; r.optedOutAt = now();
    await save();
    return true;
  }
  async function markPromo(uid) { await load(); rec(uid).promoAt = now(); await save(); }
  /** Remembers the language of the user's own messages; writes only when it changes. */
  async function noteLang(uid, text) {
    await load();
    if (String(text || "").trim().length < 12) return null;
    const l = detectTeamLang(text, "");
    if (!l) return null;
    const r = rec(uid);
    if (r.langHint === l) return l;
    r.langHint = l;
    await save();
    return l;
  }
  function userForDmChannel(chId) { return dmToUser.get(String(chId || "")) || null; }
  return { load, get, canSend, markInvited, markOptedOut, markPromo, noteLang, isOptedOutSync, userForDmChannel, users: () => users };
}

/**
 * REST guard for the Gateway api(): refuses opening a DM with, or posting a message that mentions,
 * an opted-out user (covers welcome / engagement / idle messages from other modules too).
 */
export function guardOptOutWrite(method, route, body, registry) {
  if (!registry || String(method || "").toUpperCase() !== "POST") return null;
  const r = String(route || "");
  if (r === "/users/@me/channels" && body && body.recipient_id && registry.isOptedOutSync(body.recipient_id)) return "opted_out_dm_blocked";
  const m = r.match(/^\/channels\/(\d+)\/messages$/);
  if (m) {
    const dmUser = registry.userForDmChannel(m[1]);
    if (dmUser && registry.isOptedOutSync(dmUser)) return "opted_out_dm_blocked";
    const content = String(body?.content || "");
    const isReply = Boolean(body?.message_reference);
    if (!isReply) {
      for (const mm of content.matchAll(/<@!?(\d+)>/g)) if (registry.isOptedOutSync(mm[1])) return "opted_out_mention_blocked";
    }
  }
  return null;
}

/**
 * Sends the single invitation by DM. Records the attempt even when DMs are closed, so it is never retried.
 */
export async function sendInvite({ userId, api, registry, kind = "join", lang = null, locale = null, name = "", source = "member_join", dryRun = false, env = {} } = {}) {
  if (env.INVITES_ENABLED === "0") return { action: "skip", reason: "disabled" };
  if (!userId || !registry) return { action: "skip", reason: "invalid" };
  const guard = await registry.canSend(userId, "invite");
  if (!guard.ok) return { action: "skip", reason: guard.reason };
  const prev = await registry.get(userId);
  const l = lang === "en" || lang === "es" ? lang : resolveInviteLang({ hint: prev?.langHint, locale });
  const msg = buildInviteMessage({ lang: l, kind, name, variant: Number(String(userId).slice(-2)) || 0 });
  if (dryRun) return { action: "dry_run", lang: msg.lang, content: msg.content };
  if (!api) return { action: "skip", reason: "no_api" };
  const dm = await api("POST", "/users/@me/channels", { recipient_id: String(userId) });
  if (!dm || !dm.ok || !dm.data || !dm.data.id) {
    await registry.markInvited(userId, { status: "dm_unavailable", lang: msg.lang, source });
    return { action: "skip", reason: "dm_unavailable", lang: msg.lang };
  }
  const res = await api("POST", "/channels/" + dm.data.id + "/messages", { content: msg.content, allowed_mentions: { parse: [] }, flags: 4 });
  await registry.markInvited(userId, { messageId: res?.data?.id || null, dmChannelId: dm.data.id, status: res?.ok ? "sent" : "dm_closed", lang: msg.lang, source });
  return { action: res?.ok ? "sent" : "skip", reason: res?.ok ? undefined : "dm_closed", lang: msg.lang, content: msg.content };
}

/**
 * Opt-out handler for incoming messages. Runs only in reply contexts: a DM to the bot, a reply to the
 * invitation or to the bot, or a message that mentions the bot. Reacts quietly instead of writing back.
 */
export async function handleOptOutMessage(msg, { registry, api = null, selfId = null, isDm = false } = {}) {
  if (!msg || !registry || msg.author?.bot) return { optedOut: false };
  const uid = String(msg.author?.id || "");
  if (!uid) return { optedOut: false };
  const r = await registry.get(uid);
  const refId = msg.message_reference?.message_id || msg.referenced_message?.id || null;
  const repliesToBot = Boolean(msg.referenced_message?.author?.id && selfId && String(msg.referenced_message.author.id) === String(selfId));
  const isInviteReply = Boolean(r && r.invitedAt && ((isDm && (!r.dmChannelId || String(r.dmChannelId) === String(msg.channel_id))) || (refId && refId === r.inviteMessageId)));
  const mentionsBot = Boolean(selfId && (msg.mentions || []).some((u) => String(u.id) === String(selfId)));
  if (!isDm && !isInviteReply && !repliesToBot && !mentionsBot) return { optedOut: false };
  if (!isOptOut(msg.content, null, { isInviteReply })) return { optedOut: false };
  const changed = await registry.markOptedOut(uid);
  if (api && msg.id && msg.channel_id) {
    api("PUT", "/channels/" + msg.channel_id + "/messages/" + msg.id + "/reactions/" + encodeURIComponent("👍") + "/@me").catch(() => {});
  }
  return { optedOut: true, changed };
}

// ---------------------------------------------------------------------------------------------
// Natural promotion (replies only)
// ---------------------------------------------------------------------------------------------

const PROMO_RULES = [
  { topic: "setups", re: /(donde|on|where).{0,30}(setups?|reglajes?|\.sto)|(setups?|reglajes?).{0,20}(donde|on puc|where)/ },
  { topic: "races", re: /(donde|on|where).{0,30}(carreras|curses|races|resultados|resultats|results|bop)|(como|com|how).{0,20}(apunto|apuntar|inscri|sign up|join).{0,20}(carrera|cursa|race)/ },
  { topic: "guides", re: /(donde|on|where).{0,30}(guias?|guies|guides?|tutorial|docs?|documentacio)/ },
  { topic: "start", re: /(como|com|how).{0,20}(empiezo|empezar|empiezas|comenzar|comenco|comencar|start|get started|unirme|entrar|join|formar parte|sumarme|apuntarme)/ },
  { topic: "bot", re: /(que|what).{0,15}(hace|fa|does|do|haces|fas).{0,25}(bot|muntru)|(para|per|what).{0,10}(que|is).{0,10}(sirve|serveix|for)|(como|com|how).{0,15}(funciona|works?|use|usar|utilitzar).{0,20}(bot|muntru)|(bot|muntru).{0,25}(que hace|como funciona|what does|how does|com funciona|que fa)|^(que haces|what do you do|que fas)$/ },
];

/** Detects "what does the bot do / how does it work / where are guides, setups, races / how do I start". */
export function detectPromoQuestion(text) {
  const t = norm(text);
  if (!t || t.length > 220) return null;
  const raw = String(text || "").trim();
  const isQuestion = raw.includes("?") || /^(como|com|donde|on|que|what|how|where|para que|per que)\b/.test(t);
  if (!isQuestion) return null;
  for (const r of PROMO_RULES) if (r.re.test(t)) return r.topic;
  return null;
}

const PROMO_LINK = { bot: LINKS.bot, start: LINKS.docs, guides: LINKS.docs, setups: LINKS.setups, races: LINKS.site };

export const PROMO_TEXT = {
  es: {
    lead: [
      "Te cuento rápido: soy el bot de Muntrume Motorsport, echo una mano con setups, carreras y dudas del equipo.",
      "Corto y al grano: ayudo al equipo con setups, carreras, BoP y guías, y respondo dudas en los canales.",
      "Básicamente soy el compañero de muro del equipo: setups, resultados, guías y lo que necesites.",
    ],
    steps: {
      bot: ["Escríbeme mencionándome en un canal del equipo", "o usa /ayuda para ver lo que sé hacer", "Todo explicado aquí: {link}"],
      start: ["Lee la guía de inicio: {link}", "Elige tu rol en el servidor", "Pregúntame lo que quieras mencionándome"],
      guides: ["Las guías están aquí: {link}", "Si te atascas, mencióname en un canal del equipo"],
      setups: ["Los setups del equipo están en {link}", "Si un setup no te va, cuéntalo en SETUPS y lo miramos"],
      races: ["Carreras, BoP y novedades en {link}", "Los resúmenes salen en el canal de carreras"],
    },
  },
  en: {
    lead: [
      "Quick version: I'm the Muntrume Motorsport bot, I help out with setups, races and team questions.",
      "Short and sweet: I help the team with setups, races, BoP and guides, and answer questions in the channels.",
      "Think of me as the team's pit-wall buddy: setups, results, guides and whatever you need.",
    ],
    steps: {
      bot: ["Mention me in a team channel", "or use /ayuda to see what I can do", "It's all explained here: {link}"],
      start: ["Read the getting-started guide: {link}", "Pick your role in the server", "Ask me anything by mentioning me"],
      guides: ["Guides are here: {link}", "If you get stuck, mention me in a team channel"],
      setups: ["Team setups are on {link}", "If a setup doesn't work for you, post it in SETUPS and we'll take a look"],
      races: ["Races, BoP and news on {link}", "Race summaries land in the races channel"],
    },
  },
  ca: {
    lead: [
      "T'ho explico ràpid: soc el bot de Muntrume Motorsport, dono un cop de mà amb setups, curses i dubtes de l'equip.",
      "Curt i directe: ajudo l'equip amb setups, curses, BoP i guies, i responc dubtes als canals.",
      "Bàsicament soc el company de mur de l'equip: setups, resultats, guies i el que necessitis.",
    ],
    steps: {
      bot: ["Escriu-me mencionant-me en un canal de l'equip", "o fes servir /ayuda per veure què sé fer", "Tot explicat aquí: {link}"],
      start: ["Llegeix la guia d'inici: {link}", "Tria el teu rol al servidor", "Pregunta'm el que vulguis mencionant-me"],
      guides: ["Les guies són aquí: {link}", "Si t'encalles, menciona'm en un canal de l'equip"],
      setups: ["Els setups de l'equip són a {link}", "Si un setup no et va, explica-ho a SETUPS i ho mirem"],
      races: ["Curses, BoP i novetats a {link}", "Els resums surten al canal de curses"],
    },
  },
};

const PROMO_ROLES_ALLOWED = new Set(["setups", "raceForum", "community", "other"]);

/** Promo replies are allowed only in conversational roles (never #general, RACES or AUTOMATED). */
export function canPromoInRole(role) {
  return PROMO_ROLES_ALLOWED.has(String(role || ""));
}

let promoPicker = null;
/** Brief, friendly reply with the verified link and 2-3 simple steps; lead line rotates without repeats. */
export function buildPromoReply(text, { lang = null, topic = null, picker = null, scope = "promo" } = {}) {
  const tp = topic || detectPromoQuestion(text) || "bot";
  const l = normalizeLang(lang || detectTeamLang(text));
  const p = picker || (promoPicker ||= createPhrasePicker({ recentWindow: 2 }));
  const bank = PROMO_TEXT[l];
  const key = scope + "|promoLead|" + l;
  const hist = p.recent.get(key) || [];
  const free = bank.lead.map((_, i) => i).filter((i) => !hist.slice(-2).includes(i));
  const leadIdx = free[Math.floor(Math.random() * free.length) % free.length];
  p.recent.set(key, [...hist, leadIdx].slice(-2));
  const link = PROMO_LINK[tp] || LINKS.docs;
  const steps = bank.steps[tp] || bank.steps.bot;
  const lines = steps.map((s, i) => (i + 1) + ") " + s.replace("{link}", link));
  return { content: (tp === "bot" || tp === "start" ? bank.lead[leadIdx] + "\n" : "") + lines.join("\n"), lang: l, topic: tp, link };
}
