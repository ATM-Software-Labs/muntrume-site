/**
 * Muntru Bot · ES/EN Outreach, Immediate Anti-Spam Opt-Out & Setup Triage (0 Cloudflare D1 reads).
 *
 * - Detects ES vs EN from user bio (when present) or prior messages without touching D1.
 * - Generates natural, low-friction welcome / return / bot-promo messages with simple onboarding steps.
 * - Immediately and permanently opts out users who reply with ES/EN refusals ("no me interesa",
 *   "no", "no gracias", "paso", "déjalo", "no me escribas", "not interested", "no thanks", "stop", "unsubscribe").
 * - Provides practical setup troubleshooting + Garage 61 upload triage without deleting/overwriting any `.sto`.
 */
import { detectChatLang } from "./teammate.mjs";
import { sanitizeBotText } from "./channel-policy.mjs";

export const DEFAULT_OUTREACH_COOLDOWN_MS = 14 * 24 * 60 * 60_000; // 14 days
export const MAX_OUTREACH_PER_USER = 2;
export const SETUP_NOTES_SIGNATURE = "muntru.me - Muntrume Motorsport | Setup by Alberto Trujillo";

const OPT_OUT_RE =
  /^(?:no|no\s+gracias|no\s+me\s+interesa|paso|d[eé]jalo|no\s+me\s+escribas|baja|para|not\s+interested|no\s+thanks|stop|unsubscribe)\b|\b(no\s+me\s+interesa|no\s+me\s+escribas|d[eé]jalo\s+ya|not\s+interested|no\s+thanks|unsubscribe|don'?t\s+(?:message|dm|write))\b/i;

export function detectOutreachLang({ bio = "", recentMessages = [], fallback = "es" } = {}) {
  const bioStr = String(bio || "").trim();
  if (bioStr.length >= 4) {
    const bioLang = detectChatLang(bioStr, "");
    if (bioLang === "en" || bioLang === "es") return bioLang;
    if (bioLang === "ca") return "es";
  }
  const combined = (Array.isArray(recentMessages) ? recentMessages : []).join(" ").trim();
  if (combined.length >= 4) {
    const msgLang = detectChatLang(combined, fallback);
    return msgLang === "en" ? "en" : "es";
  }
  return fallback === "en" ? "en" : "es";
}

export function isOptOutMessage(text) {
  return OPT_OUT_RE.test(String(text || "").trim());
}

export async function recordOptOut({ userId, reason = "user_request", store = null, nowMs = Date.now() } = {}) {
  const uid = String(userId || "").trim();
  if (!uid) return { ok: false, error: "missing_user_id", d1Reads: 0 };
  const map = (store ? await store.get("outreach_optout_map").catch(() => null) : null) || {};
  map[uid] = { optedOutAt: new Date(nowMs).toISOString(), reason };
  if (store) await store.put("outreach_optout_map", map).catch(() => {});
  return { ok: true, optedOut: true, userId: uid, d1Reads: 0 };
}

export async function isUserOptedOut({ userId, store = null } = {}) {
  const uid = String(userId || "").trim();
  if (!uid || !store) return false;
  const map = (await store.get("outreach_optout_map").catch(() => null)) || {};
  return Boolean(map[uid]);
}

export function buildOutreachMessage({
  kind = "welcome",
  lang = "es",
  origin = "https://muntru.me",
  botUrl = "https://bot.muntru.me",
} = {}) {
  const base = String(origin || "https://muntru.me").replace(/\/+$/, "");
  const bot = String(botUrl || "https://bot.muntru.me").replace(/\/+$/, "");
  const isEn = lang === "en";

  if (kind === "return") {
    return sanitizeBotText(
      isEn
        ? `Hey, quick note from Muntrume Motorsport: 2027 Season 1 is underway with updated road setups on Garage 61 and live BoP at <${base}/bop/>. If you want to jump back in, just grab your role in \`/roles\` or ask me anytime. Reply "stop" if you'd rather not receive updates.`
        : `Buenas desde Muntrume Motorsport: ya estamos rodando en 2027 Season 1 con setups road actualizados en Garage 61 y BoP en vivo en <${base}/bop/>. Si te apetece volver a pista con el equipo, elige tu rol en \`/roles\` o pregúntame por aquí. Si prefieres no recibir avisos, responde "no me interesa".`,
    );
  }
  if (kind === "promo") {
    return sanitizeBotText(
      isEn
        ? `Quick guide to Muntru Bot (<${bot}/>): use \`/semana\` for active 2027 S1 tracks, \`/bop-laps\` for live multiclass times, and \`/roles\` to unlock team channels step by step. Reply "no thanks" anytime to opt out.`
        : `Guía rápida de Muntru Bot (<${bot}/>): usa \`/semana\` para los circuitos de 2027 S1, \`/bop-laps\` para el BoP en vivo y \`/roles\` para desbloquear canales del equipo poco a poco. Si no te interesa, responde "no gracias" y no vuelvo a escribirte.`,
    );
  }
  return sanitizeBotText(
    isEn
      ? `Welcome to Muntrume Motorsport! You start in COMMUNITY and can unlock iRacing channels anytime via \`/roles\`. Setups and BoP live at <${base}/>. Reply "stop" if you prefer not to get tips.`
      : `Bienvenido a Muntrume Motorsport. Empiezas en COMMUNITY y puedes desbloquear los canales de iRacing cuando quieras con \`/roles\`. Tienes setups y BoP en <${base}/>. Si prefieres no recibir avisos, responde "no me interesa".`,
  );
}

export async function evaluateOutreachSend({
  userId,
  kind = "welcome",
  bio = "",
  recentMessages = [],
  store = null,
  nowMs = Date.now(),
  cooldownMs = DEFAULT_OUTREACH_COOLDOWN_MS,
  origin = "https://muntru.me",
  botUrl = "https://bot.muntru.me",
} = {}) {
  const uid = String(userId || "").trim();
  if (!uid) return { allowed: false, reason: "missing_user_id", d1Reads: 0 };

  if (await isUserOptedOut({ userId: uid, store })) {
    return { allowed: false, reason: "opted_out", d1Reads: 0 };
  }

  const logMap = (store ? await store.get("outreach_send_log").catch(() => null) : null) || {};
  const entry = logMap[uid] || { count: 0, lastSentMs: 0 };
  if (entry.count >= MAX_OUTREACH_PER_USER) {
    return { allowed: false, reason: "max_sends_reached", d1Reads: 0 };
  }
  if (entry.lastSentMs && nowMs - Number(entry.lastSentMs) < cooldownMs) {
    return { allowed: false, reason: "cooldown_active", d1Reads: 0 };
  }

  const lang = detectOutreachLang({ bio, recentMessages });
  const message = buildOutreachMessage({ kind, lang, origin, botUrl });

  if (store) {
    logMap[uid] = { count: entry.count + 1, lastSentMs: nowMs, lastKind: kind, lang };
    await store.put("outreach_send_log", logMap).catch(() => {});
  }

  return { allowed: true, lang, kind, message, d1Reads: 0 };
}

/**
 * Practical setup troubleshooting & Garage 61 upload triage (0 .sto modified/deleted, 0 D1 reads).
 */
export function diagnoseSetupIssue(text, { origin = "https://muntru.me" } = {}) {
  const s = String(text || "").trim();
  const base = String(origin || "https://muntru.me").replace(/\/+$/, "");
  const checks = [];

  if (/\b(subviraje|understeer|no\s+gira|se\s+va\s+de\s+morro)\b/i.test(s)) {
    checks.push("Subviraje: baja 1–2 clics el ARB delantero o retrasa el reparto de frenada (-0.4%) para cargar el eje delantero al entrar.");
  }
  if (/\b(sobreviraje|oversteer|cul[eé]a|se\s+va\s+de\s+atr[aá]s|trompo)\b/i.test(s)) {
    checks.push("Sobreviraje: sube +0.5% el reparto de frenada hacia delante, suaviza el ARB trasero o añade 1 clic de ala trasera.");
  }
  if (/\b(frenada|bloquea|lockup|abs|freno)\b/i.test(s)) {
    checks.push("Frenada: ajusta reparto de freno en pasos de 0.3% y vigila que la presión inicial no dispare el ABS al entrar al vértice.");
  }
  if (/\b(degradaci[oó]n|presi[oó]n|temperatura|goma|tyre|tire)\b/i.test(s)) {
    checks.push("Gomas / presiones: busca ventana estable en caliente tras 4–5 vueltas y reduce deslizamiento lateral en curvas rápidas.");
  }
  const missingG61 = /\b(falta\s+subir|no\s+sale\s+en\s+garage\s*61|subir\s+a\s+g61|garage\s*61|sync)\b/i.test(s);
  if (missingG61) {
    checks.push("Garage 61: confirma `Settings -> Setup Sync -> Muntrume Motorsport` activo en el Telemetry Agent y espera a que drene la cola local.");
  }

  if (checks.length === 0) {
    checks.push("Ajusta solo un parámetro por tanda de 5 vueltas (ARB o brake bias primero) y revisa las variantes `_Q/_R/_END/_W` disponibles.");
  }

  return {
    missingG61,
    signature: SETUP_NOTES_SIGNATURE,
    reply: sanitizeBotText(
      [
        "**Diagnóstico rápido de setup**",
        ...checks.map((c) => `• ${c}`),
        `• Firma de notas: \`${SETUP_NOTES_SIGNATURE}\` · <${base}/setups/>`,
      ].join("\n"),
    ),
    d1Reads: 0,
  };
}
