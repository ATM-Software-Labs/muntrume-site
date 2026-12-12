import { describe, expect, it } from "vitest";
import { JSON_DELIMITER, type EngineerOutput } from "../src/lib/ai/engineerPrompt";
import type { ChatRequest, LlmClient } from "../src/lib/ai/llmClient";
import { handleAnalyze, type AnalyzeDeps, type RateLimiterLike } from "../src/lib/api/analyzeHandler";
import { signSessionToken } from "../src/lib/auth/session";
import { CacheManager } from "../src/lib/cache/cacheManager";
import { parseSto } from "../src/lib/sto/stoParser";
import { MemoryRedis } from "./helpers/memoryRedis";
import { buildSimulatedSto } from "./helpers/simulatedSto";

const SECRET = "handler-test-secret-not-real-0123456789abcdef";
const RADIO = "Entrada: subviraje leve por bias alto. Baja un clic el bias y ablanda la ARB delantera. Ventana de boxes en la vuelta 31.";
const OUTPUT: EngineerOutput = {
  summary: "Subviraje en entrada; plan a 6 paradas.",
  balanceDiagnosis: {
    entry: { behavior: "subviraje", notes: "bias muy adelantado" },
    apex: { behavior: "neutro", notes: "" },
    exit: { behavior: "sobreviraje", notes: "pérdida de tracción en salida lenta" },
    tyreThermals: "Delanteras frías en el primer sector.",
  },
  recommendedClicks: [
    { parameter: "global.brakeBiasPct", direction: "decrease", clicks: 1, reason: "rotación en entrada" },
    { parameter: "axle.rear.arb", direction: "decrease", clicks: 1, reason: "tracción en salida" },
  ],
  pitStrategyNotes: ["31 vueltas por stint, 6 paradas."],
};

class FakeLlm implements LlmClient {
  readonly model = "fake-model";
  calls = 0;
  lastSystem = "";
  async *streamChat(req: ChatRequest): AsyncGenerator<string> {
    this.calls++;
    this.lastSystem = req.messages[0]?.content ?? "";
    const full = RADIO + "\n" + JSON_DELIMITER + "\n" + JSON.stringify(OUTPUT);
    for (let i = 0; i < full.length; i += 7) {
      await new Promise((r) => setTimeout(r, 0));
      yield full.slice(i, i + 7);
    }
  }
}

class CountingLimiter implements RateLimiterLike {
  readonly seen: string[] = [];
  private readonly counts = new Map<string, number>();
  constructor(private readonly max: number) {}
  async limit(id: string) {
    this.seen.push(id);
    const n = (this.counts.get(id) ?? 0) + 1;
    this.counts.set(id, n);
    return { success: n <= this.max, limit: this.max, remaining: Math.max(0, this.max - n), reset: Date.now() + 3_600_000 };
  }
}

function makeDeps(llm: LlmClient | null = new FakeLlm()) {
  const redis = new MemoryRedis();
  const guest = new CountingLimiter(5);
  const pilot = new CountingLimiter(60);
  const deps: AnalyzeDeps = {
    cache: new CacheManager(redis, { pollInitialMs: 5, pollMaxMs: 20 }),
    llm,
    limiters: { guest, pilot },
    session: { secret: SECRET, issuer: null, audience: null },
    ip: { trustedProxyHops: 1, trustCfConnectingIp: false },
    maxUploadBytes: 2 * 1024 * 1024,
  };
  return { deps, redis, guest, pilot };
}

const setup = parseSto(buildSimulatedSto());
const context = { car: "BMW M4 GT3", track: "Daytona Road", trackTempC: 31, race: { kind: "timed", durationMin: 360 }, tankCapacityL: 100, fuelPerLapL: 3.2, lapTimeSec: 105, pitLossSec: 60 };
const engineerToken = signSessionToken({ sub: "eng-1", role: "mmt_engineer", exp: Math.floor(Date.now() / 1000) + 3600 }, SECRET);
const pilotToken = signSessionToken({ sub: "pilot-7", role: "mmt_pilot", exp: Math.floor(Date.now() / 1000) + 3600 }, SECRET);

function jsonRequest(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/muntrume-ai/analyze", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.5", ...headers },
    body: JSON.stringify(body),
  });
}

interface SseEvent {
  event: string;
  data: Record<string, unknown>;
}

async function readSse(res: Response): Promise<SseEvent[]> {
  const text = await res.text();
  return text
    .split("\n\n")
    .filter((b) => b.startsWith("event:"))
    .map((b) => {
      const [e = "", d = ""] = b.split("\n");
      return { event: e.slice("event: ".length), data: JSON.parse(d.slice("data: ".length)) as Record<string, unknown> };
    });
}

