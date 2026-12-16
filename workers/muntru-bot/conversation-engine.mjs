/**
 * Muntru Bot · Customizable Natural Conversational Engine (0 Cloudflare D1 reads, 0 DO writes per message).
 *
 * Features:
 *   - Anti-repetition & thread memory in RAM: tracks last 6 messages (`recentContext`) and last 12 bot
 *     replies (`recentReplies`) per channel, explicitly instructing the LLM not to repeat recent openings
 *     and using moderate-high temperature for open chat.
 *   - Configurable persona (cached in RAM, persisted to DO only on change):
 *       * tone: "box" | "ingeniero" | "coach" | "brief"
 *       * frequency: "mentions" | "normal" | "active"
 *       * language: "auto" | "es" | "en" | "ca"
 *   - Practical team tools without spam:
 *       * Natural-language fuel/stint calculator (e.g. "45 min a 1:47 gastando 2.3L").
 *       * Quick stint/race debrief with actionable feedback (pace, tyres, incidents).
 */
import { sanitizeBotText } from "./channel-policy.mjs";
import { detectChatLang, buildConversationalReply, buildTeammateOpinion } from "./teammate.mjs";

const RIGID_FAQ_RE = /(?:esto es lo que encuentro|¿c[oó]mo cargo un setup|¿d[oó]nde est[aá]n las skins|no tengo dato confirmado para esa consulta concreta)/i;
const FORBIDDEN_BRAND_RE = /\bhymo\b/i;

export const VALID_TONES = ["box", "ingeniero", "coach", "brief"];
export const VALID_FREQUENCIES = ["mentions", "normal", "active"];
export const VALID_LANGUAGES = ["auto", "es", "en", "ca"];

export const DEFAULT_BOT_PERSONA = Object.freeze({
  tone: "box",
  frequency: "normal",
  language: "auto",
});

export function normalizeBotPersona(raw = {}) {
  const tone = VALID_TONES.includes(String(raw?.tone || "").toLowerCase())
    ? String(raw.tone).toLowerCase()
    : DEFAULT_BOT_PERSONA.tone;
  const frequency = VALID_FREQUENCIES.includes(String(raw?.frequency || "").toLowerCase())
    ? String(raw.frequency).toLowerCase()
    : DEFAULT_BOT_PERSONA.frequency;
  const language = VALID_LANGUAGES.includes(String(raw?.language || "").toLowerCase())
    ? String(raw.language).toLowerCase()
    : DEFAULT_BOT_PERSONA.language;
  return { tone, frequency, language };
}

export const STATIC_TEAM_CONTEXT = [
  "Equipo: Muntrume Motorsport (iRacing road/formula, 2027 Season 1).",
  "Pack reciente destacado: Chevy Corvette Z06 GT3.R Monza (8 variantes nativas v3: MMT_Z06_MNZ_R, R_SAFE, Q, END, END_SAFE, R_WET, R_WET_SAFE, Q_WET) en Garage 61 (pack Muntrume Motorsport) y muntru.me/setups/.",
  "BoP web: categorías multimarca (>3 marcas: GT3, GTP, GT4) en muntru.me/bop/ (sin nombres de piloto).",
  "Skins/liveries: skins.muntru.me y Trading Paints.",
].join(" ");

const TONE_INSTRUCTIONS = {
  box: "Personalidad: compañero cercano del muro de boxes (directo, natural, humor seco puntual, 1–3 frases).",
  ingeniero: "Personalidad: ingeniero de pista técnico y preciso (datos claros de presiones, balance, reparto de frenos o estrategia en 1–3 frases).",
  coach: "Personalidad: coach de equipo constructivo y enfocado en mentalidad, consistencia y gestión de carrera (1–3 frases, sin sonar cursi).",
  brief: "Personalidad: ultra breve y al grano (máximo 1 frase corta y directa, sin rodeos).",
};

function openingKey(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .trim()
    .split(/\s+/)
    .slice(0, 4)
    .join(" ");
}

