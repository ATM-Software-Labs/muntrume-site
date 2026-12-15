/**
 * Muntru Bot · Team voice: ES / EN / CA track-engineering lexicon + anti-repetition picker.
 * No D1. Recent phrasings live in memory and, when a store is given, in the EXISTING Gateway
 * Durable Object storage (key "team_voice_recent_v1").
 */

import { detectChatLang } from "./teammate.mjs";

export const VOICE_STORE_KEY = "team_voice_recent_v1";
export const DEFAULT_RECENT_WINDOW = 4;

/** Natural lexicon used to keep replies technical and varied (track engineering, telemetry, stint, traffic, BoP, slang). */
export const TEAM_LEXICON = Object.freeze({
  es: Object.freeze({
    engineering: ["reparto de frenada", "barra estabilizadora", "altura de carrocería", "rake", "caída", "convergencia", "precarga del diferencial", "rebote", "compresión", "carga aerodinámica"],
    telemetry: ["traza de acelerador", "punto de frenada", "velocidad mínima en el vértice", "delta", "comparativa de vueltas", "trazado de volante", "deslizamiento"],
    stint: ["stint", "ventana de parada", "consumo por vuelta", "degradación", "gestión de gomas", "ritmo de carrera"],
    traffic: ["tráfico", "doblados", "multiclase", "huecos", "salida de boxes", "spotter"],
    bop: ["BoP", "balance de prestaciones", "lastre", "restrictor", "ventana de ritmo"],
    slang: ["buena tanda", "ese coche va sobre raíles", "le falta mordiente", "va nervioso", "a fuego", "fino"],
  }),
  en: Object.freeze({
    engineering: ["brake bias", "anti-roll bar", "ride height", "rake", "camber", "toe", "diff preload", "rebound", "bump", "downforce"],
    telemetry: ["throttle trace", "braking point", "minimum corner speed", "delta", "lap overlay", "steering trace", "slip angle"],
    stint: ["stint", "pit window", "fuel per lap", "tyre deg", "tyre management", "race pace"],
    traffic: ["traffic", "backmarkers", "multiclass", "gaps", "pit exit", "spotter"],
    bop: ["BoP", "balance of performance", "ballast", "restrictor", "pace window"],
    slang: ["solid run", "car's on rails", "lacks bite", "a bit snappy", "sending it", "clean"],
  }),
  ca: Object.freeze({
    engineering: ["repartiment de frenada", "barra estabilitzadora", "alçada de carrosseria", "rake", "caiguda", "convergència", "precàrrega del diferencial", "rebot", "compressió", "càrrega aerodinàmica"],
    telemetry: ["traça d'accelerador", "punt de frenada", "velocitat mínima al vèrtex", "delta", "comparativa de voltes", "traça de volant", "lliscament"],
    stint: ["stint", "finestra de parada", "consum per volta", "degradació", "gestió de pneumàtics", "ritme de cursa"],
    traffic: ["trànsit", "doblats", "multiclasse", "forats", "sortida de boxes", "spotter"],
    bop: ["BoP", "balanç de prestacions", "llast", "restrictor", "finestra de ritme"],
    slang: ["bona tanda", "el cotxe va sobre rails", "li falta mossegada", "va nerviós", "a tope", "fi"],
  }),
});

