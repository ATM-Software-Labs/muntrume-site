import { handleAiRequest } from "../../src/server/ai-handler";
import { getAiContextSummary, ingestContextEvents } from "../../src/server/ai-context";

interface Env {
  AI?: { run: (model: string, input: Record<string, unknown>) => Promise<unknown> };
  AI_RATE_LIMIT?: {
    get: (key: string) => Promise<string | null>;
    put: (key: string, value: string, options?: { expirationTtl?: number }) => Promise<unknown>;
  };
  GROQ_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  AI_CONTEXT_SECRET?: string;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      const url = new URL(request.url);
      if (url.pathname === "/health" || url.pathname === "/") {
        return json({ ok: true, service: "muntrume-ai", context: "/api/ai/context", endpoint: "/api/ai", d1Reads: 0 });
      }
      if (url.pathname === "/api/ai/context") {
        if (request.method === "OPTIONS") return new Response(null, { status: 204 });
        if (request.method === "GET") return json(getAiContextSummary());
        if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
        if (env.AI_CONTEXT_SECRET) {
          const provided = String(request.headers.get("X-Sync-Secret") || "").trim();
          if (provided !== env.AI_CONTEXT_SECRET) return json({ ok: false, error: "unauthorized" }, 401);
        }
        const raw = await request.text();
        if (raw.length > 4096) return json({ ok: false, error: "payload_too_large" }, 413);
        let body: { events?: unknown[] } = {};
        try { body = JSON.parse(raw); } catch { return json({ ok: false, error: "invalid_json" }, 400); }
        const res = ingestContextEvents(Array.isArray(body.events) ? body.events : []);
        return json({ ok: true, ...res, summary: getAiContextSummary() });
      }
      if (url.pathname !== "/api/ai") return new Response("Not found", { status: 404 });
      return await handleAiRequest(request, env);
    } catch {
      return json({ ok: false, error: "ai_worker_fallback", d1Reads: 0 }, 500);
    }
  },
};
