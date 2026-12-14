import { isGeneralChannel, sanitizeBotText } from "./channel-policy.mjs";

export const DEFAULT_REACT_COOLDOWN_MS = 5 * 60_000;
export const DEFAULT_RESCUE_DELAY_MS = 15 * 60_000;
export const DEFAULT_RESCUE_MAX_AGE_MS = 45 * 60_000;
export const DEFAULT_RESCUE_COOLDOWN_MS = 30 * 60_000;

const REACTION_RULES = [
  { emoji: "🏆", re: /\b(ganamos|victoria|p1|pole|podio|podium|pb|r[eé]cord|fastest|win)\b/i },
  { emoji: "🔧", re: /(\.sto\b|\b(?:setup|setups|telemetr[ií]a|telemetry|ibt|bop|combustible|fuel|delta|rake|diff|wing|aler[oó]n)\b)/i },
  { emoji: "🏁", re: /\b(stint|carrera|race|endurance|resistencia|qualy|quali|parrilla|pit\s?stop|box)\b/i },
];

const OPINION_INTENT_RE = /\b(opina|qu[eé]\s+opinas|que\s+opinas|piquete|c[oó]mo\s+lo\s+ves|como\s+lo\s+ves|ves\s+esto|recomiendas|consejo\s+r[aá]pido)\b/i;

const QUESTION_RE = /(\?\s*$|\b(alguien\s+sabe|c[oó]mo\s+se|d[oó]nde\s+est[aá]|donde\s+puedo|hay\s+setup|qu[eé]\s+coche|qu[eé]\s+presi[oó]n)\b)/i;

/**
 * Returns a subtle reaction emoji for racing/telemetry/setup/victory keywords, or null.
 */
export function pickTeammateReaction(content) {
  const text = String(content || "").trim();
  if (text.length < 4) return null;
  for (const rule of REACTION_RULES) {
    if (rule.re.test(text)) return rule.emoji;
  }
  return null;
}

export function canReactInChannel({ channelId, isBot = false, isDm = false, lastReactMs = 0, nowMs = Date.now(), cooldownMs = DEFAULT_REACT_COOLDOWN_MS, env = {} }) {
  if (isBot || isDm || !channelId) return false;
  if (isGeneralChannel(channelId, env)) return false;
  const cd = Math.max(30_000, Number(cooldownMs || DEFAULT_REACT_COOLDOWN_MS));
  return !lastReactMs || (nowMs - Number(lastReactMs)) >= cd;
}

export function isTeammateOpinionPrompt(content) {
  return OPINION_INTENT_RE.test(String(content || ""));
}

/**
 * Generates a short, direct simracing/engineering teammate opinion (0 D1 reads, no leading emoji).
 */
export function buildTeammateOpinion(topic, { origin = "https://muntru.me" } = {}) {
  const clean = String(topic || "").replace(/<@!?\d+>/g, "").trim();
  const base = String(origin || "https://muntru.me").replace(/\/+$/, "");

  let take = "Prioriza consistencia en tandas largas antes que buscar la vuelta mágica en qualy: dos décimas menos de riesgo en tráfico suelen dar posiciones al final del stint.";
  if (/\b(lluvia|wet|agua|mojado|rain)\b/i.test(clean)) {
    take = "En mojado, busca la línea fuera de la goma desde la vuelta de formación, sube 1–2 puntos el TC y protege la temperatura de frenos antes de abrir carga.";
  } else if (/\b(goma|tyre|tire|neum[aá]tico|desgaste|degradaci[oó]n|presi[oó]n)\b/i.test(clean)) {
    take = "Si el eje delantero cae a mitad de stint, suaviza entrada en curva rápida y revisa camber/presiones en caliente; en GT3 el ritmo de salida vale más que forzar el vértice.";
  } else if (/\b(fuel|combustible|consumo|lift|coast|litros|parada|pit)\b/i.test(clean)) {
    take = "Ahorra con lift & coast limpio antes de la referencia de frenada (50–70 m): pierdes menos de una décima por vuelta y puedes rascar una vuelta extra de ventana en box.";
  } else if (/\b(sobreviraje|oversteer|suelta|cul[eé]a|subviraje|understeer|setup|\.sto)\b/i.test(clean)) {
    take = `Para corregir balance sin romper el mapa aerodinámico, ajusta primero barra estabilizadora y mapa de freno antes de tocar muelles; tienes referencias en <${base}/setups/>.`;
  } else if (/\b(bop|coche|gt3|gtp|gt4|tcr|marca|parrilla)\b/i.test(clean)) {
    take = `En multimarca conviene elegir el coche donde claves frenada y salida sin desgaste extra; revisa los tiempos reales de la semana en <${base}/bop/>.`;
  } else if (/\b(endurance|resistencia|24h|12h|6h|stint|tr[aá]fico|nec)\b/i.test(clean)) {
    take = "En resistencia manda sobrevivir al tráfico: cede medio coche en vértices ciegos, evita pianos altos que dañen suelo y coordina combustible objetivo antes del relevo.";
  }

  return sanitizeBotText(take);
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
      if (last && (nowMs - last) < cooldownMs) continue;

      pendingByChannel.delete(chId);
      lastRescueByChannel.set(chId, nowMs);
      out.push({
        channelId: chId,
        replyToMessageId: q.messageId,
        content: buildTeammateOpinion(q.content, { origin }),
      });
    }
    return out;
  }

  return { onMessage, collectDueRescues, pendingByChannel };
}
