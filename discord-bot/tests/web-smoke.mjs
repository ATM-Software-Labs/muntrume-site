#!/usr/bin/env node
/**
 * Browser smoke test of /asistente/ (offline mode, no assistant backend) over the Chrome DevTools protocol.
 *   npm run build && npm run test:assistant-web                      (serves ./_site locally)
 *   SMOKE_URL=https://muntru.me/asistente/ SMOKE_SHOTS=/tmp node discord-bot/tests/web-smoke.mjs   (live)
 * At 390x844 (mobile) and 1440x900 (desktop): the page never scrolls (one viewport), every welcome tile is fully visible,
 * each tool (fuel, setups, series, time) renders and the fuel calculator gives the known results (95.0 L; 186 L in 2 stints),
 * chat commands render cards, history is stored, only the message list scrolls, the panel is a drawer on mobile.
 * Screenshots in SMOKE_SHOTS (default: os tmp dir): asistente-mobile.png (welcome), asistente-desktop.png (fuel tool), plus -chat/-welcome/-tool variants.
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
const ev = async (expr) => { const r = await cdp("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + " " + (r.exceptionDetails.exception && r.exceptionDetails.exception.description)); return r.result.value; };
const until = async (expr, ms = 25000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await ev(expr)) return true; } catch {} await new Promise((r) => setTimeout(r, 250)); } return false; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (name) => { const s = await cdp("Page.captureScreenshot", { format: "png" }); await writeFile(path.join(SHOTS, name), Buffer.from(s.data, "base64")); };

await cdp("Page.enable");
await cdp("Page.addScriptToEvaluateOnNewDocument", { source: "try{localStorage.setItem('mmt_cookie_consent_v1',JSON.stringify({necessary:true,analytics:false,updatedAt:new Date().toISOString()}))}catch(e){}" });
let ok = true;
const check = (name, pass, extra = "") => { console.log((pass ? "ok   " : "FAIL ") + name + (extra ? "  " + extra : "")); if (!pass) ok = false; };
const noScroll = "(() => { const de = document.documentElement; return de.scrollHeight <= innerHeight + 1 && document.body.scrollHeight <= innerHeight + 1 && de.scrollWidth <= innerWidth + 1 ? 'ok' : de.scrollHeight + 'x' + de.scrollWidth; })()";
const fill = (form, values) => "(() => { const f = document.getElementById('" + form + "'); const v = " + JSON.stringify(values) + "; for (const k in v) { f.elements[k].value = v[k]; } f.requestSubmit(); return true; })()";
const send = async (q) => { const n = await ev("document.querySelectorAll('.as-msg--bot .as-card').length"); await ev("(() => { document.getElementById('asText').value = " + JSON.stringify(q) + "; document.getElementById('asForm').requestSubmit(); })()"); return until("document.querySelectorAll('.as-msg--bot .as-card').length > " + n + " && !document.querySelector('.as-typing')", 20000); };

for (const [label, w, h, mobile] of [["mobile", 390, 844, true], ["desktop", 1440, 900, false]]) {
  await cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile });
  await cdp("Page.navigate", { url: base + "?cb=" + Date.now() });
  const ready = await until("document.getElementById('asApp') && document.getElementById('asApp').dataset.ready === '1'");
  check(label + ": boots (offline mode, no AI endpoint baked in)", ready && (await ev("document.getElementById('asMode').dataset.mode === 'local' && !document.getElementById('asApp').dataset.endpoint")));
  if (!ready) continue;
  await sleep(500);
  check(label + ": page itself does not scroll (one viewport tall)", (await ev(noScroll)) === "ok");
  const tiles = await ev("(() => { const s = document.getElementById('asScroll').getBoundingClientRect(); const t = [...document.querySelectorAll('.as-tile')]; return { n: t.length, vis: t.filter((x) => { const r = x.getBoundingClientRect(); return r.top >= s.top - 0.5 && r.bottom <= s.bottom + 0.5 && r.left >= 0 && r.right <= innerWidth + 0.5 && r.height > 30; }).length }; })()");
  check(label + ": all " + tiles.n + " welcome tiles fully visible", tiles.n === 8 && tiles.vis === 8, tiles.vis + "/" + tiles.n);
  const h1 = await ev("(() => { const e = document.querySelector('.as-title'); return { t: e.textContent.trim(), tt: getComputedStyle(e).textTransform }; })()");
  check(label + ": sober sentence-case title", /^(Asistente Muntrume|Muntrume Assistant)$/.test(h1.t) && h1.tt === "none", h1.t + " / " + h1.tt);
  check(label + ": thin SVG icons", (await ev("document.querySelectorAll('svg.as-ico').length")) >= 40);
  await shot("asistente-" + label + "-welcome.png");
  if (mobile) await shot("asistente-mobile.png");

  // chat commands -> cards
  check(label + ": chat 'proxima carrera' renders a card", await send("proxima carrera"));
  check(label + ": chat fuel command computes 186.0 L in 2 stints", (await send("combustible 120m 2:00 3 100")) && (await ev("(() => { const c = [...document.querySelectorAll('.as-msg--bot .as-card')].pop(); return /186[.,]0 L/.test(c.textContent) && c.querySelectorAll('.as-tbl tr').length === 2; })()")));
  check(label + ": copy and share actions on answer cards", await ev("!!document.querySelector('.as-msg--bot [data-copy]') && !!document.querySelector('.as-msg--bot [data-share]')"));
  if (!mobile) await shot("asistente-desktop-chat.png");

  // tools
  await ev("document.querySelector('.as-tile[data-q=\"tool:fuel\"]').click()");
  await sleep(400);
  const panelShown = await ev("(() => { const p = document.getElementById('asPanel'); const r = p.getBoundingClientRect(); return getComputedStyle(p).visibility === 'visible' && r.top < innerHeight && r.bottom <= innerHeight + 1 && !document.getElementById('tool-fuel').hidden; })()");
  check(label + ": fuel tile opens the tools " + (mobile ? "drawer" : "panel"), panelShown);
  await ev(fill("asFuel", { minutes: "120", laps: "", lap: "2:00", perLap: "3", tank: "100", safety: "1" }));
  check(label + ": fuel tool 120m/2:00/3 L/100 L -> 186.0 L, 2 stints, 1 stop", await until("document.getElementById('asFuelOut').dataset.fuel === '186' && /2\\s*Paradas|Stints\\s*2/.test(document.getElementById('asFuelOut').innerText.replace(/\\n/g, ' ')) ", 3000));
  await ev(fill("asFuel", { minutes: "60", laps: "", lap: "1:40", perLap: "2.5", tank: "100", safety: "1" }));
  check(label + ": fuel tool 60m/1:40/2.5 L/100 L -> 95.0 L, 1 stint", await until("document.getElementById('asFuelOut').dataset.fuel === '95' && /95[.,]0 L/.test(document.querySelector('#asFuelOut .as-stat--main b').textContent)", 3000));
  await sleep(300);
  await shot("asistente-" + label + "-tool.png");
  if (!mobile) await shot("asistente-desktop.png");
  check(label + ": page still does not scroll with a tool open", (await ev(noScroll)) === "ok");

  await ev("document.querySelector('[data-tool=setup]').click()");
  await until("document.querySelectorAll('#asCars option').length > 0", 15000);
  await ev("(() => { const f = document.getElementById('asSetup'); f.elements.car.value = document.querySelector('#asCars option').value; f.elements.track.value = ''; f.requestSubmit(); })()");
  check(label + ": setup finder lists links", await until("document.querySelectorAll('#asSetupOut .as-item a').length > 0", 15000));
  await ev("document.querySelector('[data-tool=series]').click()");
  check(label + ": series explorer lists series with tracks", await until("document.querySelectorAll('#asSeriesOut .as-item').length > 0 && document.querySelectorAll('#asWeekSel option').length === 12", 15000));
  await ev("(() => { const f = document.getElementById('asSeries'); f.elements.cls.value = 'GT3'; f.dispatchEvent(new Event('input')); })()");
  await sleep(300);
  await ev("document.querySelector('#asSeriesOut [data-addweek]').click()");
  check(label + ": series week added to the agenda", await until("!document.getElementById('asCount').hidden", 3000));
  await ev("document.querySelector('[data-tool=time]').click()");
  await ev(fill("asTime", { when: "2027-01-08T20:00", zone: "Europe/Madrid" }));
  check(label + ": time converter shows UTC/Madrid and a <t:> snippet", await until("(() => { const o = document.getElementById('asTimeOut'); return o.querySelectorAll('tr').length >= 3 && o.textContent.includes('<t:1799434800:F>') && o.textContent.includes('UTC'); })()", 3000));
  await ev("document.getElementById('tab-history').click()");
  check(label + ": history tab lists the queries", (await ev("document.querySelectorAll('#asHistory li').length")) >= 2);
  if (mobile) {
    await ev("document.getElementById('asPanelClose').click()");
    await sleep(400);
    check("mobile: drawer closes", await ev("getComputedStyle(document.getElementById('asPanel')).visibility === 'hidden'"));
  } else check("desktop: side panel stays visible next to the chat", await ev("document.getElementById('asPanel').getBoundingClientRect().left > document.getElementById('asScroll').getBoundingClientRect().right - 1"));

  for (const q of ["semana", "serie gt3", "hora 2027-01-08 20:00", "consejo"]) await send(q);
  const m2 = await ev("(() => { const s = document.getElementById('asScroll'); return { list: s.scrollHeight, view: s.clientHeight, rows: document.querySelectorAll('.as-msg').length }; })()");
  check(label + ": with " + m2.rows + " messages only the list scrolls", (await ev(noScroll)) === "ok" && m2.list > m2.view);
  if (mobile) await shot("asistente-mobile-chat.png");
}
console.log("     screenshots in " + SHOTS);
await cleanup();
process.exit(ok ? 0 : 1);