export function createChannelMemory({
  maxChannels = 30,
  maxMessagesPerChannel = 6,
  maxRepliesPerChannel = 12,
} = {}) {
  const contextByChannel = new Map();
  const repliesByChannel = new Map();

  function evictIfNeeded(map, key) {
    if (!map.has(key) && map.size >= maxChannels) {
      const oldest = map.keys().next().value;
      if (oldest !== undefined) map.delete(oldest);
    }
  }

  function remember(channelId, entry) {
    const ch = String(channelId || "").trim();
    const text = String(entry?.text || "").replace(/\s+/g, " ").trim().slice(0, 260);
    if (!ch || !text) return;
    evictIfNeeded(contextByChannel, ch);
    const list = contextByChannel.get(ch) || [];
    list.push({
      author: String(entry?.author || (entry?.isBot ? "Muntru Bot" : "Piloto")).slice(0, 40),
      text,
      isBot: Boolean(entry?.isBot),
    });
    if (list.length > maxMessagesPerChannel) list.splice(0, list.length - maxMessagesPerChannel);
    contextByChannel.set(ch, list);

    if (entry?.isBot) {
      evictIfNeeded(repliesByChannel, ch);
      const rList = repliesByChannel.get(ch) || [];
      rList.push(text);
      if (rList.length > maxRepliesPerChannel) rList.splice(0, rList.length - maxRepliesPerChannel);
      repliesByChannel.set(ch, rList);
    }
  }

  function recent(channelId) {
    const ch = String(channelId || "").trim();
    return ch ? [...(contextByChannel.get(ch) || [])] : [];
  }

  function recentReplies(channelId) {
    const ch = String(channelId || "").trim();
    return ch ? [...(repliesByChannel.get(ch) || [])] : [];
  }

  return {
    remember,
    recent,
    recentReplies,
    size: () => contextByChannel.size,
  };
}

/**
 * Natural-language fuel & stint calculator (0 D1 reads, pure math).
 * Matches prompts like:
 *   "45 min a 1:47 gastando 2.3L"
 *   "60 minutos rodando en 1:46.5 consumo 2,8 litros"
 *   "stint 30m at 1:52 burning 3.1L"
 */
export function parseAndComputeNaturalFuel(text = "", lang = "es") {
  const clean = String(text || "").replace(/,/g, ".");
  const durMatch = clean.match(/\b(\d{1,3}(?:\.\d+)?)\s*(?:min(?:utos?|s)?|m)\b/i);
  const lapMatch = clean.match(/\b(\d{1,2}):([0-5]\d(?:\.\d{1,3})?)\b/);
  const consMatch = clean.match(/\b(\d+(?:\.\d+)?)\s*(?:l(?:itros?|iters?|\/v(?:uelta)?|\/lap)?)\b/i);
  if (!durMatch || !lapMatch || !consMatch) return null;

  const minutes = Number(durMatch[1]);
  const lapSec = Number(lapMatch[1]) * 60 + Number(lapMatch[2]);
  const lPerLap = Number(consMatch[1]);
  if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 1440) return null;
  if (!Number.isFinite(lapSec) || lapSec < 20 || lapSec > 900) return null;
  if (!Number.isFinite(lPerLap) || lPerLap <= 0.1 || lPerLap > 25) return null;

  const laps = Math.ceil((minutes * 60) / lapSec);
  const raceFuel = +(laps * lPerLap).toFixed(1);
  const safeFuel = +((laps + 1) * lPerLap).toFixed(1);
  const endFuel = +((laps + 2) * lPerLap).toFixed(1);
  const lapStr = `${lapMatch[1]}:${lapMatch[2]}`;

  const content = lang === "en"
    ? `For ${minutes} min at ${lapStr} (~${laps} laps @ ${lPerLap}L/lap): **${raceFuel} L** exact, **${safeFuel} L** with +1 formation/safety lap (${endFuel} L for +2L margin).`
    : lang === "ca"
      ? `Per a ${minutes} min a ${lapStr} (~${laps} voltes @ ${lPerLap}L/volta): **${raceFuel} L** justos, **${safeFuel} L** amb +1 volta de formació/marge (${endFuel} L si vols +2 voltes).`
      : `Para ${minutes} min a ${lapStr} (~${laps} vueltas @ ${lPerLap}L/vuelta): **${raceFuel} L** clavados, **${safeFuel} L** con +1 vuelta de formación/seguridad (${endFuel} L si prefieres +2 de margen).`;

  return {
    minutes,
    lapSec,
    lPerLap,
    laps,
    raceFuel,
    safeFuel,
    endFuel,
    content: sanitizeBotText(content),
  };
}

/**
 * Quick actionable debrief when a driver shares stint pace, tyre wear, handling or incidents (0 D1).
 */
