/**
 * Muntru Bot · Setup doctor for SETUPS: detects "el setup va mal" reports, proposes concrete
 * adjustments (ES / EN / CA) and keeps a Garage 61 upload queue as a TRACE ONLY record.
 *
 * Guarantees:
 * - Never downloads, writes, overwrites or deletes any .sto file: only file names/sizes from the
 *   Discord message are recorded.
 * - Never calls the Garage 61 API (there is no access token): queue items stay "pending_access".
 * - Queue lives in memory and, when a store is given, in the EXISTING Gateway Durable Object
 *   (key "g61_upload_queue_v1"). 0 Cloudflare D1 reads.
 */

import { cleanTechnicalNoise } from "./chat-reposter.mjs";
import { detectTeamLang, normalizeLang } from "./team-voice.mjs";

export const G61_QUEUE_KEY = "g61_upload_queue_v1";
export const G61_TEAM = "Muntrume Motorsport";
export const G61_STATUS_PENDING = "pending_access";

const ISSUE_RULES = [
  { id: "understeer", re: /subvira|understeer|subvirat|no (me )?gira|no quiere girar|empuja de morro|se va de morro|push(es|ing)? wide|gira poc|plough/i },
  { id: "oversteer", re: /sobrevira|oversteer|sobrevirat|se (me )?va (la cola|de cola|de atr[aá]s)|culea|suelta (de )?atr[aá]s|trasera (suelta|nerviosa)|snap(py|s)?\b|loose rear|rear (steps|kicks) out|la cua/i },
  { id: "degradation", re: /degrad|desgaste|se come (las|los) (gomas|neum)|tyre wear|tire wear|drop[- ]?off|falls? off after|pierde ritmo|gomes (fetes|mortes)|gomas muertas/i },
  { id: "braking", re: /frenad|bloque[oa]|bloqueig|lock(s|ing)?[- ]?up|brak(e|ing)|frena (mal|tarde|largo)|abs/i },
  { id: "tyre_pressure", re: /presi[oó]n|pressure|pressi[oó]|\bpsi\b|\bkpa\b/i },
  { id: "tyre_temp", re: /(temperatura|temp(s|eratures?)?|overheat|sobrecalient|calientan|s'escalfen|escalfen)\b.{0,40}(neum|goma|tyre|tire|pneum|rueda|ruedas)|(neum|goma|tyre|tire|pneum)\w*.{0,40}(temperatura|temp|overheat|calient|escalf)/i },
  { id: "g61_missing", re: /(garage\s*61|\bg61\b).{0,60}(falta|no est[aá]|subir|sube|upload|missing|not (there|up)|pujar|penja|puja)|(falta|subir|upload|pujar|penjar).{0,60}(garage\s*61|\bg61\b)/i },
];

const BAD_SETUP_RE = /setup.{0,25}(va mal|no va|malo|horrible|inconducible|no funciona|no va b[eé]|is (bad|awful|undrivable)|feels (bad|off|wrong))|(bad|awful) setup|el coche (va mal|no va)|the car (feels|is) (bad|undrivable)/i;
const SETUP_REQUEST_RE = /((alguien|algu|teneis|ten[eé]is|tienes|tens|hay|me pasas|passa'?m|anyone|got|have|does anyone have|pod[eé]is pasar).{0,40}(setup|reglaje|\.sto))|((setup|reglaje)s?\s+(para|for|per|de)\s+\S+)/i;

const PHASE_RULES = [
  { id: "entry", re: /entrada|entry|turn[- ]?in|al frenar|frenando|on braking|en frenada|a l'entrada/i },
  { id: "mid", re: /medio|mid[- ]?corner|v[eé]rtice|apex|v[eè]rtex|en el apoyo|a mitja corba/i },
  { id: "exit", re: /salida|exit|tracci[oó]n|traction|acelerar|on power|on throttle|sortida|accelerar/i },
];

export function detectSetupIssues(text) {
  const t = String(text || "");
  const issues = ISSUE_RULES.filter((r) => r.re.test(t)).map((r) => r.id);
  // A pressure question only counts when it is about tyres/setup, not "presión de grupo".
  if (issues.includes("tyre_pressure") && !/neum|goma|tyre|tire|pneum|rueda|setup|psi|kpa|caliente|hot|fr[ií]o|cold/i.test(t)) {
    issues.splice(issues.indexOf("tyre_pressure"), 1);
  }
  const phases = PHASE_RULES.filter((r) => r.re.test(t)).map((r) => r.id);
  const badSetup = BAD_SETUP_RE.test(t);
  return { issues, phases, badSetup, actionable: issues.length > 0 || badSetup };
}

export function isSetupRequest(text, attachments = []) {
  const hasSto = (attachments || []).some((a) => /\.sto$/i.test(String(a?.filename || a?.name || "")));
  if (hasSto) return false;
  return SETUP_REQUEST_RE.test(String(text || "")) && !detectSetupIssues(text).actionable;
}

/** Concrete, click-level adjustments. Generic GT/GTP knobs; no invented telemetry numbers. */
const ADVICE = {
  understeer: {
    entry: {
      es: "Subviraje en entrada: retrasa el reparto de frenada 0,5-1 %, ablanda 1-2 clics la barra delantera y suelta el freno un poco antes del vértice (trail braking).",
      en: "Entry understeer: move brake bias 0.5-1% rearward, soften the front ARB 1-2 clicks and release the brake a touch later into the apex (trail braking).",
      ca: "Subviratge d'entrada: endarrereix el repartiment de frenada 0,5-1 %, estova 1-2 clics la barra davantera i deixa anar el fre una mica més tard cap al vèrtex.",
    },
    mid: {
      es: "Subviraje en apoyo: barra delantera -1/-2 clics o trasera +1, baja 1 mm la altura delantera (más rake) y, si el coche lo permite, +1 de alerón delantero.",
      en: "Mid-corner understeer: front ARB -1/-2 clicks or rear ARB +1, drop front ride height 1 mm (more rake) and, if available, +1 front wing.",
      ca: "Subviratge a mitja corba: barra davantera -1/-2 clics o darrera +1, baixa 1 mm l'alçada davantera (més rake) i, si es pot, +1 d'aleró davanter.",
    },
    exit: {
      es: "Subviraje en salida: reduce la precarga del diferencial, quita un clic de rigidez delante respecto a detrás y abre gas de forma progresiva mientras enderezas el volante.",
      en: "Exit understeer: lower diff preload, take one click of stiffness off the front relative to the rear, and feed the throttle in as you unwind the wheel.",
      ca: "Subviratge de sortida: redueix la precàrrega del diferencial, treu un clic de rigidesa al davant respecte del darrere i dona gas progressiu mentre endreces el volant.",
    },
  },
  oversteer: {
    entry: {
      es: "Sobreviraje en entrada: adelanta el reparto de frenada 0,5 %, sube la precarga/retención del diferencial y frena más en línea recta antes de girar.",
      en: "Entry oversteer: move brake bias 0.5% forward, raise diff preload/coast locking and do more of the braking in a straight line.",
      ca: "Sobreviratge d'entrada: avança el repartiment de frenada 0,5 %, puja la precàrrega del diferencial i frena més en línia recta abans de girar.",
    },
    mid: {
      es: "Sobreviraje en apoyo: barra trasera -1 clic o delantera +1, +1 de alerón trasero y revisa que la altura trasera no esté demasiado alta (rake excesivo).",
      en: "Mid-corner oversteer: rear ARB -1 click or front ARB +1, +1 rear wing and check the rear ride height isn't too high (too much rake).",
      ca: "Sobreviratge a mitja corba: barra darrera -1 clic o davantera +1, +1 d'aleró darrere i revisa que l'alçada darrera no sigui massa alta.",
    },
    exit: {
      es: "Sobreviraje en salida: control de tracción +1, ablanda 1 clic la barra trasera, +1 de alerón trasero y acelerador más progresivo hasta tener el volante recto.",
      en: "Exit oversteer: traction control +1, soften rear ARB 1 click, +1 rear wing and a smoother throttle until the wheel is straight.",
      ca: "Sobreviratge de sortida: control de tracció +1, estova 1 clic la barra darrera, +1 d'aleró darrere i accelerador més progressiu fins tenir el volant recte.",
    },
  },
  degradation: {
    es: "Degradación: ajusta presiones en frío para entrar en la ventana objetivo en caliente tras 3-4 vueltas, quita 0,1-0,2° de caída en el eje que más sufre y evita deslizar en tracción (TC +1 si hace falta).",
    en: "Tyre deg: set cold pressures so the hot ones land in the target window after 3-4 laps, take 0.1-0.2° of camber off the axle that suffers most and avoid sliding on traction (TC +1 if needed).",
    ca: "Degradació: ajusta pressions en fred per entrar a la finestra objectiu en calent després de 3-4 voltes, treu 0,1-0,2° de caiguda a l'eix que pateix més i evita lliscar en tracció (TC +1 si cal).",
  },
  braking: {
    es: "Frenada: si bloquea delante, reparto 0,5-1 % hacia atrás o ABS +1; si se cruza la trasera, reparto hacia delante. Revisa también la presión máxima del pedal en la traza.",
    en: "Braking: front lock-ups -> bias 0.5-1% rearward or ABS +1; rear stepping out -> bias forward. Also check peak pedal pressure in the trace.",
    ca: "Frenada: si bloqueja davant, repartiment 0,5-1 % cap enrere o ABS +1; si es creua el darrere, repartiment cap endavant. Revisa també la pressió màxima del pedal.",
  },
  tyre_pressure: {
    es: "Presiones: míralas en caliente (telemetría tras 3-4 vueltas, no en boxes en frío) y corrige en frío en pasos pequeños hasta quedar en la ventana del compuesto.",
    en: "Pressures: read them hot (telemetry after 3-4 laps, not cold in the pits) and correct the cold values in small steps until they sit in the compound's window.",
    ca: "Pressions: mira-les en calent (telemetria després de 3-4 voltes, no en fred a boxes) i corregeix en fred amb passos petits fins quedar a la finestra del compost.",
  },
  tyre_temp: {
    es: "Temperaturas: interior mucho más caliente -> menos caída; centro más caliente -> presión alta; exterior más caliente -> más caída o menos presión.",
    en: "Temps: inner much hotter -> less camber; middle hottest -> pressure too high; outer hottest -> more camber or less pressure.",
    ca: "Temperatures: interior molt més calent -> menys caiguda; centre més calent -> pressió alta; exterior més calent -> més caiguda o menys pressió.",
  },
  generic: {
    es: "Dime en qué fase de la curva (entrada, apoyo o salida) y si es subviraje o sobreviraje, y te paso los clics exactos.",
    en: "Tell me which corner phase (entry, mid or exit) and whether it's understeer or oversteer, and I'll give you the exact clicks.",
    ca: "Digues-me en quina fase de la corba (entrada, mitja corba o sortida) i si és subviratge o sobreviratge, i et passo els clics exactes.",
  },
};

/**
 * Builds the diagnosis reply. Returns null when nothing actionable was detected.
 * `picker` is an optional anti-repetition phrase picker from team-voice.mjs.
 */
export function buildSetupDiagnosis(text, { lang = null, picker = null, scope = "setups", g61Queued = false } = {}) {
  const det = detectSetupIssues(text);
  if (!det.actionable) return null;
  const l = normalizeLang(lang || detectTeamLang(text));
  const lines = [];
  const phases = det.phases.length ? det.phases : ["entry", "mid", "exit"];
  for (const issue of det.issues) {
    if (issue === "g61_missing") continue;
    const adv = ADVICE[issue];
    if (!adv) continue;
    if (adv.es) { lines.push("- " + adv[l]); continue; }
    const use = det.phases.length ? phases : ["mid"];
    for (const ph of use) if (adv[ph]) lines.push("- " + adv[ph][l]);
  }
  if (lines.length === 0 && !det.issues.includes("g61_missing")) lines.push("- " + ADVICE.generic[l]);
  const opener = picker ? picker.pickSync("diagnosisOpener", l, scope) : { es: "Diagnóstico rápido:", en: "Quick diagnosis:", ca: "Diagnòstic ràpid:" }[l];
  const closer = lines.length && picker ? picker.pickSync("diagnosisCloser", l, scope) : "";
  const g61 = g61Queued ? (picker ? picker.pickSync("g61Queued", l, scope) : { es: "Apuntado en la cola de Garage 61 de Muntrume Motorsport.", en: "Logged in the Muntrume Motorsport Garage 61 queue.", ca: "Apuntat a la cua de Garage 61 de Muntrume Motorsport." }[l]) : "";
  const content = [opener, ...lines, closer, g61].filter(Boolean).join("\n").slice(0, 1900);
  return { content, lang: l, issues: det.issues, phases: det.phases };
}

export function buildSetupRequestReply(text, { origin = "https://muntru.me", lang = null, picker = null, scope = "setups" } = {}) {
  const l = normalizeLang(lang || detectTeamLang(text));
  const lead = picker ? picker.pickSync("setupRequest", l, scope) : { es: "Los setups del equipo están en", en: "Team setups are on", ca: "Els setups de l'equip són a" }[l];
  return { content: lead + " " + String(origin || "https://muntru.me").replace(/\/$/, "") + "/setups/", lang: l };
}

function fnv1a(str) {
  let h = 2166136261;
  const s = String(str || "");
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/**
 * Garage 61 upload queue (trace only). Each item is deduplicated by message id or file names.
 * No network calls: there is no Garage 61 token yet, so items stay "pending_access".
 */
export function createG61Queue({ store = null, maxItems = 200, now = () => Date.now() } = {}) {
  let items = null;
  async function load() {
    if (items) return items;
    items = [];
    if (store) {
      try { const saved = await store.get(G61_QUEUE_KEY); if (Array.isArray(saved)) items = saved; } catch {}
    }
    return items;
  }
  async function save() {
    if (!store) return;
    try { await store.put(G61_QUEUE_KEY, items.slice(0, maxItems)); } catch {}
  }
  /** msg: Discord message; reason: "sto_shared" | "g61_missing_report". */
  async function enqueueFromMessage(msg, reason) {
    await load();
    const files = (msg?.attachments || [])
      .filter((a) => /\.sto$/i.test(String(a?.filename || a?.name || "")))
      .map((a) => ({ name: String(a.filename || a.name), size: Number(a.size || 0) || null }));
    const key = msg?.id ? "msg:" + msg.id : "h:" + fnv1a(files.map((f) => f.name).join("|") + "|" + (msg?.content || ""));
    if (items.some((it) => it.key === key)) return { queued: false, duplicate: true, key };
    const item = {
      key,
      reason: reason === "g61_missing_report" ? "g61_missing_report" : "sto_shared",
      team: G61_TEAM,
      status: G61_STATUS_PENDING,
      channelId: String(msg?.channel_id || ""),
      messageId: msg?.id ? String(msg.id) : null,
      authorId: msg?.author?.id ? String(msg.author.id) : null,
      files,
      note: cleanTechnicalNoise(msg?.content || "").slice(0, 200),
      issues: detectSetupIssues(msg?.content || "").issues,
      createdAt: new Date(now()).toISOString(),
    };
    items = [item, ...items].slice(0, maxItems);
    await save();
    return { queued: true, duplicate: false, key, item };
  }
  async function list() { return [...(await load())]; }
  async function pending() { return (await load()).filter((it) => it.status === G61_STATUS_PENDING); }
  return { enqueueFromMessage, list, pending };
}
