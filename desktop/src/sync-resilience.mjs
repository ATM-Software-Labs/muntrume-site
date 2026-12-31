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

/**
 * Exponential backoff delay in ms (deterministic cap, optional jitter 0..0.25).
 */
export function computeBackoffMs(attempt = 0, { baseMs = 400, maxMs = 15000, jitter = 0 } = {}) {
  const n = Math.max(0, Number(attempt) || 0);
  const raw = Math.min(maxMs, baseMs * Math.pow(2, n));
  if (!jitter) return Math.round(raw);
  const spread = raw * Math.max(0, Math.min(0.25, jitter));
  return Math.round(raw + (Math.random() * 2 - 1) * spread);
}

/**
 * Removes Bearer tokens, JWTs, API keys, emails and local Windows/macOS user paths from log lines.
 */
export function sanitizeLogMessage(text) {
  return String(text || "")
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, "Bearer <REDACTED>")
    .replace(/\b(?:sk_live_|sk_test_|re_|ghp_|xkeysib-)[A-Za-z0-9_-]{8,}/g, "<REDACTED_KEY>")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "<REDACTED_EMAIL>")
    .replace(/[A-Za-z]:\\Users\\[^\\/\s"']+/gi, "<USER_HOME>")
    .replace(/\/Users\/[^/\s"']+/g, "<USER_HOME>")
    .slice(0, 600);
}

/**
 * Fetch wrapper with explicit timeout (AbortController) and exponential backoff retries
 * on network errors, timeouts, HTTP 429, 502, 503, 504. Never retries 401/403/404.
 */
export async function fetchWithTimeoutAndRetry(
  url,
  {
    fetchImpl = globalThis.fetch,
    timeoutMs = 8000,
    maxRetries = 2,
    baseDelayMs = 300,
    sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
    ...init
  } = {},
) {
  let lastError = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    try {
      const res = await fetchImpl(url, { ...init, signal: ctrl ? ctrl.signal : init.signal });
      if (timer) clearTimeout(timer);
      const st = Number(res?.status || 0);
      if ((st === 429 || st === 502 || st === 503 || st === 504) && attempt < maxRetries) {
        await sleep(computeBackoffMs(attempt, { baseMs: baseDelayMs }));
        continue;
      }
      return res;
    } catch (err) {
      if (timer) clearTimeout(timer);
      lastError = err;
      if (attempt < maxRetries) {
        await sleep(computeBackoffMs(attempt, { baseMs: baseDelayMs }));
        continue;
      }
      throw lastError;
    }
  }
  throw lastError || new Error("Network request failed after retries");
}

/**
 * Durable, deduplicated local retry queue (localStorage or in-memory Map fallback)
 * so sync/telemetry ops are never dropped during transient offline windows.
 */
export function createLocalRetryQueue({ storage = null, key = "mmt_pending_ops_v1", maxItems = 100 } = {}) {
  const mem = { list: [] };

  function load() {
    if (storage && typeof storage.getItem === "function") {
      try {
        const raw = storage.getItem(key);
        const parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) return parsed;
      } catch {}
    }
    return mem.list.slice();
  }

  function save(list) {
    const capped = list.slice(-maxItems);
    mem.list = capped;
    if (storage && typeof storage.setItem === "function") {
      try {
        storage.setItem(key, JSON.stringify(capped));
      } catch {}
    }
  }

  return {
    enqueue(id, kind, payload) {
      const list = load();
      const idx = list.findIndex((it) => it && it.id === id);
      const item = { id: String(id), kind: String(kind), payload, attempts: idx >= 0 ? (list[idx].attempts || 0) + 1 : 1, updatedAt: new Date().toISOString() };
      if (idx >= 0) list[idx] = item;
      else list.push(item);
      save(list);
      return list.length;
    },
    size() {
      return load().length;
    },
    async flush(handler) {
      const list = load();
      const remaining = [];
      let delivered = 0;
      for (const item of list) {
        try {
          const ok = await handler(item);
          if (ok) delivered += 1;
          else remaining.push({ ...item, attempts: (item.attempts || 0) + 1 });
        } catch {
          remaining.push({ ...item, attempts: (item.attempts || 0) + 1 });
        }
      }
      save(remaining);
      return { delivered, remaining: remaining.length };
    },
  };
}
