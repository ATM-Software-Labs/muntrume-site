import { z } from "zod";
import { runEngineer, EngineerOutputError } from "../ai/engineer";
import {
  BaseAeroDiagnosisSchema,
  DriverFeedbackTagSchema,
  EngineerOutputSchema,
  PROMPT_VERSION,
  toBaseAeroDiagnosis,
  type PromptContext,
} from "../ai/engineerPrompt";
import type { LlmClient } from "../ai/llmClient";
import { extractSessionToken, verifySessionToken, type Session } from "../auth/session";
import { CacheManager, sha256Hex, SingleFlightTimeoutError, stableStringify, UpstreamFailedError, type CohortDescriptor } from "../cache/cacheManager";
import { buildParsedSetup, parseSto } from "../sto/stoParser";
import type { ParsedSetup, SetupParams } from "../sto/types";
import { computeStrategy, type StrategyReport } from "../strategy/enduranceMath";
import { getClientIp } from "./clientIp";
import { SSE_HEADERS, sseComment, sseEvent, wordChunks } from "./sse";

export interface RateLimitResult {
  success: boolean;
  limit: number;
  remaining: number;
  reset: number;
}

export interface RateLimiterLike {
  limit(identifier: string): Promise<RateLimitResult>;
}

export interface AnalyzeDeps {
  cache: CacheManager;
  llm: LlmClient | null;
  limiters: { guest: RateLimiterLike; pilot: RateLimiterLike };
  session: { secret: string | null; issuer: string | null; audience: string | null };
  ip: { trustedProxyHops: number; trustCfConnectingIp: boolean };
  maxUploadBytes: number;
  heartbeatMs?: number;
}

export const AnalysisContextSchema = z.object({
  car: z.string().min(1).max(80).optional(),
  track: z.string().min(1).max(80).optional(),
  trackTempC: z.number().min(-20).max(75),
  race: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("timed"), durationMin: z.number().positive().max(48 * 60) }),
    z.object({ kind: z.literal("laps"), laps: z.number().int().positive().max(5000) }),
  ]),
  tankCapacityL: z.number().positive().max(200),
  fuelPerLapL: z.number().positive().max(50),
  lapTimeSec: z.number().min(20).max(1200),
  pitLossSec: z.number().min(0).max(300),
  tyreChangeTimeSec: z.number().min(0).max(120).default(25),
  fuelRateLps: z.number().positive().max(20).default(2.6),
  reserveL: z.number().min(0).max(20).default(0),
  startFuelL: z.number().min(0).max(200).optional(),
  driverFeedback: z.string().max(500).optional(),
  feedbackTags: z.array(DriverFeedbackTagSchema).max(10).default([]),
});
export type AnalysisContext = z.infer<typeof AnalysisContextSchema>;

const ParamsSchema = z.record(z.string().max(64), z.union([z.number().finite(), z.string().max(64)]));

/** Pre-parsed payload from MMT Sync (Tauri). The server recomputes the hash from params: client hashes are never trusted. */
export const PreParsedBodySchema = z.object({
  setup: z.object({
    params: ParamsSchema,
    carName: z.string().max(120).nullable().optional(),
    trackName: z.string().max(120).nullable().optional(),
  }),
  context: AnalysisContextSchema,
});

export const CachedAnalysisSchema = z.object({
  result: EngineerOutputSchema,
  text: z.string(),
  mode: z.enum(["full", "adjust"]),
  model: z.string(),
  createdAt: z.string(),
});
export type CachedAnalysis = z.infer<typeof CachedAnalysisSchema>;

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", ...headers } });
}

class InputError extends Error {
  constructor(public readonly status: number, public readonly code: string) {
    super(code);
  }
}

