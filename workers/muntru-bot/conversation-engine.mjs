/**
 * Muntru Bot · Natural Conversational Engine (0 Cloudflare D1 reads, 0 DO writes).
 *
 * Replaces rigid FAQ dumps ("Esto es lo que encuentro / ¿Cómo cargo un setup...") with direct,
 * human 1–3 sentence replies from a Muntrume Motorsport teammate/engineer in ES / EN / CA:
 *   - Compact system prompt + lightweight static/in-memory context (2027 S1, Chevy Monza pack, Garage 61).
 *   - Per-channel rolling RAM memory (last 6 messages, max 30 channels; 0 storage writes).
 *   - Safe, natural fallback on AI timeout/failure (never rigid FAQ menus or stack traces).
 */
import { sanitizeBotText } from "./channel-policy.mjs";
import { detectChatLang, buildConversationalReply, buildTeammateOpinion } from "./teammate.mjs";

const RIGID_FAQ_RE = /(?:esto es lo que encuentro|¿c[oó]mo cargo un setup|¿d[oó]nde est[aá]n las skins|no tengo dato confirmado para esa consulta concreta)/i;
const FORBIDDEN_BRAND_RE = /\bhymo\b/i;

export const STATIC_TEAM_CONTEXT = [
  "Equipo: Muntrume Motorsport (iRacing road/formula, 2027 Season 1).",
  "Pack reciente destacado: Chevy Corvette Z06 GT3.R Monza (8 variantes nativas v3: MMT_Z06_MNZ_R, R_SAFE, Q, END, END_SAFE, R_WET, R_WET_SAFE, Q_WET) en Garage 61 (pack Muntrume Motorsport) y muntru.me/setups/.",
  "BoP web: categorías multimarca (>3 marcas: GT3, GTP, GT4) en muntru.me/bop/ (sin nombres de piloto).",
  "Skins/liveries: skins.muntru.me y Trading Paints.",
].join(" ");

export function createChannelMemory({ maxChannels = 30, maxMessagesPerChannel = 6 } = {}) {
  const byChannel = new Map();

  function remember(channelId, entry) {
    const ch = String(channelId || "").trim();
    const text = String(entry?.text || "").replace(/\s+/g, " ").trim().slice(0, 260);
    if (!ch || !text) return;
    if (!byChannel.has(ch) && byChannel.size >= maxChannels) {
      const oldest = byChannel.keys().next().value;
      if (oldest !== undefined) byChannel.delete(oldest);
    }
    const list = byChannel.get(ch) || [];
    list.push({
      author: String(entry?.author || (entry?.isBot ? "Muntru Bot" : "Piloto")).slice(0, 40),
      text,
      isBot: Boolean(entry?.isBot),
    });
    if (list.length > maxMessagesPerChannel) list.splice(0, list.length - maxMessagesPerChannel);
    byChannel.set(ch, list);
  }

  function recent(channelId) {
    const ch = String(channelId || "").trim();
    return ch ? [...(byChannel.get(ch) || [])] : [];
  }

  return { remember, recent, size: () => byChannel.size };
}

export function buildCompactSystemPrompt({ lang = "es", recentMessages = [], extraContext = "" } = {}) {
  const langLabel = lang === "en" ? "English" : lang === "ca" ? "Catalan (català)" : "Spanish (castellano)";
  const history = Array.isArray(recentMessages) && recentMessages.length
    ? "\nContexto reciente del canal:\n" + recentMessages.map((m) => `- ${m.author}: ${m.text}`).join("\n")
    : "";
  const extra = extraContext ? `\nContexto extra: ${extraContext}` : "";
  return [
    `Eres Muntru Bot, compañero de equipo e ingeniero de pista de Muntrume Motorsport. Responde SIEMPRE en ${langLabel}.`,
    "Estilo: natural, cercano, directo y técnico cuando toca; normalmente 1 a 3 frases claras.",
    "Reglas: contesta exactamente a lo que preguntan sin pegar menús FAQ ni listas largas de enlaces no pedidos; incluye un enlace de muntru.me solo si realmente aporta; nunca suenes a bot de soporte ni menciones tiendas externas.",
    `Datos ligeros en memoria: ${STATIC_TEAM_CONTEXT}${extra}${history}`,
  ].join("\n");
}

