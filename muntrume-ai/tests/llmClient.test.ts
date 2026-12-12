import { describe, expect, it } from "vitest";
import { DelimiterSplitter, extractJsonObject } from "../src/lib/ai/engineer";
import { JSON_DELIMITER, SYSTEM_PROMPT } from "../src/lib/ai/engineerPrompt";
import { createOpenAiCompatibleClient, LlmHttpError } from "../src/lib/ai/llmClient";

function sseResponse(chunks: string[], status = 200): Response {
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (const ch of chunks) c.enqueue(enc.encode(ch));
      c.close();
    },
  });
  return new Response(body, { status, headers: { "content-type": "text/event-stream" } });
}

const cfg = { apiKey: "placeholder-key", baseUrl: "https://llm.example.test/v1/", model: "m", timeoutMs: 5000, maxTokens: 100, temperature: 0.2 };

describe("OpenAI-compatible streaming client", () => {
  it("parses deltas split across network chunks", async () => {
    let calledUrl = "";
    let auth = "";
    const client = createOpenAiCompatibleClient(cfg, async (url, init) => {
      calledUrl = url;
      auth = String((init.headers as Record<string, string>).authorization);
      return sseResponse([
        "data: {\"choices\":[{\"delta\":{\"content\":\"Hola \"}}]}\n\ndata: {\"choi",
        "ces\":[{\"delta\":{\"content\":\"piloto\"}}]}\n\n: keep-alive\n\ndata: [DONE]\n\n",
      ]);
    });
    let out = "";
    for await (const t of client.streamChat({ messages: [{ role: "user", content: "x" }] })) out += t;
    expect(out).toBe("Hola piloto");
    expect(calledUrl).toBe("https://llm.example.test/v1/chat/completions");
    expect(auth).toBe("Bearer placeholder-key");
  });

  it("throws a typed error without leaking the key", async () => {
    const client = createOpenAiCompatibleClient(cfg, async () => sseResponse([], 401));
    let caught: unknown = null;
    try {
      for await (const _ of client.streamChat({ messages: [] })) void _;
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(LlmHttpError);
    expect(String((caught as Error).message)).not.toContain("placeholder-key");
  });
});

describe("delimiter splitter + prompt", () => {
  it("never leaks the delimiter even when split char by char", () => {
    const s = new DelimiterSplitter();
    const full = "Texto de radio." + JSON_DELIMITER + "{\"a\":1}";
    let visible = "";
    for (const ch of full) visible += s.push(ch);
    const fin = s.finish();
    visible += fin.flushed;
    expect(visible).toBe("Texto de radio.");
    expect(extractJsonObject(fin.json)).toEqual({ a: 1 });
  });

  it("extracts JSON inside code fences", () => {
    expect(extractJsonObject("\u0060\u0060\u0060json\n{\"b\":2}\n\u0060\u0060\u0060")).toEqual({ b: 2 });
  });

  it("system prompt forbids maths and is in Spanish", () => {
    expect(SYSTEM_PROMPT).toContain("NO HACES MATEMÁTICAS");
    expect(SYSTEM_PROMPT).toContain("Ingeniero Jefe de Pista de Muntrume Motorsport");
    expect(SYSTEM_PROMPT).toContain(JSON_DELIMITER);
  });
});
