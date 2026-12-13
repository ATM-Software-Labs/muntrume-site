/**
 * Rule-based content classifier for Muntru Bot (no AI calls, no network). Pure functions: easy to unit-test.
 * classify(message, cfg) -> { target, confidence, reason } | null   (null = do nothing)
 * Targets: clips, setups, races, designs, help. (raceForum / offtopic / laps / ... are manual-only.)
 */
export const DEFAULT_CONFIG = {
  guildId: "1188239582865661992",
  sources: ["1188239583478022167"], // 💬┃general
  targets: {
    clips: "1310645521664311328", setups: "1218987338600939590", races: "1374758830977712148", raceForum: "1351882142078079017",
    help: "1581462692743356499", designs: "1310645684059504640", offtopic: "1581462690357051534", log: "1581462727489232987",
    laps: "1302272941643272243", freeGames: "1310649303009853542", commands: "1581462711034839050",
  },
  forums: ["designs", "raceForum"], // targets that are forum channels (a thread is created instead of a message)
  threshold: 0.7,
  maxPerHour: 20,
  minLength: 12,
};
/** Manual targets offered by the "Reenviar a…" menu, in order. */
export const TARGET_LABELS = {
  clips: "🎬 clips-and-streams", setups: "🔧 setups", races: "🏁 races", raceForum: "🧵 race-forum", help: "❓ help",
  designs: "🎨 designs-and-liveries", offtopic: "💭 off-topic", laps: "⏱️ laps", freeGames: "🎁 free-games", commands: "🤖 commands",
};

export function parseConfig(env = {}) {
  let raw = env.AUTOSORT;
  if (typeof raw === "string") { try { raw = JSON.parse(raw); } catch { raw = null; } }
  raw = raw && typeof raw === "object" ? raw : {};
  const num = (v, d) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
  return {
    guildId: String(env.DISCORD_GUILD_ID || raw.guildId || DEFAULT_CONFIG.guildId),
    sources: Array.isArray(raw.sources) && raw.sources.length ? raw.sources.map(String) : DEFAULT_CONFIG.sources,
    targets: { ...DEFAULT_CONFIG.targets, ...(raw.targets || {}) },
    forums: Array.isArray(raw.forums) ? raw.forums : DEFAULT_CONFIG.forums,
    threshold: Math.min(1, num(raw.threshold, DEFAULT_CONFIG.threshold)),
    maxPerHour: num(raw.maxPerHour, DEFAULT_CONFIG.maxPerHour),
    minLength: num(raw.minLength, DEFAULT_CONFIG.minLength),
  };
}

const strip = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const extOf = (n) => { const m = String(n || "").toLowerCase().match(/\.([a-z0-9]{1,5})$/); return m ? m[1] : ""; };
const IMG_EXT = new Set(["png", "jpg", "jpeg", "webp", "gif", "tga", "psd", "dds", "mip", "bmp"]);
const isImage = (a) => /^image\//i.test(a.content_type || "") || IMG_EXT.has(extOf(a.filename));
const isVideo = (a) => /^video\//i.test(a.content_type || "") || ["mp4", "mov", "webm", "mkv"].includes(extOf(a.filename));

const VIDEO_URL = /https?:\/\/(?:[a-z0-9-]+\.)*(youtube\.com\/(?:watch|shorts|live|clip)|youtu\.be\/|twitch\.tv\/|kick\.com\/|tiktok\.com\/|streamable\.com\/|medal\.tv\/)/i;
const SETUP_WORD = /\b(setups?|set-up|reglajes?)\b/;
const SETUP_TERMS = [
  /\b(presion(es)? (de )?(los )?neumaticos?|(tyre|tire) pressures?|cold pressures?)\b/, /\bbrake bias\b|\bbalance de frenos?\b/, /\bcamber\b/, /\bcaster\b/,
  /\btoe(-| )?(in|out)?\b|\bconvergencia\b/, /\banti-?roll\b|\bbarra estabilizadora\b|\barb\b/, /\bride height\b|\baltura (de|al) suelo\b/, /\bdiff(erential)? preload\b|\bdiferencial\b|\bpreload\b/,
  /\bdampers?\b|\bamortiguadores?\b|\brebound\b/, /\bspring rates?\b|\bmuelles?\b/, /\bwing (angle|setting)\b|\bangulo del aleron\b/, /\bgear(ing)? ratios?\b|\brelacion de marchas\b/,
  /\b\d{2}(?:[.,]\d)?\s?(psi|kpa)\b/, /\btc ?map\b|\babs ?map\b|\bengine map\b/,
];
const RACE_STRONG = /\b(hora de la carrera|race time|race tonight|carrera (esta noche|hoy|manana|a las)|race (today|tomorrow|at)|carrera de esta noche)\b/;
const TIME_RX = /\b([01]?\d|2[0-3])\s?(:|h)\s?[0-5]\d\b|\ba las \d{1,2}\b/;
const RESULT_WORD = /\b(resultados?|results?|clasificacion|standings|podio|podium)\b/;
const RESULT_EVIDENCE = /\bp\s?\d{1,2}\b|\b\d{1,2}(o|st|nd|rd|th)\b|\bposicion\b|\bposition\b|\birating\b|\bsof\b|\bsubsession\b/;
const IRACING_RACE_URL = /https?:\/\/(?:[a-z0-9-]+\.)*iracing\.com\/[^\s]*(subsession|eventresult|results|session)/i;
const DESIGN_WORD = /\b(liveries|livery|librea|libreas|skins?|disenos?|decals?|pintura|paint|repaint|plantilla|template)\b/;
const HELP_PHRASES = [
  /\balguien (sabe|me|tiene|puede|conoce)\b/, /\bayuda\b|\bayudar\b|\bayudais\b|\bayudan\b/, /\bproblemas?\b/, /\bno (me )?(funciona|carga|deja|abre|arranca|va)\b/,
  /\bcomo (se|puedo|hago|puedes|lo|hay que|consigo|instalo|configuro|activo|cambio|pongo|arreglo)\b/, /\bhow (do|can|to|should)\b/, /\banyone (know|knows|have|had)\b|\bdoes anyone\b/,
  /\bhelp\b|\bissue\b|\bnot working\b|\bdoesn'?t work\b|\bcrash(es|ed)?\b|\berror\b/,
];

