import fs from "node:fs";
import path from "node:path";

const SRC_FILE = path.resolve(process.cwd(), "src/data/driver-ratings.json");
const PUB_FILE = path.resolve(process.cwd(), "public/data/driver-ratings.json");
const VALID_LICENSES = new Set(["R", "D", "C", "B", "A", "P", "WC", null]);

export function validateSnapshot(snap) {
  if (!snap || typeof snap !== "object" || !Array.isArray(snap.drivers)) {
    throw new Error("Invalid snapshot: missing drivers array");
  }
  if (!snap.updatedAt || !Number.isFinite(Date.parse(snap.updatedAt))) {
    throw new Error(`Invalid snapshot updatedAt: ${snap.updatedAt}`);
  }
  const seenNumbers = new Set();
  for (const d of snap.drivers) {
    if (d.number !== null) {
      if (!Number.isInteger(d.number) || d.number <= 0) {
        throw new Error(`Invalid driver number: ${d.number}`);
      }
      if (seenNumbers.has(d.number)) {
        throw new Error(`Duplicate driver number: #${d.number}`);
      }
      seenNumbers.add(d.number);
    }
    if (d.irating !== null && (!Number.isInteger(d.irating) || d.irating < 1 || d.irating > 15000)) {
      throw new Error(`Invalid iRating for ${d.name || d.number}: ${d.irating}`);
    }
    if (d.ttRating !== undefined && d.ttRating !== null && (!Number.isInteger(d.ttRating) || d.ttRating < 1 || d.ttRating > 15000)) {
      throw new Error(`Invalid ttRating for ${d.name || d.number}: ${d.ttRating}`);
    }
    if (!VALID_LICENSES.has(d.license)) {
      throw new Error(`Invalid license for ${d.name || d.number}: ${d.license}`);
    }
    if (d.sr !== null && (typeof d.sr !== "number" || d.sr < 0 || d.sr > 4.99)) {
      throw new Error(`Invalid SR for ${d.name || d.number}: ${d.sr}`);
    }
  }
}

const raw = fs.readFileSync(SRC_FILE, "utf8");
const data = JSON.parse(raw);
validateSnapshot(data);
if (fs.existsSync(PUB_FILE)) {
  const pubData = JSON.parse(fs.readFileSync(PUB_FILE, "utf8"));
  validateSnapshot(pubData);
}
console.log(`[driver-ratings] OK — ${data.drivers.length} drivers, updatedAt=${data.updatedAt}`);
