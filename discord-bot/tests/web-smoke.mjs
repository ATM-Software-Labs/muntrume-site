#!/usr/bin/env node
/**
 * Browser smoke test of /asistente/ in offline mode (no assistant backend): serves the built _site locally, loads the page
 * in headless Chrome and checks that the chat boots, greets, and answers a quick action from public site JSON.
 *   npm run build && npm run test:assistant-web     (needs Chrome/Chromium; set CHROME_BIN to override)
 */
import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import { execFile } from "node:child_process";
import path from "node:path";

const ROOT = path.resolve(process.argv[2] || "_site");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".txt": "text/plain", ".woff2": "font/woff2", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  let f = path.join(ROOT, p);
  if (!f.startsWith(ROOT)) { res.writeHead(403).end(); return; }
  try { if ((await stat(f)).isDirectory()) f = path.join(f, "index.html"); } catch {}
  try { const b = await readFile(f); res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" }).end(b); }
  catch { res.writeHead(404).end("not found"); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const url = "http://127.0.0.1:" + server.address().port + "/asistente/#q=semana";
const candidates = process.env.CHROME_BIN ? [process.env.CHROME_BIN] : ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
let dom = null, lastErr = null;
for (const b of candidates) {
  try {
    dom = await new Promise((resolve, reject) => execFile(b, ["--headless=new", "--no-sandbox", "--disable-gpu", "--virtual-time-budget=15000", "--dump-dom", url], { timeout: 60000, maxBuffer: 32 * 1024 * 1024 }, (e, out) => (e && !out ? reject(e) : resolve(out))));
    break;
  } catch (e) { lastErr = e; }
}
server.close();
if (!dom) { console.error("[smoke] no Chrome available:", lastErr && lastErr.message); process.exit(2); }
const checks = [
  ["page boots (data-ready)", /id="asApp"[^>]*data-ready="1"|data-ready="1"[^>]*id="asApp"/.test(dom)],
  ["offline mode badge", /data-mode="local"/.test(dom)],
  ["greeting", /Soy tu ingeniero de carrera|I'm your race engineer/.test(dom)],
  ["quick action answered from public JSON (#q=semana)", /as-msg--bot[^>]*>[^]*?(Semana|Week) \d+/.test(dom)],
  ["no AI endpoint baked in", /data-endpoint=""/.test(dom) || !/data-endpoint="http/.test(dom)],
];
let ok = true;
for (const [name, pass] of checks) { console.log((pass ? "ok   " : "FAIL ") + name); ok = ok && pass; }
process.exit(ok ? 0 : 1);
