/**
 * Multi-origin API rebalancing & fallback helper (Static/AWS Amplify <-> Cloudflare Workers).
 * Uses ONLY public/publishable runtime configuration (never embeds private secrets).
 */

export interface ApiRebalanceConfig {
  amplifyAppUrl: string;
  amplifyBackendUrl: string;
  cloudflareApiUrl: string;
  publishableKey: string;
}

const DEFAULT_AMPLIFY_APP = "https://muntrume-site.amplify.app";
const DEFAULT_AMPLIFY_BACKEND = "https://muntrume-site.backend.amplify.app";
const DEFAULT_CLOUDFLARE_API = "https://api.muntru.me";

// Simple per-origin cooldown to avoid retry storms or Cloudflare quota spikes
const originCooldownUntil = new Map<string, number>();
const COOLDOWN_MS = 60_000;

export function getApiRebalanceConfig(): ApiRebalanceConfig {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  return {
    amplifyAppUrl: (env.PUBLIC_AMPLIFY_APP_URL || DEFAULT_AMPLIFY_APP).replace(/\/+$/, ""),
    amplifyBackendUrl: (
      env.PUBLIC_AMPLIFY_BACKEND_PUBLIC_URL ||
      env.PUBLIC_AMPLIFY_BACKEND_URL ||
      DEFAULT_AMPLIFY_BACKEND
    ).replace(/\/+$/, ""),
    cloudflareApiUrl: (env.PUBLIC_CF_API_URL || DEFAULT_CLOUDFLARE_API).replace(/\/+$/, ""),
    publishableKey: env.PUBLIC_AMPLIFY_BACKEND_PUBLISHABLE_KEY || "",
  };
}

function isOriginCooledDown(origin: string): boolean {
  const until = originCooldownUntil.get(origin) || 0;
  return Date.now() < until;
}

/**
 * Fetches an API endpoint with automatic failover between AWS Amplify and Cloudflare Workers.
 * Read requests (GET/HEAD) prefer AWS Amplify to offload Cloudflare Workers/D1 daily quota;
 * write requests prefer Cloudflare Workers with AWS fallback.
 */
export async function fetchWithRebalance(
  apiPath: string,
  init: RequestInit = {},
  opts: { preferAws?: boolean; timeoutMs?: number } = {},
): Promise<Response> {
  const cfg = getApiRebalanceConfig();
  const normalizedPath = apiPath.startsWith("/") ? apiPath : `/${apiPath}`;
  const isRead = !init.method || init.method.toUpperCase() === "GET" || init.method.toUpperCase() === "HEAD";
  const preferAws = opts.preferAws ?? isRead;
  const timeoutMs = opts.timeoutMs ?? 6000;

  const ordered = preferAws
    ? [cfg.amplifyBackendUrl, cfg.cloudflareApiUrl]
    : [cfg.cloudflareApiUrl, cfg.amplifyBackendUrl];

  // Move cooled-down origins to the end so healthy origin is tried first
  const bases = [
    ...ordered.filter((b) => b && !isOriginCooledDown(b)),
    ...ordered.filter((b) => b && isOriginCooledDown(b)),
  ];

  let lastError: unknown = null;
  for (const base of bases) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const headers = new Headers(init.headers);
      if (base === cfg.amplifyBackendUrl && cfg.publishableKey && !headers.has("x-publishable-key")) {
        headers.set("x-publishable-key", cfg.publishableKey);
      }
      const res = await fetch(`${base}${normalizedPath}`, {
        ...init,
        headers,
        signal: init.signal ?? controller.signal,
      });
      clearTimeout(timer);
      if (res.ok || (res.status >= 400 && res.status < 429)) {
        originCooldownUntil.delete(base);
        return res;
      }
      originCooldownUntil.set(base, Date.now() + COOLDOWN_MS);
      lastError = new Error(`HTTP ${res.status} from ${base}`);
    } catch (err) {
      clearTimeout(timer);
      originCooldownUntil.set(base, Date.now() + COOLDOWN_MS);
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("All API backends failed");
}

/**
 * Static-first catalog fetch: tries pre-generated static JSON on the current host
 * (zero Worker/D1 quota cost) before falling back to rebalanced API endpoints.
 */
export async function fetchCatalogStaticFirst<T>(staticJsonPath: string, fallbackApiPath: string): Promise<T> {
  try {
    const staticRes = await fetch(staticJsonPath, { cache: "default" });
    if (staticRes.ok) {
      return (await staticRes.json()) as T;
    }
  } catch {
    // Fall through to rebalanced API
  }
  const apiRes = await fetchWithRebalance(fallbackApiPath, { method: "GET" }, { preferAws: true });
  return (await apiRes.json()) as T;
}
