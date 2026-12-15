import { isGeneralChannel, isAutomatedPostBlocked, CHANNEL_ROUTES, sanitizeBotText } from "./channel-policy.mjs";
import { composeNaturalReply, detectSimracingTopic } from "./voice-lexicon.mjs";

export const DEFAULT_REACT_COOLDOWN_MS = 5 * 60_000;
export const DEFAULT_MILESTONE_COOLDOWN_MS = 20 * 60_000;
export const DEFAULT_RESCUE_DELAY_MS = 15 * 60_000;
export const DEFAULT_RESCUE_MAX_AGE_MS = 45 * 60_000;
export const DEFAULT_RESCUE_COOLDOWN_MS = 30 * 60_000;
export const DEFAULT_AUTONOMOUS_PULSE_COOLDOWN_MS = 8 * 60 * 60_000; // 8h spaced natural updates

const REACTION_RULES = [
  { emoji: "🏆", re: /\b(ganamos|guanyem|victoria|vict[oò]ria|p1|pole|podio|podi|podium|win)\b/i },
  { emoji: "⏱️", re: /\b(pb|r[eé]cord|vuelta\s+r[aá]pida|volta\s+r[aà]pida|fastest\s+lap|improved.*lap|baj[eé]\s+\d|he\s+bajado|personal\s+best)\b/i },
  { emoji: "🔧", re: /(\.sto\b|\b(?:setup|setups|telemetr[ií]a|telemetry|ibt|bop|combustible|fuel|delta|rake|diff|wing|aler[oó]n)\b)/i },
  { emoji: "🎨", re: /\b(livery|liveries|skin|skins|dise[ñn]o|disseny|pintura|captura|screenshot|wallpaper|foto\s+en\s+pista)\b/i },
  { emoji: "⚖️", re: /\b(protesta|protest|steward|comisario|sporting\s+code|resoluci[oó]n\s+de\s+protesta)\b/i },
  { emoji: "🏁", re: /\b(stint|carrera|cursa|race|endurance|resistencia|resist[eè]ncia|qualy|quali|parrilla|graella|pit\s?stop|box)\b/i },
];

const OPINION_INTENT_RE =
  /\b(opina|qu[eé]\s+opinas|que\s+opinas|qu[eè]\s+en\s+penses|com\s+ho\s+veus|piquete|c[oó]mo\s+lo\s+ves|como\s+lo\s+ves|ves\s+esto|recomiendas|recomanes|consejo\s+r[aá]pido|what\s+do\s+you\s+think|your\s+take|any\s+tip)\b/i;

const QUESTION_RE =
  /(\?\s*$|\b(alguien\s+sabe|alg[uú]\s+sap|c[oó]mo\s+se|com\s+es|d[oó]nde\s+est[aá]|on\s+[eé]s|donde\s+puedo|hay\s+setup|qu[eé]\s+coche|quin\s+cotxe|qu[eé]\s+presi[oó]n)\b)/i;

