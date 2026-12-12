import { z } from "zod";
import raw from "../../../shared/sto-synonyms.json";
import { AXLES, CORNERS, type Axle, type Corner } from "./types";

/**
 * The synonym table lives in /shared/sto-synonyms.json and is consumed verbatim by
 * both this TypeScript parser and the Rust parser (src-tauri/src/sto_parser.rs, via include_str!).
 * Sharing one table is what guarantees that both implementations produce the same setupHash.
 */
export const ValueKindSchema = z.enum(["pressure", "length", "angle", "toe", "spring", "fuel", "percent", "torque", "count", "mixed"]);
export type ValueKind = z.infer<typeof ValueKindSchema>;
export const ScopeSchema = z.enum(["corner", "axle", "global", "cornerOrAxle"]);
export type Scope = z.infer<typeof ScopeSchema>;

const RuleSchema = z.object({
  field: z.string().min(1),
  scope: ScopeSchema,
  kind: ValueKindSchema,
  patterns: z.array(z.string().min(1)).min(1),
});
export type Rule = z.infer<typeof RuleSchema>;

const SynonymFileSchema = z.object({
  version: z.number().int(),
  cornerPrefixes: z.array(z.tuple([z.string().min(1), z.enum(["fl", "fr", "rl", "rr"])])),
  axlePrefixes: z.array(z.tuple([z.string().min(1), z.enum(["front", "rear"])])),
  rules: z.array(RuleSchema).min(1),
});

const parsed = SynonymFileSchema.parse(raw);

function byLengthDesc<T extends readonly [string, unknown]>(list: readonly T[]): T[] {
  // Array.prototype.sort is stable, so ties keep file order (Rust uses the stable sort_by as well).
  return [...list].sort((a, b) => b[0].length - a[0].length);
}

export interface SynonymTable {
  version: number;
  cornerPrefixes: ReadonlyArray<readonly [string, Corner]>;
  axlePrefixes: ReadonlyArray<readonly [string, Axle]>;
  rules: readonly Rule[];
  /** pattern -> rule, global scope only (first rule wins on duplicates). */
  globalPatterns: ReadonlyMap<string, Rule>;
  /** pattern -> rule, non-global scopes (first rule wins on duplicates). */
  localPatterns: ReadonlyMap<string, Rule>;
  /** Every canonical key a parameter map may contain. */
  allowedKeys: ReadonlySet<string>;
}

function buildTable(): SynonymTable {
  const globalPatterns = new Map<string, Rule>();
  const localPatterns = new Map<string, Rule>();
  const allowedKeys = new Set<string>();
  for (const rule of parsed.rules) {
    const target = rule.scope === "global" ? globalPatterns : localPatterns;
    for (const p of rule.patterns) {
      if (!target.has(p)) target.set(p, rule);
    }
    const fields = rule.kind === "toe" ? ["toeMm", "toeDeg"] : [rule.field];
    for (const f of fields) {
      if (rule.scope === "global") allowedKeys.add("global." + f);
      if (rule.scope === "corner" || rule.scope === "cornerOrAxle") {
        for (const c of CORNERS) allowedKeys.add("corner." + c + "." + f);
      }
      if (rule.scope === "axle" || rule.scope === "cornerOrAxle") {
        for (const a of AXLES) allowedKeys.add("axle." + a + "." + f);
      }
    }
  }
  return {
    version: parsed.version,
    cornerPrefixes: byLengthDesc(parsed.cornerPrefixes),
    axlePrefixes: byLengthDesc(parsed.axlePrefixes),
    rules: parsed.rules,
    globalPatterns,
    localPatterns,
    allowedKeys,
  };
}

export const SYNONYMS: SynonymTable = buildTable();
