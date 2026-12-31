/**
 * Muntru Bot · Voice notes and audio attachments (0 D1 reads, audio never persisted).
 *
 * Detects Discord voice messages (IS_VOICE_MESSAGE) and .ogg/.mp3/.wav/.m4a (or audio/*) attachments
 * in DMs and in allowed channels where the bot is mentioned. Fetches into memory, transcribes, drops
 * the buffer. Flags AUDIO_ENABLED / AUDIO_TTS_ENABLED default off (code defaults;
 * wrangler.jsonc stays shielded except the approved AI binding). Workers AI uses env.AI.
 */
import { detectChatLang } from "./teammate.mjs";
import { mentionFallbackReply, withReplyTimeout } from "./lang.mjs";
import { buildAyudaPayload } from "./team-commands.mjs";
import { buildHelpReply, looksLikeHelpQuestion, unresolvedHelpReply } from "./driver-help.mjs";
import { buildBopLapsPayload, buildHistoricalBopByTrack } from "./bop-laps.mjs";
import { sanitizeBotText } from "./channel-policy.mjs";

export const AUDIO_MAX_BYTES = 20 * 1024 * 1024;
export const AUDIO_MAX_DURATION_SECS = 180;
export const AUDIO_TRANSCRIPT_MAX_CHARS = 280;
export const AUDIO_TTS_MAX_CHARS = 280;
export const DISCORD_VOICE_MESSAGE_FLAG = 1 << 13;
export const WHISPER_TURBO_MODEL = "@cf/openai/whisper-large-v3-turbo";
export const WHISPER_MODEL = "@cf/openai/whisper";
export const TTS_MELO_MODEL = "@cf/myshell-ai/melotts";
export const TTS_AURA_ES = "@cf/deepgram/aura-2-es";
export const TTS_AURA_EN = "@cf/deepgram/aura-2-en";
export const DEFAULT_WHISPER_HTTP_URL = "https://api.groq.com/openai/v1/audio/transcriptions";

const AUDIO_EXT_RE = /\.(ogg|oga|opus|mp3|wav|m4a|mp4)$/i;
const DISCORD_CDN_HOST_RE = /^(cdn\.discordapp\.com|media\.discordapp\.net)$/i;
const HELP_RE = /\b(ayuda|help|comandos|commands|lista de comandos|command list|qu[eé] puedes hacer|what can you do)\b/i;
const LAPS_RE = /\b(laps?|vueltas?|bop[-\s]?laps|include[_\s-]?old[_\s-]?bop|bop antiguo|old bop|hist[oó]rico(?:\s+de)?\s+bop)\b/i;
const OLD_BOP_RE = /\b(include[_\s-]?old[_\s-]?bop|old bop|bop antiguo|hist[oó]rico|temporadas? anteriores|previous season)\b/i;
const VOICE_REPLY_RE = /\b(resp[oó]nde(?:me)?(?:\s+por)?\s+voz|nota de voz|voice reply|reply (?:by|with) voice|h[aá]blame|speak(?:\s+back)?|tts|en audio)\b/i;

const logSafe = (log, row) => {
  if (typeof log === "function") log(row);
};

export function isAudioEnabled(env = {}) {
  return String(env.AUDIO_ENABLED || "0") === "1";
}

export function isAudioTtsEnabled(env = {}) {
  return String(env.AUDIO_TTS_ENABLED || "0") === "1";
}

export function isVoiceMessage(message = {}) {
  const flags = Number(message.flags || 0);
  return (flags & DISCORD_VOICE_MESSAGE_FLAG) === DISCORD_VOICE_MESSAGE_FLAG;
}

export function isAudioAttachment(att = {}) {
  const name = String(att.filename || att.name || "");
  const type = String(att.content_type || att.contentType || "").toLowerCase();
  if (AUDIO_EXT_RE.test(name)) return true;
  if (type.startsWith("audio/")) return true;
  if (type === "application/ogg") return true;
  if (type === "application/octet-stream" && AUDIO_EXT_RE.test(name)) return true;
  return false;
}

export function pickAudioAttachment(message = {}) {
  const atts = Array.isArray(message.attachments) ? message.attachments : [];
  return atts.find((a) => isAudioAttachment(a)) || null;
}

