#!/usr/bin/env node
/**
 * Browser smoke test of /asistente/ (offline mode, no assistant backend) over the Chrome DevTools protocol.
 *   npm run build && npm run test:assistant-web                      (serves ./_site locally)
 *   SMOKE_URL=https://muntru.me/asistente/ SMOKE_SHOTS=/tmp node discord-bot/tests/web-smoke.mjs   (live)
 * Checks at 390x844 (mobile) and 1440x900 (desktop): boots, greets, answers a quick action from public JSON, renders cards and
 * icons, the page itself never scrolls (one viewport tall), the composer stays pinned, the side panel is a drawer on mobile.
 * Needs Chrome/Chromium (CHROME_BIN to override). Screenshots go to SMOKE_SHOTS (default: os tmp dir).
 */
import http from "node:http";
import { readFile, stat, writeFile, mkdtemp, rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";

const ROOT = path.resolve(process.argv[2] || "_site");
const SHOTS = process.env.SMOKE_SHOTS || tmpdir();
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".txt": "text/plain", ".woff2": "font/woff2", ".png": "image/png", ".webp": "image/webp" };
let server = null, base = process.env.SMOKE_URL || "";
if (!base) {
  server = http.createServer(async (req, res) => {
    const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    let f = path.join(ROOT, p);
    if (!f.startsWith(ROOT)) { res.writeHead(403).end(); return; }
    try { if ((await stat(f)).isDirectory()) f = path.join(f, "index.html"); } catch {}
    try { const b = await readFile(f); res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" }).end(b); } catch { res.writeHead(404).end("not found"); }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = "http://127.0.0.1:" + server.address().port + "/asistente/";
}
const bins = process.env.CHROME_BIN ? [process.env.CHROME_BIN] : ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
const profileDir = await mkdtemp(path.join(tmpdir(), "mmt-smoke-"));
const port = 9300 + Math.floor(Math.random() * 500);
let chrome = null;
for (const b of bins) { try { chrome = spawn(b, ["--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--remote-debugging-port=" + port, "--user-data-dir=" + profileDir, "about:blank"], { stdio: "ignore" }); await new Promise((r, j) => { chrome.once("error", j); setTimeout(r, 500); }); break; } catch { chrome = null; } }
const cleanup = async () => { try { chrome && chrome.kill(); } catch {} try { server && server.close(); } catch {} await rm(profileDir, { recursive: true, force: true }).catch(() => {}); };
if (!chrome) { console.error("[smoke] no Chrome available"); await cleanup(); process.exit(2); }

let wsUrl = null;
for (let i = 0; i < 50 && !wsUrl; i++) { try { const t = await (await fetch("http://127.0.0.1:" + port + "/json/new?about:blank", { method: "PUT" })).json(); wsUrl = t.webSocketDebuggerUrl; } catch { await new Promise((r) => setTimeout(r, 200)); } }
if (!wsUrl) { console.error("[smoke] cannot reach Chrome DevTools"); await cleanup(); process.exit(2); }
const ws = new WebSocket(wsUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map();
ws.onmessage = (m) => { const j = JSON.parse(m.data); if (j.id && pending.has(j.id)) { pending.get(j.id)(j); pending.delete(j.id); } };
const cdp = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; pending.set(i, (j) => (j.error ? reject(new Error(method + ": " + j.error.message)) : resolve(j.result))); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => { const r = await cdp("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); return r.result.value; };
const until = async (expr, ms = 25000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(expr)) return true; await new Promise((r) => setTimeout(r, 250)); } return false; };

await cdp("Page.enable");
await cdp("Page.addScriptToEvaluateOnNewDocument", { source: "try{localStorage.setItem('mmt_cookie_consent_v1',JSON.stringify({necessary:true,analytics:false,updatedAt:new Date().toISOString()}))}catch(e){}" });
let ok = true;
const check = (name, pass, extra = "") => { console.log((pass ? "ok   " : "FAIL ") + name + (extra ? "  " + extra : "")); if (!pass) ok = false; };

for (const [label, w, h, mobile] of [["mobile", 390, 844, true], ["desktop", 1440, 900, false]]) {
  await cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile });
  await cdp("Page.navigate", { url: base + "?cb=" + Date.now() });
  if (await until("document.getElementById('asApp') && document.getElementById('asApp').dataset.ready === '1'", 15000)) {
    await new Promise((r) => setTimeout(r, 400));
    await cdp("Page.captureScreenshot", { format: "png" }).then((shot) => writeFile(path.join(SHOTS, "asistente-" + label + "-welcome.png"), Buffer.from(shot.data, "base64")));
  }
  await cdp("Page.navigate", { url: base + "?cb=" + Date.now() + "#q=proxima%20carrera" });
  const ready = await until("document.getElementById('asApp') && document.getElementById('asApp').dataset.answered === '1'");
  check(label + ": boots and answers the quick action offline", ready);
  if (!ready) continue;
  const m = await ev("(() => { const q = (s) => document.querySelector(s); const de = document.documentElement, b = document.body; const comp = q('#asForm').getBoundingClientRect(); const panel = q('#asPanel'); const pr = panel.getBoundingClientRect(); const cs = getComputedStyle(panel); return { vh: innerHeight, vw: innerWidth, dh: de.scrollHeight, bh: b.scrollHeight, dw: de.scrollWidth, compBottom: comp.bottom, compTop: comp.top, panelShown: cs.visibility !== 'hidden' && pr.right > 0 && pr.left < innerWidth, icons: document.querySelectorAll('svg.as-ico').length, card: !!q('.as-card'), items: document.querySelectorAll('.as-card .as-item').length, bots: document.querySelectorAll('.as-row-msg--bot').length, me: document.querySelectorAll('.as-row-msg--me').length, time: !!q('.as-time'), mode: q('#asMode').dataset.mode, scrollable: q('#asScroll').scrollHeight >= q('#asScroll').clientHeight, endpoint: q('#asApp').dataset.endpoint, tabs: document.querySelectorAll('[role=tab]').length }; })()");
  check(label + ": page itself does not scroll (one viewport tall)", m.dh <= m.vh + 1 && m.bh <= m.vh + 1 && m.dw <= m.vw + 1, "doc " + m.dh + "/" + m.vh + " width " + m.dw + "/" + m.vw);
  check(label + ": composer pinned at the bottom", m.compBottom <= m.vh + 0.5 && m.compBottom >= m.vh - 40, "bottom " + Math.round(m.compBottom) + "/" + m.vh);
  check(label + ": thin SVG icons everywhere", m.icons >= 20, m.icons + " icons");
  check(label + ": result card + user and assistant rows with timestamps", m.card && m.items >= 1 && m.me >= 1 && m.bots >= 1 && m.time);
  check(label + ": offline mode, no AI endpoint baked in", m.mode === "local" && !m.endpoint);
  check(label + ": side panel " + (mobile ? "is a closed drawer" : "is visible next to the chat"), mobile ? !m.panelShown : m.panelShown);
  await new Promise((r) => setTimeout(r, 600));
  await cdp("Page.captureScreenshot", { format: "png" }).then((shot) => writeFile(path.join(SHOTS, "asistente-" + label + ".png"), Buffer.from(shot.data, "base64")));
  // more messages: the page must still not scroll, only the list does
  for (const q of ["tip", "endurance", "next", "week"]) { await ev("document.querySelector('.as-chip[data-q=" + q + "]').click()"); await new Promise((r) => setTimeout(r, 700)); }
  const m2 = await ev("(() => { const s = document.getElementById('asScroll'); return { dh: document.documentElement.scrollHeight, vh: innerHeight, list: s.scrollHeight, view: s.clientHeight, rows: document.querySelectorAll('.as-row-msg').length }; })()");
  check(label + ": with " + m2.rows + " messages only the list scrolls", m2.dh <= m2.vh + 1 && m2.list > m2.view, "list " + m2.list + " > " + m2.view);
  if (mobile) {
    await ev("document.getElementById('asPanelOpen').click()");
    await new Promise((r) => setTimeout(r, 500));
    const open = await ev("(() => { const r = document.getElementById('asPanel').getBoundingClientRect(); return r.top < innerHeight && r.bottom <= innerHeight + 1 && getComputedStyle(document.getElementById('asPanel')).visibility === 'visible'; })()");
    check("mobile: drawer opens with profile/agenda/news tabs", open);
    await ev("document.getElementById('asPanelClose').click()");
  }
  console.log("     screenshots " + path.join(SHOTS, "asistente-" + label + "{,-welcome}.png"));
}
await cleanup();
process.exit(ok ? 0 : 1);
