import { test } from "node:test";
import assert from "node:assert/strict";
import { formatLogSummary, formatMadridStamp, toMarkdownLog, formatTasksSummary, isTaskActivity, DISCORD_CONTENT_LIMIT } from "../../workers/muntru-bot/log-format.mjs";

const AT = Date.parse("2026-12-17T13:05:00Z"); // 14:05 Madrid (winter)
const ISO = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

test("Madrid stamp is readable and never raw ISO", () => {
  assert.equal(formatMadridStamp(AT), "17/12 · 14:05 CET");
  assert.equal(formatMadridStamp("2026-07-01T10:00:00Z"), "01/07 · 12:00 CEST");
});

test("summary shape: ### title, Madrid time, status line, '- **Key:** value' bullets", () => {
  const out = formatLogSummary({ title: "Salud del servidor", at: AT, status: "OK", items: [["Canales", "36 auditados"], ["Índice", "sin cambios"], ["Vacío", ""]] });
  const lines = out.split("\n");
  assert.equal(lines[0], "### Salud del servidor");
  assert.equal(lines[1], "17/12 · 14:05 CET");
  assert.equal(lines[2], "**Estado:** OK");
  assert.equal(lines[3], "- **Canales:** 36 auditados");
  assert.ok(lines.slice(3).every((l) => /^- \*\*[^*]+:\*\* .+/.test(l)));
  assert.ok(!out.includes("Vacío"));
  assert.ok(!ISO.test(out));
});

test("existing plain reports convert to the Markdown summary and lose raw ISO timestamps", () => {
  const out = toMarkdownLog([
    "Mantenimiento de #general, archivo por épocas y canales (2026-12-16T21:48:33.804Z)",
    "• Limpieza en <#1188239583478022167>: 0 mensajes propios del bot eliminados",
    "• Canales vacíos (3): a, b, c",
  ].join("\n"));
  assert.match(out, /^### Mantenimiento de #general, archivo por épocas y canales\n\d{2}\/\d{2} · \d{2}:\d{2} CE[S]?T\n/);
  assert.match(out, /- \*\*Limpieza en <#1188239583478022167>:\*\* 0 mensajes propios del bot eliminados/);
  assert.match(out, /- \*\*Canales vacíos \(3\):\*\* a, b, c/);
  assert.ok(!ISO.test(out));
  assert.ok(!out.includes("•"));
});

test("safe clipping under the 2000-char Discord limit, cutting on line boundaries", () => {
  const items = Array.from({ length: 400 }, (_, i) => ["Elemento " + i, "valor ".repeat(5)]);
  const out = formatLogSummary({ title: "Largo", at: AT, items });
  assert.ok(out.length < DISCORD_CONTENT_LIMIT);
  assert.ok(out.endsWith("…"));
});

test("credentials are scrubbed from log text", () => {
  const out = formatLogSummary({ title: "Prueba", at: AT, items: [["Cabecera", "Bearer abcdef123456"], ["Clave", "sk-" + "a".repeat(30)]] });
  assert.ok(!/Bearer abcdef|sk-aaaa/.test(out));
  assert.match(out, /\[oculto\]/);
});

test("scheduled tasks: no summary when everything was skipped; summary only for sends or failures", () => {
  assert.equal(formatTasksSummary({ radar: { skipped: true, reason: "no_new_items" }, setupsUpdates: { skipped: true }, racesMotivation: { ok: true, skipped: true, reason: "cooldown" } }), null);
  assert.equal(formatTasksSummary({}), null);
  assert.equal(isTaskActivity({ skipped: true }), false);
  assert.equal(isTaskActivity({ action: "sent" }), true);
  const out = formatTasksSummary({
    newsletter: { action: "failed", ok: false, reason: "missing_secret" },
    radar: { skipped: true },
    raceSession: { action: "sent", lang: "es", channelId: "1374758830977712148" },
  }, { at: AT });
  assert.match(out, /^### Tareas programadas\n17\/12 · 14:05 CET\n\*\*Estado:\*\* Con avisos \(1\)\n/);
  assert.match(out, /- \*\*Boletín:\*\* Error · falta configuración/);
  assert.match(out, /- \*\*Sesiones en RACES:\*\* publicado \(ES\) · <#1374758830977712148>/);
  assert.match(out, /- \*\*Sin cambios:\*\* 1 tarea omitida/);
  assert.ok(!ISO.test(out));
  assert.ok(out.length < DISCORD_CONTENT_LIMIT);
});
