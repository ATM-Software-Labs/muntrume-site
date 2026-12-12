const encoder = new TextEncoder();

export function sseEvent(event: string, data: unknown): Uint8Array {
  const payload = JSON.stringify(data);
  return encoder.encode("event: " + event + "\ndata: " + payload + "\n\n");
}

export function sseComment(text: string): Uint8Array {
  return encoder.encode(": " + text + "\n\n");
}

export const SSE_HEADERS: Readonly<Record<string, string>> = {
  "content-type": "text/event-stream; charset=utf-8",
  "cache-control": "no-cache, no-transform",
  connection: "keep-alive",
  "x-accel-buffering": "no",
};

/** Splits cached text into word-sized chunks (keeps whitespace) for replay to followers / L1 hits. */
export function wordChunks(text: string): string[] {
  return text.match(/\S+\s*/g) ?? [];
}