export function messageHasAudio(message = {}) {
  return Boolean(pickAudioAttachment(message) || isVoiceMessage(message));
}

/**
 * Same gate as the bot's DM / mention replies: DMs always, guild channels only when the bot is
 * mentioned, never in #general.
 */
export function shouldHandleAudioMessage({ isDm = false, isMention = false, inGeneral = false } = {}) {
  if (inGeneral) return false;
  return Boolean(isDm || isMention);
}

export function parseWavDurationSecs(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  if (u8.length < 44) return null;
  const tag = String.fromCharCode(u8[0], u8[1], u8[2], u8[3]);
  const wave = String.fromCharCode(u8[8], u8[9], u8[10], u8[11]);
  if (tag !== "RIFF" || wave !== "WAVE") return null;
  let offset = 12;
  let sampleRate = 0;
  let channels = 0;
  let bits = 0;
  let dataSize = 0;
  while (offset + 8 <= u8.length) {
    const id = String.fromCharCode(u8[offset], u8[offset + 1], u8[offset + 2], u8[offset + 3]);
    const size = u8[offset + 4] | (u8[offset + 5] << 8) | (u8[offset + 6] << 16) | (u8[offset + 7] << 24);
    if (id === "fmt " && offset + 24 <= u8.length) {
      channels = u8[offset + 10] | (u8[offset + 11] << 8);
      sampleRate = u8[offset + 12] | (u8[offset + 13] << 8) | (u8[offset + 14] << 16) | (u8[offset + 15] << 24);
      bits = u8[offset + 22] | (u8[offset + 23] << 8);
    } else if (id === "data") {
      dataSize = size >>> 0;
      break;
    }
    offset += 8 + size + (size % 2);
  }
  const bytesPerSec = sampleRate * channels * (bits / 8);
  if (!bytesPerSec || !dataSize) return null;
  return dataSize / bytesPerSec;
}

function assumedBytesPerSec(att = {}) {
  const name = String(att.filename || att.name || "").toLowerCase();
  const type = String(att.content_type || "").toLowerCase();
  if (name.endsWith(".wav") || type.includes("wav")) return 32000;
  if (name.endsWith(".ogg") || name.endsWith(".oga") || name.endsWith(".opus") || type.includes("ogg") || type.includes("opus")) return 6000;
  return 16000;
}

export function resolveDurationSecs(att = {}, bytes = null) {
  const declared = Number(att.duration_secs);
  if (Number.isFinite(declared) && declared > 0) return { secs: declared, source: "duration_secs" };
  if (bytes) {
    const wav = parseWavDurationSecs(bytes);
    if (wav != null) return { secs: wav, source: "wav_header" };
  }
  const size = Number(att.size) || (bytes ? bytes.byteLength || bytes.length : 0);
  if (size > 0) return { secs: size / assumedBytesPerSec(att), source: "size_estimate" };
  return { secs: null, source: "unknown" };
}

export function checkAudioLimits(att = {}, bytes = null) {
  const size = Number(att.size) || (bytes ? bytes.byteLength || bytes.length : 0);
  if (size > AUDIO_MAX_BYTES) return { ok: false, code: "too_big", size };
  const dur = resolveDurationSecs(att, bytes);
  if (dur.secs != null && dur.secs > AUDIO_MAX_DURATION_SECS) {
    return { ok: false, code: "too_long", size, durationSecs: dur.secs, durationSource: dur.source };
  }
  if (dur.secs == null && size <= 0) return { ok: false, code: "unreadable", size };
  return { ok: true, size, durationSecs: dur.secs, durationSource: dur.source };
}

export function replyLangFromTranscript(text, fallback = "es") {
  const detected = detectChatLang(text, fallback);
  if (detected === "en") return "en";
  return "es";
}

export function truncateTranscript(text, max = AUDIO_TRANSCRIPT_MAX_CHARS) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return clean.slice(0, Math.max(0, max - 1)).trimEnd() + "…";
}

export function formatTranscriptLine(text) {
  return "Transcripción: " + truncateTranscript(text);
}

