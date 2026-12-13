/**
 * Muntrume Motorsport · Radio clips & real motorsport/simracing stories for /consejo (/tip).
 *
 * - Minimalist plain-text format (no heavy embeds, <url> no-preview, flags: 4 or 68).
 * - 100% stateless in-memory interactive buttons (Siguiente corte / Contexto real / Copy that).
 * - 0 D1 reads, zero external/competitor brands.
 */

import { suppressLinkPreviews } from "./inactivity-watcher.mjs";

export const RADIO_CATEGORIES = [
  { value: "alonso", es: "Alonso & Estrategia", en: "Alonso & Strategy" },
  { value: "endurance", es: "Resistencia & GT", en: "Endurance & GT" },
  { value: "traffic", es: "Salida & Tráfico", en: "Start & Traffic" },
  { value: "simracing", es: "Simracing", en: "Simracing" },
  { value: "random", es: "Aleatoria", en: "Random" },
];

export const RADIO_VISIBILITY = [
  { value: "private", es: "Solo para mí", en: "Only for me" },
  { value: "public", es: "Para todos", en: "For everyone" },
];

const LEGACY_TOPIC_MAP = {
  combustible: "endurance",
  neumaticos: "endurance",
  resistencia: "endurance",
  lluvia: "alonso",
  carrera: "traffic",
  circuito: "simracing",
  setup: "simracing",
};