export function classify(msg, cfg = DEFAULT_CONFIG) {
  const content = String(msg?.content || "");
  const text = strip(content);
  const atts = Array.isArray(msg?.attachments) ? msg.attachments : [];
  if (!atts.length && content.trim().length < (cfg.minLength ?? 12)) return null; // chit-chat
  const cands = [];
  const add = (target, score, reason) => cands.push({ target, confidence: Math.round(score * 100) / 100, reason });

  // clips and streams
  const v = content.match(VIDEO_URL);
  if (v) add("clips", text.split(/\s+/).length > 60 ? 0.75 : 0.92, "enlace de vídeo/stream (" + v[1].replace(/\/.*$/, "") + ")");
  else if (atts.some(isVideo)) add("clips", 0.85, "archivo de vídeo adjunto");

  // setups
  const sto = atts.find((a) => extOf(a.filename) === "sto");
  if (sto) add("setups", 0.97, "archivo .sto adjunto");
  else {
    const named = atts.find((a) => ["json", "zip", "ini", "setup"].includes(extOf(a.filename)) && /setup/i.test(a.filename));
    if (named) add("setups", 0.85, "adjunto de setup (" + extOf(named.filename) + ")");
  }
  const terms = SETUP_TERMS.filter((r) => r.test(text)).length;
  const sw = SETUP_WORD.test(text);
  if (terms >= 2) add("setups", sw ? 0.95 : 0.88, terms + " términos de setup");
  else if (terms === 1 && sw) add("setups", 0.75, "«setup» + término técnico");
  else if (sw && atts.some((a) => extOf(a.filename) === "json")) add("setups", 0.8, "«setup» + archivo json");

  // races
  if (IRACING_RACE_URL.test(content)) add("races", 0.9, "enlace de carrera/resultados de iRacing");
  if (RACE_STRONG.test(text)) add("races", TIME_RX.test(text) ? 0.85 : 0.75, "aviso de hora de carrera");
  if (RESULT_WORD.test(text)) {
    const img = atts.some(isImage);
    if (RESULT_EVIDENCE.test(text)) add("races", img ? 0.88 : 0.8, "resultados de carrera");
    else if (img) add("races", 0.75, "imagen de resultados");
  }
  const resImg = atts.find((a) => isImage(a) && /result|resultado|standing|clasific/i.test(a.filename || ""));
  if (resImg) add("races", 0.8, "captura de resultados");

  // designs / liveries
  const imgs = atts.filter(isImage);
  const designFile = atts.find((a) => ["tga", "psd", "mip", "dds"].includes(extOf(a.filename)));
  if (/tradingpaints\.com/i.test(content)) add("designs", 0.8, "enlace de Trading Paints");
  if (imgs.length && DESIGN_WORD.test(text)) add("designs", 0.9, "imagen + palabra de livery/diseño");
  else if (imgs.some((a) => /livery|skin|decal|design|diseno/i.test(strip(a.filename)))) add("designs", 0.85, "imagen con nombre de livery");
  else if (designFile) add("designs", 0.8, "archivo de pintura (." + extOf(designFile.filename) + ")");

  // help
  const phrases = HELP_PHRASES.filter((r) => r.test(text)).length + (/c[oó]mo\b/.test(content.toLowerCase()) && !HELP_PHRASES[4].test(text) ? 1 : 0);
  const q = /[?¿]/.test(content);
  if (phrases >= 1 && q && content.trim().length >= 15) add("help", phrases >= 2 ? 0.9 : 0.8, "pregunta de ayuda");
  else if (phrases >= 1) add("help", 0.45, "posible ayuda sin pregunta");

  if (!cands.length) return null;
  cands.sort((a, b) => b.confidence - a.confidence);
  const best = cands[0];
  if (best.confidence < (cfg.threshold ?? 0.7)) return null;
  const other = cands.find((c) => c.target !== best.target);
  if (other && other.confidence >= (cfg.threshold ?? 0.7) && best.confidence - other.confidence < 0.1) return null; // ambiguous
  return best;
}

/** Reason a message must never be sorted (bots, replies, forwards, commands, other channels...). null = eligible. */
export function skipReason(msg, cfg = DEFAULT_CONFIG, selfId = "") {
  if (!msg || typeof msg !== "object") return "invalid";
  if (!msg.guild_id) return "dm";
  if (cfg.guildId && String(msg.guild_id) !== String(cfg.guildId)) return "other_guild";
  if (!cfg.sources.includes(String(msg.channel_id))) return "not_source";
  if (msg.author?.bot || msg.webhook_id || (selfId && msg.author?.id === selfId)) return "bot";
  if ((msg.type ?? 0) !== 0) return "not_plain";            // replies (19), joins, pins...
  if (msg.message_reference || (msg.message_snapshots && msg.message_snapshots.length)) return "already_forwarded";
  if (/^\s*[!./?$%\-]\S/.test(String(msg.content || ""))) return "command";
  return null;
}
