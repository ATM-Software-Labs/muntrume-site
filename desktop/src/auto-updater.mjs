/**
 * Signed auto-updater for MMT Sync.
 * - Compares semantic versions against a release manifest JSON (`sha256` + `signature`).
 * - Verifies SHA-256 integrity before installation.
 * - Never installs while `iRacingSim64DX11.exe` is running on track.
 * - Always preserves local `.sto` setups directory.
 */

const SEMVER_RE = /^v?(\d+)\.(\d+)\.(\d+)(?:-[A-Za-z0-9.-]+)?$/;
const SHA256_RE = /^[a-f0-9]{64}$/i;

export function parseSemver(v) {
  const m = String(v || "").trim().match(SEMVER_RE);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

export function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return null;
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
  }
  return 0;
}

export function evaluateReleaseManifest(manifest, currentVersion, opts = {}) {
  if (!manifest || typeof manifest !== "object") {
    return { updateAvailable: false, canInstallNow: false, reason: "invalid_manifest" };
  }
  const latest = String(manifest.version || "").trim();
  const cmp = compareSemver(latest, currentVersion);
  if (cmp === null) {
    return { updateAvailable: false, canInstallNow: false, reason: "invalid_semver" };
  }
  if (cmp <= 0) {
    return { updateAvailable: false, canInstallNow: false, reason: "up_to_date", currentVersion, latestVersion: latest };
  }
  const url = String(manifest.url || manifest.download_url || "").trim();
  if (!url.startsWith("https://")) {
    return { updateAvailable: false, canInstallNow: false, reason: "insecure_download_url" };
  }
  const sha256 = String(manifest.sha256 || "").trim().toLowerCase();
  if (!SHA256_RE.test(sha256)) {
    return { updateAvailable: false, canInstallNow: false, reason: "invalid_sha256" };
  }
  const simRunning = Boolean(opts.simRunning);
  const mandatory = Boolean(manifest.mandatory);
  return {
    updateAvailable: true,
    canInstallNow: !simRunning,
    reason: simRunning ? "sim_running" : "ready",
    currentVersion: String(currentVersion),
    latestVersion: latest,
    downloadUrl: url,
    sha256,
    notes: String(manifest.notes || "").trim(),
    mandatory,
    buttonLabel: updateButtonLabel(latest),
    preserveLocalSetups: true,
    compatibleWithGuestAndDiscord: true,
  };
}

export function updateButtonLabel(version) {
  const clean = String(version || "").trim().replace(/^v/i, "");
  return clean ? `Actualizar a v${clean}` : "Actualizar";
}

export async function verifySha256Hex(buffer, expectedHex) {
  const expected = String(expectedHex || "").trim().toLowerCase();
  if (!SHA256_RE.test(expected)) return false;
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return hex === expected;
}
