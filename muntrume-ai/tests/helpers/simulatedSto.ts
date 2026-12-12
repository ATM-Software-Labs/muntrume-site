import { deflateSync } from "node:zlib";

/** iRacing-like garage HTML (GT3), split in two blocks like a real .sto container. */
export function garageBlock1(opts: { fileName?: string; savedAt?: string } = {}): string {
  const fileName = opts.fileName ?? "alberto_daytona_q.sto";
  const savedAt = opts.savedAt ?? "2026-12-11 10:42:07";
  return [
    "<HTML><HEAD><TITLE>iRacing setup</TITLE><style>b{color:darkblue}</style></HEAD><BODY>",
    "<!-- exported by iRacing garage -->",
    "<H2 align=center>BMW M4 GT3 setup: " + fileName + "<br>track: Daytona International Speedway - Road Course</H2>",
    "Saved: " + savedAt + "<br>",
    "<H2><U>TIRES:</U></H2>",
    "<U>LEFT FRONT:</U><br>",
    "Starting pressure: <font color=darkblue><B>23.5 psi</B></font><br>",
    "Last hot pressure: <B>26.1 psi</B><br>",
    "Camber: <B>-3.8 deg</B><br>",
    "Caster: <B>9.5 deg</B><br>",
    "Ride height: <B>54.0 mm</B><br>",
    "Spring perch offset: <B>62.0 mm</B><br>",
    "Spring rate: <B>190 N/mm</B><br>",
    "<U>RIGHT FRONT:</U><br>",
    "Starting pressure: <B>162.0 kPa</B><br>",
    "Camber: <B>-3.6&nbsp;deg</B><br>",
    "Ride height: <B>2.13 in</B><br>",
    "Spring rate: <B>1085 lbs/in</B><br>",
    "<U>LEFT REAR:</U><br>",
    "Starting pressure: <B>160.5 kPa</B><br>",
    "Camber: <B>-2.9 deg</B><br>",
    "Toe-in: <B>+1.2 mm</B><br>",
    "Ride height: <B>66.5 mm</B><br>",
    "<U>RIGHT REAR:</U><br>",
    "Starting pressure: <B>160.5 kPa</B><br>",
    "Camber: <B>-2.8 deg</B><br>",
    "Toe-in: <B>+1.2 mm</B><br>",
    "Ride height: <B>66.9 mm</B><br>",
    "<H2><U>AERO:</U></H2>",
    "Rear wing angle: <B>7.5 deg</B><br>",
    "</BODY></HTML>",
  ].join("\n");
}

export function garageBlock2(opts: { notes?: string } = {}): string {
  const notes = opts.notes ?? "saved by Alberto &amp; team 2026-12-11T10:42:07Z";
  return [
    "<?xml version=\"1.0\"?><H2><U>CHASSIS:</U></H2>",
    "<U>FRONT:</U><br>",
    "ARB size: <B>Medium</B><br>",
    "ARB blades: <B>P2</B><br>",
    "Toe-in: <B>-0.6 mm</B><br>",
    "Brake pressure bias: <B>54.2%</B><br>",
    "<U>REAR:</U><br>",
    "ARB size: <B>Soft</B><br>",
    "ARB blades: <B>P3</B><br>",
    "Fuel level: <B>26.4 gal</B><br>",
    "Diff preload: <B>100 Nm</B><br>",
    "Clutch friction faces: <B>8</B><br>",
    "<H2><U>IN-CAR DIALS:</U></H2>",
    "Traction control setting: <B>4 (TC)</B><br>",
    "<table><tr><td>TC slip</td><td>3 (TC2)</td></tr></table>",
    "ABS setting: <B>6 (ABS)</B><br>",
    "Throttle shape: <B>3</B><br>",
    "<Param name=\"Notes\" value=\"" + notes + "\"/>",
  ].join("\n");
}

/** Deterministic pseudo-random bytes (LCG) so fixtures are reproducible. */
export function lcgBytes(n: number, seed = 1234567): Uint8Array {
  const out = new Uint8Array(n);
  let s = seed >>> 0;
  for (let i = 0; i < n; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    out[i] = s >>> 24;
  }
  return out;
}

export function corruptedBlock(): Uint8Array {
  const text = "CORRUPTED SECTION\n" + "lorem ipsum dolor sit amet ".repeat(60);
  const z = new Uint8Array(deflateSync(Buffer.from(text, "utf8")));
  const mid = Math.floor(z.length / 2);
  for (let k = 0; k < 6; k++) z[mid + k] = (z[mid + k] ?? 0) ^ 0x55;
  return z;
}

export interface SimulatedStoOptions {
  fileName?: string;
  savedAt?: string;
  notes?: string;
}

/** garbage prefix + fake headers + block1 (78 DA) + filler + block2 (78 01) + binary block + corrupted block (78 9C) + garbage tail */
export function buildSimulatedSto(opts: SimulatedStoOptions = {}): Buffer {
  const header = Buffer.from("IRSETUP\u0000\u0003\u0000", "latin1");
  const garbage = lcgBytes(700);
  const fakeHeaders = Buffer.from([0x78, 0x9c, 0xff, 0xff, 0x00, 0x78, 0xda, 0x13, 0x37, 0x78, 0x01, 0x00]);
  const b1 = deflateSync(Buffer.from(garageBlock1(opts), "utf8"), { level: 9 });
  const filler = lcgBytes(97, 42);
  const b2 = deflateSync(Buffer.from(garageBlock2(opts), "utf8"), { level: 1 });
  const binary = deflateSync(Buffer.from(lcgBytes(300, 7)), { level: 6 });
  const bad = corruptedBlock();
  const tail = lcgBytes(64, 99);
  return Buffer.concat([header, garbage, fakeHeaders, b1, filler, b2, binary, Buffer.from(bad), tail]);
}
