/**
 * Regenerates the cross-language fixture: tests/fixtures/simulated.sto + expected.json.
 * The Rust test (src-tauri/tests/cross_language.rs) must produce the same setupHash and canonical string.
 *   npm run fixture
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { canonicalString } from "../src/lib/sto/setupHash";
import { parseSto } from "../src/lib/sto/stoParser";
import { buildSimulatedSto } from "../tests/helpers/simulatedSto";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "tests", "fixtures");
mkdirSync(dir, { recursive: true });
const buf = buildSimulatedSto();
writeFileSync(join(dir, "simulated.sto"), buf);
const parsed = parseSto(buf);
writeFileSync(
  join(dir, "expected.json"),
  JSON.stringify({ setupHash: parsed.setupHash, canonical: canonicalString(parsed.params), paramCount: Object.keys(parsed.params).length }, null, 2) + "\n",
);
console.log("fixture written: " + Object.keys(parsed.params).length + " params, hash " + parsed.setupHash);