export function buildQuickDebrief(text = "", lang = "es") {
  const clean = String(text || "").trim();
  if (clean.length < 18) return null;
  const hasLap = /\b\d{1,2}:[0-5]\d(?:[.,]\d{1,3})?\b/.test(clean);
  const hasStintCue = /\b(stint|tanda|carrera|cursa|ritmo|pace|gomas?|neum[aá]tic|tyres?|tires?|sobrecalent|overheat|desgaste|wear|subviraje|sobreviraje|understeer|oversteer|bloqueo|lockup|incidente|\d+x\b)\b/i.test(clean);
  if (!hasStintCue || (!hasLap && !/\b(sobrecalent|overheat|desgaste|wear|subviraje|sobreviraje|understeer|oversteer|bloqueo|lockup|\d+x\b)\b/i.test(clean))) {
    return null;
  }

  const rearHeat = /\b(traser[oa]s?|rear|sobreviraje|oversteer|patin|slide)\b/i.test(clean);
  const frontWear = /\b(delanter[oa]s?|front|subviraje|understeer|bloqueo|lockup)\b/i.test(clean);
  const incHit = clean.match(/\b(\d{1,2})x\b/i);
  const incNum = incHit ? Number(incHit[1]) : 0;
  const monzaChevy = /\b(chevy|corvette|z06)\b/i.test(clean) && /\b(monza|mnz)\b/i.test(clean);

  if (lang === "en") {
    const tip = rearHeat
      ? "Try +0.5% forward brake bias or +1 click TC to protect rear temps in the second half of the stint."
      : frontWear
        ? "Ease initial brake peak and trail off slightly earlier to save the front axle and cure mid-corner understeer."
        : incNum >= 6
          ? `Cut the ${incNum}x off-tracks by giving yourself half a car-width on exit kerbs—clean laps beat hero kerbs.`
          : "Keep that rhythm steady and focus on early throttle exits to hold tyre temps flat.";
    const ref = monzaChevy ? " If you want a calmer rear at Monza, try `MMT_Z06_MNZ_R_SAFE`." : "";
    return sanitizeBotText(`Quick debrief: ${tip}${ref}`);
  }
  if (lang === "ca") {
    const tip = rearHeat
      ? "Prova +0,5% de repartiment de fre endavant o +1 clic de TC per no coure les darreres a final de stint."
      : frontWear
        ? "Suavitza el pic inicial de fre i deixa anar una mica abans per salvar el tren davanter i reduir el subviratge."
        : incNum >= 6
          ? `Retalla aquests ${incNum}x deixant un marge d'un pam als pianos de sortida; val més constància neta.`
          : "Mantén aquesta consistència i prioritza sortides netes per estabilitzar la temperatura de goma.";
    const ref = monzaChevy ? " Si busques més calma darrere a Monza, tens `MMT_Z06_MNZ_R_SAFE`." : "";
    return sanitizeBotText(`Debrief ràpid: ${tip}${ref}`);
  }
  const tip = rearHeat
    ? "Prueba +0,5 % de reparto de freno adelante o +1 clic de TC para no sobrecalentar traseras al final del stint."
    : frontWear
      ? "Suaviza el pico inicial de frenada y suelta un poco antes para cuidar el tren delantero y quitar subviraje."
      : incNum >= 6
        ? `Recorta esos ${incNum}x dejando medio palmo en los pianos de salida; en tanda larga gana la limpieza.`
        : "Mantén esa consistencia y prioriza tracción limpia a la salida para estabilizar temperaturas de goma.";
  const ref = monzaChevy ? " Si quieres la trasera más sujeta en Monza, prueba `MMT_Z06_MNZ_R_SAFE`." : "";
  return sanitizeBotText(`Debrief rápido: ${tip}${ref}`);
}

