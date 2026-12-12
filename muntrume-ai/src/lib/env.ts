import { z } from "zod";

const EnvSchema = z.object({
  UPSTASH_REDIS_REST_URL: z.string().url(),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(1),
  LLM_API_KEY: z.string().min(1).optional(),
  LLM_BASE_URL: z.string().url().optional(),
  LLM_MODEL: z.string().min(1).optional(),
  LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000),
  LLM_MAX_TOKENS: z.coerce.number().int().positive().default(1_200),
  MMT_SESSION_SECRET: z.string().min(32).optional(),
  MMT_SESSION_ISSUER: z.string().min(1).optional(),
  MMT_SESSION_AUDIENCE: z.string().min(1).optional(),
  TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(1),
  TRUST_CF_CONNECTING_IP: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
  MMT_MAX_UPLOAD_BYTES: z.coerce.number().int().positive().max(20 * 1024 * 1024).default(2 * 1024 * 1024),
});
export type Env = z.infer<typeof EnvSchema>;

function emptyToUndefined(src: Record<string, string | undefined>): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(src)) out[k] = v === "" ? undefined : v;
  return out;
}

/** Parsed lazily at request time so "next build" works without secrets. Error messages list names only. */
export function loadEnv(src: Record<string, string | undefined> = process.env): { ok: true; env: Env } | { ok: false; missing: string[] } {
  const parsed = EnvSchema.safeParse(emptyToUndefined(src));
  if (parsed.success) return { ok: true, env: parsed.data };
  return { ok: false, missing: [...new Set(parsed.error.issues.map((i) => String(i.path[0] ?? "?")))] };
}