/** Phrase banks per slot and language. Each slot has enough variants to avoid repeating the last N. */
export const PHRASES = Object.freeze({
  diagnosisOpener: {
    es: ["Vale, vamos al lío con el setup:", "Te lo miro como en el muro:", "Ok, lectura rápida de ingeniero:", "Esto huele a balance, mira:", "Venga, diagnóstico al grano:", "A ver qué nos dice el coche:"],
    en: ["Right, let's sort the setup:", "Pit-wall read on this one:", "Quick engineer take:", "Sounds like balance, check this:", "Straight to the diagnosis:", "Here's what the car is telling us:"],
    ca: ["Som-hi amb el setup:", "T'ho miro com des del mur:", "Lectura ràpida d'enginyer:", "Això fa olor de balanç, mira:", "Diagnòstic directe:", "A veure què ens diu el cotxe:"],
  },
  diagnosisCloser: {
    es: ["Cambia una cosa cada vez y compara la traza en la misma curva.", "Haz 3-4 vueltas limpias por cambio y mira el delta.", "Un clic cada vez; si empeora, vuelves al base.", "Pásame la telemetría si sigue igual y lo afinamos."],
    en: ["Change one thing at a time and compare the trace in the same corner.", "Do 3-4 clean laps per change and check the delta.", "One click at a time; if it gets worse, go back to baseline.", "Send the telemetry if it doesn't improve and we'll fine-tune it."],
    ca: ["Canvia una cosa cada cop i compara la traça a la mateixa corba.", "Fes 3-4 voltes netes per canvi i mira el delta.", "Un clic cada cop; si empitjora, tornes al base.", "Passa'm la telemetria si continua igual i ho afinem."],
  },
  setupRequest: {
    es: ["Los setups del equipo están en", "Tienes la biblioteca de setups en", "Mira primero en la web, está todo en", "Échale un ojo a"],
    en: ["Team setups are on", "The setup library lives at", "Check the site first, it's all on", "Have a look at"],
    ca: ["Els setups de l'equip són a", "Tens la biblioteca de setups a", "Mira primer a la web, hi ha tot a", "Fes-li un cop d'ull a"],
  },
  g61Queued: {
    es: ["Apuntado en la cola de subida a Garage 61 de Muntrume Motorsport.", "Queda en cola para Garage 61 de Muntrume Motorsport.", "Lo dejo trazado para subirlo a Garage 61 de Muntrume Motorsport."],
    en: ["Logged in the Muntrume Motorsport Garage 61 upload queue.", "Queued for the Muntrume Motorsport Garage 61 upload.", "Traced for upload to Muntrume Motorsport's Garage 61."],
    ca: ["Apuntat a la cua de pujada a Garage 61 de Muntrume Motorsport.", "Queda a la cua per a Garage 61 de Muntrume Motorsport.", "Ho deixo traçat per pujar-ho a Garage 61 de Muntrume Motorsport."],
  },
  forumQuick: {
    es: ["Buen aporte, lo guardo para el foro.", "Esto vale oro, lo paso al foro.", "Fino, lo dejo en el foro para que no se pierda.", "Muy útil, lo comparto en el foro."],
    en: ["Good one, saving it for the forum.", "This is gold, moving it to the forum.", "Nice, pinning it in the forum so it doesn't get lost.", "Really useful, sharing it in the forum."],
    ca: ["Bona aportació, la guardo per al fòrum.", "Això val or, ho passo al fòrum.", "Fi, ho deixo al fòrum perquè no es perdi.", "Molt útil, ho comparteixo al fòrum."],
  },
  raceRepostTitle: {
    es: ["Resumen de carrera", "Resultado de carrera", "Parte de carrera"],
    en: ["Race summary", "Race result", "Race report"],
    ca: ["Resum de cursa", "Resultat de cursa", "Informe de cursa"],
  },
});

export function normalizeLang(lang) {
  return lang === "en" || lang === "ca" ? lang : "es";
}

/** Language detection (ES / EN / CA) with a few extra simracing hints on top of teammate.mjs. */
export function detectTeamLang(text, fallback = "es") {
  const t = String(text || "");
  if (/\b(pneum[aà]tics|cotxe|voltes?|no va b[eé]|gira poc|frenada llarga|mossegada|sobrevirat?ge|subvirat?ge)\b/i.test(t)) return "ca";
  if (/\b(subviraje|sobreviraje|subvira|sobrevira|neum[aá]ticos|gomas|el coche|no gira|va mal)\b/i.test(t)) return "es";
  if (/\b(understeer|oversteer|tyres?|tires?|braking|the car|my setup|the setup)\b/i.test(t)) return "en";
  const en = (t.match(/\b(the|anyone|someone|got|have|has|what|how|is|are|with|for|my|it|can)\b/gi) || []).length;
  const es = (t.match(/\b(el|la|los|las|alguien|tiene|tienes|qu[eé]|c[oó]mo|es|con|para|mi|puede|hay)\b/gi) || []).length;
  if (en >= 2 && en > es) return "en";
  if (es >= 2 && es > en) return "es";
  return detectChatLang(t, fallback);
}

/**
 * Anti-repetition picker: never reuses any of the last N phrasings per (scope, slot).
 * Memory first; optional async persistence through the Gateway DO store.
 */
export function createPhrasePicker({ recentWindow = DEFAULT_RECENT_WINDOW, store = null, rng = Math.random } = {}) {
  const recent = new Map(); // key -> [indices]
  let loaded = !store;
  async function load() {
    if (loaded) return;
    loaded = true;
    try {
      const saved = await store.get(VOICE_STORE_KEY);
      if (saved && typeof saved === "object") for (const [k, v] of Object.entries(saved)) if (Array.isArray(v)) recent.set(k, v.slice(-recentWindow));
    } catch {}
  }
  async function persist() {
    if (!store) return;
    try { await store.put(VOICE_STORE_KEY, Object.fromEntries([...recent.entries()].slice(-200))); } catch {}
  }
  function pickSync(slot, lang, scope = "global") {
    const l = normalizeLang(lang);
    const bank = PHRASES[slot]?.[l] || PHRASES[slot]?.es || [];
    if (bank.length === 0) return "";
    const key = scope + "|" + slot + "|" + l;
    const hist = recent.get(key) || [];
    const window = Math.min(recentWindow, Math.max(0, bank.length - 1));
    const blocked = new Set(hist.slice(-window));
    const free = bank.map((_, i) => i).filter((i) => !blocked.has(i));
    const idx = free[Math.floor(rng() * free.length) % free.length];
    recent.set(key, [...hist, idx].slice(-Math.max(1, recentWindow)));
    return bank[idx];
  }
  async function pick(slot, lang, scope = "global") {
    await load();
    const out = pickSync(slot, lang, scope);
    persist();
    return out;
  }
  return { pick, pickSync, recent, load, persist };
}
