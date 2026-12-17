/**
 * MMT Sync — Session hide rules per widget (VISIBILIDAD).
 *
 *   qualy        → "Ocultar en Qualy"                        (SessionType contains "Qualify")
 *   loneQualy    → "Ocultar en Lone Qualify"                 (SessionType is "Lone Qualify")
 *   qualyFirst2  → "Ocultar en las 2 primeras vueltas de Qualy" (Qualify and CarIdxLap[player] ≤ 2)
 *   raceLap1     → "Ocultar en la 1.ª vuelta de Carrera"      (Race, CarIdxLap[player] ≤ 1, before the checkered flag)
 *
 * Session type comes from SessionInfo.Sessions[SessionNum].SessionType resolved with the live
 * SessionNum var; the lap comes from CarIdxLap of PlayerCarIdx. Never hides while
 * "Forzar visible" or edit mode (F9) is on. All rules default to off.
 */

import type { IrsdkComputedState } from "./types";

export interface SessionHideRule {
  qualy: boolean;
  /** Only the solo "Lone Qualify" session (open/heat qualifying stays visible). */
  loneQualy: boolean;
  qualyFirst2: boolean;
  raceLap1: boolean;
}

export type SessionHideRules = Record<string, SessionHideRule>;

export const SESSION_HIDE_RULES_KEY = "mmt_session_hide_rules_v1";
export const SESSION_HIDE_RULE_KEYS: Array<keyof SessionHideRule> = ["qualy", "loneQualy", "qualyFirst2", "raceLap1"];
const HIDDEN_CLASS = "mmt-session-hidden";

/** Toggle ids that drive more than one overlay card. */
const EXTRA_TARGETS: Record<string, string[]> = {
  inputs: ["#floatSteeringWheelCard"],
  lights: ["#floatShiftLightsRow"],
  cluster: ["#floatClusterCard"],
};

export function emptyRule(): SessionHideRule {
  return { qualy: false, loneQualy: false, qualyFirst2: false, raceLap1: false };
}

function sanitizeRule(raw: unknown): SessionHideRule | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<Record<keyof SessionHideRule, unknown>>;
  const rule = { qualy: r.qualy === true, loneQualy: r.loneQualy === true, qualyFirst2: r.qualyFirst2 === true, raceLap1: r.raceLap1 === true };
  return rule.qualy || rule.loneQualy || rule.qualyFirst2 || rule.raceLap1 ? rule : null;
}

/** Reads and migrates: unknown/old payloads fall back to every rule off. */
export function sanitizeRules(raw: unknown): SessionHideRules {
  const out: SessionHideRules = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [id, conf] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) continue;
    const rule = sanitizeRule(conf);
    if (rule) out[id] = rule;
  }
  return out;
}

let cache: { raw: string | null; rules: SessionHideRules } | null = null;

export function loadSessionHideRules(): SessionHideRules {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(SESSION_HIDE_RULES_KEY);
  } catch {
    raw = null;
  }
  if (cache && cache.raw === raw) return cache.rules;
  let rules: SessionHideRules = {};
  try {
    rules = raw ? sanitizeRules(JSON.parse(raw)) : {};
  } catch {
    rules = {};
  }
  cache = { raw, rules };
  return rules;
}

export function saveSessionHideRules(rules: SessionHideRules): void {
  const clean = sanitizeRules(rules);
  try {
    localStorage.setItem(SESSION_HIDE_RULES_KEY, JSON.stringify(clean));
  } catch {
    // storage full or blocked: keep the in-memory copy
  }
  cache = null;
}

export function getWidgetRule(id: string): SessionHideRule {
  return { ...emptyRule(), ...(loadSessionHideRules()[id] ?? {}) };
}

export function setWidgetRule(id: string, patch: Partial<SessionHideRule>): SessionHideRule {
  const rules = { ...loadSessionHideRules() };
  const next = { ...getWidgetRule(id), ...patch };
  rules[id] = next;
  saveSessionHideRules(rules);
  return next;
}

export function applyRuleToAll(ids: string[], rule: SessionHideRule): void {
  const rules: SessionHideRules = { ...loadSessionHideRules() };
  for (const id of ids) rules[id] = { ...rule };
  saveSessionHideRules(rules);
}

export type SessionPhase = { kind: "qualy" | "race" | "other"; lap: number | null; sessionState: number; lone?: boolean };

export function currentSessionPhase(state: IrsdkComputedState | null): SessionPhase {
  const frame = state?.frame;
  if (!state || !frame) return { kind: "other", lap: null, sessionState: 0, lone: false };
  const num = Number.isFinite(frame.sessionNum) ? frame.sessionNum : state.session?.sessionNum;
  const type = (typeof num === "number" ? state.session?.sessionTypes?.[num] : undefined) ?? state.session?.sessionType ?? "";
  const lower = type.toLowerCase();
  const kind = lower.includes("qualif") ? "qualy" : lower.includes("race") ? "race" : "other";
  const player = frame.playerCarIdx;
  const rawLap = player >= 0 ? frame.carIdxLap?.[player] : undefined;
  const lap = typeof rawLap === "number" && Number.isFinite(rawLap) && rawLap >= 0 ? rawLap : null;
  return { kind, lap, sessionState: Number(frame.sessionState) || 0, lone: kind === "qualy" && lower.includes("lone") };
}

export function shouldHideBySession(rule: SessionHideRule, phase: SessionPhase): boolean {
  if (phase.kind === "qualy") {
    if (rule.qualy) return true;
    if (rule.loneQualy && phase.lone === true) return true;
    if (rule.qualyFirst2 && phase.lap !== null && phase.lap <= 2) return true;
  }
  if (phase.kind === "race" && rule.raceLap1 && phase.lap !== null && phase.lap <= 1 && phase.sessionState < 5) {
    return true;
  }
  return false;
}

function targetsFor(host: ParentNode, id: string): HTMLElement[] {
  const list = Array.from(host.querySelectorAll<HTMLElement>(`[data-widget="${id}"]`));
  for (const sel of EXTRA_TARGETS[id] ?? []) {
    const el = host.querySelector<HTMLElement>(sel);
    if (el && !list.includes(el)) list.push(el);
  }
  return list;
}

/**
 * Adds/removes `mmt-session-hidden` on the overlay cards. Composes with every other
 * visibility rule (it can only hide). `bypass` = Forzar visible or F9 edit mode.
 */
export function applySessionHideRules(state: IrsdkComputedState | null, bypass: boolean): void {
  const host = document.getElementById("floatingOverlayHost");
  if (!host) return;
  const rules = loadSessionHideRules();
  const phase = currentSessionPhase(state);
  const wanted = new Set<HTMLElement>();
  if (!bypass) {
    for (const [id, rule] of Object.entries(rules)) {
      if (!shouldHideBySession(rule, phase)) continue;
      for (const el of targetsFor(host, id)) wanted.add(el);
    }
  }
  host.querySelectorAll<HTMLElement>(`.${HIDDEN_CLASS}`).forEach((el) => {
    if (!wanted.has(el)) el.classList.remove(HIDDEN_CLASS);
  });
  wanted.forEach((el) => el.classList.add(HIDDEN_CLASS));
}
