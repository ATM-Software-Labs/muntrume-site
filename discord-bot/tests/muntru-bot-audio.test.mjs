import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  AUDIO_MAX_BYTES,
  AUDIO_MAX_DURATION_SECS,
  DISCORD_VOICE_MESSAGE_FLAG,
  messageHasAudio,
  pickAudioAttachment,
  isVoiceMessage,
  shouldHandleAudioMessage,
  checkAudioLimits,
  parseWavDurationSecs,
  formatTranscriptLine,
  replyLangFromTranscript,
  audioErrorText,
  handleInboundAudio,
  transcribeAudio,
  routeTranscriptToBotFlow,
  isAudioEnabled,
  isAudioTtsEnabled,
  wantsVoiceReply,
} from "../../workers/muntru-bot/audio.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const workerDir = join(here, "..", "..", "workers", "muntru-bot");

function wavBytes({ seconds = 1, sampleRate = 8000, channels = 1, bits = 16 } = {}) {
  const dataSize = Math.round(seconds * sampleRate * channels * (bits / 8));
  const buf = new ArrayBuffer(44 + dataSize);
  const u8 = new Uint8Array(buf);
  const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) u8[off + i] = s.charCodeAt(i); };
  const write32 = (off, n) => { u8[off] = n & 255; u8[off + 1] = (n >> 8) & 255; u8[off + 2] = (n >> 16) & 255; u8[off + 3] = (n >> 24) & 255; };
  const write16 = (off, n) => { u8[off] = n & 255; u8[off + 1] = (n >> 8) & 255; };
  writeStr(0, "RIFF");
  write32(4, 36 + dataSize);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  write32(16, 16);
  write16(20, 1);
  write16(22, channels);
  write32(24, sampleRate);
  write32(28, sampleRate * channels * (bits / 8));
  write16(32, channels * (bits / 8));
  write16(34, bits);
  writeStr(36, "data");
  write32(40, dataSize);
  return u8;
}

const cdn = "https://cdn.discordapp.com/attachments/1/2/voice.ogg";

test("audio flags default off so a deploy stays silent", () => {
  assert.equal(isAudioEnabled({}), false);
  assert.equal(isAudioEnabled({ AUDIO_ENABLED: "0" }), false);
  assert.equal(isAudioEnabled({ AUDIO_ENABLED: "1" }), true);
  assert.equal(isAudioTtsEnabled({}), false);
  assert.equal(isAudioTtsEnabled({ AUDIO_TTS_ENABLED: "1" }), true);
});

test("detects Discord voice messages and audio attachments", () => {
  assert.equal(isVoiceMessage({ flags: DISCORD_VOICE_MESSAGE_FLAG }), true);
  assert.equal(isVoiceMessage({ flags: 0 }), false);
  assert.equal(messageHasAudio({ attachments: [{ filename: "note.mp3" }] }), true);
  assert.equal(messageHasAudio({ attachments: [{ filename: "clip.WAV" }] }), true);
  assert.equal(messageHasAudio({ attachments: [{ filename: "a.m4a" }] }), true);
  assert.equal(messageHasAudio({ attachments: [{ filename: "voice.ogg" }] }), true);
  assert.equal(messageHasAudio({ attachments: [{ filename: "shot.png", content_type: "image/png" }] }), false);
  assert.equal(messageHasAudio({ flags: DISCORD_VOICE_MESSAGE_FLAG, attachments: [{ filename: "voice-message.ogg", content_type: "audio/ogg" }] }), true);
  assert.equal(pickAudioAttachment({ attachments: [{ filename: "x.txt" }, { filename: "a.ogg", content_type: "audio/ogg" }] }).filename, "a.ogg");
  assert.equal(messageHasAudio({ attachments: [{ filename: "clip.bin", content_type: "audio/mpeg" }] }), true);
});

test("audio replies reuse the DM / mention gate and skip #general", () => {
  assert.equal(shouldHandleAudioMessage({ isDm: true, isMention: false, inGeneral: false }), true);
  assert.equal(shouldHandleAudioMessage({ isDm: false, isMention: true, inGeneral: false }), true);
  assert.equal(shouldHandleAudioMessage({ isDm: false, isMention: false, inGeneral: false }), false);
  assert.equal(shouldHandleAudioMessage({ isDm: true, isMention: false, inGeneral: true }), false);
});

test("enforces 20 MB and 3 min using duration_secs, WAV header, or a size estimate", () => {
  assert.equal(AUDIO_MAX_BYTES, 20 * 1024 * 1024);
  assert.equal(AUDIO_MAX_DURATION_SECS, 180);
  assert.equal(checkAudioLimits({ size: AUDIO_MAX_BYTES + 1, duration_secs: 10 }).code, "too_big");
  assert.equal(checkAudioLimits({ size: 1000, duration_secs: 181 }).code, "too_long");
  assert.equal(checkAudioLimits({ size: 1000, duration_secs: 12 }).ok, true);

  const shortWav = wavBytes({ seconds: 2 });
  assert.ok(Math.abs(parseWavDurationSecs(shortWav) - 2) < 0.05);
  assert.equal(checkAudioLimits({ filename: "a.wav", size: shortWav.byteLength }, shortWav).ok, true);

  const longWav = wavBytes({ seconds: 181, sampleRate: 8000 });
  assert.equal(checkAudioLimits({ filename: "long.wav", size: longWav.byteLength }, longWav).code, "too_long");

  const hugeOgg = { filename: "long.ogg", size: 6000 * 200 };
  assert.equal(checkAudioLimits(hugeOgg).code, "too_long");
});

