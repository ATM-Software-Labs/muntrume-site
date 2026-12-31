/**
 * Read-only .sto inspector for fuel level and rear wing.
 * Never writes, moves, or deletes setup binaries.
 */
import { deflateSync, inflateSync } from "node:zlib";

const GAL_TO_L = 3.785411784;
const VALID_FLG = new Set([0x01, 0x5e, 0x9c, 0xda]);

function isZlibHeader(cmf, flg) {
  return cmf === 0x78 && VALID_FLG.has(flg) && ((cmf * 256 + flg) % 31) === 0 && (flg & 0x20) === 0;
}

function decodeText(buf) {
  return Buffer.from(buf).toString("utf8");
}

export function extractStoTexts(buffer) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  const texts = [];
  if (buf.length >= 8 && buf.subarray(0, 8).toString("ascii") === "IRSETUP\0") {
    try {
      texts.push(decodeText(inflateSync(buf.subarray(20))));
    } catch {
      // Fall through to the zlib scan used for native containers.
    }
  }
  for (let i = 0; i + 1 < buf.length; i++) {
    if (!isZlibHeader(buf[i], buf[i + 1])) continue;
    try {
      const inflated = inflateSync(buf.subarray(i));
      const text = decodeText(inflated);
      if (text && !texts.includes(text)) texts.push(text);
      i += 2;
    } catch {
      // Ignore candidate offsets that are not real zlib streams.
    }
  }
  if (texts.length === 0) {
    const utf8 = decodeText(buf);
    if (/fuel|wing|setup/i.test(utf8)) texts.push(utf8);
    const utf16 = buf.toString("utf16le");
    if (/fuel|wing|setup/i.test(utf16)) texts.push(utf16);
  }
  return texts;
}

function parseNumber(raw) {
  const n = Number(String(raw).replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

export function parseFuelAndWing(texts) {
  const text = (texts || []).join("\n");
  const fuelMatch =
    text.match(/Fuel(?:\s+level)?\s*:\s*(?:<B>)?\s*([-+]?\d+(?:[.,]\d+)?)\s*(L|l|gal|Gal)?/i) ||
    text.match(/FuelLevel\s*[:=]\s*([-+]?\d+(?:[.,]\d+)?)/i);
  const wingMatch =
    text.match(/Rear\s+wing(?:\s+angle|\s+setting)?\s*:\s*(?:<B>)?\s*([-+]?\d+(?:[.,]\d+)?)/i) ||
    text.match(/Wing(?:\s+angle|\s+setting)\s*:\s*(?:<B>)?\s*([-+]?\d+(?:[.,]\d+)?)/i) ||
    text.match(/RearWingAngle\s*[:=]\s*([-+]?\d+(?:[.,]\d+)?)/i);

  let fuelL = null;
  if (fuelMatch) {
    const value = parseNumber(fuelMatch[1]);
    const unit = String(fuelMatch[2] || "L").toLowerCase();
    if (value !== null) fuelL = unit === "gal" ? Math.round(value * GAL_TO_L * 100) / 100 : value;
  }
  const rearWingDeg = wingMatch ? parseNumber(wingMatch[1]) : null;
  const carMatch = text.match(/^(.*?)\s+setup\s*:/im);
  const trackMatch = text.match(/\btrack\s*:\s*([^\n<]+)/i);

  return {
    readable: texts.length > 0 && (fuelL !== null || rearWingDeg !== null),
    fuelL,
    rearWingDeg,
    carName: carMatch ? carMatch[1].replace(/<[^>]+>/g, "").trim() : null,
    trackName: trackMatch ? trackMatch[1].replace(/<[^>]+>/g, "").trim() : null,
    textChars: text.length,
  };
}

export function readStoFuelAero(buffer) {
  return parseFuelAndWing(extractStoTexts(buffer));
}

export function buildIrsetupSto({ car, track, fuelL, wingDeg, extraHtml = "" }) {
  const html = [
    "<HTML><HEAD><TITLE>iRacing setup</TITLE></HEAD><BODY>",
    `<H2>${car} setup: fixture.sto<br>track: ${track}</H2>`,
    `Fuel level: <B>${Number(fuelL).toFixed(1)} L</B><br>`,
    `Rear wing angle: <B>${Number(wingDeg).toFixed(1)} deg</B><br>`,
    extraHtml,
    "</BODY></HTML>\n",
  ].join("\n");
  const magic = Buffer.from("IRSETUP\0", "ascii");
  const ver = Buffer.from([0x03, 0x00, 0x00, 0x00, 0x27, 0x01, 0x00, 0x00]);
  const compressed = deflateSync(Buffer.from(html, "utf8"), { level: 9 });
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32LE(compressed.length, 0);
  return Buffer.concat([magic, ver, lenBuf, compressed]);
}
