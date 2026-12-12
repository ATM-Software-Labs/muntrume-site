import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { normalizeLabel, stripMarkup } from "../src/lib/sto/htmlText";
import { computeSetupHash, toCenti } from "../src/lib/sto/setupHash";
import { buildParsedSetup, parseSetupTexts, parseSto, parseValue, PSI_TO_KPA } from "../src/lib/sto/stoParser";
import { isZlibHeader, scanZlibBlocks } from "../src/lib/sto/zlibScanner";
import { buildSimulatedSto, corruptedBlock, garageBlock1, garageBlock2, lcgBytes } from "./helpers/simulatedSto";

describe("zlib scanner", () => {
  it("accepts the three iRacing headers and validates the checksum", () => {
    expect(isZlibHeader(0x78, 0x9c)).toBe(true);
    expect(isZlibHeader(0x78, 0xda)).toBe(true);
    expect(isZlibHeader(0x78, 0x01)).toBe(true);
    expect(isZlibHeader(0x78, 0x9d)).toBe(false);
    expect(isZlibHeader(0x79, 0x9c)).toBe(false);
  });

  it("finds two good blocks among garbage, skips binary and survives a corrupted block", () => {
    const buf = buildSimulatedSto();
    const scan = scanZlibBlocks(buf);
    const textual = scan.blocks.filter((b) => b.textual && b.status === "ok");
    expect(textual.length).toBe(2);
    expect(textual.map((b) => b.header)).toEqual(["78 DA", "78 01"]);
    const nonText = scan.blocks.filter((b) => !b.textual);
    expect(nonText.length).toBe(1);
    const badOffset = buf.length - 64 - corruptedBlock().length;
    const atBad = [...scan.blocks.filter((b) => b.offset === badOffset).map((b) => b.status), ...scan.failed.filter((f) => f.offset === badOffset).map(() => "failed")];
    expect(atBad.length).toBe(1);
    expect(["partial", "failed"]).toContain(atBad[0]);
  });

  it("never throws on random, empty or truncated input", () => {
    expect(() => parseSto(new Uint8Array(0))).not.toThrow();
    expect(() => parseSto(lcgBytes(50_000, 5))).not.toThrow();
    const good = deflateSync(Buffer.from(garageBlock1(), "utf8"));
    const truncated = good.subarray(0, Math.floor(good.length * 0.6));
    const res = parseSto(Buffer.concat([Buffer.from([1, 2, 3]), truncated]));
    expect(res.meta.blocks.some((b) => b.status === "partial")).toBe(true);
    expect(res.tyres.fl.coldPressureKpa).toBeCloseTo(162.03, 2);
    expect(() => parseSto(corruptedBlock())).not.toThrow();
  });
});

describe("markup + units", () => {
  it("strips tags and decodes entities, keeping lines", () => {
    const t = stripMarkup("<b>Camber:</b>&nbsp;-3.5&deg;<br>A &amp; B &#x41;&#66;");
    expect(t).toContain("Camber: -3.5\u00b0");
    expect(t).toContain("A & B AB");
    expect(normalizeLabel("Toe-In (LF):")).toBe("toe in lf");
  });

  it("converts psi/kPa, in/mm, gal/L, lb/in", () => {
    expect(parseValue("pressure", "23.5 psi")?.value).toBeCloseTo(23.5 * PSI_TO_KPA, 9);
    expect(parseValue("pressure", "1.65 bar")?.value).toBeCloseTo(165, 9);
    expect(parseValue("pressure", "27")?.value).toBeCloseTo(27 * PSI_TO_KPA, 9);
    expect(parseValue("length", "2.0 in")?.value).toBeCloseTo(50.8, 9);
    expect(parseValue("length", "5.5 cm")?.value).toBeCloseTo(55, 9);
    expect(parseValue("fuel", "10 gal")?.value).toBeCloseTo(37.85411784, 9);
    expect(parseValue("spring", "1000 lbs/in")?.value).toBeCloseTo(175.1268352, 6);
    expect(parseValue("toe", "-0.1 deg")).toEqual({ value: -0.1, field: "toeDeg" });
    expect(parseValue("count", "Off")?.value).toBe(0);
    expect(parseValue("mixed", "P2")?.value).toBe("p2");
  });

  it("encodes centi values half away from zero", () => {
    expect(toCenti(1.005)).toBe(String(Math.floor(1.005 * 100 + 0.5)));
    expect(toCenti(-0.125)).toBe("-13");
    expect(toCenti(-0.001)).toBe("0");
  });
});