export function audioErrorText(code, lang = "es") {
  const en = lang === "en";
  if (code === "disabled") {
    return en
      ? "Audio transcription is off right now. Write me in text and I'll reply right away."
      : "La transcripción de audio está desactivada ahora. Escríbeme en texto y te respondo al momento.";
  }
  if (code === "too_big") {
    return en
      ? "That audio is too large (max 20 MB). Send a shorter clip or write the question."
      : "Ese audio pesa demasiado (máx. 20 MB). Manda un clip más corto o escribe la pregunta.";
  }
  if (code === "too_long") {
    return en
      ? "That audio is too long (max 3 min). Send a shorter clip or write the question."
      : "Ese audio dura demasiado (máx. 3 min). Manda un clip más corto o escribe la pregunta.";
  }
  if (code === "empty") {
    return en
      ? "I couldn't hear any speech in that audio. Try again or write the question."
      : "No he podido oír voz en ese audio. Prueba otra vez o escribe la pregunta.";
  }
  return en
    ? "I couldn't transcribe that audio. Write me in text and I'll reply right away."
    : "No he podido transcribir ese audio. Escríbeme en texto y te respondo al momento.";
}

export function wantsVoiceReply(text = "") {
  return VOICE_REPLY_RE.test(String(text || ""));
}

export function isHelpTranscript(text = "") {
  return HELP_RE.test(String(text || ""));
}

export function isLapsTranscript(text = "") {
  return LAPS_RE.test(String(text || ""));
}

export function wantsOldBop(text = "") {
  return OLD_BOP_RE.test(String(text || ""));
}

