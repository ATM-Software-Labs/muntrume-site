import { handleAiRequest, type AiEnv } from "../../src/server/ai-handler";
import { getAiContextSummary, ingestContextEvents } from "../../src/server/ai-context";

interface PagesContext {
  request: Request;
  env: AiEnv & { AI_CONTEXT_SECRET?: string };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });

/** Pages Function. Este repo ignora `functions/`, así que el archivo vive aquí. */
export async function onRequest(context: PagesContext): Promise<Response> {
  try {
    const url = new URL(context.request.url);
    if (url.pathname === "/api/ai/context") {
      if (context.request.method === "OPTIONS") return new Response(null, { status: 204 });
      if (context.request.method === "GET") return json(getAiContextSummary());
      if (context.request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
      if (context.env.AI_CONTEXT_SECRET) {
        const provided = String(context.request.headers.get("X-Sync-Secret") || "").trim();
        if (provided !== context.env.AI_CONTEXT_SECRET) return json({ ok: false, error: "unauthorized" }, 401);
      }
      const raw = await context.request.text();
      if (raw.length > 4096) return json({ ok: false, error: "payload_too_large" }, 413);
      let body: { events?: unknown[] } = {};
      try { body = JSON.parse(raw); } catch { return json({ ok: false, error: "invalid_json" }, 400); }
      const res = ingestContextEvents(Array.isArray(body.events) ? body.events : []);
      return json({ ok: true, ...res, summary: getAiContextSummary() });
    }
    return await handleAiRequest(context.request, context.env);
  } catch {
    return json({ ok: false, error: "ai_pages_fallback", d1Reads: 0 }, 500);
  }
}