const CA_HINT_RE =
  /\b(bon\s+dia|bona\s+tarda|bona\s+nit|com\s+est[aà]s|com\s+vas|com\s+anem|qu[eè]\s+tal|qu[eè]\s+fas|qu[eè]\s+en\s+penses|gr[aà]cies|merc[eè]s|sisplau|si\s+us\s+plau|parla'?m\s+en\s+catal[aà]|en\s+catal[aà]|catal[aà]|cotxe|cursa|volta|voltes|pneum[aà]tics|pluja|molt\s+b[eé]|som-hi|ad[eé]u|fins\s+dem[aà]|acudit|aix[oò]|perqu[eè]|d'acord|doncs|apa|ep|t'agrada|vols|vull|fent)\b/i;

const EN_HINT_RE =
  /\b(hello|hey\s+there|what'?s\s+up|how\s+are\s+you|good\s+morning|good\s+evening|thanks|thank\s+you|cheers|please|mate|bro|lol|lmao|skill\s+issue|send\s+it|switch\s+to\s+english|in\s+english|speak\s+english|tyres?|tires?|lap\s+times?|weather|race\s+pace|stint|fuel|bye|see\s+ya|good\s+night|joke|funny|bored|alive)\b/i;

const ES_HINT_RE =
  /\b(hola|buenas|qu[eé]\s+tal|qu[eé]\s+pasa|c[oó]mo\s+est[aá]s|gracias|por\s+favor|coche|carrera|vuelta|vueltas|neum[aá]ticos|lluvia|jaja|jajaja|paquete|manco|muro|trompo|broma|chiste|adi[oó]s|hasta\s+luego|buenas\s+noches|en\s+espa[ñn]ol|castellano)\b/i;

const GREETING_RE =
  /^(?:hola|holaa+|holi|buenas(?:\s+(?:tardes|noches|d[ií]as))?|buenos\s+d[ií]as|bones|ey+|ei+|hey+(?:\s+there)?|hi+(?:\s+there)?|hello+(?:\s+there)?|good\s+(?:morning|afternoon|evening)|yo+|wenas|qu[eé]\s+tal|que\s+tal|qu[eé]\s+pasa|que\s+pasa|bon\s+dia|bona\s+tarda|bona\s+nit|ep+|com\s+anem|what'?s\s+up|sup|morning)\b[!.,?\s]*$/i;

const HOW_ARE_YOU_RE =
  /\b(c[oó]mo\s+est[aá]s|como\s+estas|qu[eé]\s+haces|que\s+haces|sigues\s+vivo|est[aá]s\s+ah[ií]|estas\s+ahi|com\s+est[aà]s|qu[eè]\s+fas|vius|how\s+are\s+you|how'?s\s+it\s+going|you\s+there|still\s+alive|what\s+are\s+you\s+up\s+to)\b/i;

const THANKS_RE =
  /\b(gracias|muchas\s+gracias|mil\s+gracias|gr[aà]cies|moltes\s+gr[aà]cies|merc[eè]s|thanks|thank\s+you|thx|cheers|crack|m[aá]quina|grande|genial|brutal|legend|nice\s+one)\b/i;

const BANTER_RE =
  /\b(jaja+|haha+|hehe+|xd+|lol+|lmao|lento|paquete|manco|muro|trompo|pique|troleo|broma|chiste|acudit|fantasma|a\s+fondo|gas+|som-hi|send\s+it|skill\s+issue|box\s+box|no\s+frenes|sin\s+frenos|sin\s+manos|meme|troll|joke|funny|bored|aburrid[oa]|avorrit)\b/i;

const BYE_RE =
  /\b(adi[oó]s|hasta\s+luego|hasta\s+ma[ñn]ana|me\s+voy|nos\s+vemos|buenas\s+noches|ad[eé]u|fins\s+dem[aà]|fins\s+aviat|bona\s+nit|bye|goodbye|see\s+ya|good\s+night|gn)\b/i;

/**
 * Detects user message language among Spanish ("es"), English ("en"), and Catalan ("ca").
 */
export function detectChatLang(content, fallback = "es") {
  const clean = String(content || "").replace(/<@!?\d+>/g, "").trim();
  const fb = fallback === "en" || fallback === "ca" ? fallback : "es";
  if (!clean) return fb;
  if (CA_HINT_RE.test(clean)) return "ca";
  const enHit = EN_HINT_RE.test(clean);
  const esHit = ES_HINT_RE.test(clean);
  if (enHit && !esHit) return "en";
  if (esHit && !enHit) return "es";
  return fb;
}

/**
 * Returns a subtle contextual reaction emoji for victory, lap record, setup, livery/screenshot,
 * protest, or race/stint messages (including `.sto` / image attachments), or null.
 */
export function pickTeammateReaction(content, { attachments = [] } = {}) {
  const text = String(content || "").trim();
  const atts = Array.isArray(attachments) ? attachments : [];
  if (atts.some((a) => /\.sto$/i.test(String(a?.filename || a?.name || "")))) return "🔧";
  if (text.length >= 4) {
    for (const rule of REACTION_RULES) {
      if (rule.re.test(text)) return rule.emoji;
    }
  }
  if (atts.some((a) => /\.(png|jpe?g|webp|tga)$/i.test(String(a?.filename || a?.name || "")))) {
    return "🎨";
  }
  return null;
}

const MILESTONE_REPLIES = {
  pb: {
    es: [
      "Vaya bajada de crono. Buena vuelta, a ver si aguanta esa referencia toda la semana.",
      "Buen mordisco al reloj. Ese sector limpio se nota en el delta.",
    ],
    en: [
      "Solid lap drop—let's see if that benchmark holds for the rest of the week.",
      "Nice chunk off the clock. Clean exit speed always pays off on the delta.",
    ],
    ca: [
      "Bona baixada de crono! A veure si aguanta aquesta referència tota la setmana.",
      "Bon mos al rellotge. Aquest sector net es nota al delta.",
    ],
  },
  setupShared: {
    es: [
      "Anotado ese setup. Recuerda que todo lo de equipo también queda sincronizado en Garage 61 (`Muntrume Motorsport`).",
      "Gracias por compartir setup con el box; así se afinan rápido las tandas de la semana.",
    ],
    en: [
      "Nice one sharing that setup—remember team variants also sync through Garage 61 (`Muntrume Motorsport`).",
      "Thanks for dropping the setup for the garage, makes weekly prep much faster.",
    ],
    ca: [
      "Gràcies per compartir el setup amb el box; recorda que també sincronitza per Garage 61 (`Muntrume Motorsport`).",
      "Anotat aquest setup, així afinarem ràpid el ritme de la setmana.",
    ],
  },
  weatherShift: {
    es: [
      "Ojo con el cambio de pista: revisa presiones en caliente y guarda un clic de TC por si patina la salida.",
      "Cuando cambia el clima o la temperatura de asfalto, las dos primeras vueltas mandan para leer el grip.",
    ],
    en: [
      "Heads up on the track shift—check hot pressures and keep a click of TC handy if exit grip drops.",
      "When weather or track temp moves, use the first two laps to read the new grip window.",
    ],
    ca: [
      "Ull amb el canvi de pista: revisa pressions en calent i guarda un clic de TC per si llisca a la sortida.",
      "Quan canvia el clima o la temperatura d'asfalt, les dues primeres voltes manen per llegir el grip.",
    ],
  },
  teamShoutout: {
    es: [
      "Vamos Muntrume. A dejar el listón alto en pista esta semana.",
      "Equipo enchufado en el muro. A por un stint limpio y buen ritmo.",
    ],
    en: [
      "Let's go Muntrume—keep it clean and fast out there this week.",
      "Pit wall is fired up. Let's put together a strong stint.",
    ],
    ca: [
      "Som-hi Muntrume! A deixar el llistó ben alt a pista aquesta setmana.",
      "Equip endollat al mur. A per un stint net i bon ritme.",
    ],
  },
};

const lastMilestonePick = new Map();

/**
 * Returns a short (1–2 line) natural teammate comment on clear team milestones
 * (lap drop/PB, shared setup, weather/track-temp shift, team shoutout), strictly
 * respecting per-channel cooldown, non-#general guard, and 0 D1 reads.
 */
export function pickMilestoneComment({
  content = "",
  attachments = [],
  channelId = "",
  isBot = false,
  isDm = false,
  lastCommentMs = 0,
  nowMs = Date.now(),
  cooldownMs = DEFAULT_MILESTONE_COOLDOWN_MS,
  env = {},
} = {}) {
  if (isBot || isDm || !channelId) return null;
  if (isGeneralChannel(channelId, env) || isAutomatedPostBlocked(channelId, env)) return null;
  const cd = Math.max(60_000, Number(cooldownMs || DEFAULT_MILESTONE_COOLDOWN_MS));
  if (lastCommentMs && nowMs - Number(lastCommentMs) < cd) return null;

  const text = String(content || "").trim();
  const atts = Array.isArray(attachments) ? attachments : [];
  const hasSto = atts.some((a) => /\.sto$/i.test(String(a?.filename || a?.name || "")));

  let kind = null;
  if (/\b(baj[eé]\s+(?:un|una|\d)|he\s+bajado|nuevo\s+pb|new\s+pb|personal\s+best|nuevo\s+r[eé]cord|vaig\s+baixar)\b/i.test(text)) {
    kind = "pb";
  } else if (hasSto || /\b(subido\s+el\s+setup|os\s+dejo\s+el\s+setup|comparto\s+setup|uploaded\s+(?:a|the)\s+setup|he\s+pujat\s+el\s+setup)\b/i.test(text)) {
    kind = "setupShared";
  } else if (/\b(cambiado\s+el\s+clima|empieza\s+a\s+llover|pista\s+mojada|subi[oó]\s+la\s+temperatura|track\s+temp\s+jumped|rain\s+is\s+coming|plou\s+a\s+pista)\b/i.test(text)) {
    kind = "weatherShift";
  } else if (/\b(vamos\s+muntrume|muntrume\s+motorsport|som-hi\s+muntrume|go\s+muntrume|equipo\s+muntrume)\b/i.test(text)) {
    kind = "teamShoutout";
  }
  if (!kind) return null;

  const lang = detectChatLang(text, "es");
  const pool = MILESTONE_REPLIES[kind]?.[lang] || MILESTONE_REPLIES[kind].es;
  const key = `${channelId}:${kind}:${lang}`;
  const prevIdx = lastMilestonePick.get(key);
  const nextIdx = prevIdx === undefined ? 0 : (prevIdx + 1) % pool.length;
  lastMilestonePick.set(key, nextIdx);
  return { kind, lang, content: sanitizeBotText(pool[nextIdx]) };
}

export function canReactInChannel({
  channelId,
  isBot = false,
  isDm = false,
  lastReactMs = 0,
  nowMs = Date.now(),
  cooldownMs = DEFAULT_REACT_COOLDOWN_MS,
  env = {},
}) {
  if (isBot || isDm || !channelId) return false;
  if (isGeneralChannel(channelId, env)) return false;
  const cd = Math.max(30_000, Number(cooldownMs || DEFAULT_REACT_COOLDOWN_MS));
  return !lastReactMs || nowMs - Number(lastReactMs) >= cd;
}

export function isTeammateOpinionPrompt(content) {
  return OPINION_INTENT_RE.test(String(content || ""));
}

/**
 * Classifies natural chat messages (greetings, how-are-you, thanks, banter, farewell, topical racing chat)
 * and composes a varied, non-repeating reply in ES, EN, or CA using the combinatorial pit-wall lexicon.
 */
export function buildConversationalReply(
  content,
  { lang = null, origin = "https://muntru.me", channelKey = "default", allowCasualFallback = false } = {},
) {
  const clean = String(content || "").replace(/<@!?\d+>/g, "").trim();
  const resolvedLang = lang === "en" || lang === "ca" || lang === "es" ? lang : detectChatLang(clean, "es");
  const opts = { lang: resolvedLang, origin, channelKey, seedText: clean };

  if (!clean) {
    return sanitizeBotText(composeNaturalReply({ ...opts, intent: "greeting" }));
  }
  if (isTeammateOpinionPrompt(clean)) {
    return buildTeammateOpinion(clean, { origin, lang: resolvedLang, channelKey });
  }
  if (GREETING_RE.test(clean)) {
    return sanitizeBotText(composeNaturalReply({ ...opts, intent: "greeting" }));
  }
  if (HOW_ARE_YOU_RE.test(clean)) {
    return sanitizeBotText(composeNaturalReply({ ...opts, intent: "howAreYou" }));
  }
  if (BYE_RE.test(clean)) {
    return sanitizeBotText(composeNaturalReply({ ...opts, intent: "bye" }));
  }
  if (THANKS_RE.test(clean)) {
    return sanitizeBotText(composeNaturalReply({ ...opts, intent: "thanks" }));
  }
  if (BANTER_RE.test(clean)) {
    return sanitizeBotText(composeNaturalReply({ ...opts, intent: "banter" }));
  }
  if (allowCasualFallback) {
    const topic = detectSimracingTopic(clean);
    return sanitizeBotText(composeNaturalReply({ ...opts, intent: "casual", topic }));
  }
  return null;
}

/**
 * Generates a short, direct simracing/engineering teammate opinion in ES, EN, or CA
 * (0 D1 reads, no leading emoji, non-repeating per channel).
 */
export function buildTeammateOpinion(topic, { origin = "https://muntru.me", lang = null, channelKey = "default" } = {}) {
  const clean = String(topic || "").replace(/<@!?\d+>/g, "").trim();
  const resolvedLang = lang === "en" || lang === "ca" || lang === "es" ? lang : detectChatLang(clean, "es");
  const detectedTopic = detectSimracingTopic(clean) || "delta";
  return sanitizeBotText(
    composeNaturalReply({
      intent: "casual",
      topic: detectedTopic,
      lang: resolvedLang,
      origin,
      channelKey,
      seedText: clean,
    }),
  );
}

/**
 * Tracks a potential unanswered member question in non-#general channels for rescue during 09:00–23:00 Europe/Madrid.
 */
export function createQuestionRescueTracker({
  delayMs = DEFAULT_RESCUE_DELAY_MS,
  maxAgeMs = DEFAULT_RESCUE_MAX_AGE_MS,
  cooldownMs = DEFAULT_RESCUE_COOLDOWN_MS,
} = {}) {
  const pendingByChannel = new Map();
  const lastRescueByChannel = new Map();

  function onMessage(msg, { env = {}, nowMs = Date.now(), selfId = null } = {}) {
    if (!msg || !msg.channel_id || !msg.guild_id) return;
    const chId = String(msg.channel_id);
    if (isGeneralChannel(chId, env)) return;

    const authorId = String(msg.author?.id || "");
    const isBot = Boolean(msg.author?.bot) || (selfId && authorId === String(selfId));
    const pending = pendingByChannel.get(chId);

    if (isBot) {
      pendingByChannel.delete(chId);
      return;
    }

    if (pending && authorId && authorId !== pending.authorId) {
      // Another human replied -> question answered.
      pendingByChannel.delete(chId);
      return;
    }

    const content = String(msg.content || "").trim();
    if (content.length >= 10 && QUESTION_RE.test(content)) {
      pendingByChannel.set(chId, {
        channelId: chId,
        messageId: String(msg.id || ""),
        authorId,
        content,
        createdAtMs: nowMs,
      });
    }
  }

  function collectDueRescues({ nowMs = Date.now(), isActiveWindow = true, origin = "https://muntru.me" } = {}) {
    if (!isActiveWindow) return [];
    const out = [];
    for (const [chId, q] of pendingByChannel.entries()) {
      const age = nowMs - q.createdAtMs;
      if (age > maxAgeMs) {
        pendingByChannel.delete(chId);
        continue;
      }
      if (age < delayMs) continue;
      const last = lastRescueByChannel.get(chId) || 0;
      if (last && nowMs - last < cooldownMs) continue;

      pendingByChannel.delete(chId);
      lastRescueByChannel.set(chId, nowMs);
      out.push({
        channelId: chId,
        replyToMessageId: q.messageId,
        content: buildTeammateOpinion(q.content, { origin, channelKey: chId }),
      });
    }
    return out;
  }

  return { onMessage, collectDueRescues, pendingByChannel };
}

/**
 * Lightweight autonomous spaced pulse for quiet Discord channels (0 Cloudflare D1 reads).
 * Rotates concrete updates (active week, conditions, setups/Garage 61, BoP/laps) strictly inside
 * permitted RACES / SETUPS / AUTOMATED (#bop-laps) channels, NEVER in #general, and never repeats
 * the same topic back-to-back.
 */
export async function runAutonomousPulse({
  env = {},
  api = null,
  store = null,
  weeklyData = null,
  conditionsData = null,
  setupsSnapshot = null,
  bopCache = null,
  isActiveWindow = true,
  nowMs = Date.now(),
  dryRun = false,
} = {}) {
  if (env.AUTONOMOUS_PULSE_ENABLED === "0") {
    return { ok: true, skipped: true, reason: "disabled", d1Reads: 0 };
  }
  if (!isActiveWindow) {
    return { ok: true, skipped: true, reason: "outside_active_window", d1Reads: 0 };
  }

  const cooldownMs = Math.max(60 * 60_000, Number(env.AUTONOMOUS_PULSE_COOLDOWN_MS || DEFAULT_AUTONOMOUS_PULSE_COOLDOWN_MS));
  const prevState = (store ? await store.get("autonomous_pulse_state").catch(() => null) : null) || {};
  if (prevState.lastSentMs && nowMs - Number(prevState.lastSentMs) < cooldownMs) {
    return { ok: true, skipped: true, reason: "cooldown", d1Reads: 0 };
  }

  const origin = String(env.PUBLIC_SITE_ORIGIN || "https://muntru.me").replace(/\/+$/, "");
  const racesCh = String(env.DISCORD_CH_RACES || CHANNEL_ROUTES.series || "1374758830977712148").trim();
  const setupsCh = String(env.DISCORD_CH_SETUPS || CHANNEL_ROUTES.setups || "1218987338600939590").trim();
  const bopCh = String(env.DISCORD_CH_BOP_LAPS || "1581819115767599194").trim();

  const w1 = Array.isArray(weeklyData?.weeks) ? weeklyData.weeks[0] : null;
  const tracksLabel = w1 && Array.isArray(w1.tracks) && w1.tracks.length
    ? w1.tracks.slice(0, 2).join(" · ")
    : "Autodromo Nazionale Monza · Watkins Glen International";

  const condCount = Array.isArray(conditionsData?.events) ? conditionsData.events.length : 0;
  const setupTotal = Number(setupsSnapshot?.totalRealVariantSto || setupsSnapshot?.localTeam2027S1?.totalRealVariantSto || 0);
  const lapCount = Number(bopCache?.parsedLapsCount || (Array.isArray(bopCache?.parsedLaps) ? bopCache.parsedLaps.length : 0));

  const candidates = [
    {
      id: "week_state",
      channelId: racesCh,
      content: sanitizeBotText(
        `**2027 Season 1 · Semana activa**\nCircuitos road en foco: ${tracksLabel}. Usa \`/semana\` o revisa el calendario completo en <${origin}/calendar/>.`,
      ),
    },
    {
      id: "event_conditions",
      channelId: racesCh,
      content: sanitizeBotText(
        `**Condiciones de pista · 2027 S1**\n${condCount > 0 ? `${condCount} eventos indexados` : "Previsión y formato de pista disponibles"} para GT Sprint e IMSA. Consulta temperatura y clima con \`/condiciones\`.`,
      ),
    },
    {
      id: "setups_sync",
      channelId: setupsCh,
      content: sanitizeBotText(
        `**Setups 2027 S1 · Garage 61**\n${setupTotal > 0 ? `${setupTotal} variantes reales (_Q, _R, _END, _W) listas` : "Variantes _Q, _R, _END y _W activas"} en el pack **Muntrume Motorsport** (\`Settings -> Setup Sync\`) y en <${origin}/setups/>.`,
      ),
    },
    {
      id: "bop_laps",
      channelId: bopCh,
      content: sanitizeBotText(
        `**BoP y vueltas registradas · 2027 S1**\n${lapCount > 0 ? `${lapCount} registros agregados en #laps` : "Tabla BoP multimarca (GT3, GTP, GT4) actualizada"} sin nombres de piloto. Consulta el detalle con \`/bop-laps\` o en <${origin}/bop/>.`,
      ),
    },
  ].filter((c) => c.channelId && !isGeneralChannel(c.channelId, env) && !isAutomatedPostBlocked(c.channelId, env));

  if (candidates.length === 0) {
    return { ok: true, skipped: true, reason: "no_allowed_channels", d1Reads: 0 };
  }

  const lastId = String(prevState.lastTopicId || "");
  const lastIdx = candidates.findIndex((c) => c.id === lastId);
  const nextIdx = lastIdx >= 0 ? (lastIdx + 1) % candidates.length : 0;
  const chosen = candidates[nextIdx];

  if (dryRun) {
    return { ok: true, dryRun: true, topicId: chosen.id, channelId: chosen.channelId, content: chosen.content, d1Reads: 0 };
  }

  if (!api) {
    return { ok: false, error: "discord_api_unavailable", d1Reads: 0 };
  }

  const res = await api("POST", `/channels/${chosen.channelId}/messages`, {
    content: chosen.content,
    flags: 4,
    allowed_mentions: { parse: [] },
  });

  if (!res?.ok) {
    return { ok: false, error: "discord_post_failed", status: res?.status || 0, channelId: chosen.channelId, d1Reads: 0 };
  }

  if (store) {
    await store.put("autonomous_pulse_state", {
      lastSentMs: nowMs,
      lastTopicId: chosen.id,
      lastChannelId: chosen.channelId,
      updatedAt: new Date(nowMs).toISOString(),
    }).catch(() => {});
  }

  return { ok: true, published: true, topicId: chosen.id, channelId: chosen.channelId, messageId: res.data?.id || null, d1Reads: 0 };
}