export function buildCompactSystemPrompt({
  lang = "es",
  persona = DEFAULT_BOT_PERSONA,
  recentMessages = [],
  recentReplies = [],
  extraContext = "",
} = {}) {
  const p = normalizeBotPersona(persona);
  const langLabel = lang === "en" ? "English" : lang === "ca" ? "Catalan (català)" : "Spanish (castellano)";
  const toneLine = TONE_INSTRUCTIONS[p.tone] || TONE_INSTRUCTIONS.box;
  const history = Array.isArray(recentMessages) && recentMessages.length
    ? "\nContexto reciente del canal:\n" + recentMessages.map((m) => `- ${m.author}: ${m.text}`).join("\n")
    : "";
  const avoidList = Array.isArray(recentReplies) && recentReplies.length
    ? "\nFrases/aperturas ya usadas recientemente que NO debes repetir:\n" +
      recentReplies.slice(-8).map((r) => `- "${r.slice(0, 90)}"`).join("\n")
    : "";
  const extra = extraContext ? `\nContexto extra: ${extraContext}` : "";
  return [
    `Eres Muntru Bot, compañero de equipo e ingeniero de pista de Muntrume Motorsport. Responde SIEMPRE en ${langLabel}.`,
    toneLine,
    "Reglas: contesta exactamente a lo que preguntan variando apertura, longitud y enfoque; nunca pegues menús FAQ ni listas de enlaces no pedidos; incluye un enlace de muntru.me solo si aporta de verdad; nunca menciones tiendas externas.",
    `Datos ligeros en memoria: ${STATIC_TEAM_CONTEXT}${extra}${history}${avoidList}`,
  ].join("\n");
}

function cleanAiOutput(raw) {
  const s = String(raw || "").trim();
  if (!s || RIGID_FAQ_RE.test(s) || FORBIDDEN_BRAND_RE.test(s)) return "";
  return sanitizeBotText(s).slice(0, 1200);
}

function isRepeatedReply(candidate, recentReplies = []) {
  const candNorm = String(candidate || "").trim().toLowerCase();
  const candOpen = openingKey(candidate);
  if (!candNorm) return true;
  for (const prev of recentReplies) {
    const pNorm = String(prev || "").trim().toLowerCase();
    if (pNorm === candNorm) return true;
    if (candOpen && candOpen.length >= 8 && openingKey(prev) === candOpen) return true;
  }
  return false;
}

function applyToneStyle(text, tone, lang) {
  const clean = String(text || "").trim();
  if (!clean) return clean;
  if (tone === "brief") {
    const firstSentence = clean.split(/(?<=[.!?])\s+/)[0] || clean;
    return firstSentence.slice(0, 160);
  }
  if (tone === "coach" && !/(ánimo|calma|cabeza|consistencia|keep|focus|steady|ritme|calma)/i.test(clean)) {
    const tail = lang === "en" ? " Stay steady and trust the pace." : lang === "ca" ? " Mantén la calma i confia en el ritme." : " Mantén la calma y confía en el ritmo.";
    return `${clean}${tail}`;
  }
  return clean;
}

/**
 * Direct, natural fallback reply in ES / EN / CA when AI is unavailable or times out.
 * Never returns a rigid FAQ list, menu, or raw error trace, and avoids repeating recent replies.
 */
