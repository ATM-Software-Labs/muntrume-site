/**
 * Gateway Durable Object: one Discord Gateway WebSocket so Muntru Bot shows online ("Watching muntru.me").
 * Intents: GUILDS + GUILD_MESSAGES + MESSAGE_CONTENT (AutoSort needs to read new messages). Heartbeats are driven by the DO alarm; session_id/seq are persisted so a reconnect RESUMEs.
 * AutoSort (see autosort.mjs): forwards a COPY of misplaced messages; originals are never deleted or edited.
 */
import { DurableObject } from "cloudflare:workers";
import { createSorter } from "./autosort.mjs";

const GATEWAY = "https://gateway.discord.gg/?v=10&encoding=json";
// GUILDS + GUILD_MESSAGES + MESSAGE_CONTENT (privileged, enabled in the portal). Falls back to GUILDS only if Discord refuses (4014).
const INTENTS_FULL = 1 | (1 << 9) | (1 << 15);
const INTENTS_BASE = 1;
const PRESENCE = { since: null, afk: false, status: "online", activities: [{ name: "muntru.me", type: 3 }] };
const log = (o) => console.log(JSON.stringify(o));

/** Bump when this file changes: the Worker passes it in configure(); a mismatch makes an old long-lived instance restart itself with the new code. */
export const CODE_REV = "2";