function cleanAiOutput(raw) {
  const s = String(raw || "").trim();
  if (!s || RIGID_FAQ_RE.test(s) || FORBIDDEN_BRAND_RE.test(s)) return "";
  return sanitizeBotText(s).slice(0, 1200);
}

/**
 * Direct, natural fallback reply in ES / EN / CA when AI is unavailable or times out.
 * Never returns a rigid FAQ list, menu, or raw error trace.
 */
export function buildNaturalFallbackReply({
  text = "",
  lang = null,
  channelId = "",
  origin = "https://muntru.me",
} = {}) {
  const clean = String(text || "").replace(/<@!?\d+>/g, "").trim();
  const effLang = lang || detectChatLang(clean, "es");
  const low = clean.toLowerCase();

  // Specific Chevy / Monza pack question
  if (/\b(chevy|corvette|z06)\b/i.test(low) && /\b(monza|mnz)\b/i.test(low)) {
    const msg = effLang === "en"
      ? `The Chevy Z06 GT3.R Monza pack is ready with all 8 variants (\`MMT_Z06_MNZ_R/Q/END/WET\` + safe specs) synced in Garage 61 under Muntrume Motorsport.`
      : effLang === "ca"
        ? `El pack del Chevy Z06 GT3.R per a Monza ja està llest amb les 8 variants (\`MMT_Z06_MNZ_R/Q/END/WET\` + safe) sincronitzades a Garage 61 dins Muntrume Motorsport.`
        : `El pack del Chevy Z06 GT3.R para Monza ya está listo con las 8 variantes (\`MMT_Z06_MNZ_R/Q/END/WET\` + safe) sincronizadas en Garage 61 dentro de Muntrume Motorsport.`;
    return sanitizeBotText(msg);
  }

  // Loading / finding setups
  if (/\b(cargar|instalar|d[oó]nde\s+est[aá]n?|where|load|install)\b/i.test(low) && /\b(setup|setups|\.sto)\b/i.test(low)) {
    const msg = effLang === "en"
      ? `Drop the \`.sto\` into \`Documents/iRacing/setups/<car>\` or enable Setup Sync in Garage 61 for the Muntrume Motorsport pack—it's also at <${origin}/setups/>.`
      : effLang === "ca"
        ? `Copia el \`.sto\` a \`Documents/iRacing/setups/<cotxe>\` o activa Setup Sync a Garage 61 amb el pack de Muntrume Motorsport; també els tens a <${origin}/setups/>.`
        : `Copia el \`.sto\` en \`Documents/iRacing/setups/<coche>\` o activa Setup Sync en Garage 61 con el pack de Muntrume Motorsport; también los tienes en <${origin}/setups/>.`;
    return sanitizeBotText(msg);
  }

  // Skins / liveries
  if (/\b(skin|skins|livery|liveries|pintura|trading\s+paints)\b/i.test(low)) {
    const msg = effLang === "en"
      ? `You can build or grab team liveries in <https://skins.muntru.me> and sync them straight through Trading Paints.`
      : effLang === "ca"
        ? `Pots editar o baixar les liveries de l'equip a <https://skins.muntru.me> i pujar-les directament a Trading Paints.`
        : `Puedes editar o descargar las liveries del equipo en <https://skins.muntru.me> y llevarlas directo a Trading Paints.`;
    return sanitizeBotText(msg);
  }

  // BoP / lap times
  if (/\b(bop|balance\s+of\s+performance|mejor\s+coche|fastest\s+car|qu[eé]\s+coche\s+va\s+mejor)\b/i.test(low)) {
    const msg = effLang === "en"
      ? `Check the live multi-brand BoP (GT3, GTP, GT4) at <${origin}/bop/> or run \`/bop-laps\`—go with the car that gives you the cleanest braking and exit stability over a full stint.`
      : effLang === "ca"
        ? `Tens el BoP multimarca al dia (GT3, GTP, GT4) a <${origin}/bop/> o amb \`/bop-laps\`; tria el cotxe que et doni més estabilitat en frenada i tracció tot el stint.`
        : `Tienes el BoP multimarca al día (GT3, GTP, GT4) en <${origin}/bop/> o con \`/bop-laps\`; quédate con el coche que mejor te aguante frenada y tracción todo el stint.`;
    return sanitizeBotText(msg);
  }

  // General simracing / setup / strategy / track question -> concise engineer take
  if (/\b(setup|presi[oó]n|pressure|ala|wing|freno|brake|fuel|combustible|goma|tyre|tire|lluvia|wet|rain|stint|monza|spa|watkins|sebring|daytona|imola|subviraje|sobreviraje|understeer|oversteer|telemetr|delta|bop|gt3|gtp|gt4)\b/i.test(low)) {
    return sanitizeBotText(buildTeammateOpinion(clean, { origin, channelKey: String(channelId || "") }));
  }

  // Conversational / casual / open question
  const conv = buildConversationalReply(clean, { channelKey: String(channelId || ""), origin, fallbackLang: effLang });
  if (conv && conv.content && !RIGID_FAQ_RE.test(conv.content)) {
    return sanitizeBotText(conv.content);
  }

  const generic = effLang === "en"
    ? "I'm right here on the pit wall—tell me the car, track, or what you're testing and we'll dial it in."
    : effLang === "ca"
      ? "Aquí al mur de boxes—digues-me cotxe, circuit o què estàs provant i ho mirem al moment."
      : "Aquí en el muro de boxes—dime coche, circuito o qué estás probando y lo vemos al momento.";
  return sanitizeBotText(generic);
}