export function buildNaturalFallbackReply({
  text = "",
  lang = null,
  channelId = "",
  persona = DEFAULT_BOT_PERSONA,
  recentReplies = [],
  origin = "https://muntru.me",
} = {}) {
  const p = normalizeBotPersona(persona);
  const clean = String(text || "").replace(/<@!?\d+>/g, "").trim();
  const effLang = p.language !== "auto" ? p.language : (lang || detectChatLang(clean, "es"));
  const low = clean.toLowerCase();

  // 1) Natural-language fuel/stint calculator
  const fuel = parseAndComputeNaturalFuel(clean, effLang);
  if (fuel) return applyToneStyle(fuel.content, p.tone, effLang);

  // 2) Quick stint/race debrief
  const debrief = buildQuickDebrief(clean, effLang);
  if (debrief) return applyToneStyle(debrief, p.tone, effLang);

  // 3) Specific Chevy / Monza pack question
  if (/\b(chevy|corvette|z06)\b/i.test(low) && /\b(monza|mnz)\b/i.test(low)) {
    const msg = effLang === "en"
      ? `The Chevy Z06 GT3.R Monza pack is ready with all 8 variants (\`MMT_Z06_MNZ_R/Q/END/WET\` + safe specs) synced in Garage 61 under Muntrume Motorsport.`
      : effLang === "ca"
        ? `El pack del Chevy Z06 GT3.R per a Monza ja està llest amb les 8 variants (\`MMT_Z06_MNZ_R/Q/END/WET\` + safe) sincronitzades a Garage 61 dins Muntrume Motorsport.`
        : `El pack del Chevy Z06 GT3.R para Monza ya está listo con las 8 variantes (\`MMT_Z06_MNZ_R/Q/END/WET\` + safe) sincronizadas en Garage 61 dentro de Muntrume Motorsport.`;
    return applyToneStyle(sanitizeBotText(msg), p.tone, effLang);
  }

  // 4) Loading / finding setups
  if (/\b(cargar|instalar|d[oó]nde\s+est[aá]n?|where|load|install)\b/i.test(low) && /\b(setup|setups|\.sto)\b/i.test(low)) {
    const msg = effLang === "en"
      ? `Drop the \`.sto\` into \`Documents/iRacing/setups/<car>\` or enable Setup Sync in Garage 61 for the Muntrume Motorsport pack—it's also at <${origin}/setups/>.`
      : effLang === "ca"
        ? `Copia el \`.sto\` a \`Documents/iRacing/setups/<cotxe>\` o activa Setup Sync a Garage 61 amb el pack de Muntrume Motorsport; també els tens a <${origin}/setups/>.`
        : `Copia el \`.sto\` en \`Documents/iRacing/setups/<coche>\` o activa Setup Sync en Garage 61 con el pack de Muntrume Motorsport; también los tienes en <${origin}/setups/>.`;
    return applyToneStyle(sanitizeBotText(msg), p.tone, effLang);
  }

  // 5) Skins / liveries
  if (/\b(skin|skins|livery|liveries|pintura|trading\s+paints)\b/i.test(low)) {
    const msg = effLang === "en"
      ? `You can build or grab team liveries in <https://skins.muntru.me> and sync them straight through Trading Paints.`
      : effLang === "ca"
        ? `Pots editar o baixar les liveries de l'equip a <https://skins.muntru.me> i pujar-les directament a Trading Paints.`
        : `Puedes editar o descargar las liveries del equipo en <https://skins.muntru.me> y llevarlas directo a Trading Paints.`;
    return applyToneStyle(sanitizeBotText(msg), p.tone, effLang);
  }

  // 6) BoP / lap times
  if (/\b(bop|balance\s+of\s+performance|mejor\s+coche|fastest\s+car|qu[eé]\s+coche\s+va\s+mejor)\b/i.test(low)) {
    const msg = effLang === "en"
      ? `Check the live multi-brand BoP (GT3, GTP, GT4) at <${origin}/bop/> or run \`/bop-laps\`—go with the car that gives you the cleanest braking and exit stability over a full stint.`
      : effLang === "ca"
        ? `Tens el BoP multimarca al dia (GT3, GTP, GT4) a <${origin}/bop/> o amb \`/bop-laps\`; tria el cotxe que et doni més estabilitat en frenada i tracció tot el stint.`
        : `Tienes el BoP multimarca al día (GT3, GTP, GT4) en <${origin}/bop/> o con \`/bop-laps\`; quédate con el coche que mejor te aguante frenada y tracción todo el stint.`;
    return applyToneStyle(sanitizeBotText(msg), p.tone, effLang);
  }

  // 7) General simracing / setup / strategy / track question -> concise engineer take (try up to 3 variations to avoid repeating)
  if (/\b(setup|presi[oó]n|pressure|ala|wing|freno|brake|fuel|combustible|goma|tyre|tire|lluvia|wet|rain|stint|monza|spa|watkins|sebring|daytona|imola|subviraje|sobreviraje|understeer|oversteer|telemetr|delta|bop|gt3|gtp|gt4)\b/i.test(low)) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const cand = applyToneStyle(sanitizeBotText(buildTeammateOpinion(clean, { origin, channelKey: `${channelId}:${attempt}` })), p.tone, effLang);
      if (!isRepeatedReply(cand, recentReplies)) return cand;
    }
    return applyToneStyle(sanitizeBotText(buildTeammateOpinion(clean, { origin, channelKey: String(channelId || "") })), p.tone, effLang);
  }

  // 8) Conversational / casual / open question (retry up to 4 times to guarantee zero repetition against recentReplies)
  for (let attempt = 0; attempt < 4; attempt++) {
    const conv = buildConversationalReply(clean, { channelKey: `${channelId}:v${attempt}`, origin, fallbackLang: effLang });
    if (conv && conv.content && !RIGID_FAQ_RE.test(conv.content)) {
      const styled = applyToneStyle(sanitizeBotText(conv.content), p.tone, effLang);
      if (!isRepeatedReply(styled, recentReplies)) return styled;
    }
  }

  const genericPool = effLang === "en"
    ? [
        "Right here on the pit wall—tell me the car, track, or what you're testing and we'll dial it in.",
        "Listening from the garage. Drop the car and track and let's look at the numbers.",
        "Pit wall online—what are we working on today, pace or setup?",
      ]
    : effLang === "ca"
      ? [
          "Aquí al mur de boxes—digues-me cotxe, circuit o què estàs provant i ho mirem al moment.",
          "Pendent des del box. Passa'm cotxe i circuit i ho afinarem ràpid.",
          "Mur connectat: què estem polint avui, ritme o setup?",
        ]
      : [
          "Aquí en el muro de boxes—dime coche, circuito o qué estás probando y lo vemos al momento.",
          "Pendiente desde el box. Pásame coche y circuito y lo afinamos rápido.",
          "Muro conectado: ¿qué estamos puliendo hoy, ritmo o setup?",
        ];
  const freshGeneric = genericPool.find((g) => !isRepeatedReply(g, recentReplies)) || genericPool[0];
  return applyToneStyle(sanitizeBotText(freshGeneric), p.tone, effLang);
}

