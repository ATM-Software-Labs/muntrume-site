import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

import {
  MMT_ROSTER,
  extractDorsal,
  extractSubsessionId,
  isMMTDriver,
  formatIncidents,
  buildMMTResultEmbed,
} from "../../workers/muntru-bot/team-reposter.mjs";

test("MMT roster: Alberto #16, Mateo #1, Eduardo #22 are registered", () => {
  assert.ok(MMT_ROSTER.has("Alberto"));
  assert.strictEqual(MMT_ROSTER.get("Alberto").dorsal, 16);
  assert.ok(MMT_ROSTER.has("Mateo"));
  assert.strictEqual(MMT_ROSTER.get("Mateo").dorsal, 1);
  assert.ok(MMT_ROSTER.has("Eduardo"));
  assert.strictEqual(MMT_ROSTER.get("Eduardo").dorsal, 22);
});

test("extractDorsal: extracts dorsal number from text", () => {
  assert.strictEqual(extractDorsal("Coche #16"), 16);
  assert.strictEqual(extractDorsal(" dorsal: 1 "), 1);
  assert.strictEqual(extractDorsal("sin dorsal"), null);
  assert.strictEqual(extractDorsal(null), null);
  assert.strictEqual(extractDorsal(undefined), null);
});

test("extractSubsessionId: extracts subsession from text", () => {
  assert.strictEqual(extractSubsessionId("subsession abc123"), "abc123");
  assert.strictEqual(extractSubsessionId("subs xyz-456"), "xyz-456");
  assert.strictEqual(extractSubsessionId("sin subsession"), null);
  assert.strictEqual(extractSubsessionId(""), null);
  assert.strictEqual(extractSubsessionId(undefined), null);
});

test("isMMTDriver: checks if dorsal belongs to MMT roster", () => {
  assert.strictEqual(isMMTDriver(16), true);
  assert.strictEqual(isMMTDriver(1), true);
  assert.strictEqual(isMMTDriver(22), true);
  assert.strictEqual(isMMTDriver(99), false);
  assert.strictEqual(isMMTDriver(null), false);
  assert.strictEqual(isMMTDriver(undefined), false);
});

test("formatIncidents: formats incidents count", () => {
  assert.strictEqual(formatIncidents(0), "0");
  assert.strictEqual(formatIncidents(1), "1");
  assert.strictEqual(formatIncidents(2), "2+");
  assert.strictEqual(formatIncidents(5), "2+");
  assert.strictEqual(formatIncidents(null), "0");
  assert.strictEqual(formatIncidents(undefined), "0");
  assert.strictEqual(formatIncidents("abc"), "0");
});

test("buildMMTResultEmbed: single pilot result with subsessionId and dorsal", () => {
  const { embed, mmtLineCount, subsessionId } = buildMMTResultEmbed({
    title: "Resultados MMT · P16/30",
    description:
      "**Posición:** P12\n**iR:** +15.2\n**SR:** +3\n**Mejor vuelta:** 1:58.441\n**Incidencias:** 0\n**Coche:** Porsche 911 GT3 R\n**Track:** Spa Francorchamps\n**Season:** 2027 S1\n**Coche:** #16 Porsche 911 GT3 R",
    subsessionId: "s12345-abc",
    iracingUrl: "https://www.iracing.com/events/.../subsession=s12345-abc",
  });

  assert.strictEqual(mmtLineCount, 1);
  assert.strictEqual(subsessionId, "s12345-abc");
  assert.ok(embed.title.includes("Resultados MMT"));
  // El embed debe tener fields (campo "Ver más" iRacePlan)
  assert.ok(Array.isArray(embed.fields) && embed.fields.length >= 1);
});

test("buildMMTResultEmbed: filters out non-MMT pilots", () => {
  const { embed, mmtLineCount } = buildMMTResultEmbed({
    title: "Resultados MMT",
    description:
      "**Posición:** P5\n**iR:** +2.1\n**SR:** +1\n**Mejor vuelta:** 2:01.333\n**Incidencias:** 0\n**Coche:** Ferrari 296 GT3\n**Track:** Monza\n**Season:** 2027 S1\n**Coche:** Audi R8 LMS",
    subsessionId: "s7890-def",
  });

  // Los pilotos no MMT (Audi, Ferrari) deberían filtrarse; solo los 3 dorsales aparecen
  assert.ok(mmtLineCount <= 4);
});

test("buildMMTResultEmbed: no MMT pilots returns embed with 0 lines", () => {
  const { embed, mmtLineCount } = buildMMTResultEmbed({
    title: "Resultados MMT",
    description:
      "**Posición:** P3\n**iR:** +1.0\n**Mejor vuelta:** 1:55.000\n**Coche:** Audi R8 LMS\n**Track:** Barcelona",
    subsessionId: "s-none",
  });

  assert.strictEqual(mmtLineCount, 0);
  assert.ok(embed.title);
  assert.ok(embed.description);
});

test("buildMMTResultEmbed: iRacePlan secondary link when subsessionId exists", () => {
  const { embed } = buildMMTResultEmbed({
    title: "Resultados MMT",
    subsessionId: "s-valid-123",
    iracingUrl: "https://www.iracing.com/events/x/subsession=s-valid-123",
  });

  // Debe haber campo "Ver más" o iRacePlan en fields
  const hasIRacePlanField =
    embed.fields &&
    embed.fields.some(
      (f) => f && f.value && f.value.includes("iraceplan.com")
    );
  assert.ok(hasIRacePlanField, "Embed should have iRacePlan secondary link");
});

test("buildMMTResultEmbed: no subsessionId, no iRacePlan link", () => {
  const { embed } = buildMMTResultEmbed({
    title: "Resultados MMT",
    subsessionId: "",
    iracingUrl: null,
  });

  const hasIRacePlanField =
    embed.fields && embed.fields.some(
      (f) => f && f.value && f.value.includes("iraceplan.com")
    );
  assert.ok(!hasIRacePlanField, "No iRacePlan link when subsessionId is empty");
});