describe("parseSto canonical setup (GT3 simulated buffer)", () => {
  const setup = parseSto(buildSimulatedSto());

  it("extracts tyres per corner with unit conversion", () => {
    expect(setup.tyres.fl.coldPressureKpa).toBeCloseTo(162.03, 2);
    expect(setup.tyres.fl.coldPressurePsi).toBe(23.5);
    expect(setup.tyres.fr.coldPressureKpa).toBe(162);
    expect(setup.tyres.fr.camberDeg).toBe(-3.6);
    expect(setup.tyres.fr.rideHeightMm).toBeCloseTo(54.1, 2);
    expect(setup.tyres.fr.springRateNmm).toBeCloseTo(190.01, 2);
    expect(setup.tyres.fl.casterDeg).toBe(9.5);
    expect(setup.tyres.rl.toeMm).toBe(1.2);
    expect(setup.tyres.fl.toeMm).toBe(-0.6);
  });

  it("computes ride heights and rake", () => {
    expect(setup.aero.frontRideHeightMm).toBeCloseTo(54.05, 2);
    expect(setup.aero.rearRideHeightMm).toBeCloseTo(66.7, 2);
    expect(setup.aero.rakeMm).toBeCloseTo(12.65, 2);
    expect(setup.aero.rearWingDeg).toBe(7.5);
  });

  it("extracts chassis, drivetrain and electronics", () => {
    expect(setup.chassis.frontArb).toBe("medium");
    expect(setup.chassis.rearArbBlades).toBe("p3");
    expect(setup.chassis.brakeBiasPct).toBe(54.2);
    expect(setup.drivetrain.fuelL).toBeCloseTo(99.93, 2);
    expect(setup.drivetrain.diffPreloadNm).toBe(100);
    expect(setup.drivetrain.clutchPlates).toBe(8);
    expect(setup.drivetrain.tc1).toBe(4);
    expect(setup.drivetrain.tc2).toBe(3);
    expect(setup.drivetrain.abs).toBe(6);
    expect(setup.drivetrain.engineMap).toBe(3);
  });

  it("keeps metadata out of the params and detects car/track/class", () => {
    expect(setup.meta.carClass).toBe("GT3");
    expect(setup.meta.carName).toBe("BMW M4 GT3");
    expect(setup.meta.trackName).toContain("Daytona");
    expect(setup.meta.unknownParams).toEqual(expect.arrayContaining(["saved", "notes", "last hot pressure"]));
    expect(Object.keys(setup.params).every((k) => /^(corner|axle|global)\./.test(k))).toBe(true);
    expect(setup.setupHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("same physical setup saved by another driver at another time gives the same hash", () => {
    const other = parseSto(buildSimulatedSto({ fileName: "pepe_race.sto", savedAt: "2027-01-02 23:59:59", notes: "pepe" }));
    expect(other.setupHash).toBe(setup.setupHash);
    expect(other.meta.blocks.length).toBeGreaterThan(0);
  });

  it("any physical change changes the hash", () => {
    const changed = parseSetupTexts([garageBlock1().replace("-3.8 deg", "-3.7 deg"), garageBlock2()]);
    expect(changed.setupHash).not.toBe(setup.setupHash);
  });

  it("hash is independent of key insertion order and of the pre-parsed path", () => {
    const reversed = Object.fromEntries(Object.entries(setup.params).reverse());
    expect(computeSetupHash(reversed).setupHash).toBe(setup.setupHash);
    expect(buildParsedSetup(setup.params, { source: "params" }).setupHash).toBe(setup.setupHash);
  });

  it("drops unknown keys from pre-parsed payloads (no cache poisoning through extra keys)", () => {
    const injected = buildParsedSetup({ ...setup.params, "global.evil": 1, "meta.user": "x" }, { source: "params" });
    expect(injected.setupHash).toBe(setup.setupHash);
  });
});

describe("synonyms across classes", () => {
  it("GTP / LMDh", () => {
    const s = parseSetupTexts([
      "Acura ARX-06 GTP setup: x.sto<br>",
      "LF cold pressure: 145 kPa<br>RF Camber: -2.9 deg<br>",
      "Front heave spring: 210 N/mm<br>Front ride height: 33.0 mm<br>Rear ride height: 48.5 mm<br>",
      "Rear wing angle: 12.0 deg<br>Brake bias: 52.5 %<br>Hybrid deploy mode: 4<br>TC gain: 5<br>TC slip: 6<br>",
    ]);
    expect(s.meta.carClass).toBe("GTP");
    expect(s.tyres.fl.coldPressureKpa).toBe(145);
    expect(s.tyres.fr.camberDeg).toBe(-2.9);
    expect(s.chassis.frontHeaveSpringNmm).toBe(210);
    expect(s.aero.rakeMm).toBe(15.5);
    expect(s.drivetrain.hybridDeployMode).toBe(4);
    expect(s.drivetrain.tc1).toBe(5);
    expect(s.drivetrain.tc2).toBe(6);
  });

  it("Formula (front wing, axle ARB, tab-separated cells)", () => {
    const s = parseSetupTexts([
      "<table><tr><td>Front wing</td><td>18 deg</td></tr><tr><td>Rear wing</td><td>14 deg</td></tr>",
      "<tr><td>Front ARB</td><td>3</td></tr><tr><td>Rear anti-roll bar</td><td>2</td></tr>",
      "<tr><td>Front ride height</td><td>1.10 in</td></tr><tr><td>Rear ride height</td><td>2.00 in</td></tr></table>",
      "Fuel: 40 L<br>Formula car<br>",
    ]);
    expect(s.meta.carClass).toBe("Formula");
    expect(s.aero.frontWingDeg).toBe(18);
    expect(s.aero.rearWingDeg).toBe(14);
    expect(s.chassis.frontArb).toBe(3);
    expect(s.chassis.rearArb).toBe(2);
    expect(s.aero.rakeMm).toBeCloseTo(22.86, 2);
  });

  it("GT4 / LMP2 class detection and XML param format", () => {
    const gt4 = parseSetupTexts(["<Setup car=\"Porsche 718 GT4\"><Param name=\"LR Tire Pressure\" value=\"24 psi\"/></Setup>"]);
    expect(gt4.meta.carClass).toBe("GT4");
    expect(gt4.tyres.rl.coldPressurePsi).toBe(24);
    const lmp2 = parseSetupTexts(["Dallara P217 LMP2 setup: a.sto<br>Engine map: Race<br>"]);
    expect(lmp2.meta.carClass).toBe("LMP2");
    expect(lmp2.drivetrain.engineMap).toBe("race");
  });

  it("plain HTML (no zlib) falls back to text parsing", () => {
    const s = parseSto(Buffer.from(garageBlock1() + garageBlock2(), "utf8"));
    expect(s.meta.source).toBe("text");
    expect(s.setupHash).toBe(parseSto(buildSimulatedSto()).setupHash);
  });
});