describe("POST /api/muntrume-ai/analyze handler", () => {
  it("streams metadata first, then tokens, then a validated done event; second call is an L1 hit", async () => {
    const llm = new FakeLlm();
    const { deps } = makeDeps(llm);
    const res = await handleAnalyze(jsonRequest({ setup: { params: setup.params }, context }, { authorization: "Bearer " + engineerToken }), deps);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const events = await readSse(res);
    expect(events[0]?.event).toBe("metadata");
    const meta = events[0]?.data as { setup: { setupHash: string }; strategy: { plan: { pitStops: number } }; role: string };
    expect(meta.setup.setupHash).toBe(setup.setupHash);
    expect(meta.strategy.plan.pitStops).toBe(6);
    expect(meta.role).toBe("mmt_engineer");
    const tokens = events.filter((e) => e.event === "token").map((e) => String(e.data.text)).join("");
    expect(tokens.trim()).toBe(RADIO);
    expect(tokens).not.toContain(JSON_DELIMITER);
    const done = events[events.length - 1];
    expect(done?.event).toBe("done");
    expect(done?.data.result).toEqual(OUTPUT);
    expect(done?.data.cache).toBe("miss");

    const res2 = await handleAnalyze(jsonRequest({ setup: { params: setup.params }, context }, { authorization: "Bearer " + engineerToken }), deps);
    const events2 = await readSse(res2);
    expect(events2[events2.length - 1]?.data.cache).toBe("l1");
    expect(events2.filter((e) => e.event === "token").map((e) => String(e.data.text)).join("").trim()).toBe(RADIO);
    expect(llm.calls).toBe(1);
  });

  it("feedback change reuses the cohort (L2) diagnosis with an adjust call", async () => {
    const llm = new FakeLlm();
    const { deps } = makeDeps(llm);
    await readSse(await handleAnalyze(jsonRequest({ setup: { params: setup.params }, context }, { authorization: "Bearer " + engineerToken }), deps));
    const events = await readSse(await handleAnalyze(jsonRequest({ setup: { params: setup.params }, context: { ...context, driverFeedback: "sobreviraje en salida de la chicane" } }, { authorization: "Bearer " + engineerToken }), deps));
    const done = events[events.length - 1];
    expect(done?.data.cache).toBe("l2");
    expect(done?.data.mode).toBe("adjust");
    expect(llm.calls).toBe(2);
    expect(llm.lastSystem).toContain("DIAGNÓSTICO BASE");
  });

  it("50 concurrent identical requests cost one LLM call", async () => {
    const llm = new FakeLlm();
    const { deps } = makeDeps(llm);
    const all = await Promise.all(
      Array.from({ length: 50 }, async () => readSse(await handleAnalyze(jsonRequest({ setup: { params: setup.params }, context }, { authorization: "Bearer " + engineerToken }), deps))),
    );
    expect(llm.calls).toBe(1);
    expect(all.every((ev) => ev[ev.length - 1]?.event === "done")).toBe(true);
    expect(all.filter((ev) => ev[ev.length - 1]?.data.cache === "single_flight").length).toBe(49);
  });

  it("guest: 5/h by IP, client role headers are ignored", async () => {
    const { deps, guest } = makeDeps();
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const res = await handleAnalyze(jsonRequest({ setup: { params: setup.params }, context }, { "x-mmt-role": "mmt_engineer", "x-user-id": "admin" }), deps);
      statuses.push(res.status);
      await res.body?.cancel();
    }
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);
    expect(new Set(guest.seen)).toEqual(new Set(["ip:203.0.113.5"]));
  });

  it("pilot is limited by verified userId, engineer is unlimited", async () => {
    const { deps, pilot, guest } = makeDeps();
    const r1 = await handleAnalyze(jsonRequest({ setup: { params: setup.params }, context }, { authorization: "Bearer " + pilotToken }), deps);
    await r1.body?.cancel();
    expect(pilot.seen).toEqual(["user:pilot-7"]);
    const r2 = await handleAnalyze(jsonRequest({ setup: { params: setup.params }, context }, { authorization: "Bearer " + engineerToken }), deps);
    await r2.body?.cancel();
    expect(pilot.seen.length + guest.seen.length).toBe(1);
  });

  it("accepts a multipart .sto upload", async () => {
    const { deps } = makeDeps();
    const form = new FormData();
    form.set("file", new Blob([new Uint8Array(buildSimulatedSto())]), "setup.sto");
    form.set("context", JSON.stringify(context));
    const req = new Request("http://localhost/api/muntrume-ai/analyze", { method: "POST", body: form, headers: { authorization: "Bearer " + engineerToken } });
    const events = await readSse(await handleAnalyze(req, deps));
    const meta = events[0]?.data as { setup: { setupHash: string; meta: { carClass: string } } };
    expect(meta.setup.setupHash).toBe(setup.setupHash);
    expect(meta.setup.meta.carClass).toBe("GT3");
    expect(events[events.length - 1]?.event).toBe("done");
  });

  it("rejects bad input and reports a missing LLM after metadata", async () => {
    const { deps } = makeDeps();
    expect((await handleAnalyze(jsonRequest({ nope: 1 }, { authorization: "Bearer " + engineerToken }), deps)).status).toBe(400);
    expect((await handleAnalyze(jsonRequest({ setup: { params: { "global.evil": 1 } }, context }, { authorization: "Bearer " + engineerToken }), deps)).status).toBe(422);
    const noLlm = makeDeps(null).deps;
    const events = await readSse(await handleAnalyze(jsonRequest({ setup: { params: setup.params }, context }, { authorization: "Bearer " + engineerToken }), noLlm));
    expect(events.map((e) => e.event)).toEqual(["metadata", "error"]);
    expect(events[1]?.data.code).toBe("llm_not_configured");
  });
});