test("user-facing errors stay Spanish or English and never include audio bytes", () => {
  assert.match(audioErrorText("too_long", "es"), /3 min/);
  assert.match(audioErrorText("too_big", "en"), /20 MB/);
  assert.match(audioErrorText("transcription_failed", "es"), /transcribir/);
  assert.match(audioErrorText("disabled", "es"), /desactivada/);
  assert.equal(formatTranscriptLine("hola equipo"), "Transcripción: hola equipo");
  assert.equal(replyLangFromTranscript("bon dia, necessito setup"), "es");
  assert.equal(replyLangFromTranscript("hello, what setup should I run"), "en");
  assert.equal(wantsVoiceReply("respóndeme por voz"), true);
});

test("disabled flag answers without downloading", async () => {
  let fetched = 0;
  const out = await handleInboundAudio({
    message: { content: "", attachments: [{ filename: "a.ogg", url: cdn, size: 1200, duration_secs: 4 }] },
    env: { AUDIO_ENABLED: "0" },
    fetchImpl: async () => { fetched += 1; return { ok: true }; },
  });
  assert.equal(out.handled, true);
  assert.equal(fetched, 0);
  assert.match(out.payload.content, /desactivada/);
});

test("too-long and too-big clips fail before transcription", async () => {
  const long = await handleInboundAudio({
    message: { attachments: [{ filename: "a.ogg", url: cdn, size: 2000, duration_secs: 200 }] },
    env: { AUDIO_ENABLED: "1" },
    fetchImpl: async () => { throw new Error("should not download"); },
  });
  assert.match(long.payload.content, /3 min/);

  const big = await handleInboundAudio({
    message: { attachments: [{ filename: "a.mp3", url: cdn, size: AUDIO_MAX_BYTES + 8, duration_secs: 10 }] },
    env: { AUDIO_ENABLED: "1" },
  });
  assert.match(big.payload.content, /20 MB/);
});

test("mocked AI binding transcribes and hands the text to the bot flow", async () => {
  const wav = wavBytes({ seconds: 1 });
  const calls = [];
  const ai = {
    async run(model, input) {
      calls.push({ model, hasAudio: Boolean(input && input.audio) });
      return { text: "hola, seguimos en boxes", language: "es" };
    },
  };
  let seen = "";
  const conversation = {
    async reply({ text }) {
      seen = text;
      return { content: "Para Monza cuida la frenada de T1.", source: "ai" };
    },
  };
  const logs = [];
  const out = await handleInboundAudio({
    message: {
      id: "m1",
      channel_id: "dm1",
      content: "",
      author: { id: "1056428300588818432", username: "alberto" },
      attachments: [{ filename: "note.wav", content_type: "audio/wav", url: cdn, size: wav.byteLength, duration_secs: 1 }],
    },
    env: { AUDIO_ENABLED: "1", AI: ai, PUBLIC_SITE_ORIGIN: "https://muntru.me" },
    isDm: true,
    isOwner: true,
    conversation,
    fetchImpl: async () => ({
      ok: true,
      headers: { get: () => String(wav.byteLength) },
      arrayBuffer: async () => wav.buffer.slice(wav.byteOffset, wav.byteOffset + wav.byteLength),
    }),
    log: (row) => logs.push(row),
  });
  assert.equal(out.handled, true);
  assert.match(out.payload.content, /^Transcripción: hola, seguimos en boxes/);
  assert.match(out.payload.content, /frenada de T1/);
  assert.match(seen, /hola, seguimos en boxes/);
  assert.equal(calls[0].model, "@cf/openai/whisper-large-v3-turbo");
  assert.equal(logs.some((r) => JSON.stringify(r).includes("seguimos en boxes")), false);
  assert.equal(out.tts, null);
});

test("help and laps transcripts use the existing command flow", async () => {
  const help = await routeTranscriptToBotFlow({ transcript: "ayuda, lista de comandos", lang: "es" });
  assert.equal(help.source, "help");
  assert.match(help.content, /\/ayuda|Comandos de Muntru Bot/);

  const setupDoubt = await routeTranscriptToBotFlow({ transcript: "dónde cargo el setup del porsche", lang: "es" });
  assert.equal(setupDoubt.source, "driver_help");
  assert.ok(setupDoubt.content.length > 10);

  const laps = await routeTranscriptToBotFlow({
    transcript: "laps include_old_bop",
    lang: "es",
    weeklyData: { weeks: [{ weekNum: 1, startDate: "2026-12-15", tracks: ["Monza"], gtSprintTrack: "Monza", imsaTrack: "Monza" }] },
    cachedLaps: { parsedLaps: [{ track: "Monza", season: "2026S4", lapMs: 104000, category: "GT3", brand: "Porsche", rawLower: "monza" }] },
  });
  assert.equal(laps.source, "laps_old_bop");
  assert.match(laps.content, /históric|BoP/i);
});

