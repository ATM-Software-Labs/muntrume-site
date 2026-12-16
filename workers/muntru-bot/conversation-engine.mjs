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

/**
 * Contextual pre-stint checklist (fuel, cold brakes/tyres, track/weather prep) in ES / EN / CA (0 D1).
 */
export function buildPreStintBrief(text = "", lang = "es") {
  const clean = String(text || "").trim();
  if (!/\b(pre[-\s]?stint|antes\s+de\s+salir|voy\s+a\s+salir\s+a\s+pista|salgo\s+a\s+carrera|ready\s+for\s+(?:my\s+)?stint|starting\s+my\s+stint|abans\s+de\s+sortir|surt\s+a\s+pista|checklist\s+de\s+carrera)\b/i.test(clean)) {
    return null;
  }
  const wet = /\b(lluvia|mojado|wet|rain|pluja|mullat)\b/i.test(clean);
  const monzaChevy = /\b(chevy|corvette|z06)\b/i.test(clean) && /\b(monza|mnz)\b/i.test(clean);
  const packHint = monzaChevy
    ? (wet ? " (`MMT_Z06_MNZ_R_WET`)" : " (`MMT_Z06_MNZ_R` / `R_SAFE`)")
    : "";

  if (lang === "en") {
    const line = wet
      ? `Pre-stint (wet)${packHint}: check wet pressures, nudge brake bias +0.5% forward for standing water, and add +1 formation lap of fuel.`
      : `Pre-stint${packHint}: verify fuel (+1 safety lap), keep brake bias slightly forward for lap-1 cold tyres, and survive T1 cleanly before pushing.`;
    return sanitizeBotText(line);
  }
  if (lang === "ca") {
    const line = wet
      ? `Pre-stint (pluja)${packHint}: revisa pressions de mullat, puja +0,5% el repartiment de fre endavant i afegeix +1 volta de marge de combustible.`
      : `Pre-stint${packHint}: comprova benzina (+1 volta de seguretat), frena suau les dues primeres voltes amb gomes fredes i passa net la T1.`;
    return sanitizeBotText(line);
  }
  const line = wet
    ? `Pre-stint (lluvia)${packHint}: revisa presiones de mojado, sube +0,5 % el reparto de freno adelante y mete +1 vuelta de combustible de margen.`
    : `Pre-stint${packHint}: verifica combustible (+1 vuelta de seguridad), frena progresivo las dos primeras vueltas en frío y pasa limpia la T1 antes de apretar.`;
  return sanitizeBotText(line);
}

/**
 * Concise setup/handling guidance when someone asks for a setup or describes a car balance issue (0 D1).
 */
