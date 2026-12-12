import type { ParsedSetup } from "../sto/types";
import type { StrategyReport } from "../strategy/enduranceMath";
import {
  ADJUST_SYSTEM_PROMPT,
  buildAdjustUserPrompt,
  buildEngineerUserPrompt,
  EngineerOutputSchema,
  JSON_DELIMITER,
  JSON_REPAIR_PROMPT,
  SYSTEM_PROMPT,
  type BaseAeroDiagnosis,
  type EngineerOutput,
  type PromptContext,
} from "./engineerPrompt";
import type { LlmClient } from "./llmClient";

export class EngineerOutputError extends Error {
  constructor() {
    super("LLM output did not match the engineer schema");
    this.name = "EngineerOutputError";
  }
}

/**
 * Splits the token stream at JSON_DELIMITER: everything before is radio text streamed to the
 * client token by token, everything after is buffered as JSON. Handles delimiters split across chunks.
 */
export class DelimiterSplitter {
  private pending = "";
  private json = "";
  private inJson = false;
  private text = "";

  push(chunk: string): string {
    if (this.inJson) {
      this.json += chunk;
      return "";
    }
    const combined = this.pending + chunk;
    const idx = combined.indexOf(JSON_DELIMITER);
    if (idx >= 0) {
      this.inJson = true;
      this.json += combined.slice(idx + JSON_DELIMITER.length);
      this.pending = "";
      const out = combined.slice(0, idx);
      this.text += out;
      return out;
    }
    // Hold back a tail that could be the start of the delimiter.
    let hold = 0;
    for (let k = Math.min(JSON_DELIMITER.length - 1, combined.length); k > 0; k--) {
      if (JSON_DELIMITER.startsWith(combined.slice(combined.length - k))) {
        hold = k;
        break;
      }
    }
    const out = combined.slice(0, combined.length - hold);
    this.pending = combined.slice(combined.length - hold);
    this.text += out;
    return out;
  }

  finish(): { text: string; json: string; flushed: string } {
    const flushed = this.inJson ? "" : this.pending;
    if (!this.inJson) this.text += this.pending;
    this.pending = "";
    return { text: this.text.trim(), json: this.json.trim(), flushed };
  }
}

const FENCE = "\u0060\u0060\u0060";

export function extractJsonObject(raw: string): unknown {
  let s = raw.trim();
  if (s.startsWith(FENCE)) s = s.replace(/^\u0060\u0060\u0060[a-zA-Z]*\s*/, "").replace(/\u0060\u0060\u0060\s*$/, "");
  const start = s.indexOf("{");
  const end = s.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(s.slice(start, end + 1));
  } catch {
    return null;
  }
}

async function collect(llm: LlmClient, messages: Parameters<LlmClient["streamChat"]>[0]): Promise<string> {
  let out = "";
  for await (const t of llm.streamChat(messages)) out += t;
  return out;
}

export interface RunEngineerArgs {
  llm: LlmClient;
  mode: "full" | "adjust";
  setup: ParsedSetup;
  strategy: StrategyReport;
  context: PromptContext;
  base?: BaseAeroDiagnosis;
  onToken: (text: string) => void;
  signal?: AbortSignal;
}

export interface EngineerRun {
  result: EngineerOutput;
  text: string;
  repaired: boolean;
}

export async function runEngineer(args: RunEngineerArgs): Promise<EngineerRun> {
  const { llm, mode, setup, strategy, context, base, onToken } = args;
  const isAdjust = mode === "adjust" && base !== undefined;
  const messages = [
    { role: "system" as const, content: isAdjust ? ADJUST_SYSTEM_PROMPT : SYSTEM_PROMPT },
    { role: "user" as const, content: isAdjust && base ? buildAdjustUserPrompt(base, setup, strategy, context) : buildEngineerUserPrompt(setup, strategy, context) },
  ];
  const splitter = new DelimiterSplitter();
  for await (const chunk of llm.streamChat({ messages, maxTokens: isAdjust ? 500 : undefined, temperature: 0.2, signal: args.signal })) {
    const visible = splitter.push(chunk);
    if (visible.length > 0) onToken(visible);
  }
  const { text, json, flushed } = splitter.finish();
  if (flushed.length > 0) onToken(flushed);

  const first = EngineerOutputSchema.safeParse(extractJsonObject(json));
  if (first.success) return { result: first.data, text, repaired: false };

  const repairedRaw = await collect(llm, {
    messages: [
      { role: "system", content: JSON_REPAIR_PROMPT + "\n" + SYSTEM_PROMPT.slice(SYSTEM_PROMPT.indexOf("{\"summary\"")) },
      { role: "user", content: (json.length > 0 ? json : text).slice(0, 6000) },
    ],
    maxTokens: 700,
    temperature: 0,
    signal: args.signal,
  });
  const second = EngineerOutputSchema.safeParse(extractJsonObject(repairedRaw));
  if (second.success) return { result: second.data, text, repaired: true };
  throw new EngineerOutputError();
}