test("HTTP Whisper fallback runs when the AI binding is missing and WHISPER_API_KEY is set", async () => {
  const wav = wavBytes({ seconds: 1 });
  const out = await transcribeAudio(wav, { WHISPER_API_KEY: "test-key-not-real" }, {
    fetchImpl: async (url, opts) => {
      assert.match(String(url), /audio\/transcriptions/);
      assert.match(String(opts.headers.Authorization), /^Bearer /);
      return { ok: true, json: async () => ({ text: "hello from groq", language: "en" }) };
    },
    filename: "a.wav",
    contentType: "audio/wav",
  });
  assert.equal(out.text, "hello from groq");
  assert.equal(out.model, "http-whisper");
});

test("transcription failure returns a clear error and does not leak the key", async () => {
  const wav = wavBytes({ seconds: 1 });
  const out = await handleInboundAudio({
    message: { attachments: [{ filename: "a.wav", url: cdn, size: wav.byteLength, duration_secs: 1 }] },
    env: { AUDIO_ENABLED: "1", AI: { run: async () => { throw new Error("nope"); } } },
    fetchImpl: async () => ({
      ok: true,
      headers: { get: () => String(wav.byteLength) },
      arrayBuffer: async () => wav.buffer.slice(wav.byteOffset, wav.byteOffset + wav.byteLength),
    }),
  });
  assert.match(out.payload.content, /No he podido transcribir/);
  assert.doesNotMatch(JSON.stringify(out), /WHISPER_API_KEY|Bearer /);
});

test("TTS stays off unless AUDIO_TTS_ENABLED and the owner asks or DMs", async () => {
  const wav = wavBytes({ seconds: 1 });
  const ai = {
    async run(model) {
      if (String(model).includes("whisper")) return { text: "hola", language: "es" };
      return { audio: btoa("RIFF") };
    },
  };
  const conversation = { async reply() { return { content: "Muro conectado." }; } };
  const fetchImpl = async () => ({
    ok: true,
    headers: { get: () => String(wav.byteLength) },
    arrayBuffer: async () => wav.buffer.slice(wav.byteOffset, wav.byteOffset + wav.byteLength),
  });
  const baseMsg = {
    content: "",
    attachments: [{ filename: "a.wav", url: cdn, size: wav.byteLength, duration_secs: 1 }],
  };
  const off = await handleInboundAudio({
    message: baseMsg,
    env: { AUDIO_ENABLED: "1", AUDIO_TTS_ENABLED: "0", AI: ai },
    isDm: true,
    isOwner: true,
    conversation,
    fetchImpl,
  });
  assert.equal(off.tts, null);

  const on = await handleInboundAudio({
    message: baseMsg,
    env: { AUDIO_ENABLED: "1", AUDIO_TTS_ENABLED: "1", AI: ai },
    isDm: true,
    isOwner: true,
    conversation,
    fetchImpl,
  });
  assert.ok(on.tts && on.tts.bytes && on.tts.bytes.byteLength > 0);
});

test("gateway hooks the audio module and wrangler stays within 64 bindings", () => {
  const gw = readFileSync(join(workerDir, "gateway.mjs"), "utf8");
  assert.match(gw, /handleInboundAudio/);
  assert.match(gw, /messageHasAudio/);
  assert.doesNotMatch(gw, /No puedo transcribir audio todavía/);
  const wrangler = readFileSync(join(workerDir, "muntru-bot.wrangler.jsonc"), "utf8");
  assert.doesNotMatch(wrangler, /"AUDIO_ENABLED"/);
  assert.match(wrangler, /"ai": \{ "binding": "AI" \}/);
  assert.match(wrangler, /"send_email": \[\{ "name": "SEND_EMAIL" \}\]/);
  const varsMatch = wrangler.match(/"vars"\s*:\s*\{([\s\S]*?)\n\s*\}/);
  const doMatch = wrangler.match(/"bindings"\s*:\s*\[([^\]]*)\]/);
  const doCount = doMatch ? (doMatch[1].match(/"name"\s*:/g) || []).length : 0;
  const varCount = varsMatch ? (varsMatch[1].match(/^\s{4}"[A-Z0-9_]+"\s*:/gm) || []).length : 0;
  const aiCount = /"ai"\s*:\s*\{/.test(wrangler) ? 1 : 0;
  const sendEmailMatch = wrangler.match(/"send_email"\s*:\s*\[([\s\S]*?)\]/);
  const sendEmailCount = sendEmailMatch ? (sendEmailMatch[1].match(/"name"\s*:/g) || []).length : 0;
  assert.equal(doCount + varCount + aiCount + sendEmailCount, 61);
  assert.ok(doCount + varCount + aiCount + sendEmailCount <= 64);
});