export function buildQuickSetupHelp(text = "", lang = "es", origin = "https://muntru.me") {
  const clean = String(text || "").trim();
  if (!/\b(necesito\s+setup|busco\s+setup|alguien\s+tiene\s+setup|reglaje|need\s+a?\s*setup|looking\s+for\s+a?\s*setup|se\s+me\s+va\s+de\s+atr[aá]s|se\s+va\s+de\s+morro|necessito\s+setup)\b/i.test(clean)) {
    return null;
  }
  const rearLoose = /\b(atr[aá]s|trasera|sobrevir|oversteer|tromp|loose)\b/i.test(clean);
  const frontPush = /\b(morro|delant|subvir|understeer|push)\b/i.test(clean);
  if (lang === "en") {
    const fix = rearLoose
      ? "Soften rear ARB 1 click or move brake bias +0.4% forward to settle rear rotation."
      : frontPush
        ? "Drop front ARB 1 click or add a touch of rear rake for sharper apex turn-in."
        : `Team setups sync via Garage 61 (\`Muntrume Motorsport\`) and <${origin}/setups/>—you can also claim 1 car promo pack with \`/pack-promo\`.`;
    return sanitizeBotText(fix);
  }
  if (lang === "ca") {
    const fix = rearLoose
      ? "Afluixa 1 clic la barra darrera o avança +0,4% el fre per assentar la part posterior."
      : frontPush
        ? "Baixa 1 clic la barra davantera o dona una mica més de rake per entrar millor al vèrtex."
        : `Els setups de l'equip sincronitzen a Garage 61 (\`Muntrume Motorsport\`) i a <${origin}/setups/>—també pots demanar 1 pack promo per cotxe amb \`/pack-promo\`.`;
    return sanitizeBotText(fix);
  }
  const fix = rearLoose
    ? "Ablanda 1 clic la barra trasera o adelanta +0,4 % el reparto de freno para sujetar la trasera."
    : frontPush
      ? "Baja 1 clic la barra delantera o sube un punto de rake atrás para ganar giro en vértice."
      : `Los setups del equipo sincronizan en Garage 61 (\`Muntrume Motorsport\`) y en <${origin}/setups/>—también puedes pedir 1 pack promo de un coche con \`/pack-promo\`.`;
  return sanitizeBotText(fix);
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
 * Apply moderate Markdown format for technical/data content:
 * - Bold key numeric values (e.g., "2.3L" -> "**2.3L**_")
 * - Subtle formatting for race/setup data, no FAQ lists
 */
function applyToneStyleMarkdown(text, lang) {
  const clean = String(text || "").trim();
  if (!clean) return clean;
  let formatted = clean
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\([0-9]+\.[0-9]+\)\s*L/g, "**$1 L**")
    .replace(/(\d+)\s*vueltas?/gi, (m) => `${m} `)
    .replace(/**/g, "");
  // Add subtle bold to first numeric value if present
  const numMatch = formatted.match(/(\d+\.?\d*)\s*L/i);
  if (numMatch) {
    formatted = formatted.replace(numMatch[0], `**${numMatch[0]}**_`);
  }
  return formatted;
}

/**
 * Apply plain brief format for simple replies:
 * - Single sentence, max 160 chars
 * - Coach tone adds closing encouragement
 */