async function readInput(req: Request, maxBytes: number): Promise<{ setup: ParsedSetup; context: AnalysisContext }> {
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > maxBytes + 64 * 1024) throw new InputError(413, "payload_too_large");
  const type = (req.headers.get("content-type") ?? "").toLowerCase();

  if (type.startsWith("multipart/form-data")) {
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      throw new InputError(400, "invalid_multipart");
    }
    const file = form.get("file");
    if (!(file instanceof Blob)) throw new InputError(400, "missing_file");
    if (file.size === 0) throw new InputError(400, "empty_file");
    if (file.size > maxBytes) throw new InputError(413, "file_too_large");
    const rawCtx = form.get("context");
    if (typeof rawCtx !== "string") throw new InputError(400, "missing_context");
    let ctxJson: unknown;
    try {
      ctxJson = JSON.parse(rawCtx);
    } catch {
      throw new InputError(400, "invalid_context_json");
    }
    const ctx = AnalysisContextSchema.safeParse(ctxJson);
    if (!ctx.success) throw new InputError(400, "invalid_context");
    const bytes = new Uint8Array(await file.arrayBuffer());
    return { setup: parseSto(bytes), context: ctx.data };
  }

  if (type.startsWith("application/json")) {
    const text = await req.text();
    if (text.length > maxBytes) throw new InputError(413, "payload_too_large");
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      throw new InputError(400, "invalid_json");
    }
    const parsed = PreParsedBodySchema.safeParse(body);
    if (!parsed.success) throw new InputError(400, "invalid_body");
    const setup = buildParsedSetup(parsed.data.setup.params as SetupParams, {
      source: "params",
      carName: parsed.data.setup.carName ?? null,
      trackName: parsed.data.setup.trackName ?? null,
    });
    return { setup, context: parsed.data.context };
  }
  throw new InputError(415, "unsupported_media_type");
}

function promptContext(setup: ParsedSetup, ctx: AnalysisContext): PromptContext {
  return {
    car: ctx.car ?? setup.meta.carName ?? "desconocido",
    track: ctx.track ?? setup.meta.trackName ?? "desconocido",
    trackTempC: ctx.trackTempC,
    driverFeedback: ctx.driverFeedback?.trim() || null,
    feedbackTags: [...ctx.feedbackTags].sort(),
  };
}

export function computeContextHash(pc: PromptContext, ctx: AnalysisContext, model: string): string {
  return sha256Hex(
    stableStringify({
      v: PROMPT_VERSION,
      model,
      car: pc.car.toLowerCase(),
      track: pc.track.toLowerCase(),
      trackTempC: Math.round(ctx.trackTempC),
      race: ctx.race,
      tank: ctx.tankCapacityL,
      fpl: ctx.fuelPerLapL,
      lap: ctx.lapTimeSec,
      pit: ctx.pitLossSec,
      tyre: ctx.tyreChangeTimeSec,
      rate: ctx.fuelRateLps,
      reserve: ctx.reserveL,
      start: ctx.startFuelL ?? null,
      feedback: pc.driverFeedback ? pc.driverFeedback.toLowerCase().replace(/\s+/g, " ") : null,
      tags: pc.feedbackTags,
    }),
  );
}

async function enforceRateLimit(session: Session, ip: string, deps: AnalyzeDeps): Promise<Response | null> {
  if (session.role === "mmt_engineer") return null;
  const r = session.role === "mmt_pilot" && session.userId
    ? await deps.limiters.pilot.limit("user:" + session.userId)
    : await deps.limiters.guest.limit("ip:" + ip);
  if (r.success) return null;
  const retry = Math.max(1, Math.ceil((r.reset - Date.now()) / 1000));
  return json(429, { error: "rate_limited", role: session.role }, {
    "retry-after": String(retry),
    "x-ratelimit-limit": String(r.limit),
    "x-ratelimit-remaining": String(r.remaining),
    "x-ratelimit-reset": String(r.reset),
  });
}

