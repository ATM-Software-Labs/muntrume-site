import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { createOpenAiCompatibleClient } from "../ai/llmClient";
import { CacheManager } from "../cache/cacheManager";
import { createUpstashCacheRedis } from "../cache/redisClient";
import { loadEnv } from "../env";
import type { AnalyzeDeps } from "./analyzeHandler";

let cached: AnalyzeDeps | null = null;

/** Builds singletons from env vars on first request (never at import / build time). */
export function getDefaultDeps(): { ok: true; deps: AnalyzeDeps } | { ok: false; missing: string[] } {
  if (cached) return { ok: true, deps: cached };
  const loaded = loadEnv();
  if (!loaded.ok) return loaded;
  const env = loaded.env;

  const cacheRedis = new Redis({ url: env.UPSTASH_REDIS_REST_URL, token: env.UPSTASH_REDIS_REST_TOKEN, automaticDeserialization: false });
  const rlRedis = new Redis({ url: env.UPSTASH_REDIS_REST_URL, token: env.UPSTASH_REDIS_REST_TOKEN });

  const llm = env.LLM_API_KEY && env.LLM_BASE_URL && env.LLM_MODEL
    ? createOpenAiCompatibleClient({
        apiKey: env.LLM_API_KEY,
        baseUrl: env.LLM_BASE_URL,
        model: env.LLM_MODEL,
        timeoutMs: env.LLM_TIMEOUT_MS,
        maxTokens: env.LLM_MAX_TOKENS,
        temperature: 0.2,
      })
    : null;

  cached = {
    cache: new CacheManager(createUpstashCacheRedis(cacheRedis)),
    llm,
    limiters: {
      guest: new Ratelimit({ redis: rlRedis, limiter: Ratelimit.slidingWindow(5, "1 h"), prefix: "mmt:v1:rl:guest", analytics: false }),
      pilot: new Ratelimit({ redis: rlRedis, limiter: Ratelimit.slidingWindow(60, "1 h"), prefix: "mmt:v1:rl:pilot", analytics: false }),
    },
    session: { secret: env.MMT_SESSION_SECRET ?? null, issuer: env.MMT_SESSION_ISSUER ?? null, audience: env.MMT_SESSION_AUDIENCE ?? null },
    ip: { trustedProxyHops: env.TRUSTED_PROXY_HOPS, trustCfConnectingIp: env.TRUST_CF_CONNECTING_IP },
    maxUploadBytes: env.MMT_MAX_UPLOAD_BYTES,
  };
  return { ok: true, deps: cached };
}