export const RADIO_CLIPS = [
  // ---- Alonso & Estrategia ----
  {
    id: "alonso-imola-2005",
    category: "alonso",
    speaker: "Fernando Alonso",
    event: { es: "GP San Marino · Imola 2005", en: "San Marino GP · Imola 2005" },
    radio: {
      es: "«Cierra el interior solo donde realmente se puede adelantar; en el resto del circuito prioriza la salida limpia.»",
      en: "\"Defend the inside only where an overtake is actually possible; everywhere else, prioritize a clean corner exit.\"",
    },
    context: {
      es: "En las últimas 12 vueltas de Imola 2005, Alonso contuvo a un coche más rápido protegiendo las frenadas clave (Rivazza y Variante Alta) sin sobrecalentar las traseras al acelerar.",
      en: "Across the final 12 laps at Imola 2005, Alonso held off a faster car by placing his car strictly at key braking zones (Rivazza & Variante Alta) without overheating the rear tyres on exit.",
    },
  },
  {
    id: "alonso-lemans-2018",
    category: "alonso",
    speaker: "Fernando Alonso",
    event: { es: "24 Horas de Le Mans 2018 · Relevo nocturno", en: "24 Hours of Le Mans 2018 · Night stint" },
    radio: {
      es: "«En la noche no ganas por una vuelta heroica: ganas encadenando treinta vueltas limpias sin perder ritmo en tráfico.»",
      en: "\"At night you don't win with one hero lap: you win by stringing thirty clean laps together without losing flow in traffic.\"",
    },
    context: {
      es: "Durante su cuádruple relevo nocturno en Le Mans 2018, Alonso recortó más de dos minutos al coche líder gestionando adelantamientos a GT sin levantar de más ni arriesgar un toque.",
      en: "During his quadruple night stint at Le Mans 2018, Alonso clawed back over two minutes to the lead car by timing GT traffic cleanly without scrubbing momentum or risking contact.",
    },
  },
  {
    id: "alonso-daytona-2019",
    category: "alonso",
    speaker: "Fernando Alonso",
    event: { es: "24 Horas de Daytona 2019 · Lluvia", en: "24 Hours of Daytona 2019 · Rain stint" },
    radio: {
      es: "«Cuando cambia el agarre, busca la trazada con más grip antes que los demás y mantén la cabeza fría.»",
      en: "\"When grip shifts, find the grippier line before everyone else and keep a cool head.\"",
    },
    context: {
      es: "Bajo la lluvia nocturna de Daytona 2019, Alonso abrió hueco inmediato saliendo de la goma pulida en frenada y evitando pianos mojados mientras el resto sufría aquaplaning.",
      en: "In heavy night rain at Daytona 2019, Alonso immediately pulled away by braking off the polished rubber line and staying off wet kerbs while rivals fought aquaplaning.",
    },
  },
  {
    id: "alonso-valencia-2012",
    category: "alonso",
    speaker: "Fernando Alonso",
    event: { es: "GP Europa · Valencia 2012", en: "European GP · Valencia 2012" },
    radio: {
      es: "«Lee la carrera dos vueltas por delante: adelanta en la primera oportunidad limpia para no quemar gomas en aire sucio.»",
      en: "\"Read the race two laps ahead: take the first clean move so you don't cook your tyres in dirty air.\"",
    },
    context: {
      es: "Partiendo 11.º en un trazado urbano difícil de adelantar, Alonso ejecutó maniobras decisivas en las relanzadas y gestionó la temperatura de frenos y neumáticos hasta ganar la carrera.",
      en: "Starting P11 on a tight street circuit, Alonso made decisive moves on restarts and protected tyre and brake temperatures all the way to victory.",
    },
  },

  // ---- Resistencia & GT ----
  {
    id: "endurance-hour-one",
    category: "endurance",
    speaker: "Ingeniero de Resistencia",
    event: { es: "Regla de oro · 24h Le Mans / Spa", en: "Golden rule · 24h Le Mans / Spa" },
    radio: {
      es: "«No se ganan 24 horas en la primera hora, pero se pierden en la primera curva. Lleva el coche entero al relevo nocturno.»",
      en: "\"You don't win a 24-hour race in hour one, but you can lose it at turn one. Bring the car home intact to the night stints.\"",
    },
    context: {
      es: "En resistencia GT3 y GTP, una sola parada de reparación de 3 minutos borra el margen de más de 100 vueltas rodando 0,3 s más rápido. La supervivencia manda.",
      en: "In GT3 and GTP endurance racing, a single 3-minute repair stop erases the gain of running 0.3s faster for 100 laps. Survival comes first.",
    },
    link: "/endurance/",
  },
  {
    id: "endurance-lift-coast",
    category: "endurance",
    speaker: "Estrategia de Combustible",
    event: { es: "IMSA / WEC · Gestión de stint", en: "IMSA / WEC · Stint fuel management" },
    radio: {
      es: "«Levanta 40 metros antes de frenar: ahorras combustible, bajas temperatura de frenos y ganas segundos en el último pit stop.»",
      en: "\"Lift 40 metres before braking: you save fuel, cool the brakes, and gain seconds on the final pit stop.\"",
    },
    context: {
      es: "Un lift & coast disciplinado cuesta menos de 0,15 s por vuelta pero permite alargar un stint una vuelta extra o recortar 4–6 segundos de repostaje al final de carrera.",
      en: "Disciplined lift-and-coast costs under 0.15s per lap while unlocking an extra stint lap or cutting 4–6 seconds off the final splash-and-dash.",
    },
    link: "/endurance/",
  },
  {
    id: "endurance-pit-entry",
    category: "endurance",
    speaker: "Muro de Boxes",
    event: { es: "Disciplina de pit-lane · GT3 / GTP", en: "Pit-lane discipline · GT3 / GTP" },
    radio: {
      es: "«Una entrada a boxes limpia sin penalización vale más que diez vueltas arriesgando en el límite de pista.»",
      en: "\"One clean pit entry with zero penalty is worth more than ten laps pushing track limits.\"",
    },
    context: {
      es: "Practicar la frenada de entrada a pit con el depósito vacío evita sanciones de 40 segundos por exceso de velocidad que deciden podios en carreras largas.",
      en: "Practicing pit-entry braking on low fuel prevents 40-second speeding penalties that decide podiums in long races.",
    },
  },
  {
    id: "endurance-tyre-intro",
    category: "endurance",
    speaker: "Ingeniero de Neumáticos",
    event: { es: "Doble stint · Spa / Sebring", en: "Double stint · Spa / Sebring" },
    radio: {
      es: "«Cuida el neumático en las tres primeras vueltas del stint y tendrás agarre cuando todos derrapen al final.»",
      en: "\"Bring the tyres in gently over the first three laps and you'll have grip when everyone else is sliding at the end.\"",
    },
    context: {
      es: "Evitar deslizar el eje delantero y trasero mientras las presiones suben al rango óptimo mantiene constante el ritmo durante un doble stint completo.",
      en: "Avoiding front and rear scrubbing while pressures climb into the operating window preserves pace across a full double stint.",
    },
  },

  // ---- Salida & Tráfico ----
  {
    id: "traffic-lap1-cold",
    category: "traffic",
    speaker: "Director de Carrera",
    event: { es: "Vuelta 1 · Neumáticos fríos", en: "Lap 1 · Cold tyres" },
    radio: {
      es: "«Frena 15 metros antes en la curva 1, mira dos coches por delante y sal vivo del primer sector.»",
      en: "\"Brake 15 metres earlier into Turn 1, look two cars ahead, and come out of sector one clean.\"",
    },
    context: {
      es: "Con gomas frías y tráfico compacto el efecto acordeón reduce la distancia de frenado real. Perder una posición en T1 se recupera; un daño aerodinámico arruina la carrera.",
      en: "With cold tyres and packed traffic, the concertina effect shrinks real braking space. A lost spot at T1 can be recovered; aero damage ruins the race.",
    },
  },
  {
    id: "traffic-multiclass-line",
    category: "traffic",
    speaker: "Regla Multiclase",
    event: { es: "IMSA / WEC · Tráfico GTP y GT3", en: "IMSA / WEC · GTP & GT3 traffic" },
    radio: {
      es: "«Sé previsible: mantén tu trazada normal. El coche más rápido necesita leerte, no adivinar un volantazo.»",
      en: "\"Be predictable: hold your normal line. The faster car needs to read you, not guess a last-second swerve.\"",
    },
    context: {
      es: "Tanto en multiclase real como en iRacing, apartarse de golpe en plena curva provoca la mayoría de colisiones. Mantener línea y facilitar en recta es más rápido para ambos.",
      en: "In both real-world multiclass and iRacing, sudden mid-corner moves cause most collisions. Holding your line and easing on the straight is faster for both classes.",
    },
  },
  {
    id: "traffic-exit-setup",
    category: "traffic",
    speaker: "Racecraft",
    event: { es: "Preparación de adelantamiento", en: "Setting up an overtake" },
    radio: {
      es: "«Prepara el adelantamiento dos curvas antes: sacrifica un poco la entrada para salir pegado al difusor en la recta.»",
      en: "\"Set up the pass two corners earlier: sacrifice entry slightly so you exit glued to their diffuser onto the straight.\"",
    },
    context: {
      es: "Tirarse tarde desde lejos suele obligar a frenar de más y perder velocidad de salida. Una mejor tracción en la curva previa hace el adelantamiento limpio y sin riesgo.",
      en: "Late lunges from far back usually force an overslowed apex and poor exit. Superior traction out of the previous corner makes the pass clean and low-risk.",
    },
  },
  {
    id: "traffic-yellow-flag",
    category: "traffic",
    speaker: "Spotter",
    event: { es: "Bandera amarilla · Zona de incidente", en: "Yellow flag · Incident zone" },
    radio: {
      es: "«Bandera amarilla adelante: levanta ya y apunta hacia donde estuvo el coche accidentado, no hacia donde va.»",
      en: "\"Yellow flag ahead: lift immediately and aim for where the spinning car was, not where it's sliding.\"",
    },
    context: {
      es: "Levantar medio segundo antes evita el 90 % de los choques en cadena y casi siempre te regala posiciones gratuitas frente a quienes entran a fondo a ciegas.",
      en: "Lifting half a second early avoids 90% of pile-ups and almost always hands you free positions over drivers charging in blind.",
    },
  },

  // ---- Simracing ----
  {
    id: "sim-consistency",
    category: "simracing",
    speaker: "Ingeniero de Simracing",
    event: { es: "Ritmo de carrera vs. Hotlap", en: "Race pace vs. Hotlap" },
    radio: {
      es: "«Veinte vueltas en una ventana de 0,2 s ganan más carreras que una vuelta récord seguida de un off-track.»",
      en: "\"Twenty laps within a 0.2s window win more races than one record lap followed by an off-track.\"",
    },
    context: {
      es: "Rodar al 98 % con trazadas repetibles reduce el sobrecalentamiento de gomas y los puntos de incidente (SR), subiendo iRating de forma constante.",
      en: "Driving at 98% with repeatable lines cuts tyre overheating and incident points (SR), steadily growing iRating.",
    },
  },
  {
    id: "sim-trail-braking",
    category: "simracing",
    speaker: "Telemetría de Freno",
    event: { es: "Rotación al vértice · Trail braking", en: "Apex rotation · Trail braking" },
    radio: {
      es: "«La décima real no está en frenar más tarde, sino en soltar el freno suave hasta el vértice para rotar el morro.»",
      en: "\"The real tenth isn't braking later—it's bleeding off the brake smoothly to the apex to rotate the nose.\"",
    },
    context: {
      es: "Soltar el pedal de golpe descarga el eje delantero y provoca subviraje; mantener un 5–10 % de presión al girar ayuda a meter el coche sin bloquear.",
      en: "Snapping off the brake unloads the front axle and causes understeer; holding 5–10% pressure on turn-in rotates the car without locking.",
    },
    link: "/telemetry/",
  },
  {
    id: "sim-markers",
    category: "simracing",
    speaker: "Referencia de Pista",
    event: { es: "Puntos de frenada · Día y noche", en: "Braking markers · Day & night" },
    radio: {
      es: "«Usa siempre referencias fijas (carteles, pianos, líneas de asfalto), nunca sombras que desaparecen al caer el sol.»",
      en: "\"Always use fixed references (boards, kerbs, tarmac seams), never shadows that vanish as the sun drops.\"",
    },
    context: {
      es: "En sesiones con transición día/noche o nubes dinámicas, las sombras se desplazan cada 15 minutos. Las referencias físicas mantienen tu frenada estable todo el stint.",
      en: "In dynamic-weather or day/night transitions, shadows shift every 15 minutes. Physical markers keep your braking consistent all stint long.",
    },
  },
  {
    id: "sim-baseline-setup",
    category: "simracing",
    speaker: "Ingeniero de Setup",
    event: { es: "Setup Vault · Método de prueba", en: "Setup Vault · Testing method" },
    radio: {
      es: "«Antes de cambiar cinco clics a la vez, compara con la base del equipo y modifica solo un parámetro por tanda.»",
      en: "\"Before changing five clicks at once, compare with the team baseline and adjust just one parameter per run.\"",
    },
    context: {
      es: "Cambiar un único ajuste (como balance de frenos o barra estabilizadora trasera) en tandas de 5 vueltas te permite confirmar en telemetría si realmente mejoró el balance.",
      en: "Changing one setting at a time (like brake bias or rear ARB) across 5-lap runs lets telemetry confirm whether balance genuinely improved.",
    },
    link: "/setups/",
  },
];