function applyToneStyleBrief(text, tone, lang) {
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

  // 2) Pre-stint checklist
  const preStint = buildPreStintBrief(clean, effLang);
  if (preStint && !isRepeatedReply(preStint, recentReplies)) return applyToneStyle(preStint, p.tone, effLang);

  // 3) Quick setup/handling help
  const setupHelp = buildQuickSetupHelp(clean, effLang, origin);
  if (setupHelp && !isRepeatedReply(setupHelp, recentReplies)) return applyToneStyle(setupHelp, p.tone, effLang);

  // 4) Quick stint/race debrief
  const debrief = buildQuickDebrief(clean, effLang);
  if (debrief && !isRepeatedReply(debrief, recentReplies)) return applyToneStyle(debrief, p.tone, effLang);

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

  // 8) Conversacional / casual / pregunta abierta (reintentos hasta 4 veces para garantizar cero repetición contra recentReplies)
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

/**
 * Detect track condition: seco, lluvia/wet, cualify/qualy, carrera/resistencia/endurance
 */
function detectTrackCondition(low, lang) {
  // Wet/moist track
  if (/\b(lluvia|wet|rain|pluja|mojado|mullat)\b/i.test(low)) {
    const isQualy = /\b(qualy|cualify|quali)\b/i.test(low);
    const isRace = /\b(carrera|race|endurance|resistencia)\b/i.test(low);
    if (isQualy) {
      return lang === "en"
        ? `When qualifying on wet track, new tires have less grip initially. Make smooth brake inputs in the first 2-3 laps and seek front/rear pressure balance. If it rains during the race, consider early pit strategy for intermediate tires.`
        : effLang === "ca"
          ? `Quant es qualy en pista moltjada, les noves gomes tenen menys agarre al principi. Aplauda frenades suaves les primeres 2-3 voltes i busca l'equilibre de pressió davant/arreter. Si pluja durant laorsa, considera estratègia de pits primer per a gomes intermediàries.`
          : `When qualifying on wet track, new tires have less grip initially. Make smooth brake inputs in the first 2-3 laps and seek front/rear pressure balance. If it rains during the race, consider early pit strategy for intermediate tires.`;
    }
    if (isRace) {
      return lang === "en"
        ? `Wet track: the first few laps are a risky decision. Brake gently at T1, seek tire temperature in the 2-3 initial laps and value intermediate tires if the rain doesn't remit. Strategic pits to change to slicks as the track progressively dries.`
        : effLang === "ca"
          ? `Pista moltjada: les primeres voltes són decisiu. Frena suau la T1, busca temperatura de goma les 2-3 primeres voltes i valora gomes intermediàries si la pluja no remi. Estratègia de pits per canviar a slicks quan la pista es sequi progressivament.`
          : `Wet track: the first few laps are a risky decision. Brake gently at T1, seek tire temperature in the 2-3 initial laps and value intermediate tires if the rain doesn't remit. Strategic pits to change to slicks as the track progressively dries.`;
    }
    return lang === "en"
      ? `Wet track: the first few laps are a risky decision. Brake gently at T1, seek tire temperature in the 2-3 initial laps and value intermediate tires if the rain doesn't remit.`
      : effLang === "ca"
        ? `Pista moltjada: les primeres voltes són decisiu. Frena suau la T1, busca temperatura de goma les 2-3 primeres voltes i valora gomes intermediàries si la pluja no remi.`
        : `Wet track: the first few laps are a risky decision. Brake gently at T1, seek tire temperature in the 2-3 initial laps and value intermediate tires if the rain doesn't remit.`;
  }

  // Dry track with setup advice
  if (!/\b(lluvia|wet|rain|pluja|mojado)\b/i.test(low)) {
    const isQualy = /\b(qualy|cualify|quali)\b/i.test(low);
    const isRace = /\b(carrera|race|endurance|resistencia)\b/i.test(low);
    const hasSetupReq = /\b(reglaje|setup|pressure|freno|brake|ala|wing|degrad|wear|subviraje|sobreviraje|understeer|oversteer)\b/i.test(low);

    if (hasSetupReq || (isQualy && !isRace) || (isRace && !isQualy)) {
      const tireAdvice = lang === "en"
        ? "Recommended pressure: front 24-26 PSI, rear 22-24 PSI. Balance brake +0.5% forward for stability."
        : effLang === "ca"
          ? `Pressió recomanada: davant 24-26 PSI, arreter 22-24 PSI. Reparte fre +0.5% davant per estabilitat.`
          : "Recommended pressure: front 24-26 PSI, rear 22-24 PSI. Balance brake +0.5% forward for stability.";

      if (isQualy) {
        return lang === "en"
          ? `Qualifying on dry track: ${tireAdvice}. In qualy, -0.2% rear pressure to favor single-stint turn-in. Avoid rear overheating on the quick lap.`
          : effLang === "ca"
            ? `Qualificació en pista seca: ${tireAdvice}. En qualy, pressió -0.2% arrière per favoreixer gir en un sol stint. Evit sobrecalentament traser en lavolta rápida.`
            : `Qualifying on dry track: ${tireAdvice}. In qualy, -0.2% rear pressure to favor single-stint turn-in. Avoid rear overheating on the quick lap.`;
      }

      if (isRace) {
        return lang === "en"
          ? `Race on dry track: ${tireAdvice}. In long stint, conserve initial pressure and add +0.3% rear after 15 laps for stability. Consider 1 stop if wear is uneven.`
          : effLang === "ca"
            ? `Carrera en pista seca: ${tireAdvice}. En llarg stint, conserva pressió inicial i afegeix +0.3% arretera després de 15 voltes per estabilitat. Considera 1 parada si el desgast és desigual.`
            : `Race on dry track: ${tireAdvice}. In long stint, conserve pressure initial and add +0.3% rear after 15 laps for stability. Considera 1 parada si el desgaste es desigual.`;
      }

      // Default race/qualy setup advice
      return lang === "en"
        ? `Dry track: ${tireAdvice}. In qualy seek turn-in/balance; in race manage tire wear and rear pressure at laps 15+.`
        : effLang === "ca"
          ? `Pista seca: ${tireAdvice}. En qualy busca equilibrio giro-estabilitat; en carrera gestiona desgast de goma i pressió arretera a vols 15+.`
          : `Dry track: ${tireAdvice}. In qualy seek turn-in/balance; in race manage tire wear and rear pressure at laps 15+.`;
    }
  }

  return null;
}

/**
 * Detect race type: qualy, carrera, endurance and provide strategy
 */
function detectRaceType(low, lang) {
  const isQualy = /\b(qualy|cualify|quali)\b/i.test(low);
  const isRace = /\b(carrera|race)\b/i.test(low);
  const isEndurance = /\b(endurance|resistencia|long\s+stint|stint\s+largo|24h|6h|race\s+duration)\b/i.test(low);

  if (isQualy) {
    return lang === "en"
      ? `Qualifying setup: focus on one fast lap. -0.3% rear pressure, +1 wing flap for maximum downforce, and warm up tires on the formation lap. Eliminate understeer in T1 and T3.`
      : effLang === "ca"
        ? `Qualificació: enfoca't en una volta rápida. -0.3% arretera, aileró +1 majar per a màxim downforce, i calenta gomes en la volta de formació. Elimina subviatge en T1 i T3.`
        : `Qualifying setup: focus on one fast lap. -0.3% rear pressure, +1 wing flap for maximum downforce, and warm up tires on the formation lap. Eliminate understeer in T1 and T3.`;
  }

  if (isEndurance) {
    return lang === "en"
      ? `Endurance strategy: manage initial fuel load (+1 or +2 lap margin). +0.2% front pressure in long stint. Strategic pits every 35-45 laps depending on wear. Balance brake +0.5% forward for stability in second stint.`
      : effLang === "ca"
        ? `Estratègia resistència: gestiona el fuel load inicial (+1 o +2 voltes de marge). Pressió +0.2% davant en llarg stint. Parades estratègiques cada 35-45 voltes segons desgast. Reparte fre +0.5% davant per estabilitat el segon stint.`
        : `Endurance strategy: manage initial fuel load (+1 or +2 lap margin). +0.2% front pressure in long stint. Strategic pits every 35-45 laps depending on wear. Balance brake +0.5% forward for stability in second stint.`;
  }

  if (isRace) {
    return lang === "en"
      ? `Race strategy: standard initial fuel load. Standard pressure. Manage tire wear with -0.1% rear pressure at laps 20+. If safety car appears, conserve position and reevaluate pit strategy.`
      : effLang === "ca"
        ? `Estratègia carrera: combusta inicial estandard. Pressió estandard. Gestiona desgast de goma amb pressió -0.1% arretera a vols 20+. Si apareix safety car, conserva posició i reevalua estratègia de pits.`
        : `Race strategy: standard initial fuel load. Standard pressure. Manage tire wear with -0.1% rear pressure at laps 20+. If safety car appears, conserve position and reevaluate pit strategy.`;
  }

  return null;
}

/**
 * Detect promotional pack request with merit/expire flow
 */
function detectPromoPack(low, lang, origin) {
  const isPromoRequest = /\b(pack-promo|promo pack|pack promo|obtener|get|recojer|obtenir|get pack|cotxe promocional|coche promocional|cotxe de promo)\b/i.test(low);

  if (isPromoRequest) {
    const now = new Date();
    const weekNum = Math.floor((now.getDate() + now.getDay()) / 7) + 1; // Simplified week number
    const meritReq = "Méritos necesarios: participar en 3 sesiones de calificación o completar 50 vueltas limpias";

    const msg = lang === "en"
      ? `Promotional pack: 1 car every 14 days with /pack-promo. ${meritReq}. Automatically expires at the end of week W${weekNum}. Claim it with /pack-promo and you'll receive a unique code to redeem at skins.muntru.me.`
      : effLang === "ca"
        ? `Pack promocional: 1 cotxe cada 14 dies amb /pack-promo. ${meritReq}. Expira automàticament al final de la setmana W${weekNum}. Demana'l amb /pack-promo i rebreàs un codi únic per canjear a skins.muntru.me.`
        : `Promotional pack: 1 car every 14 days with /pack-promo. ${meritReq}. Automatically expires at the end of week W${weekNum}. Claim it with /pack-promo and you'll receive a unique code to redeem at skins.muntru.me.`;

    return msg;
  }

  return null;
}
