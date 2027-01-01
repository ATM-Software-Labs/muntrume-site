/**
 * Asserts /overlay/ has no horizontal page overflow at 390px
 * and that the live standings demo stays inside its stage.
 *
 * Usage:
 *   node scripts/overlay-mobile-overflow.mjs
 *   OVERLAY_BASE=http://127.0.0.1:4321 node scripts/overlay-mobile-overflow.mjs
 */
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createReadStream, existsSync } from "node:fs";
import http from "node:http";
import path from "node:path";

const WIDTH = 390;
const HEIGHT = 844;
const BASE = process.env.OVERLAY_BASE || "";

function serveStatic(dir, port) {
  const server = http.createServer((req, res) => {
    let reqPath = decodeURIComponent((req.url || "/").split("?")[0]);
    if (reqPath.endsWith("/")) reqPath += "index.html";
    const filePath = path.join(dir, reqPath.replace(/^\/+/, ""));
    if (!filePath.startsWith(dir) || !existsSync(filePath)) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const types = {
      ".html": "text/html; charset=utf-8",
      ".js": "text/javascript; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".json": "application/json; charset=utf-8",
      ".svg": "image/svg+xml",
      ".png": "image/png",
      ".webp": "image/webp",
      ".woff2": "font/woff2",
    };
    res.writeHead(200, { "Content-Type": types[ext] || "application/octet-stream" });
    createReadStream(filePath).pipe(res);
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}

async function waitFor(url, ms = 20000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status === 404) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("Timed out waiting for " + url);
}

let server = null;
let preview = null;
let base = BASE;

if (!base) {
  if (existsSync("_site/overlay/index.html")) {
    server = await serveStatic(path.resolve("_site"), 8101);
    base = "http://127.0.0.1:8101";
  } else if (existsSync("dist/overlay/index.html")) {
    server = await serveStatic(path.resolve("dist"), 8101);
    base = "http://127.0.0.1:8101";
  } else {
    preview = spawn("npx", ["astro", "dev", "--host", "127.0.0.1", "--port", "4329"], {
      stdio: "ignore",
      detached: false,
    });
    base = "http://127.0.0.1:4329";
    await waitFor(base + "/overlay/");
  }
}

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: WIDTH, height: HEIGHT },
  isMobile: true,
  hasTouch: true,
  locale: "es-ES",
});
const page = await context.newPage();
await page.goto(base + "/overlay/?lang=es", { waitUntil: "domcontentloaded", timeout: 45000 });
await page.waitForSelector(".mmt-v2-std", { timeout: 20000 });
await page.waitForTimeout(600);

const result = await page.evaluate(() => {
  const doc = document.documentElement;
  const stage = document.querySelector(".ov-stage");
  const std = document.querySelector(".mmt-v2-std");
  const fit = document.querySelector('[data-ov-view="standings"] .ov-hud-fit');
  const badge = document.querySelector(".ov-stage__badge");
  const sr = std?.getBoundingClientRect();
  const fr = fit?.getBoundingClientRect();
  const st = stage?.getBoundingClientRect();
  const classCols = [...document.querySelectorAll(".mmt-v2-block")].map((block) => {
    const row = block.querySelector(".mmt-v2-row");
    const ir = row?.querySelector(".c-ir, .c-licir");
    const gap = row?.querySelector(".c-gap");
    return {
      cls: block.getAttribute("data-class"),
      irLeft: ir ? ir.getBoundingClientRect().left : null,
      gapLeft: gap ? gap.getBoundingClientRect().left : null,
      hasPdSlot: Boolean(row?.querySelector(".c-poslot.has-pd, .c-pd")),
    };
  });
  const irLefts = classCols.map((c) => c.irLeft).filter((n) => typeof n === "number");
  const gapLefts = classCols.map((c) => c.gapLeft).filter((n) => typeof n === "number");
  const spread = (vals) => (vals.length ? Math.max(...vals) - Math.min(...vals) : 0);
  return {
    scrollWidth: doc.scrollWidth,
    innerWidth: window.innerWidth,
    pageOverflow: doc.scrollWidth > window.innerWidth + 1,
    standingsClipped: Boolean(sr && fr && (sr.right > fr.right + 2 || sr.left < fr.left - 2)),
    standingsOutsideStage: Boolean(sr && st && (sr.right > st.right + 2 || sr.left < st.left - 2)),
    badgeHeight: badge ? badge.getBoundingClientRect().height : 0,
    names: [...document.querySelectorAll(".ov-nav-btn__name")].map((el) => el.textContent.trim()),
    classCols,
    irSpread: spread(irLefts),
    gapSpread: spread(gapLefts),
  };
});

const failures = [];
if (result.pageOverflow) failures.push(`page overflow: scrollWidth ${result.scrollWidth} > ${result.innerWidth}`);
if (result.standingsClipped) failures.push("standings demo is clipped by its fit container");
if (result.standingsOutsideStage) failures.push("standings demo extends outside the stage");
if (result.badgeHeight > 20) failures.push(`stage badge wrapped awkwardly (height ${result.badgeHeight})`);
if (result.names.some((n) => /Inputs & Delta|Weather & Tires|Radar de Proximidad/.test(n))) {
  failures.push("ES overlay list still mixes English module names: " + result.names.join(", "));
}
if (result.irSpread > 2) failures.push(`iRating columns misaligned across classes (spread ${result.irSpread.toFixed(1)}px)`);
if (result.gapSpread > 2) failures.push(`GAP columns misaligned across classes (spread ${result.gapSpread.toFixed(1)}px)`);
if (result.classCols.some((c) => !c.hasPdSlot)) failures.push("position-change column is missing in one or more classes");

await page.locator("#ovDescTitle").scrollIntoViewIfNeeded();
await page.evaluate(() => {
  const title = document.getElementById("ovDescTitle");
  if (!title) return;
  const rect = title.getBoundingClientRect();
  const btn = document.getElementById("chatbotLaunchBtn")?.getBoundingClientRect();
  if (!btn) return;
  // Keep the title in the same vertical band as the floating button.
  const delta = rect.top - (btn.top - 8);
  if (Math.abs(delta) > 2) window.scrollBy(0, delta);
});
await page.waitForTimeout(200);
const overlap = await page.evaluate(() => {
  const title = document.getElementById("ovDescTitle");
  const btn = document.getElementById("chatbotLaunchBtn");
  if (!title || !btn) return { missing: true };
  const a = title.getBoundingClientRect();
  const b = btn.getBoundingClientRect();
  const hit = !(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom);
  return { missing: false, hit, title: title.textContent, titleBox: { t: a.top, b: a.bottom, l: a.left, r: a.right }, btnBox: { t: b.top, b: b.bottom, l: b.left, r: b.right } };
});
if (overlap.missing) failures.push("missing standings title or AI button");
if (overlap.hit) failures.push("Muntrume AI button overlaps the standings title");

await browser.close();
if (preview) preview.kill("SIGTERM");
if (server) server.close();

if (failures.length) {
  console.error("FAIL overlay mobile overflow");
  for (const f of failures) console.error(" - " + f);
  process.exit(1);
}
console.log("PASS overlay mobile overflow at 390px", result);