export function normalizeRadioCategory(raw) {
  const s = String(raw || "").trim().toLowerCase();
  if (!s || s === "random" || s === "aleatoria") return "random";
  if (RADIO_CATEGORIES.some((c) => c.value === s)) return s;
  if (LEGACY_TOPIC_MAP[s]) return LEGACY_TOPIC_MAP[s];
  return "random";
}

export function getCategoryPool(cat) {
  if (!cat || cat === "random") return RADIO_CLIPS;
  const filtered = RADIO_CLIPS.filter((c) => c.category === cat);
  return filtered.length ? filtered : RADIO_CLIPS;
}

export function getCategoryLabel(cat, lang = "es") {
  const found = RADIO_CATEGORIES.find((c) => c.value === cat);
  if (!found) return lang === "en" ? "Race Radio" : "Radio de Carrera";
  return lang === "en" ? found.en : found.es;
}

/**
 * Renders a minimalist plain-text Discord payload (no heavy embeds, <url> no-preview)
 * with interactive stateless buttons: Siguiente corte, Contexto real, Copy that.
 */
export function buildRadioTipPayload({
  cat = "random",
  index = 0,
  lang = "es",
  visibility = "private",
  showContext = false,
  copied = false,
  origin = "https://muntru.me",
} = {}) {
  const normCat = normalizeRadioCategory(cat);
  const pool = getCategoryPool(normCat);
  const safeIdx = ((Number(index) % pool.length) + pool.length) % pool.length;
  const clip = pool[safeIdx];
  const en = lang === "en";
  const site = String(origin || "https://muntru.me").replace(/\/+$/, "");
  const catLabel = getCategoryLabel(clip.category, lang);

  const lines = [
    `📻 **${catLabel}** · ${clip.speaker} (${en ? clip.event.en : clip.event.es})`,
    `> ${en ? clip.radio.en : clip.radio.es}`,
  ];
  if (showContext) {
    const ctxPrefix = en ? "**Context:** " : "**Contexto real:** ";
    lines.push(ctxPrefix + (en ? clip.context.en : clip.context.es));
  }
  if (clip.link) {
    lines.push((en ? "Ref: " : "Ref: ") + `<${site}${clip.link}>`);
  }
  if (copied) {
    lines.push(en ? "✓ *Copy that — box clear.*" : "✓ *Copy that — box libre.*");
  }

  const vis = visibility === "public" ? "public" : "private";
  const flags = vis === "private" ? (64 | 4) : 4; // 68 = ephemeral + SUPPRESS_EMBEDS, 4 = public + SUPPRESS_EMBEDS
  const nextFlag = showContext ? "0" : "1";

  const components = [
    {
      type: 1,
      components: [
        {
          type: 2,
          style: 1,
          label: en ? "Next clip" : "Siguiente corte",
          custom_id: `tip_next:${normCat}:${safeIdx}:${vis}`,
        },
        {
          type: 2,
          style: 2,
          label: showContext ? (en ? "Hide context" : "Ocultar contexto") : (en ? "Real context" : "Contexto real"),
          custom_id: `tip_ctx:${normCat}:${safeIdx}:${vis}:${nextFlag}`,
        },
        {
          type: 2,
          style: 3,
          label: "Copy that",
          custom_id: `tip_copy:${normCat}:${safeIdx}:${vis}`,
          disabled: Boolean(copied),
        },
      ],
    },
  ];

  return {
    content: suppressLinkPreviews(lines.join("\n")),
    flags,
    allowed_mentions: { parse: [] },
    components,
  };
}

/** Handles tip_next / tip_ctx / tip_copy component clicks statelessly (0 D1 reads). */
export function handleRadioTipComponent(customId, { lang = "es", origin = "https://muntru.me" } = {}) {
  const m = String(customId || "").match(/^tip_(next|ctx|copy):([a-z]+):(\d+):(private|public)(?::([01]))?$/);
  if (!m) return null;
  const [, action, cat, rawIdx, vis, ctxFlag] = m;
  const idx = Number(rawIdx);
  if (action === "next") {
    const data = buildRadioTipPayload({ cat, index: idx + 1, lang, visibility: vis, showContext: false, copied: false, origin });
    return { response: { type: 7, data } };
  }
  if (action === "ctx") {
    const data = buildRadioTipPayload({ cat, index: idx, lang, visibility: vis, showContext: ctxFlag === "1", copied: false, origin });
    return { response: { type: 7, data } };
  }
  const data = buildRadioTipPayload({ cat, index: idx, lang, visibility: vis, showContext: false, copied: true, origin });
  return { response: { type: 7, data } };
}