export function createConversationEngine({
  env = {},
  fetchImpl = globalThis.fetch,
  origin = "https://muntru.me",
  timeoutMs = 5500,
} = {}) {
  const memory = createChannelMemory();
  const cleanOrigin = String(origin || env.PUBLIC_SITE_ORIGIN || "https://muntru.me").replace(/\/+$/, "");

  async function callAiProvider({ systemPrompt, userText, lang, tone, effEnv }) {
    if (typeof fetchImpl !== "function") return "";
    const endpoint = String(effEnv.MUNTRUME_AI_ENDPOINT || "").trim();
    if (!endpoint || endpoint === "0") return "";

    const temperature = tone === "ingeniero" || tone === "brief" ? 0.62 : 0.82;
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
          temperature,
          maxTokens: tone === "brief" ? 90 : 220,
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
    persona = DEFAULT_BOT_PERSONA,
    env: runtimeEnv = null,
    extraContext = "",
  } = {}) {
    const effEnv = runtimeEnv ? { ...env, ...runtimeEnv } : env;
    const p = normalizeBotPersona(persona);
    const cleanText = String(text || "").replace(/<@!?\d+>/g, "").trim();
    const lang = p.language !== "auto" ? p.language : detectChatLang(cleanText, "es");
    const history = memory.recent(channelId);
    const prevReplies = memory.recentReplies(channelId);

    if (cleanText) {
      memory.remember(channelId, { author: authorName, text: cleanText, isBot: false });
    }

    // Fast exact local tools (0 latency, 0 AI cost, 0 D1): natural fuel/stint calculator
    const fuelHit = parseAndComputeNaturalFuel(cleanText, lang);
    if (fuelHit) {
      const content = applyToneStyle(fuelHit.content, p.tone, lang);
      memory.remember(channelId, { author: "Muntru Bot", text: content, isBot: true });
      return { content, lang, source: "fuel_calc", persona: p, d1Reads: 0 };
    }

    const systemPrompt = buildCompactSystemPrompt({
      lang,
      persona: p,
      recentMessages: history,
      recentReplies: prevReplies,
      extraContext,
    });

    let aiText = cleanText ? await callAiProvider({ systemPrompt, userText: cleanText, lang, tone: p.tone, effEnv }) : "";
    if (aiText && isRepeatedReply(aiText, prevReplies)) {
      aiText = ""; // Reject repetitive LLM answer -> use fresh natural variation
    }
    const finalText = aiText
      ? applyToneStyle(aiText, p.tone, lang)
      : buildNaturalFallbackReply({ text: cleanText, lang, channelId, persona: p, recentReplies: prevReplies, origin: cleanOrigin });
    const source = aiText ? "ai" : "natural_fallback";

    if (finalText) {
      memory.remember(channelId, { author: "Muntru Bot", text: finalText, isBot: true });
    }

    return {
      content: finalText,
      lang,
      source,
      persona: p,
      d1Reads: 0,
    };
  }

  return {
    remember: memory.remember,
    recent: memory.recent,
    recentReplies: memory.recentReplies,
    reply,
  };
}