export async function handleAnalyze(req: Request, deps: AnalyzeDeps): Promise<Response> {
  const session = verifySessionToken(extractSessionToken(req.headers), deps.session);
  const ip = getClientIp(req.headers, deps.ip);
  const limited = await enforceRateLimit(session, ip, deps);
  if (limited) return limited;

  let setup: ParsedSetup;
  let context: AnalysisContext;
  try {
    ({ setup, context } = await readInput(req, deps.maxUploadBytes));
  } catch (e) {
    if (e instanceof InputError) return json(e.status, { error: e.code });
    return json(400, { error: "invalid_input" });
  }
  if (Object.keys(setup.params).length === 0) return json(422, { error: "no_setup_parameters", warnings: setup.meta.warnings });

  let strategy: StrategyReport;
  try {
    strategy = computeStrategy({ ...context, startFuelL: context.startFuelL ?? setup.drivetrain.fuelL ?? undefined });
  } catch (e) {
    return json(422, { error: "invalid_strategy_input", detail: e instanceof Error ? e.message : "" });
  }

  const llm = deps.llm;
  const pc = promptContext(setup, context);
  const contextHash = computeContextHash(pc, context, llm?.model ?? "none");
  const cohort: CohortDescriptor = { car: pc.car, track: pc.track, wingDeg: setup.aero.rearWingDeg, rakeMm: setup.aero.rakeMm };

  let closed = false;
  let heartbeat: ReturnType<typeof setInterval> | null = null;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: string, data: unknown): void => {
        if (closed) return;
        try {
          controller.enqueue(sseEvent(event, data));
        } catch {
          closed = true;
        }
      };
      const close = (): void => {
        if (heartbeat !== null) clearInterval(heartbeat);
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          // already closed
        }
      };

      // First bytes on the wire: parsed setup + deterministic strategy, before any cache/LLM I/O.
      send("metadata", { setup, strategy, role: session.role, cacheKeys: { setupHash: setup.setupHash, contextHash } });
      heartbeat = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(sseComment("ping"));
        } catch {
          closed = true;
        }
      }, deps.heartbeatMs ?? 15_000);

      const replay = (cached: CachedAnalysis, source: string): void => {
        for (const w of wordChunks(cached.text)) send("token", { text: w });
        send("done", { result: cached.result, cache: source, mode: cached.mode, model: cached.model });
      };

      void (async () => {
        try {
          if (llm === null) {
            const hit = await deps.cache.getExact(setup.setupHash, contextHash, CachedAnalysisSchema);
            if (hit) replay(hit, "l1");
            else send("error", { code: "llm_not_configured" });
            return;
          }
          const outcome = await deps.cache.singleFlight({
            setupHash: setup.setupHash,
            contextHash,
            schema: CachedAnalysisSchema,
            compute: async (): Promise<CachedAnalysis> => {
              const base = await deps.cache.getCohort(cohort, BaseAeroDiagnosisSchema);
              const run = await runEngineer({
                llm,
                mode: base ? "adjust" : "full",
                setup,
                strategy,
                context: pc,
                base: base ?? undefined,
                onToken: (t) => send("token", { text: t }),
              });
              if (!base) await deps.cache.setCohort(cohort, toBaseAeroDiagnosis(run.result, setup.setupHash, new Date()));
              return { result: run.result, text: run.text, mode: base ? "adjust" : "full", model: llm.model, createdAt: new Date().toISOString() };
            },
          });
          if (outcome.source === "leader" || outcome.source === "timeout-compute") {
            send("done", { result: outcome.value.result, cache: outcome.source === "leader" ? (outcome.value.mode === "adjust" ? "l2" : "miss") : "timeout", mode: outcome.value.mode, model: outcome.value.model });
          } else {
            replay(outcome.value, outcome.source === "l1" ? "l1" : "single_flight");
          }
        } catch (e) {
          const code = e instanceof EngineerOutputError ? "invalid_llm_output"
            : e instanceof SingleFlightTimeoutError ? "single_flight_timeout"
            : e instanceof UpstreamFailedError ? "upstream_failed"
            : "analysis_failed";
          send("error", { code });
        } finally {
          close();
        }
      })();
    },
    cancel() {
      // Client went away: keep the computation running so the result is still cached for the others.
      closed = true;
      if (heartbeat !== null) clearInterval(heartbeat);
    },
  });

  return new Response(stream, { status: 200, headers: { ...SSE_HEADERS, "x-mmt-role": session.role } });
}
