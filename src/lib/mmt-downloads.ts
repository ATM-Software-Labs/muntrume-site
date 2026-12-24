/** Canonical MMT Sync v0.9.0 release artifact names and URLs. */

export const MMT_RELEASE_TAG_PREFIX = "desktop-v";

export function mmtReleaseTag(version: string): string {
  return `${MMT_RELEASE_TAG_PREFIX}${version}`;
}

export function mmtReleaseBase(version: string): string {
  return `https://github.com/ATM-Software-Labs/muntrume-site/releases/download/${mmtReleaseTag(version)}`;
}

export function mmtArtifactNames(version: string) {
  return {
    windowsExe: `MMT.Sync_${version}_x64-setup.exe`,
    windowsMsi: `MMT.Sync_${version}_x64_en-US.msi`,
    linuxDeb: `MMT.Sync_${version}_amd64.deb`,
    linuxAppImage: `MMT.Sync_${version}_amd64.AppImage`,
    checksums: "SHA256SUMS.txt",
  };
}

export function mmtDownloadUrls(version: string) {
  const base = mmtReleaseBase(version);
  const names = mmtArtifactNames(version);
  return {
    windowsExe: `${base}/${names.windowsExe}`,
    windowsMsi: `${base}/${names.windowsMsi}`,
    linuxDeb: `${base}/${names.linuxDeb}`,
    linuxAppImage: `${base}/${names.linuxAppImage}`,
    checksums: `${base}/${names.checksums}`,
    releases: "https://github.com/ATM-Software-Labs/muntrume-site/releases",
  };
}
