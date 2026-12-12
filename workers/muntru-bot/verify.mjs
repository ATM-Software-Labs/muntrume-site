/** Discord request signatures (Ed25519) with Web Crypto: works in Workers and Node >= 20, no dependencies. */
const enc = new TextEncoder();
const hexToBytes = (hex) => {
  if (!/^[0-9a-f]*$/i.test(hex) || hex.length % 2) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
};
let keyPromise = null, keyHex = "";
function publicKey(hex) {
  if (!keyPromise || keyHex !== hex) { keyHex = hex; keyPromise = crypto.subtle.importKey("raw", hexToBytes(hex), { name: "Ed25519" }, false, ["verify"]); }
  return keyPromise;
}
/** Discord signs timestamp + raw body. Rejects stale timestamps (5 min replay window). */
export async function verifySignature(publicKeyHex, signatureHex, timestamp, body, nowMs = Date.now()) {
  const sig = hexToBytes(signatureHex || "");
  const ts = Number(timestamp);
  if (!sig || sig.length !== 64 || !Number.isFinite(ts) || Math.abs(nowMs / 1000 - ts) > 300) return false;
  try { return await crypto.subtle.verify({ name: "Ed25519" }, await publicKey(publicKeyHex), sig, enc.encode(timestamp + body)); } catch { return false; }
}