export class GatewayBot extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sorter = null; this.intents = INTENTS_FULL;
    this.ws = null; this.seq = null; this.acked = true; this.interval = 41250; this.ready = false; this.connecting = null;
  }
  async status() {
    const s = (await this.ctx.storage.get(["session", "lastReady", "lastAck"])) || new Map();
    return { ok: true, connected: !!this.ws && this.ready, lastReady: s.get("lastReady") || null, lastAck: s.get("lastAck") || null, intents: this.intents, autoSort: await (await this.getSorter()).status(), codeRev: CODE_REV };
  }
  /** Called by the Worker with its current vars: deploys reach this long-lived object this way (a plain deploy does not restart it). */
  async configure(conf) {
    if (conf?.codeRev && conf.codeRev !== CODE_REV) { log({ msg: "gateway_code_outdated", have: CODE_REV, want: conf.codeRev }); this.ctx.abort("code update"); return { ok: false, restarting: true }; }
    const stored = await this.ctx.storage.get("conf");
    if (stored && stored.rev === String(conf?.rev || "")) { this.conf = stored; return { ok: true, changed: false }; }
    const next = { rev: String(conf?.rev || ""), vars: conf?.vars || {} };
    await this.ctx.storage.put("conf", next); await this.ctx.storage.delete("autosort"); // a new config revision resets the runtime /autosort override
    this.conf = next; this.sorter = null;
    return { ok: true, changed: true };
  }
  async getSorter() {
    if (!this.conf) this.conf = (await this.ctx.storage.get("conf")) || { rev: "", vars: {} };
    if (!this.sorter) {
      this.sorter = createSorter({
        env: { ...this.env, ...this.conf.vars },
        api: (method, route, body, reason) => this.api(method, route, body, reason),
        store: { get: (k) => this.ctx.storage.get(k), put: (k, v) => this.ctx.storage.put(k, v) },
        log,
      });
    }
    return this.sorter;
  }
  async api(method, route, body, reason) {
    for (let i = 0; i < 2; i++) {
      const headers = { Authorization: "Bot " + this.env.DISCORD_BOT_TOKEN, "Content-Type": "application/json" };
      if (reason) headers["X-Audit-Log-Reason"] = encodeURIComponent(reason);
      const res = await fetch("https://discord.com/api/v10" + route, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      let data = null; try { data = res.status === 204 ? null : await res.json(); } catch {}
      if (res.status === 429 && i === 0) { await new Promise((r) => setTimeout(r, Math.min(5000, ((data && data.retry_after) || 1) * 1000))); continue; }
      return { ok: res.ok, status: res.status, data };
    }
  }
  /** RPC for the interactions Worker: /autosort and the "Reenviar a…" menu. */
  async autosort(patch) { const s = await this.getSorter(); return patch ? s.setMode(patch) : s.status(); }
  async manualForward(args) { return (await this.getSorter()).manualForward(args); }
  async ensure() {
    if (this.ws && this.ready) return { ok: true, connected: true };
    await this.connect();
    return { ok: true, connected: !!this.ws };
  }
  async connect() {
    if (this.connecting) return this.connecting;
    this.connecting = (async () => {
      if (!this.env.DISCORD_BOT_TOKEN) { log({ msg: "gateway_no_token" }); return; }
      try { this.ws && this.ws.close(1000); } catch {}
      this.ws = null; this.ready = false;
      const resumeUrl = await this.ctx.storage.get("resumeUrl");
      const target = (resumeUrl ? resumeUrl.replace(/^wss:/, "https:") + "/?v=10&encoding=json" : GATEWAY);
      const res = await fetch(target, { headers: { Upgrade: "websocket" } });
      const ws = res.webSocket;
      if (!ws) { log({ msg: "gateway_upgrade_failed", status: res.status }); await this.ctx.storage.setAlarm(Date.now() + 30000); return; }
      ws.accept();
      this.ws = ws; this.acked = true;
      ws.addEventListener("message", (ev) => this.onMessage(ws, ev.data).catch((e) => log({ msg: "gateway_msg_error", error: String(e && e.message).slice(0, 120) })));
      ws.addEventListener("close", (ev) => this.onClose(ws, ev.code));
      ws.addEventListener("error", () => this.onClose(ws, 1006));
    })().finally(() => { this.connecting = null; });
    return this.connecting;
  }
  send(op, d) { try { this.ws && this.ws.send(JSON.stringify({ op, d })); } catch {} }
  async onMessage(ws, data) {
    if (ws !== this.ws) return;
    const m = JSON.parse(typeof data === "string" ? data : new TextDecoder().decode(data));
    if (m.s != null) this.seq = m.s;
    switch (m.op) {
      case 10: { // HELLO
        this.interval = m.d.heartbeat_interval;
        let session = await this.ctx.storage.get("session");
        const seq = await this.ctx.storage.get("seq");
        const usedIntents = await this.ctx.storage.get("intents");
        if (usedIntents !== this.intents) { // intents changed (new deploy): a RESUME would keep the old ones, so identify again
          session = null; await this.ctx.storage.delete(["session", "seq", "resumeUrl"]);
        }
        if (session && seq != null) this.send(6, { token: this.env.DISCORD_BOT_TOKEN, session_id: session, seq });
        else this.send(2, { token: this.env.DISCORD_BOT_TOKEN, intents: this.intents, presence: PRESENCE, properties: { os: "linux", browser: "muntru-bot", device: "muntru-bot" } });
        if (!session) await this.ctx.storage.put("intents", this.intents);
        await this.ctx.storage.setAlarm(Date.now() + Math.floor(this.interval * Math.random()));
        break;
      }
      case 11: this.acked = true; break;
      case 1: this.send(1, this.seq); break;
      case 7: try { ws.close(4000); } catch {} break; // RECONNECT -> resume
      case 9: { // INVALID SESSION
        if (!m.d) await this.ctx.storage.delete(["session", "seq", "resumeUrl"]);
        try { ws.close(4000); } catch {}
        break;
      }
      case 0: {
        if (m.t === "READY") {
          this.ready = true;
          await this.ctx.storage.put({ session: m.d.session_id, resumeUrl: m.d.resume_gateway_url, seq: this.seq, lastReady: new Date().toISOString() });
          log({ msg: "gateway_ready" });
        } else if (m.t === "RESUMED") {
          this.ready = true; log({ msg: "gateway_resumed" });
        } else if (m.t === "MESSAGE_CREATE") {
          const out = await (await this.getSorter()).handleMessage(m.d);
          if (out === "forwarded" || out === "failed" || out === "dry" || out === "rate_limited") log({ msg: "autosort", out });
        }
        break;
      }
    }
  }
  onClose(ws, code) {
    if (ws !== this.ws) return;
    this.ws = null; this.ready = false;
    log({ msg: "gateway_closed", code });
    if (code === 4014 && this.intents !== INTENTS_BASE) { // privileged intent refused: stay online without message events
      this.intents = INTENTS_BASE; log({ msg: "gateway_intents_downgraded" }); this.ctx.storage.setAlarm(Date.now() + 2000); return;
    }
    if ([4004, 4010, 4011, 4012, 4013, 4014].includes(code)) return; // fatal (auth/intents): wait for /gateway/status to retry
    if ([4007, 4009].includes(code)) this.ctx.storage.delete(["session", "seq", "resumeUrl"]);
    this.ctx.storage.setAlarm(Date.now() + 2000);
  }
  async alarm() {
    if (this.env.GATEWAY_ENABLED === "0") { try { this.ws && this.ws.close(1000); } catch {} return; }
    if (!this.ws) { await this.connect(); return; }
    if (!this.acked) { try { this.ws.close(4000); } catch {} this.ws = null; await this.connect(); return; } // zombie
    this.acked = false;
    this.send(1, this.seq);
    await this.ctx.storage.put({ seq: this.seq, lastAck: new Date().toISOString() });
    await this.ctx.storage.setAlarm(Date.now() + this.interval);
  }
}

