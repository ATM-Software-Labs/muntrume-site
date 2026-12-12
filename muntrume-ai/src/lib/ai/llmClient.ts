/**
 * Provider-agnostic OpenAI-compatible chat client (POST {baseUrl}/chat/completions, stream: true).
 * The API key is only read from configuration passed in by the caller (env), never logged or echoed.
 */
export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ChatRequest {
  messages: ChatMessage[];
  maxTokens?: number;
  temperature?: number;
  signal?: AbortSignal;
}

export interface LlmClient {
  readonly model: string;
  streamChat(req: ChatRequest): AsyncIterable<string>;
}

export interface LlmConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  timeoutMs: number;
  maxTokens: number;
  temperature: number;
}

export class LlmHttpError extends Error {
  constructor(public readonly status: number) {
    super("LLM provider returned HTTP " + status);
    this.name = "LlmHttpError";
  }
}

type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

function extractDelta(json: unknown): string | null {
  if (typeof json !== "object" || json === null) return null;
  const choices = (json as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || choices.length === 0) return null;
  const c0 = choices[0] as { delta?: { content?: unknown }; message?: { content?: unknown } } | undefined;
  const content = c0?.delta?.content ?? c0?.message?.content;
  return typeof content === "string" && content.length > 0 ? content : null;
}

/** Parses an SSE byte stream from an OpenAI-compatible endpoint into content deltas. */
export async function* parseOpenAiSse(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nl = buffer.indexOf("\n");
      while (nl >= 0) {
        const line = buffer.slice(0, nl).replace(/\r$/, "");
        buffer = buffer.slice(nl + 1);
        nl = buffer.indexOf("\n");
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") return;
        if (data.length === 0) continue;
        try {
          const delta = extractDelta(JSON.parse(data));
          if (delta !== null) yield delta;
        } catch {
          // ignore keep-alive / non-JSON lines
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export function createOpenAiCompatibleClient(cfg: LlmConfig, fetchImpl: FetchLike = (i, init) => fetch(i, init)): LlmClient {
  const url = cfg.baseUrl.replace(/\/+$/, "") + "/chat/completions";
  return {
    model: cfg.model,
    async *streamChat(req: ChatRequest): AsyncGenerator<string> {
      const timeout = AbortSignal.timeout(cfg.timeoutMs);
      const signal = req.signal ? AbortSignal.any([req.signal, timeout]) : timeout;
      const res = await fetchImpl(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "text/event-stream",
          authorization: "Bearer " + cfg.apiKey,
        },
        body: JSON.stringify({
          model: cfg.model,
          messages: req.messages,
          stream: true,
          max_tokens: req.maxTokens ?? cfg.maxTokens,
          temperature: req.temperature ?? cfg.temperature,
        }),
        signal,
      });
      if (!res.ok || res.body === null) {
        await res.body?.cancel().catch(() => undefined);
        throw new LlmHttpError(res.status);
      }
      yield* parseOpenAiSse(res.body);
    },
  };
}