function bytesToBase64(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  const chunk = 0x2000;
  for (let i = 0; i < u8.length; i += chunk) {
    binary += String.fromCharCode.apply(null, u8.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function extractTranscriptText(result) {
  if (!result) return "";
  if (typeof result === "string") return result.trim();
  const nested = result.transcription_info && result.transcription_info.text;
  return String(result.text || nested || result.transcript || "").trim();
}

function extractDetectedLang(result) {
  const raw = String(
    (result && (result.language || (result.transcription_info && result.transcription_info.language))) || "",
  ).toLowerCase();
  if (raw.startsWith("en")) return "en";
  if (raw.startsWith("ca")) return "ca";
  if (raw.startsWith("es")) return "es";
  return "";
}

async function readAiAudio(result) {
  if (!result) return null;
  if (result instanceof ArrayBuffer) return new Uint8Array(result);
  if (ArrayBuffer.isView(result)) return new Uint8Array(result.buffer, result.byteOffset, result.byteLength);
  if (typeof ReadableStream !== "undefined" && result instanceof ReadableStream) {
    const buf = await new Response(result).arrayBuffer();
    return new Uint8Array(buf);
  }
  if (typeof result.arrayBuffer === "function") {
    return new Uint8Array(await result.arrayBuffer());
  }
  const b64 = result.audio || result.audio_base64 || (typeof result === "object" && result.result);
  if (typeof b64 === "string" && b64.length >= 4) {
    const bin = atob(b64.replace(/^data:audio\/[^;]+;base64,/, ""));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return null;
}

export function isAllowedAudioUrl(url) {
  try {
    const u = new URL(String(url || ""));
    return u.protocol === "https:" && DISCORD_CDN_HOST_RE.test(u.hostname);
  } catch {
    return false;
  }
}

export async function fetchAudioBytes(att, { fetchImpl = globalThis.fetch, maxBytes = AUDIO_MAX_BYTES } = {}) {
  const url = String(att && (att.url || att.proxy_url) || "");
  if (!isAllowedAudioUrl(url)) {
    const err = new Error("bad_url");
    err.code = "download_failed";
    throw err;
  }
  const declared = Number(att.size);
  if (Number.isFinite(declared) && declared > maxBytes) {
    const err = new Error("too_big");
    err.code = "too_big";
    throw err;
  }
  const res = await fetchImpl(url, { method: "GET" });
  if (!res || !res.ok) {
    const err = new Error("download_failed");
    err.code = "download_failed";
    throw err;
  }
  const len = Number(res.headers && res.headers.get && res.headers.get("content-length"));
  if (Number.isFinite(len) && len > maxBytes) {
    const err = new Error("too_big");
    err.code = "too_big";
    throw err;
  }
  const buf = await res.arrayBuffer();
  if (buf.byteLength > maxBytes) {
    const err = new Error("too_big");
    err.code = "too_big";
    throw err;
  }
  return new Uint8Array(buf);
}

async function transcribeWithWorkersAi(ai, bytes, { language = "" } = {}) {
  const audioB64 = bytesToBase64(bytes);
  const turboInput = { audio: audioB64, task: "transcribe", vad_filter: true };
  if (language === "es" || language === "en" || language === "ca") turboInput.language = language;
  try {
    const turbo = await ai.run(WHISPER_TURBO_MODEL, turboInput);
    const text = extractTranscriptText(turbo);
    if (text) return { text, language: extractDetectedLang(turbo), model: WHISPER_TURBO_MODEL };
  } catch {
    // Fall through to the classic Whisper model.
  }
  const classic = await ai.run(WHISPER_MODEL, { audio: Array.from(bytes) });
  const text = extractTranscriptText(classic);
  return { text, language: extractDetectedLang(classic), model: WHISPER_MODEL };
}

async function transcribeWithHttpWhisper(bytes, env, { fetchImpl = globalThis.fetch, filename = "audio.ogg", contentType = "audio/ogg", language = "" } = {}) {
  const key = String(env.WHISPER_API_KEY || "").trim();
  if (!key) return null;
  const endpoint = String(env.WHISPER_API_URL || DEFAULT_WHISPER_HTTP_URL).trim();
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: contentType || "application/octet-stream" }), filename || "audio.ogg");
  form.append("model", String(env.WHISPER_HTTP_MODEL || "whisper-large-v3"));
  form.append("response_format", "verbose_json");
  if (language === "es" || language === "en" || language === "ca") form.append("language", language);
  const res = await fetchImpl(endpoint, {
    method: "POST",
    headers: { Authorization: "Bearer " + key },
    body: form,
  });
  if (!res || !res.ok) {
    const err = new Error("http_whisper_failed");
    err.code = "transcription_failed";
    throw err;
  }
  const data = await res.json().catch(() => null);
  return { text: extractTranscriptText(data), language: extractDetectedLang(data), model: "http-whisper" };
}

export async function transcribeAudio(bytes, env = {}, opts = {}) {
  const languageHint = opts.language || "";
  if (env.AI && typeof env.AI.run === "function") {
    try {
      const out = await transcribeWithWorkersAi(env.AI, bytes, { language: languageHint });
      if (out && out.text) return out;
    } catch {
      // Optional HTTP fallback below.
    }
  }
  const http = await transcribeWithHttpWhisper(bytes, env, opts);
  if (http && http.text) return http;
  const err = new Error("transcription_failed");
  err.code = "transcription_failed";
  throw err;
}

export async function synthesizeSpeech(text, env = {}, { lang = "es" } = {}) {
  if (!env.AI || typeof env.AI.run !== "function") return null;
  const spoken = String(text || "").replace(/\s+/g, " ").trim().slice(0, AUDIO_TTS_MAX_CHARS);
  if (!spoken) return null;
  const replyLang = lang === "en" ? "en" : "es";
  try {
    const melo = await env.AI.run(TTS_MELO_MODEL, { prompt: spoken, lang: replyLang });
    const bytes = await readAiAudio(melo);
    if (bytes && bytes.byteLength) return { bytes, filename: "muntru-reply.wav", contentType: "audio/wav", model: TTS_MELO_MODEL };
  } catch {
    // MeloTTS may be unavailable; try Aura.
  }
  const auraModel = replyLang === "en" ? TTS_AURA_EN : TTS_AURA_ES;
  const aura = await env.AI.run(auraModel, { text: spoken, encoding: "mp3" });
  const bytes = await readAiAudio(aura);
  if (bytes && bytes.byteLength) return { bytes, filename: "muntru-reply.mp3", contentType: "audio/mpeg", model: auraModel };
  return null;
}

function lapsTextFromPayload(built, lang) {
  const payload = built && built.payload ? built.payload : built;
  const lines = [];
  if (payload && payload.content) lines.push(String(payload.content));
  const embeds = payload && Array.isArray(payload.embeds) ? payload.embeds : [];
  for (const emb of embeds.slice(0, 3)) {
    if (emb.title) lines.push(String(emb.title));
    if (emb.description) lines.push(String(emb.description));
    for (const field of (emb.fields || []).slice(0, 6)) {
      lines.push(String(field.name || "") + "\n" + String(field.value || ""));
    }
  }
  const text = lines.join("\n").trim();
  if (text) return text.slice(0, 1800);
  return lang === "en"
    ? "Lap times: `/bop-laps`. Historical BoP is included when you ask for old BoP."
    : "Tiempos: `/bop-laps`. El BoP histórico entra si pides el BoP antiguo.";
}

export async function routeTranscriptToBotFlow({
  transcript,
  caption = "",
  lang = "es",
  conversation = null,
  persona = null,
  env = {},
  channelId = "",
  authorName = "Piloto",
  weeklyData = null,
  cachedLaps = null,
} = {}) {
  const spoken = String(transcript || "").trim();
  const combined = [caption, spoken].filter(Boolean).join("\n").trim();
  const replyLang = lang === "en" ? "en" : "es";

  if (isHelpTranscript(combined)) {
    const help = buildAyudaPayload({ lang: replyLang, origin: env.PUBLIC_SITE_ORIGIN || "https://muntru.me" });
    return { content: help.content, source: "help", lang: replyLang };
  }

  if (isLapsTranscript(combined)) {
    const parsedLaps = Array.isArray(cachedLaps?.parsedLaps) ? cachedLaps.parsedLaps : [];
    if (wantsOldBop(combined)) {
      const hist = buildHistoricalBopByTrack(parsedLaps, { trackFilter: "" });
      if (hist.totalRecords > 0) {
        const bits = hist.seasons.slice(0, 4).map((s) => s.season + ": " + s.count);
        const content = replyLang === "en"
          ? "Historical BoP / laps (" + hist.totalRecords + " records): " + bits.join(" · ") + ". Current week: `/bop-laps`."
          : "BoP / vueltas históricas (" + hist.totalRecords + " registros): " + bits.join(" · ") + ". Semana actual: `/bop-laps`.";
        return { content, source: "laps_old_bop", lang: replyLang };
      }
    }
    const built = buildBopLapsPayload({
      weeklyData,
      parsedLaps,
      brandIcons: cachedLaps?.brandIcons || {},
      lang: replyLang,
      origin: env.PUBLIC_SITE_ORIGIN || "https://muntru.me",
    });
    return { content: lapsTextFromPayload(built, replyLang), source: "laps", lang: replyLang };
  }

  if (looksLikeHelpQuestion(combined)) {
    const help = buildHelpReply({ text: combined, locale: replyLang, weeklyData })
      || unresolvedHelpReply({ text: combined, locale: replyLang });
    return { content: help.payload.content, source: "driver_help", lang: replyLang, resolved: help.resolved };
  }

  if (conversation && typeof conversation.reply === "function") {
    const convOut = (await withReplyTimeout(() => conversation.reply({
      text: combined,
      channelId,
      authorName,
      persona,
      env,
    }))) || { content: mentionFallbackReply(replyLang, env.PUBLIC_SITE_ORIGIN) };
    const content = convOut && convOut.content ? convOut.content : mentionFallbackReply(replyLang, env.PUBLIC_SITE_ORIGIN);
    return { content, source: convOut.source || "conversation", lang: replyLang };
  }

  return { content: mentionFallbackReply(replyLang, env.PUBLIC_SITE_ORIGIN), source: "fallback", lang: replyLang };
}

function captionLangHint(message = {}) {
  const cap = String(message.content || "").trim();
  if (!cap) return "";
  return detectChatLang(cap, "");
}

/**
 * Full inbound audio path. Always drops the in-memory buffer. Never writes audio to storage.
 * Returns { handled, payload, tts } for the Gateway to send.
 */
export async function handleInboundAudio({
  message,
  env = {},
  isDm = false,
  isOwner = false,
  conversation = null,
  persona = null,
  weeklyData = null,
  cachedLaps = null,
  fetchImpl = globalThis.fetch,
  log = null,
} = {}) {
  const traceId = (typeof crypto !== "undefined" && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now());
  const caption = String(message && message.content || "");
  const hintLang = captionLangHint(message) || "es";
  const uiLang = hintLang === "en" ? "en" : "es";

  if (!messageHasAudio(message)) return { handled: false, traceId };

  if (!isAudioEnabled(env)) {
    logSafe(log, { msg: "audio_disabled", traceId });
    return {
      handled: true,
      traceId,
      payload: { content: audioErrorText("disabled", uiLang), flags: 4 },
    };
  }

  const att = pickAudioAttachment(message);
  if (!att) {
    logSafe(log, { msg: "audio_missing_attachment", traceId });
    return { handled: true, traceId, payload: { content: audioErrorText("transcription_failed", uiLang), flags: 4 } };
  }

  const pre = checkAudioLimits(att);
  if (!pre.ok) {
    logSafe(log, { msg: "audio_limit", traceId, code: pre.code, size: pre.size || 0, durationSecs: pre.durationSecs || null });
    return { handled: true, traceId, payload: { content: audioErrorText(pre.code, uiLang), flags: 4 } };
  }

  let bytes = null;
  try {
    bytes = await fetchAudioBytes(att, { fetchImpl });
    const post = checkAudioLimits(att, bytes);
    if (!post.ok) {
      logSafe(log, { msg: "audio_limit", traceId, code: post.code, size: post.size || 0, durationSecs: post.durationSecs || null });
      return { handled: true, traceId, payload: { content: audioErrorText(post.code, uiLang), flags: 4 } };
    }

    const languageHint = captionLangHint(message);
    const stt = await transcribeAudio(bytes, env, {
      fetchImpl,
      filename: String(att.filename || "voice.ogg"),
      contentType: String(att.content_type || "audio/ogg"),
      language: languageHint === "es" || languageHint === "en" || languageHint === "ca" ? languageHint : "",
    });
    const transcript = String(stt && stt.text || "").trim();
    if (!transcript) {
      logSafe(log, { msg: "audio_empty_transcript", traceId, bytes: bytes.byteLength });
      return { handled: true, traceId, payload: { content: audioErrorText("empty", uiLang), flags: 4 } };
    }

    const detected = stt.language || detectChatLang(transcript, languageHint || "es");
    const replyLang = replyLangFromTranscript(transcript, detected === "en" ? "en" : "es");
    logSafe(log, {
      msg: "audio_transcribed",
      traceId,
      bytes: bytes.byteLength,
      chars: transcript.length,
      lang: detected || replyLang,
      model: stt.model || "",
    });

    const flow = await routeTranscriptToBotFlow({
      transcript,
      caption,
      lang: replyLang,
      conversation,
      persona,
      env,
      channelId: message.channel_id,
      authorName: message.member?.nick || message.author?.global_name || message.author?.username || "Piloto",
      weeklyData,
      cachedLaps,
    });

    const body = sanitizeBotText(String(flow.content || mentionFallbackReply(replyLang, env.PUBLIC_SITE_ORIGIN)));
    const content = (formatTranscriptLine(transcript) + "\n" + body).slice(0, 1900);
    const payload = { content, flags: 4 };

    let tts = null;
    const askVoice = wantsVoiceReply(caption) || wantsVoiceReply(transcript);
    if (isAudioTtsEnabled(env) && (askVoice || (isDm && isOwner))) {
      try {
        tts = await synthesizeSpeech(body, env, { lang: replyLang });
        logSafe(log, { msg: "audio_tts", traceId, ok: Boolean(tts), model: tts && tts.model || "" });
      } catch (e) {
        logSafe(log, { msg: "audio_tts_err", traceId, error: String(e && e.message || e).slice(0, 80) });
        tts = null;
      }
    }

    return { handled: true, traceId, payload, tts, transcriptChars: transcript.length, lang: replyLang, source: flow.source };
  } catch (e) {
    const code = e && e.code ? e.code : "transcription_failed";
    logSafe(log, { msg: "audio_err", traceId, code, error: String(e && e.message || e).slice(0, 80) });
    const userCode = code === "too_big" || code === "too_long" ? code : "transcription_failed";
    return { handled: true, traceId, payload: { content: audioErrorText(userCode, uiLang), flags: 4 } };
  } finally {
    bytes = null;
  }
}
