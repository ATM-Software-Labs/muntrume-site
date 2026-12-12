import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { canonicalString } from "../src/lib/sto/setupHash";
import { parseSto } from "../src/lib/sto/stoParser";
import { buildSimulatedSto } from "./helpers/simulatedSto";

const dir = join(__dirname, "fixtures");

describe("cross-language fixture (shared with src-tauri/tests/cross_language.rs)", () => {
  const expected = JSON.parse(readFileSync(join(dir, "expected.json"), "utf8")) as { setupHash: string; canonical: string; paramCount: number };
  const fixture = readFileSync(join(dir, "simulated.sto"));

  it("fixture on disk is byte-identical to the generator output", () => {
    expect(Buffer.compare(fixture, buildSimulatedSto())).toBe(0);
  });

  it("TypeScript parser reproduces the committed hash and canonical string", () => {
    const parsed = parseSto(fixture);
    expect(canonicalString(parsed.params)).toBe(expected.canonical);
    expect(parsed.setupHash).toBe(expected.setupHash);
    expect(Object.keys(parsed.params).length).toBe(expected.paramCount);
  });
});
