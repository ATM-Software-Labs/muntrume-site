/**
 * Muntrume Motorsport · Lightweight Automoderation & #general Routing (0 AI calls, 0 extra bindings).
 *
 * - Never flags webhooks in RESULT_BOT_IDS or messages inside #races.
 * - Never deletes messages blindly from #general; suggests reactions/routes so useful info is kept.
 */

export const ALLOWED_DOMAINS = Object.freeze([
  "muntru.me",
  "iracing.com",
  "garage61.net",
  "iraceplan.com",
  "youtube.com",
  "youtu.be",
  "trujillomingorance.com",
]);

const URL_RE = /https?:\/\/[^\s<>()]+/gi;

function isAllowedUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    return ALLOWED_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}

/**
 * Evaluates a Discord message for spam, excessive mentions, caps, or non-whitelisted links.
 */
export function evaluateMessageAutomod(
  message = {},
  { racesChannelId = "", resultBotIds = [] } = {},
) {
  const authorId = String(message?.author?.id || "");
  const channelId = String(message?.channel_id || message?.channelId || "");

  if (resultBotIds.includes(authorId)) {
    return { flagged: false, reasons: [], action: "allow", exempt: "result_bot" };
  }
  if (racesChannelId && channelId === String(racesChannelId)) {
    return { flagged: false, reasons: [], action: "allow", exempt: "races_channel" };
  }

  const content = String(message?.content || "");
  const reasons = [];

  const mentions = Array.isArray(message?.mentions) ? message.mentions.length : 0;
  if (mentions >= 5) {
    reasons.push("excessive_mentions");
  }

  const urls = content.match(URL_RE) || [];
  const suspiciousUrls = urls.filter((u) => !isAllowedUrl(u));
  if (suspiciousUrls.length > 0) {
    reasons.push("untrusted_link");
  }

  const letters = content.replace(/[^a-zA-ZáéíóúÁÉÍÓÚñÑ]/g, "");
  if (letters.length >= 15) {
    const upper = letters.replace(/[^A-ZÁÉÍÓÚÑ]/g, "").length;
    if (upper / letters.length >= 0.8) {
      reasons.push("excessive_caps");
    }
  }

  if (/(.)\1{9,}/.test(content)) {
    reasons.push("repetitive_spam");
  }

  return {
    flagged: reasons.length > 0,
    reasons,
    suspiciousUrls,
    action: reasons.includes("untrusted_link") || reasons.includes("excessive_mentions")
      ? "delete_and_log"
      : reasons.length > 0
        ? "warn_ephemeral"
        : "allow",
    exempt: null,
  };
}

const ROUTE_RULES = [
  {
    category: "setups",
    reaction: "mmt_setup",
    target: "setups",
    label: "Setups / Garage 61",
    pattern: /\.sto\b|\b(setup|setups|garage\s*61|garage61|bop|diff|anti-?roll|arb|tc\d?|abs)\b/i,
  },
  {
    category: "telemetry",
    reaction: "mmt_telemetry",
    target: "laps",
    label: "Telemetría / Vueltas",
    pattern: /\b(telemetry|telemetr[ií]a|ibt|hotlap|sector|delta|youtube\.com|youtu\.be)\b/i,
  },
  {
    category: "races",
    reaction: "mmt_flag_checkered",
    target: "races",
    label: "Resultados / Incidencias",
    pattern: /\b(resultado|resultados|result|protesta|protest|incidente|incident|dnf|podio|podium|split)\b/i,
  },
  {
    category: "support",
    reaction: "mmt_warning",
    target: "help",
    label: "Soporte técnico / Hardware",
    pattern: /\b(volante|wheel|pedales|pedals|ffb|fov|fps|vr|bug|error|crash|driver|setup\s*pc)\b/i,
  },
];

/**
 * Classifies a #general message using lightweight in-memory rules.
 * Always non-destructive: suggests a reaction and target channel/forum for archiving.
 */
export function classifyGeneralMessage(content = "") {
  const text = String(content || "").trim();
  if (!text) return null;

  for (const rule of ROUTE_RULES) {
    if (rule.pattern.test(text)) {
      return {
        category: rule.category,
        target: rule.target,
        label: rule.label,
        reaction: rule.reaction,
        action: "suggest_route",
      };
    }
  }
  return null;
}
