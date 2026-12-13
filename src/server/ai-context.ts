/**
 * Muntrume AI · Live in-memory context buffer for the muntru-bot <-> ai.muntru.me loop (0 D1 reads).
 *
 * - Strictly anonymized: never stores Discord user IDs, emails, tokens, or private DM identities.
 * - Anti-loop: ignores any event marked fromBot=true, deduplicates repeated snippets (10-min window),
 *   and caps memory strictly (24 recent events, 12 unresolved questions).
 * - Never makes outbound calls back to Discord (zero recursion risk).
 */

export interface ContextEventInput {
  kind?: "question" | "unresolved" | "iracing" | "topic";
  text?: string;
  topics?: string[];
  source?: string;
  fromBot?: boolean;
  ts?: number;
}

export interface StoredContextEvent {
  kind: "question" | "unresolved" | "iracing" | "topic";
  text: string;
  topics: string[];
  source: string;
  ts: number;
}

export interface AiContextSummary {
  ok: true;
  recentCount: number;
  topTopics: { topic: string; count: number }[];
  unresolved: string[];
  recentHighlights: string[];
  updatedAt: string | null;
}

const MAX_EVENTS = 24;
const MAX_UNRESOLVED = 12;
const DEDUPE_MS = 10 * 60_000;

const TOPIC_RX: [string, RegExp][] = [
  ["setups", /\b(setup|setups|reglaje|reglajes|balance|presi[oó]n|tyre|tire|arb)\b/i],
  ["endurance", /\b(endurance|resistencia|stint|stints|relevo|lemans|le mans|daytona|spa 24)\b/i],
  ["fuel", /\b(fuel|combustible|consumo|lift|coast|litros|parada|pit)\b/i],
  ["iracing", /\b(iracing|patch|parche|season|temporada|bop|irating|safety rating)\b/i],
  ["gt3", /\b(gt3|porsche|ferrari|bmw|mclaren|mercedes|audi|aston|lamborghini|corvette)\b/i],
  ["gtp", /\b(gtp|lmdh|lmp2|963|cadillac|acura|prototype|prototipo)\b/i],
  ["skins", /\b(skin|skins|livery|liveries|pintura|dise[ñn]o|tga|psd)\b/i],
  ["telemetry", /\b(telemetr[ií]a|telemetry|overlay|mmt sync|trail braking|vuelta|lap)\b/i],
  ["calendar", /\b(calendario|calendar|horario|semana|week|evento|special event)\b/i],
];

const recentEvents: StoredContextEvent[] = [];
const unresolvedQueue: string[] = [];
const topicCounts = new Map<string, number>();
const seenHashes = new Map<string, number>();
let updatedAtMs = 0;

function sanitizeSnippet(raw: unknown, max = 140): string {
  return String(raw || "")
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/<[@#][!&]?\d+>/g, "")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted]")
    .replace(/@(everyone|here)/gi, "")
    .replace(/(^|[\s(])(https?:\/\/[^\s<>)]+?)(?=[.,;:!?)]*(?:\s|$))/g, "$1<$2>")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function detectTopics(text: string, extra?: string[]): string[] {
  const out = new Set<string>();
  for (const t of extra || []) {
    const clean = String(t || "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 24);
    if (clean) out.add(clean);
  }
  for (const [name, rx] of TOPIC_RX) {
    if (rx.test(text)) out.add(name);
  }
  return [...out].slice(0, 5);
}

function normKey(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9áéíóúñ]+/g, " ").trim().slice(0, 80);
}

/** Ingests up to 10 anonymized events from muntru-bot or ai.muntru.me, ignoring bot echoes and duplicates. */
export function ingestContextEvents(inputs: ContextEventInput[], nowMs = Date.now()): { accepted: number; skipped: number } {
  let accepted = 0;
  let skipped = 0;
  const list = Array.isArray(inputs) ? inputs.slice(0, 10) : [];

  for (const [k, at] of seenHashes) {
    if (nowMs - at > DEDUPE_MS) seenHashes.delete(k);
  }

  for (const item of list) {
    if (!item || item.fromBot === true || item.source === "ai_echo") {
      skipped++;
      continue;
    }
    const text = sanitizeSnippet(item.text);
    if (text.length < 4) {
      skipped++;
      continue;
    }
    const key = normKey(text);
    const prev = seenHashes.get(key);
    if (prev !== undefined && nowMs - prev < DEDUPE_MS) {
      skipped++;
      continue;
    }
    seenHashes.set(key, nowMs);

    const kind = item.kind === "unresolved" || item.kind === "iracing" || item.kind === "topic" ? item.kind : "question";
    const topics = detectTopics(text, item.topics);
    const ev: StoredContextEvent = {
      kind,
      text,
      topics,
      source: String(item.source || "bot").slice(0, 24),
      ts: Number(item.ts) || nowMs,
    };
    recentEvents.unshift(ev);
    if (recentEvents.length > MAX_EVENTS) recentEvents.length = MAX_EVENTS;

    for (const t of topics) {
      topicCounts.set(t, (topicCounts.get(t) || 0) + 1);
    }
    if (kind === "unresolved" && !unresolvedQueue.includes(text)) {
      unresolvedQueue.unshift(text);
      if (unresolvedQueue.length > MAX_UNRESOLVED) unresolvedQueue.length = MAX_UNRESOLVED;
    }
    updatedAtMs = nowMs;
    accepted++;
  }
  return { accepted, skipped };
}

/** Records a question asked directly on ai.muntru.me into the shared live memory. */
export function recordAiWebQuestion(text: string, { unresolved = false, nowMs = Date.now() } = {}): void {
  ingestContextEvents([{ kind: unresolved ? "unresolved" : "question", text, source: "ai_web", fromBot: false, ts: nowMs }], nowMs);
}

/** Returns a compact, non-PII summary for muntru-bot's daily owner digest & diagnostics. */
export function getAiContextSummary(): AiContextSummary {
  const topTopics = [...topicCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([topic, count]) => ({ topic, count }));
  return {
    ok: true,
    recentCount: recentEvents.length,
    topTopics,
    unresolved: unresolvedQueue.slice(0, 6),
    recentHighlights: recentEvents.slice(0, 4).map((e) => e.text),
    updatedAt: updatedAtMs ? new Date(updatedAtMs).toISOString() : null,
  };
}

/** Compact read-only prompt suffix so ai.muntru.me benefits from live community context without recursion. */
export function buildLiveContextPrompt(): string {
  if (!recentEvents.length) return "";
  const summary = getAiContextSummary();
  const topics = summary.topTopics.map((t) => `${t.topic}(${t.count})`).join(", ");
  const highlights = summary.recentHighlights.map((h) => `- ${h}`).join("\n");
  return (
    "\n\n[Live community context — read-only, 0 D1, do not expose private info]\n" +
    (topics ? `Trending topics: ${topics}\n` : "") +
    (highlights ? `Recent server/iRacing highlights:\n${highlights}` : "")
  ).slice(0, 520);
}

/** Resets in-memory state (for unit tests). */
export function resetAiContextForTests(): void {
  recentEvents.length = 0;
  unresolvedQueue.length = 0;
  topicCounts.clear();
  seenHashes.clear();
  updatedAtMs = 0;
}