export function createConversationEngine({
  env = {},
  fetchImpl = globalThis.fetch,
  origin = "https://muntru.me",
  timeoutMs = 5500,
} = {}) {
  const memory = createChannelMemory();
  const cleanOrigin = String(origin || env.PUBLIC_SITE_ORIGIN || "https://muntru.me").replace(/\/+$/, "");

  async function callAiProvider({ systemPrompt, userText, lang, effEnv }) {
    if (typeof fetchImpl !== "function") return "";
    const endpoint = String(effEnv.MUNTRUME_AI_ENDPOINT || "").trim();
    if (!endpoint || endpoint === "0") return "";

    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const res = await fetchImpl(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(effEnv.MUNTRUME_AI_KEY ? { Authorization: `Bearer ${effEnv.MUNTRUME_AI_KEY}` } : {}),
        },
        body: JSON.stringify({
          prompt: userText,
          question: userText,
          system: systemPrompt,
          lang,
          tier: effEnv.MUNTRUME_AI_TIER || "lite",
          maxTokens: 220,
        }),
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (!res || !res.ok) return "";
      const data = await res.json().catch(() => null);
      const raw = data?.answer || data?.reply || data?.text || data?.response || data?.choices?.[0]?.message?.content || "";
      return cleanAiOutput(raw);
    } catch {
      return "";
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function reply({
    text = "",
    channelId = "",
    authorName = "Piloto",
    env: runtimeEnv = null,
    extraContext = "",
  } = {}) {
    const effEnv = runtimeEnv ? { ...env, ...runtimeEnv } : env;
    const cleanText = String(text || "").replace(/<@!?\d+>/g, "").trim();
    const lang = detectChatLang(cleanText, "es");
    const history = memory.recent(channelId);

    if (cleanText) {
      memory.remember(channelId, { author: authorName, text: cleanText, isBot: false });
    }

    const systemPrompt = buildCompactSystemPrompt({
      lang,
      recentMessages: history,
      extraContext,
    });

    const aiText = cleanText ? await callAiProvider({ systemPrompt, userText: cleanText, lang, effEnv }) : "";
    const finalText = aiText || buildNaturalFallbackReply({ text: cleanText, lang, channelId, origin: cleanOrigin });
    const source = aiText ? "ai" : "natural_fallback";

    if (finalText) {
      memory.remember(channelId, { author: "Muntru Bot", text: finalText, isBot: true });
    }

    return {
      content: finalText,
      lang,
      source,
      d1Reads: 0,
    };
  }

  return {
    remember: memory.remember,
    recent: memory.recent,
    reply,
  };
}
