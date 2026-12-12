/**
 * Extra TS <-> Rust parity check over several car classes / formats.
 *   npm run parity   (needs cargo)
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { canonicalString } from "../src/lib/sto/setupHash";
import { parseSto } from "../src/lib/sto/stoParser";
import { buildSimulatedSto, garageBlock1, garageBlock2 } from "../tests/helpers/simulatedSto";

const variants: Record<string, Buffer> = {
  gt3_sto: buildSimulatedSto(),
  gt3_plain_html: Buffer.from(garageBlock1() + garageBlock2(), "utf8"),
  gtp: deflateSync(Buffer.from("Acura ARX-06 GTP setup: x.sto<br>LF cold pressure: 145 kPa<br>RF Camber: -2.9 deg<br>Front heave spring: 210 N/mm<br>Front ride height: 33.0 mm<br>Rear ride height: 48.5 mm<br>Rear wing angle: 12.0 deg<br>Brake bias: 52.5 %<br>Hybrid deploy mode: Qualifying &amp; Push<br>TC gain: 5<br>TC slip: 6<br>Diff preload: 75 ft-lb<br>", "utf8")),
  formula: deflateSync(Buffer.from("<table><tr><td>Front wing</td><td>18 deg</td></tr><tr><td>Rear wing</td><td>14 deg</td></tr><tr><td>Front ARB</td><td>3</td></tr><tr><td>Rear anti-roll bar</td><td>2</td></tr><tr><td>Front ride height</td><td>1.10 in</td></tr><tr><td>Rear ride height</td><td>2.00 in</td></tr></table>Fuel: 40 L<br>LF Toe: -2 min<br>", "utf8"), { level: 9 }),
  gt4_xml: deflateSync(Buffer.from("<Setup car=\"Porsche 718 GT4\"><Param name=\"LR Tire Pressure\" value=\"24 psi\"/><Param name=\"RR Spring rate\" value=\"6.1 kgf/mm\"/><![CDATA[Engine map: Race]]></Setup>", "utf8"), { level: 1 }),
};

const dir = mkdtempSync(join(tmpdir(), "mmt-parity-"));
let failures = 0;
try {
  execFileSync("cargo", ["build", "--quiet", "--example", "hash_file", "--manifest-path", "src-tauri/Cargo.toml"], { stdio: "inherit" });
  for (const [name, buf] of Object.entries(variants)) {
    const file = join(dir, name + ".bin");
    writeFileSync(file, buf);
    const ts = parseSto(buf);
    const out = execFileSync("src-tauri/target/debug/examples/hash_file", [file], { encoding: "utf8" });
    const nl = out.indexOf("\n");
    const rustHash = out.slice(0, nl);
    const rustCanonical = out.slice(nl + 1);
    const same = rustHash === ts.setupHash && rustCanonical === canonicalString(ts.params);
    if (!same) failures++;
    console.log((same ? "OK   " : "DIFF ") + name + " params=" + Object.keys(ts.params).length + " " + ts.setupHash.slice(0, 16));
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
if (failures > 0) {
  console.error(failures + " variant(s) differ");
  process.exit(1);
}
