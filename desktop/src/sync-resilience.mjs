/**
 * MMT Sync resilience & progressive loading helpers.
 * - Isolates per-file invalid API path / setup errors into a quarantine list
 *   instead of aborting sync or raising a global blocking red banner.
 * - Strictly filters default views to current iRacing week + next week only
 *   (out-of-rotation tracks only appear on explicit user search).
 * - Paginates setup lists so thousands of .sto files are never materialized at once.
 */

const INVALID_PATH_RE = /la ruta del API no es v[áa]lida|invalid.*path|ruta.*inv[áa]lida/i;

export function classifySyncError(errorMessage) {
  const msg = String(errorMessage || "").trim();
  if (!msg) return "ignore";
  if (/Acceso restringido|no autorizado|401|403|sesi[óo]n.*caducada/i.test(msg)) {
    return "fatal_auth";
  }
  if (INVALID_PATH_RE.test(msg)) {
    return "quarantine_path";
  }
  return "quarantine_file";
}

export function partitionSyncErrors(errors = []) {
  const fatal = [];
  const quarantined = [];
  for (const raw of Array.isArray(errors) ? errors : []) {
    const msg = String(raw || "").trim();
    if (!msg) continue;
    const kind = classifySyncError(msg);
    if (kind === "fatal_auth") {
      fatal.push(msg);
    } else {
      quarantined.push({ message: msg, kind });
    }
  }
  return {
    fatal,
    quarantined,
    shouldShowGlobalBanner: fatal.length > 0,
    summaryNotice:
      quarantined.length > 0
        ? `${quarantined.length} setup(s) omitidos en cuarentena (ruta inválida o archivo no disponible).`
        : "",
  };
}

export function filterCurrentAndNextWeek(items = [], currentWeek = 1, explicitSearch = "") {
  const q = String(explicitSearch || "").trim().toLowerCase();
  if (q) {
    return items.filter((it) => {
      const hay = `${it?.car || ""} ${it?.track || ""} ${it?.relative || ""} ${it?.filename || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }
  const cw = Math.max(1, Number(currentWeek) || 1);
  const allowed = new Set([cw, cw + 1]);
  return items.filter((it) => {
    const wk = Number(it?.week);
    if (!Number.isFinite(wk) || wk <= 0) return false;
    return allowed.has(wk);
  });
}

export function paginateSetups(items = [], page = 1, pageSize = 25) {
  const list = Array.isArray(items) ? items : [];
  const size = Math.max(1, Math.min(200, Number(pageSize) || 25));
  const total = list.length;
  const totalPages = Math.max(1, Math.ceil(total / size));
  const safePage = Math.max(1, Math.min(totalPages, Number(page) || 1));
  const start = (safePage - 1) * size;
  return {
    items: list.slice(start, start + size),
    page: safePage,
    pageSize: size,
    total,
    totalPages,
    hasNext: safePage < totalPages,
  };
}
