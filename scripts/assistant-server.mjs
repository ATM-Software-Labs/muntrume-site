#!/usr/bin/env node
/**
 * Muntrume Assistant standalone runner (web chat endpoint, Telegram, webhooks, digest, inbound API, ICS feed, MCP).
 *   node scripts/assistant-server.mjs --check        which connectors are active / missing vars (never prints values)
 *   node scripts/assistant-server.mjs --serve        HTTP on ASSISTANT_PORT (8788) + background jobs
 *   node scripts/assistant-server.mjs --mcp          MCP over stdio (for AI clients)
 *   node scripts/assistant-server.mjs --digest       print this week's digest (add --send to deliver it)
 * The same /assistant/* endpoints are also mounted by "npm run discord:serve".
 */
import path from "node:path";
import { createInterface } from "node:readline";
import { connectorStatus } from "./assistant/connectors.mjs";
import { buildServices, serveAssistant } from "./assistant/node-http.mjs";
import { createMcp } from "./assistant/mcp.mjs";

export function checkReport(env = process.env) {
  const rows = connectorStatus(env);
  const lines = ["[assistant] connectors (values are never printed):"];
  for (const r of rows) lines.push("  " + (r.active ? "ACTIVE " : "off    ") + r.label + (r.missing.length ? " · missing: " + r.missing.join(", ") : "") + (r.note ? " · " + r.note : "") + (r.key ? " · ASSISTANT_AI_API_KEY=" + r.key : ""));
  lines.push("[assistant] web page AI mode: build the site with PUBLIC_ASSISTANT_ENDPOINT=<public URL of this server> (the AI key never goes to the browser)");
  return lines.join("\n");
}

export async function runMcpStdio(env = process.env, input = process.stdin, output = process.stdout) {
  const svc = buildServices(env);
  const mcp = createMcp({ engine: svc.engine, store: svc.store, env });
  const rl = createInterface({ input, crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.trim()) continue;
    let msg;
    try { msg = JSON.parse(line); } catch { output.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }) + "\n"); continue; }
    const res = await mcp.handle(msg);
    if (res) output.write(JSON.stringify(res) + "\n");
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const args = process.argv.slice(2);
  if (args.includes("--serve")) serveAssistant(process.env);
  else if (args.includes("--mcp")) runMcpStdio(process.env);
  else if (args.includes("--digest")) {
    const svc = buildServices(process.env);
    const r = await svc.digest.run({ send: args.includes("--send") });
    console.log(r.ok ? r.text : "[assistant] digest unavailable (site data not reachable)");
    if (args.includes("--send")) console.log("[assistant] sent: webhooks " + r.webhooks.filter((x) => x.ok).length + "/" + r.webhooks.length + ", telegram " + (r.telegram ? (r.telegram.ok ? "ok" : "failed") : "off"));
  } else console.log(checkReport(process.env));
}
