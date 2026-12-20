/**
 * Muntrume Motorsport · Resilient D1 Fallback Helper (0 extra bindings).
 *
 * Wraps read queries so D1 degradation or timeouts return a controlled fallback
 * with `X-Data-Source: d1|fallback` without crashing /login/ or public endpoints.
 * Admin authorization is NEVER granted from fallback data.
 */

export const DEFAULT_D1_TIMEOUT_MS = 3500;

export async function withD1Fallback(queryFn, fallbackValue, { timeoutMs = DEFAULT_D1_TIMEOUT_MS } = {}) {
  let timer;
  try {
    const data = await Promise.race([
      Promise.resolve().then(() => queryFn()),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("d1_timeout")), timeoutMs);
      }),
    ]);
    return {
      ok: true,
      source: "d1",
      status: 200,
      data,
      headers: { "X-Data-Source": "d1" },
    };
  } catch (err) {
    return {
      ok: true,
      source: "fallback",
      status: 200,
      reason: err?.message === "d1_timeout" ? "timeout" : "d1_error",
      data: fallbackValue,
      headers: { "X-Data-Source": "fallback" },
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Security guard: never trust fallback/local JSON to authorize admin roles.
 */
export function isTrustedAdminSession(session, source) {
  if (source !== "d1") return false;
  if (!session || typeof session !== "object") return false;
  return Boolean(session.verified === true && session.role === "admin");
}
