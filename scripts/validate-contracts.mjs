#!/usr/bin/env node
/**
 * Valida paridad de contratos App <-> API <-> Web sobre snapshots locales
 * y endpoints publicos en produccion (omite llamadas de red con --skip-live).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  validateDriverRatingsSnapshot,
  validateBopSnapshot,
  validateSetupInventorySummary,
  validateSyncHealth,
  mapApiErrorToUiMessage,
} from "../desktop/src/api-contracts.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const skipLive = process.argv.includes("--skip-live");

const results = [];

function record(name, ok, detail) {
  results.push({ name, ok, detail });
}

function readLocalJson(relPath) {
  const full = path.join(repoRoot, relPath);
  const raw = fs.readFileSync(full, "utf8");
  return JSON.parse(raw);
}

// 1. Contratos locales en public/data/
const localChecks = [
  ["local:driver-ratings.json", "public/data/driver-ratings.json", validateDriverRatingsSnapshot],
  ["local:reddit-bop-2027s1.json", "public/data/reddit-bop-2027s1.json", validateBopSnapshot],
  ["local:setup-inventory-summary.json", "public/data/setup-inventory-summary.json", validateSetupInventorySummary],
];

for (const [label, relPath, validator] of localChecks) {
  try {
    const json = readLocalJson(relPath);
    const check = validator(json);
    record(label, check.ok, check.ok ? `${check.kind}` : check.errors.join(" | "));
  } catch (err) {
    record(label, false, `read/parse error: ${err.message}`);
  }
}

// 2. Contratos de endpoints en vivo (solo lectura, con timeout estricto de 8s)
async function fetchJsonWithTimeout(url, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { "Cache-Control": "no-cache", Accept: "application/json" },
      signal: controller.signal,
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { status: res.status, contentType: res.headers.get("content-type") || "", text, json };
  } finally {
    clearTimeout(timer);
  }
}

if (!skipLive) {
  const liveSpecs = [
    {
      label: "live:api.muntru.me/health",
      url: "https://api.muntru.me/health",
      expectStatus: [200],
      validator: validateSyncHealth,
    },
    {
      label: "live:api.muntru.me/v1/meta",
      url: "https://api.muntru.me/v1/meta",
      expectStatus: [200],
      validator: validateSyncHealth,
    },
    {
      label: "live:api.muntru.me/no-existe (JSON 4xx)",
      url: "https://api.muntru.me/no-existe",
      expectStatus: [404, 405],
      validator: (json, status) => {
        if (!json || typeof json !== "object") {
          return { ok: false, errors: ["Se esperaba JSON de error, no HTML"] };
        }
        const ui = mapApiErrorToUiMessage(status, json);
        return ui.message.length > 0
          ? { ok: true, kind: `ui_error:${ui.code}` }
          : { ok: false, errors: ["Mensaje UI vacio"] };
      },
    },
    {
      label: "live:bot.muntru.me/health",
      url: "https://bot.muntru.me/health",
      expectStatus: [200],
      validator: validateSyncHealth,
    },
    {
      label: "live:bot.muntru.me/api/bop/public",
      url: "https://bot.muntru.me/api/bop/public",
      expectStatus: [200],
      validator: validateBopSnapshot,
    },
  ];

  for (const spec of liveSpecs) {
    try {
      const resp = await fetchJsonWithTimeout(spec.url);
      if (!spec.expectStatus.includes(resp.status)) {
        record(spec.label, false, `HTTP ${resp.status} (esperado ${spec.expectStatus.join("/")})`);
        continue;
      }
      if (!resp.json) {
        record(spec.label, false, `Respuesta no JSON (content-type=${resp.contentType})`);
        continue;
      }
      const check = spec.validator(resp.json, resp.status);
      record(spec.label, check.ok, check.ok ? `HTTP ${resp.status} · ${check.kind}` : check.errors.join(" | "));
    } catch (err) {
      record(spec.label, false, `network error: ${err.message}`);
    }
  }
}

// Tabla resumen limpia (sin emojis)
console.log("STATE  CHECK                                    DETAIL");
console.log("-----  ---------------------------------------  ----------------------------------------");
let failed = 0;
for (const r of results) {
  const state = r.ok ? "PASS " : "FAIL ";
  if (!r.ok) failed += 1;
  console.log(`${state}  ${r.name.padEnd(39)}  ${r.detail}`);
}
console.log(`\nContract parity summary: ${results.length - failed}/${results.length} PASS`);
process.exit(failed === 0 ? 0 : 1);
