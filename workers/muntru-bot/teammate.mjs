import { isGeneralChannel, isAutomatedPostBlocked, CHANNEL_ROUTES, sanitizeBotText } from "./channel-policy.mjs";

export const DEFAULT_REACT_COOLDOWN_MS = 5 * 60_000;
export const DEFAULT_RESCUE_DELAY_MS = 15 * 60_000;
export const DEFAULT_RESCUE_MAX_AGE_MS = 45 * 60_000;
export const DEFAULT_RESCUE_COOLDOWN_MS = 30 * 60_000;
export const DEFAULT_AUTONOMOUS_PULSE_COOLDOWN_MS = 8 * 60 * 60_000; // 8h spaced natural updates

const REACTION_RULES = [
  { emoji: "🏆", re: /\b(ganamos|guanyem|victoria|vict[oò]ria|p1|pole|podio|podi|podium|pb|r[eé]cord|fastest|win)\b/i },
  { emoji: "🔧", re: /(\.sto\b|\b(?:setup|setups|telemetr[ií]a|telemetry|ibt|bop|combustible|fuel|delta|rake|diff|wing|aler[oó]n)\b)/i },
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
  /^(?:hola|holaa+|buenas(?:\s+(?:tardes|noches|d[ií]as))?|buenos\s+d[ií]as|ey+|hey+|hi+|hello+|yo+|wenas|qu[eé]\s+tal|que\s+tal|qu[eé]\s+pasa|que\s+pasa|bon\s+dia|bona\s+tarda|bona\s+nit|ep+|com\s+anem|what'?s\s+up|sup|morning)\b[!.,?\s]*$/i;

const HOW_ARE_YOU_RE =
  /\b(c[oó]mo\s+est[aá]s|como\s+estas|qu[eé]\s+haces|que\s+haces|sigues\s+vivo|est[aá]s\s+ah[ií]|estas\s+ahi|com\s+est[aà]s|qu[eè]\s+fas|vius|how\s+are\s+you|how'?s\s+it\s+going|you\s+there|still\s+alive|what\s+are\s+you\s+up\s+to)\b/i;

const THANKS_RE =
  /\b(gracias|muchas\s+gracias|mil\s+gracias|gr[aà]cies|moltes\s+gr[aà]cies|merc[eè]s|thanks|thank\s+you|thx|cheers|crack|m[aá]quina|grande|genial|brutal|legend|nice\s+one)\b/i;

const BANTER_RE =
  /\b(jaja+|haha+|hehe+|xd+|lol+|lmao|lento|paquete|manco|muro|trompo|pique|troleo|broma|chiste|acudit|fantasma|a\s+fondo|gas+|som-hi|send\s+it|skill\s+issue|box\s+box|no\s+frenes|sin\s+frenos|sin\s+manos|meme|troll|joke|funny|bored|aburrid[oa]|avorrit)\b/i;

const BYE_RE =
  /\b(adi[oó]s|hasta\s+luego|hasta\s+ma[ñn]ana|me\s+voy|nos\s+vemos|buenas\s+noches|ad[eé]u|fins\s+dem[aà]|fins\s+aviat|bona\s+nit|bye|goodbye|see\s+ya|good\s+night|gn)\b/i;

// In-memory anti-repetition tracker per channel/user + bucket (0 D1 reads)
const lastPickedByBucket = new Map();

function hashText(str) {
  let h = 2166136261;
  const s = String(str || "");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pickNonRepeating(pool, bucketKey, seedText = "") {
  if (!Array.isArray(pool) || pool.length === 0) return "";
  if (pool.length === 1) return pool[0];
  const prev = lastPickedByBucket.get(bucketKey);
  let idx = hashText(`${seedText}|${Date.now() >> 10}`) % pool.length;
  if (prev !== undefined && idx === prev) {
    idx = (prev + 1 + (hashText(seedText) % (pool.length - 1))) % pool.length;
  }
  lastPickedByBucket.set(bucketKey, idx);
  if (lastPickedByBucket.size > 400) {
    const firstKey = lastPickedByBucket.keys().next().value;
    if (firstKey !== undefined) lastPickedByBucket.delete(firstKey);
  }
  return pool[idx];
}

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

const CONVERSATION_POOLS = {
  greeting: {
    es: [
      "Buenas por boxes. ¿Hoy toca tandas largas o bajar unas décimas en Monza?",
      "Qué pasa por el paddock. Aquí en el muro con la telemetría lista, dime qué necesitas.",
      "Buenas. Todo encendido por aquí; si quieres ver cómo va el BoP o la semana, tira de `/bop-laps` o `/semana`.",
      "Ey, buenas. ¿Calentando gomas ya o solo pasando a saludar por boxes?",
    ],
    en: [
      "Hey from the pit wall. Long runs today or chasing a few tenths?",
      "Good to see you in the paddock. Telemetry is up—let me know if you need `/semana` or `/bop-laps`.",
      "Hey there. Pit wall is live; warming up tyres or just dropping by?",
      "Hello! Everything's ready on this side—shoot whenever you want track pace, fuel, or setups.",
    ],
    ca: [
      "Bon dia des del mur de boxes. Avui toca tanda llarga o rascar dècimes?",
      "Ep, com anem pel pàdoc? Telemetria a punt; si vols dades de pista tira de `/bop-laps` o `/semana`.",
      "Bones! Tot preparat per aquí; escalfant pneumàtics o només passant a saludar?",
      "Ei, molt bones. Aquí a boxes atent per si necessites setups, BoP o estratègia.",
    ],
  },
  howAreYou: {
    es: [
      "Aquí al 100%, vigilando tiempos en `#laps` sin tocar ni una lectura de D1. ¿Tú qué tal vas de ritmo?",
      "Vivo y con las presiones en ventana. ¿Qué coche estás probando hoy?",
      "Todo fino en el muro, cuadrando deltas y esperando la próxima tanda. ¿Necesitas mirar algún circuito?",
      "Con café virtual y la telemetría abierta. ¿Cómo llevas la semana de `2027 S1`?",
    ],
    en: [
      "All good on the pit wall—watching `#laps` with zero D1 reads. How's your pace looking?",
      "Still alive and tyres in the window. What car are you running today?",
      "Running smooth over here, tracking deltas for the week. Need anything from the paddock?",
      "Wide awake at the timing stand. How's your `2027 S1` prep going?",
    ],
    ca: [
      "Al 100% des del mur, vigilant `#laps` amb zero lectures de D1. Com portes el ritme?",
      "Viu i amb les pressions a temperatura. Quin cotxe estàs rodant avui?",
      "Tot en ordre per boxes, seguint els deltes de la setmana. Et fa falta revisar algun circuit?",
      "Aquí amb la telemetria oberta i llest per la tanda. Com va la preparació de `2027 S1`?",
    ],
  },
  thanks: {
    es: [
      "Para eso estamos en el equipo. A clavar esa frenada.",
      "Nada, a disfrutar la tanda. Si luego quieres revisar combustible o BoP, me dices.",
      "Un placer. Nos vemos en pista y cuidado con los límites en la chicane.",
      "A mandar, compañero. Suerte en el próximo stint.",
    ],
    en: [
      "Anytime—that's what teammates are for. Go nail that braking point.",
      "No worries at all. Ping me anytime you want fuel numbers or BoP deltas.",
      "Happy to help. Keep it clean through the chicane and enjoy the stint.",
      "You got it. Good luck out there on track.",
    ],
    ca: [
      "Per això som equip. Ara a clavar la frenada.",
      "De res! Si després vols mirar combustible o BoP, m'avises.",
      "Un plaer. A gaudir de la tanda i ull amb els límits de pista.",
      "Cap problema, company. Molta sort al pròxim stint.",
    ],
  },
  banter: {
    es: [
      "Eso suena a que alguien frenó 10 metros tarde y le echó la culpa al setup.",
      "A fondo está muy bien, pero recuerda que las carreras se ganan llegando con el coche entero a la vuelta 2.",
      "Si el muro se mueve solo, ya sabemos qué toca: un punto más de carga y menos fe ciega en frío.",
      "Pique sano aprobado por dirección de carrera. Eso sí, el crono en `#laps` no miente.",
      "Copiado, box box... o mejor sigue dando gas que hoy las gomas aguantan.",
    ],
    en: [
      "Sounds like someone braked 10 metres late and blamed the setup again.",
      "Full send is great until Turn 1 reminds us about cold tyres.",
      "Friendly banter approved by race control—just remember `#laps` keeps the receipts.",
      "Copy that, box box... or stay out if you still have rear tyres left.",
      "If the wall jumped out of nowhere, maybe add one click of wing next stint.",
    ],
    ca: [
      "Això sona a frenar 10 metres tard i donar la culpa al setup.",
      "Gas a fons està molt bé, però a la corba 1 les gomes fredes no perdonen.",
      "Pique sa aprovat per direcció de cursa; això sí, el crono de `#laps` no menteix.",
      "Som-hi! Si el mur es mou sol, potser toca un clic més d'aleró al pròxim stint.",
      "Copiat, box box... o aguanta fora una volta més si encara tens goma darrere.",
    ],
  },
  bye: {
    es: [
      "Hasta luego, descansa que mañana hay más vueltas.",
      "Nos vemos por boxes. Buen descanso.",
      "Cierro la radio por hoy contigo; aquí sigo cuando vuelvas a pista.",
    ],
    en: [
      "See you around the paddock—get some rest before the next stint.",
      "Catch you later. Radio check next time you're on track.",
      "Take it easy, I'll be on the pit wall whenever you're back.",
    ],
    ca: [
      "Fins aviat! Descansa que demà toca tornar a rodar.",
      "Ens veiem per boxes. Que vagi molt bé.",
      "Adéu, company. Aquí seré al mur quan tornis a pista.",
    ],
  },
  casual: {
    es: [
      "Te leo desde el muro. Si es charla de paddock, aquí ando; si buscas datos concretos prueba `/semana`, `/bop-laps` o `/condiciones`.",
      "Recibido. Para charlar estoy siempre por aquí, y si quieres bajar a números de pista me puedes pedir BoP, setups o combustible.",
      "Buena esa. Si quieres que miremos algo del calendario `2027 S1`, tiempos o estrategia, dímelo directo o tira de `/ayuda`.",
      "Aquí sigo atento a la radio. Cuéntame si estás preparando carrera o solo pasando el rato por boxes.",
    ],
    en: [
      "Loud and clear from the pit wall. Happy to chat—or hit `/semana`, `/bop-laps`, or `/condiciones` whenever you want live track data.",
      "Copy that. Always around for paddock chat, and ready if you need BoP deltas, setups, or fuel numbers.",
      "Gotcha. If you want to check `2027 S1` tracks, setups, or lap times, just ask directly or use `/ayuda`.",
      "Still on the radio over here. Prepping for a stint or just hanging out in the garage?",
    ],
    ca: [
      "Et llegeixo des del mur. Si és xerrada de pàdoc, aquí soc; si busques dades concretes prova `/semana`, `/bop-laps` o `/condiciones`.",
      "Rebut! Per xerrar sempre soc per aquí, i si vols números de pista em pots demanar BoP, setups o combustible.",
      "Molt bona. Si vols revisar el calendari `2027 S1`, temps o estratègia, digues-m'ho directe o fes servir `/ayuda`.",
      "Aquí segueixo atent a la ràdio. Preparant cursa o només passant una estona per boxes?",
    ],
  },
};

/**
 * Classifies natural chat messages (greetings, how-are-you, thanks, banter, farewell)
 * and returns a varied, non-repeating reply in ES, EN, or CA. Returns null if not small-talk
 * (unless allowCasualFallback is true).
 */
export function buildConversationalReply(
  content,
  { lang = null, origin = "https://muntru.me", channelKey = "default", allowCasualFallback = false } = {},
) {
  const clean = String(content || "").replace(/<@!?\d+>/g, "").trim();
  const resolvedLang = lang === "en" || lang === "ca" || lang === "es" ? lang : detectChatLang(clean, "es");

  if (!clean) {
    return sanitizeBotText(pickNonRepeating(CONVERSATION_POOLS.greeting[resolvedLang], `${channelKey}:greeting:${resolvedLang}`, clean));
  }
  if (isTeammateOpinionPrompt(clean)) {
    return buildTeammateOpinion(clean, { origin, lang: resolvedLang, channelKey });
  }
  if (GREETING_RE.test(clean)) {
    return sanitizeBotText(pickNonRepeating(CONVERSATION_POOLS.greeting[resolvedLang], `${channelKey}:greeting:${resolvedLang}`, clean));
  }
  if (HOW_ARE_YOU_RE.test(clean)) {
    return sanitizeBotText(pickNonRepeating(CONVERSATION_POOLS.howAreYou[resolvedLang], `${channelKey}:how:${resolvedLang}`, clean));
  }
  if (BYE_RE.test(clean)) {
    return sanitizeBotText(pickNonRepeating(CONVERSATION_POOLS.bye[resolvedLang], `${channelKey}:bye:${resolvedLang}`, clean));
  }
  if (THANKS_RE.test(clean)) {
    return sanitizeBotText(pickNonRepeating(CONVERSATION_POOLS.thanks[resolvedLang], `${channelKey}:thanks:${resolvedLang}`, clean));
  }
  if (BANTER_RE.test(clean)) {
    return sanitizeBotText(pickNonRepeating(CONVERSATION_POOLS.banter[resolvedLang], `${channelKey}:banter:${resolvedLang}`, clean));
  }
  if (allowCasualFallback) {
    return sanitizeBotText(pickNonRepeating(CONVERSATION_POOLS.casual[resolvedLang], `${channelKey}:casual:${resolvedLang}`, clean));
  }
  return null;
}

/**
 * Generates a short, direct simracing/engineering teammate opinion in ES, EN, or CA
 * (0 D1 reads, no leading emoji, non-repeating per channel).
 */
export function buildTeammateOpinion(topic, { origin = "https://muntru.me", lang = null, channelKey = "default" } = {}) {
  const clean = String(topic || "").replace(/<@!?\d+>/g, "").trim();
  const base = String(origin || "https://muntru.me").replace(/\/+$/, "");
  const resolvedLang = lang === "en" || lang === "ca" || lang === "es" ? lang : detectChatLang(clean, "es");

  let bucket = "general";
  let pool;

  if (/\b(lluvia|pluja|wet|agua|aigua|mojado|mullat|rain)\b/i.test(clean)) {
    bucket = "wet";
    pool = {
      es: [
        "En mojado, busca la línea fuera de la goma desde la vuelta de formación, sube 1–2 puntos el TC y protege la temperatura de frenos antes de abrir carga.",
        "Con pista húmeda manda la tracción limpia: evita los pianos pintados, frena en línea recta y prioriza salir recto antes que apurar el vértice.",
      ],
      en: [
        "In the wet, stay off the rubbered racing line from the formation lap, bump TC up 1–2 clicks, and keep brake temps alive before leaning on aero.",
        "Wet pace is all about clean exits: stay off painted kerbs, brake in a straight line, and trade apex speed for traction.",
      ],
      ca: [
        "En mullat, busca la traçada fora de la goma des de la volta de formació, puja 1–2 punts el TC i vigila la temperatura de frens.",
        "Amb pluja mana la tracció neta: evita els pianos pintats, frena recte i prioritza sortir bé abans que forçar el vèrtex.",
      ],
    };
  } else if (/\b(goma|tyre|tire|neum[aá]tico|pneum[aà]tic|desgaste|degradaci[oó]n|presi[oó]n|pressi[oó])\b/i.test(clean)) {
    bucket = "tyres";
    pool = {
      es: [
        "Si el eje delantero cae a mitad de stint, suaviza entrada en curva rápida y revisa camber/presiones en caliente; en GT3 el ritmo de salida vale más que forzar el vértice.",
        "Cuida el deslizamiento lateral en las primeras 5 vueltas: sobrecalentar la superficie al inicio te cuesta medio segundo al final del stint.",
      ],
      en: [
        "If the front tyres fade mid-stint, soften high-speed turn-in and check hot pressures/camber—in GT3 exit pace beats forcing the apex.",
        "Protect the tyre surface in the first 5 laps: overheating early usually costs half a second at the end of the stint.",
      ],
      ca: [
        "Si el davant cau a meitat d'stint, suavitza l'entrada en corba ràpida i revisa pressions en calent; en GT3 el ritme de sortida val més que forçar el vèrtex.",
        "Cuida el lliscament lateral les primeres 5 voltes: sobreescalfar la goma a l'inici et passa factura al final de la tanda.",
      ],
    };
  } else if (/\b(fuel|combustible|consumo|consum|lift|coast|litros|litres|parada|pit)\b/i.test(clean)) {
    bucket = "fuel";
    pool = {
      es: [
        "Ahorra con lift & coast limpio antes de la referencia de frenada (50–70 m): pierdes menos de una décima por vuelta y puedes rascar una vuelta extra de ventana en box.",
        "En tráfico usa el rebufo para levantar antes sin perder posición; ahorrar 0.2 L por vuelta abre estrategias de undercut muy limpias.",
      ],
      en: [
        "Use a clean 50–70 m lift-and-coast before the braking board: it costs under a tenth per lap and can unlock an extra lap in the pit window.",
        "In traffic, use the tow to lift early without losing track position—saving 0.2 L per lap opens clean undercut options.",
      ],
      ca: [
        "Estalvia amb lift & coast net abans de la referència de frenada (50–70 m): perds menys d'una dècima per volta i guanyes marge a boxes.",
        "En trànsit aprofita l'aspiració per aixecar abans sense perdre posició; estalviar 0.2 L per volta obre molt bones finestres d'estratègia.",
      ],
    };
  } else if (/\b(sobreviraje|oversteer|suelta|cul[eé]a|subviraje|understeer|setup|\.sto)\b/i.test(clean)) {
    bucket = "setup";
    pool = {
      es: [
        `Para corregir balance sin romper el mapa aerodinámico, ajusta primero barra estabilizadora y mapa de freno antes de tocar muelles; tienes referencias en <${base}/setups/>.`,
        `Si el coche se va en entrada, prueba a mover el reparto de frenada +0.5% hacia delante o suavizar el ARB trasero antes de rehacer alturas (<${base}/setups/>).`,
      ],
      en: [
        `To tune balance without upsetting the aero map, tweak ARB and brake bias before touching springs—check base references at <${base}/setups/>.`,
        `If the rear steps out on entry, shift brake bias +0.5% forward or soften the rear ARB before changing ride heights (<${base}/setups/>).`,
      ],
      ca: [
        `Per corregir el balanç sense trencar el mapa aerodinàmic, toca primer barra estabilitzadora i repartiment de frenada abans que molles (<${base}/setups/>).`,
        `Si el cotxe marxa de darrere en entrada, mou el repartiment de fre +0.5% endavant o suavitza l'ARB posterior (<${base}/setups/>).`,
      ],
    };
  } else if (/\b(bop|coche|cotxe|gt3|gtp|gt4|tcr|marca|parrilla|graella)\b/i.test(clean)) {
    bucket = "bop";
    pool = {
      es: [
        `En multimarca conviene elegir el coche donde claves frenada y salida sin desgaste extra; revisa los tiempos reales de la semana en <${base}/bop/>.`,
        `Dos décimas teóricas de BoP no compensan un coche con el que bloquees en carrera; compara los tiempos por circuito en <${base}/bop/>.`,
      ],
      en: [
        `In multiclass, pick the car where you nail braking and exits without extra tyre wear—check real track times at <${base}/bop/>.`,
        `Two theoretical tenths of BoP won't beat a car you can drive on the limit for 45 minutes—compare per-track pace at <${base}/bop/>.`,
      ],
      ca: [
        `En multimarca convé triar el cotxe on clavis frenada i sortida sense desgast extra; revisa els temps reals a <${base}/bop/>.`,
        `Dues dècimes teòriques de BoP no compensen un cotxe nerviós en cursa; compara el ritme per circuit a <${base}/bop/>.`,
      ],
    };
  } else if (/\b(endurance|resistencia|resist[eè]ncia|24h|12h|6h|stint|tr[aá]fico|tr[aà]nsit|nec)\b/i.test(clean)) {
    bucket = "endurance";
    pool = {
      es: [
        "En resistencia manda sobrevivir al tráfico: cede medio coche en vértices ciegos, evita pianos altos que dañen suelo y coordina combustible objetivo antes del relevo.",
        "En tandas de resistencia, un 0x vale más que una vuelta morada; planifica el relevo con margen de combustible y neumáticos estables.",
      ],
      en: [
        "Endurance is won by surviving traffic: give half a car width at blind apexes, stay off floor-killing kerbs, and align fuel targets before the swap.",
        "In endurance stints, keeping it clean beats a purple lap—protect the floor and hit your fuel number consistently.",
      ],
      ca: [
        "En resistència mana sobreviure al trànsit: cedeix mig cotxe als vèrtexs cecs, evita pianos alts i coordina el combustible abans del relleu.",
        "En curses llargues un stint net val més que una volta ràpida; cuida el fons pla i mantén el consum objectiu.",
      ],
    };
  } else {
    pool = {
      es: [
        "Prioriza consistencia en tandas largas antes que buscar la vuelta mágica en qualy: dos décimas menos de riesgo en tráfico suelen dar posiciones al final del stint.",
        "En pista casi siempre ganas más tiempo soltando el freno limpio hacia el vértice que forzando la entrada al límite.",
      ],
      en: [
        "Prioritize long-stint consistency over a hero qualy lap: two tenths less risk in traffic usually pays back positions by the end of the race.",
        "Clean trail-braking into the apex almost always beats over-driving entry and sliding the front.",
      ],
      ca: [
        "Prioritza consistència en tandes llargues abans que buscar la volta màgica a qualy: menys risc en trànsit acostuma a donar posicions al final de l'stint.",
        "Quasi sempre es guanya més temps fent un trail-braking net cap al vèrtex que forçant l'entrada al límit.",
      ],
    };
  }

  return sanitizeBotText(pickNonRepeating(pool[resolvedLang] || pool.es, `${channelKey}:op:${bucket}:${resolvedLang}`, clean));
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
