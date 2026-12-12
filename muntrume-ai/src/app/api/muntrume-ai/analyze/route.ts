import { handleAnalyze } from "@/lib/api/analyzeHandler";
import { getDefaultDeps } from "@/lib/api/deps";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(req: Request): Promise<Response> {
  const deps = getDefaultDeps();
  if (!deps.ok) {
    // Names of missing variables only, never values.
    return Response.json({ error: "server_not_configured", missing: deps.missing }, { status: 503 });
  }
  return handleAnalyze(req, deps.deps);
}
