/**
 * AutoSort engine: forwards a COPY of misplaced messages to the right channel. The original is never deleted or edited
 * (only a small reaction is added). Pure of Cloudflare APIs: api(method, route, body, reason) and store{get,put} are injected.
 * Modes: off · dry (only logs to bot-log) · live (forward + reaction + log). State lives in the Gateway Durable Object storage.
 */
import { classify, skipReason, parseConfig, TARGET_LABELS } from "./classify.mjs";
import { formatLogSummary } from "./log-format.mjs";

const HOUR = 3600000;
const REACTION = encodeURIComponent("↪️");
const excerpt = (s, n) => { const t = String(s || "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1) + "…" : t; };
const link = (g, c, m) => "https://discord.com/channels/" + g + "/" + c + (m ? "/" + m : "");

export function createSorter({ env, api, store, now = () => Date.now(), log = () => {} }) {
  const cfg = parseConfig(env);
  const selfId = String(env.DISCORD_APPLICATION_ID || "");
  let state = null;   // { enabled, dry }
  let sorted = null;  // { ids: [], hits: [[ts, channelId], ...] }  (live forwards only; persisted)
  const memHits = []; // dry-run + live hits (rate limit, memory only)
  let limitNotified = 0;
  const inflight = new Set();

  async function loadState() {
    if (state) return state;
    const saved = (await store.get("autosort")) || {};
    state = { enabled: saved.enabled ?? env.AUTO_SORT === "1", dry: saved.dry ?? env.DRY_RUN !== "0" };
    return state;
  }
  async function loadSorted() {
    if (!sorted) { const s = await store.get("sorted"); sorted = s && Array.isArray(s.ids) ? s : { ids: [], hits: [] }; }
    return sorted;
  }
  const mode = (s) => (!s.enabled ? "off" : s.dry ? "dry" : "live");

  async function setMode(patch) {
    const s = await loadState();
    if (typeof patch.enabled === "boolean") s.enabled = patch.enabled;
    if (typeof patch.dry === "boolean") s.dry = patch.dry;
    await store.put("autosort", { enabled: s.enabled, dry: s.dry });
    return status();
  }
  async function status() {
    const s = await loadState(); const so = await loadSorted(); const t = now();
    const last = so.hits.filter(([ts]) => t - ts < HOUR).length;
    return { mode: mode(s), enabled: s.enabled, dry: s.dry, sources: cfg.sources, threshold: cfg.threshold, maxPerHour: cfg.maxPerHour, forwardedLastHour: last, remembered: so.ids.length };
  }

  const author = (m) => m.member?.nick || m.author?.global_name || m.author?.username || "?";
  const avatar = (m) => (m.author?.avatar ? "https://cdn.discordapp.com/avatars/" + m.author.id + "/" + m.author.avatar + ".png?size=64" : undefined);

  /** Forward a copy to the target channel. Falls back to an embed with author, excerpt and jump link. Never touches the original. */
  async function forward(m, key) {
    const tid = cfg.targets[key];
    if (!tid) return { ok: false, error: "unknown_target" };
    const g = m.guild_id || cfg.guildId;
    const ref = { type: 1, message_id: m.id, channel_id: m.channel_id, guild_id: g };
    const isForum = cfg.forums.includes(key);
    const jump = link(g, m.channel_id, m.id);
    const embedBody = () => {
      const img = (m.attachments || []).find((a) => /^image\//i.test(a.content_type || ""));
      const files = (m.attachments || []).filter((a) => a !== img).map((a) => a.filename).slice(0, 5);
      return {
        embeds: [{
          author: { name: author(m), icon_url: avatar(m) }, description: (excerpt(m.content, 1500) || "(sin texto)") + "\n\n[↪ " + "Mensaje original](" + jump + ")",
          color: 0x10b981, url: jump, image: img ? { url: img.url } : undefined, timestamp: m.timestamp || undefined,
          footer: { text: "Reenviado de #" + (m.channel_name || "general") + (files.length ? " · adjuntos: " + files.join(", ") : "") },
        }],
        allowed_mentions: { parse: [] },
      };
    };
    const title = excerpt(author(m) + " · " + (m.content || "Reenviado"), 100) || "Reenviado";
    const tryOnce = async (body) => {
      if (isForum) {
        const r = await api("POST", "/channels/" + tid + "/threads", { name: title, auto_archive_duration: 10080, message: body }, "AutoSort");
        return { ...r, destId: r.data?.id };
      }
      const r = await api("POST", "/channels/" + tid + "/messages", body);
      return { ...r, destId: r.data?.id };
    };
    let r = await tryOnce({ message_reference: ref, allowed_mentions: { parse: [] } });
    let how = "forward";
    if (!r.ok) { r = await tryOnce(embedBody()); how = "embed"; }
    if (!r.ok) return { ok: false, error: "discord_" + r.status, status: r.status };
    return { ok: true, how, url: isForum ? link(g, r.destId) : link(g, tid, r.destId) };
  }

  async function react(m) { try { await api("PUT", "/channels/" + m.channel_id + "/messages/" + m.id + "/reactions/" + REACTION + "/@me"); } catch {} }

  async function botLog({ m, key, reason, confidence, tag, color, dest, by }) {
    const g = m.guild_id || cfg.guildId;
    const fields = [
      { name: "Origen", value: "[#" + (m.channel_name || "origen") + "](" + link(g, m.channel_id, m.id) + ") · " + author(m) + " (<@" + m.author?.id + ">)", inline: false },
      { name: "Destino", value: (TARGET_LABELS[key] || key) + (dest ? " · [ver](" + dest + ")" : " · <#" + cfg.targets[key] + ">"), inline: false },
      { name: "Motivo", value: excerpt(reason, 200) || "-", inline: true },
    ];
    if (confidence != null) fields.push({ name: "Confianza", value: Math.round(confidence * 100) + " %", inline: true });
    if (by) fields.push({ name: "Por", value: by, inline: true });
    const items = fields.filter((f) => f.name !== "Confianza" || confidence != null).map((f) => [f.name, f.value]);
    const failed = /no se pudo/i.test(String(tag));
    const content = formatLogSummary({ title: "AutoSort · " + String(tag).replace(/^\[DRY-RUN\]\s*/i, (s) => "Prueba · "), at: now(), status: failed ? "Error" : /dry-run/i.test(String(tag)) ? "Prueba (no reenviado)" : "OK", items, notes: m.content ? ["> " + excerpt(m.content, 200)] : [] });
    const body = { content, flags: 4, allowed_mentions: { parse: [] } };
    try { await api("POST", "/channels/" + cfg.targets.log + "/messages", body); } catch (e) { log({ msg: "botlog_failed" }); }
  }

  async function remember(id) {
    const so = await loadSorted(); const t = now();
    so.ids.push(id); if (so.ids.length > 200) so.ids = so.ids.slice(-200);
    so.hits = so.hits.filter(([ts]) => t - ts < HOUR); so.hits.push([t, "x"]);
    await store.put("sorted", so);
  }

  /** MESSAGE_CREATE entry point. Returns a short outcome string (for tests/logs). */
  async function handleMessage(m) {
    if (skipReason(m, cfg, selfId)) return "skipped";
    const s = await loadState();
    if (!s.enabled) return "off";
    const res = classify(m, cfg);
    if (!res) return "no_match";
    if (cfg.targets[res.target] === String(m.channel_id)) return "same_channel";
    if (inflight.has(m.id)) return "inflight";
    const so = await loadSorted();
    if (so.ids.includes(m.id)) return "duplicate";
    inflight.add(m.id);
    try {
      const t = now();
      while (memHits.length && t - memHits[0] > HOUR) memHits.shift();
      if (memHits.length >= cfg.maxPerHour) {
        if (t - limitNotified > HOUR) { limitNotified = t; await botLog({ m, key: res.target, reason: "Límite de " + cfg.maxPerHour + " reenvíos/hora alcanzado", tag: "⏸️ AutoSort en pausa", color: 0xf59e0b }); }
        return "rate_limited";
      }
      memHits.push(t);
      if (s.dry) {
        await botLog({ m, key: res.target, reason: res.reason, confidence: res.confidence, tag: "[DRY-RUN] Detectado, no se reenvía", color: 0xf59e0b });
        return "dry";
      }
      await remember(m.id); // persist first: a crash/replay can never forward twice
      const out = await forward(m, res.target);
      if (out.ok) {
        await react(m);
        await botLog({ m, key: res.target, reason: res.reason, confidence: res.confidence, tag: "Reenviado (" + out.how + ")", color: 0x10b981, dest: out.url });
        return "forwarded";
      }
      await botLog({ m, key: res.target, reason: res.reason + " · fallo " + out.error, confidence: res.confidence, tag: "No se pudo reenviar", color: 0xef4444 });
      return "failed";
    } finally { inflight.delete(m.id); }
  }

  /** Staff-triggered forward ("Reenviar a…"): works in every mode, ignores rate limits, original untouched. */
  async function manualForward({ channelId, messageId, target, by }) {
    if (!TARGET_LABELS[target]) return { ok: false, error: "unknown_target" };
    const r = await api("GET", "/channels/" + channelId + "/messages/" + messageId);
    if (!r.ok) return { ok: false, error: "message_not_found" };
    const m = { ...r.data, guild_id: cfg.guildId, channel_id: channelId };
    if (cfg.targets[target] === String(channelId)) return { ok: false, error: "same_channel" };
    const out = await forward(m, target);
    if (out.ok) { await react(m); await botLog({ m, key: target, reason: "manual", tag: "Reenviado a mano (" + out.how + ")", color: 0x3b82f6, dest: out.url, by }); }
    else await botLog({ m, key: target, reason: "manual · fallo " + out.error, tag: "No se pudo reenviar", color: 0xef4444, by });
    return out;
  }

  return { handleMessage, manualForward, setMode, status, cfg, classify: (m) => classify(m, cfg) };
}
