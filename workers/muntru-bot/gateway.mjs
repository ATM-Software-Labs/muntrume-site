/**
 * Gateway Durable Object: one Discord Gateway WebSocket so Muntru Bot shows online ("Watching muntru.me").
 * Minimal intents (GUILDS). Heartbeats are driven by the DO alarm; session_id/seq are persisted so a reconnect RESUMEs.
 * AUTO_SORT is a disabled hook (default "0"): nothing is moved, archived or deleted until the server reorg is approved.
 */
import { DurableObject } from "cloudflare:workers";

const GATEWAY = "https://gateway.discord.gg/?v=10&encoding=json";
const INTENTS = 1; // GUILDS only
const PRESENCE = { since: null, afk: false, status: "online", activities: [{ name: "muntru.me", type: 3 }] };
const log = (o) => console.log(JSON.stringify(o));

export class Gateway extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ws = null; this.seq = null; this.acked = true; this.interval = 41250; this.ready = false; this.connecting = null;
  }
  async status() {
    const s = (await this.ctx.storage.get(["session", "lastReady", "lastAck"])) || new Map();
    return { ok: true, connected: !!this.ws && this.ready, lastReady: s.get("lastReady") || null, lastAck: s.get("lastAck") || null, intents: INTENTS, autoSort: this.env.AUTO_SORT === "1" };
  }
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
        const session = await this.ctx.storage.get("session");
        const seq = await this.ctx.storage.get("seq");
        if (session && seq != null) this.send(6, { token: this.env.DISCORD_BOT_TOKEN, session_id: session, seq });
        else this.send(2, { token: this.env.DISCORD_BOT_TOKEN, intents: INTENTS, presence: PRESENCE, properties: { os: "linux", browser: "muntru-bot", device: "muntru-bot" } });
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
        } else if (m.t === "MESSAGE_CREATE" && this.env.AUTO_SORT === "1") {
          await this.autoSort(m.d); // disabled by default
        }
        break;
      }
    }
  }
  /** Hook for sorting #general once the server reorg is approved. Intentionally does nothing yet. */
  async autoSort(_message) { return null; }
  onClose(ws, code) {
    if (ws !== this.ws) return;
    this.ws = null; this.ready = false;
    log({ msg: "gateway_closed", code });
    if ([4004, 4010, 4011, 4012, 4013, 4014].includes(code)) return; // fatal (auth/intents): wait for the cron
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
