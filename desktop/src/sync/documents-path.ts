/**
 * Resolución de Documentos para setups de iRacing.
 * Equivale a [Environment]::GetFolderPath("MyDocuments") con fallback Documents/Documentos.
 */

export function documentsCandidates(env: Record<string, string | undefined> = {}): string[] {
  const out: string[] = [];
  const push = (p: string) => {
    const n = p.replace(/\\/g, "/").replace(/\/+$/, "");
    if (n && !out.includes(n)) out.push(n);
  };
  const known = env.MMT_MY_DOCUMENTS || env.MY_DOCUMENTS || "";
  if (known) push(known);
  const home = env.USERPROFILE || env.HOME || "";
  const oneDrive = env.OneDrive || env.ONEDRIVE || "";
  if (home) {
    push(`${home}/Documents`);
    push(`${home}/Documentos`);
    push(`${home}/OneDrive/Documents`);
    push(`${home}/OneDrive/Documentos`);
  }
  if (oneDrive) {
    push(`${oneDrive}/Documents`);
    push(`${oneDrive}/Documentos`);
  }
  return out;
}

export function iracingSetupsCandidates(env: Record<string, string | undefined> = {}): string[] {
  return documentsCandidates(env).map((d) => `${d}/iRacing/setups`);
}

export function pickExistingPath(candidates: string[], exists: (p: string) => boolean): string | null {
  for (const c of candidates) {
    if (c && exists(c)) return c;
  }
  return candidates[0] ?? null;
}
