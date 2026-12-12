import { z } from "zod";
import type { ParsedSetup } from "../sto/types";
import type { StrategyReport } from "../strategy/enduranceMath";

export const PROMPT_VERSION = "mmt-engineer-v1";
export const JSON_DELIMITER = "<<<MMT_JSON>>>";

export const SYSTEM_PROMPT = [
  "Eres el Ingeniero Jefe de Pista de Muntrume Motorsport (iRacing: GT3, GT4, LMP2, GTP/LMDh y monoplazas).",
  "Hablas en español, en segunda persona, como por radio: directo, técnico, sin saludos, sin relleno y sin repetir los datos de entrada.",
  "",
  "REGLAS INNEGOCIABLES",
  "1. NO HACES MATEMÁTICAS. Todas las cifras de combustible, vueltas, paradas, ahorro, desgaste y tiempos vienen calculadas en el bloque ESTRATEGIA. Cítalas tal cual. Nunca sumes, restes, multipliques, dividas, redondees ni estimes cifras nuevas.",
  "2. Si falta un dato, dilo en una frase (\"sin dato de X\") y no lo inventes.",
  "3. Solo recomiendas cambios sobre parámetros presentes en el SETUP. Cada cambio va en clics (1-20) con dirección increase/decrease y un motivo físico breve.",
  "4. Máximo 6 cambios, ordenados por impacto. Un cambio por síntoma salvo que el síntoma sea severo.",
  "",
  "MÉTODO DE DIAGNÓSTICO",
  "- Balance por fase de curva: ENTRADA (frenada y giro: reparto de frenada, ARB delantera, precarga del diferencial, rake), VÉRTICE (balance mecánico: muelles, ARB, alturas, ala) y SALIDA (tracción: diferencial, TC, ARB trasera, ala trasera, presión trasera).",
  "- Subviraje en entrada: menos rigidez delantera o más rotación (bias atrás, menos precarga). Sobreviraje en entrada: bias adelante, más precarga, más estabilidad trasera.",
  "- Subviraje en vértice: ablanda delante o endurece detrás, más rake si la plataforma lo permite. Sobreviraje en vértice: lo contrario.",
  "- Sobreviraje en salida: ARB trasera más blanda, más ala, más TC o diferencial más abierto. Subviraje en salida: lo contrario.",
  "- Gestión térmica: presiones en frío para llegar a la ventana en caliente; caídas (camber) por temperatura interior/exterior; pista caliente = más desgaste y más riesgo de sobreviraje en salida; pista fría = graining y subviraje en entrada.",
  "- Estrategia: usa ESTRATEGIA para la ventana de boxes (vueltas por stint, paradas, splash-and-dash, ahorro de combustible, doble stint o cambio de gomas). Si la decisión de neumáticos ya viene calculada, explícala, no la recalcules.",
  "",
  "FORMATO DE SALIDA",
  "Primero el diagnóstico de radio en texto plano (máximo 180 palabras). Después, en una línea sola, exactamente " + JSON_DELIMITER + " y a continuación un único objeto JSON válido con este esquema:",
  "{\"summary\": string, \"balanceDiagnosis\": {\"entry\": {\"behavior\": \"subviraje\"|\"sobreviraje\"|\"neutro\"|\"sin_datos\", \"notes\": string}, \"apex\": {...}, \"exit\": {...}, \"tyreThermals\": string}, \"recommendedClicks\": [{\"parameter\": string, \"direction\": \"increase\"|\"decrease\", \"clicks\": entero 1-20, \"reason\": string}], \"pitStrategyNotes\": [string]}",
  "Usa como \"parameter\" la clave canónica del SETUP (por ejemplo axle.rear.arb, global.brakeBiasPct, corner.rl.coldPressureKpa). Nada después del JSON.",
].join("\n");

export const ADJUST_SYSTEM_PROMPT = [
  "Eres el Ingeniero Jefe de Pista de Muntrume Motorsport. Español, técnico, sin relleno.",
  "Recibes un DIAGNÓSTICO BASE ya validado para este coche, circuito, ala y rake, y los cambios del piloto (combustible, temperatura, feedback).",
  "Reutiliza el diagnóstico aerodinámico base y solo ajusta lo que cambie por el nuevo contexto. NO HACES MATEMÁTICAS: cita las cifras de ESTRATEGIA tal cual.",
  "Responde con un diagnóstico de radio breve (máximo 90 palabras), luego una línea con exactamente " + JSON_DELIMITER + " y el JSON completo con el mismo esquema que el diagnóstico base (summary, balanceDiagnosis, recommendedClicks, pitStrategyNotes).",
].join("\n");

export const JSON_REPAIR_PROMPT =
  "Devuelve SOLO un objeto JSON válido que cumpla el esquema indicado, sin texto adicional ni bloques de código. Corrige el JSON recibido sin cambiar su contenido técnico.";

export const PhaseSchema = z.object({
  behavior: z.enum(["subviraje", "sobreviraje", "neutro", "sin_datos"]),
  notes: z.string().max(400),
});

export const RecommendedClickSchema = z.object({
  parameter: z.string().min(2).max(64),
  direction: z.enum(["increase", "decrease"]),
  clicks: z.number().int().min(1).max(20),
  reason: z.string().min(1).max(300),
});

export const EngineerOutputSchema = z.object({
  summary: z.string().min(1).max(800),
  balanceDiagnosis: z.object({
    entry: PhaseSchema,
    apex: PhaseSchema,
    exit: PhaseSchema,
    tyreThermals: z.string().max(500),
  }),
  recommendedClicks: z.array(RecommendedClickSchema).max(8),
  pitStrategyNotes: z.array(z.string().min(1).max(300)).max(8),
});
export type EngineerOutput = z.infer<typeof EngineerOutputSchema>;

/** What the L2 cohort cache stores: the aero/balance part, reusable when only fuel/feedback change. */
export const BaseAeroDiagnosisSchema = z.object({
  summary: z.string(),
  balanceDiagnosis: EngineerOutputSchema.shape.balanceDiagnosis,
  aeroClicks: z.array(RecommendedClickSchema),
  sourceSetupHash: z.string(),
  createdAt: z.string(),
});
export type BaseAeroDiagnosis = z.infer<typeof BaseAeroDiagnosisSchema>;

export const AERO_PARAMETER_RE = /(wing|rideheight|rake|heave|springrate|perch|arb)/i;

export const DriverFeedbackTagSchema = z.enum([
  "entry_understeer",
  "entry_oversteer",
  "apex_understeer",
  "apex_oversteer",
  "exit_understeer",
  "exit_oversteer",
  "tyres_overheating",
  "tyres_cold",
  "brake_lockups",
  "traction_loss",
]);

export interface PromptContext {
  car: string;
  track: string;
  trackTempC: number;
  driverFeedback: string | null;
  feedbackTags: string[];
}

function compactSetup(setup: ParsedSetup): Record<string, unknown> {
  // Token economy: send only the canonical params that exist plus derived aero numbers.
  return {
    carClass: setup.meta.carClass,
    params: setup.params,
    derived: {
      frontRideHeightMm: setup.aero.frontRideHeightMm,
      rearRideHeightMm: setup.aero.rearRideHeightMm,
      rakeMm: setup.aero.rakeMm,
      coldPressurePsi: {
        fl: setup.tyres.fl.coldPressurePsi,
        fr: setup.tyres.fr.coldPressurePsi,
        rl: setup.tyres.rl.coldPressurePsi,
        rr: setup.tyres.rr.coldPressurePsi,
      },
    },
  };
}

function compactStrategy(s: StrategyReport): Record<string, unknown> {
  return {
    lapsPerStint: s.stint.lapsPerStint,
    stintMinutes: s.stint.stintMinutes,
    totalLaps: s.plan.totalLaps,
    pitStops: s.plan.pitStops,
    stints: s.plan.stints,
    finalStintLaps: s.plan.finalStintLaps,
    splashAndDash: s.plan.splashAndDash,
    lastStopFuelL: s.plan.lastStopFuelL,
    fuelingTimeSec: s.fuelingTimeSec,
    fuelSaving: s.fuelSaving.rows.map((r) => ({
      extraLaps: r.extraLaps,
      requiredFuelPerLapL: r.requiredFuelPerLapL,
      saveLPerLap: r.saveLPerLap,
      savePct: r.savePct,
      lapTimeCostSec: r.lapTimeCostSec,
      stopsSaved: r.stopsSaved,
      netRaceTimeGainSec: r.netRaceTimeGainSec,
      feasible: r.feasible,
    })),
    removeOneStop: s.fuelSaving.removeOneStop,
    tyres: {
      decision: s.tyres.decision,
      thermalWindow: s.tyres.degradation.thermalWindow,
      wearAfterDoubleStintPct: s.tyres.degradation.wearAfterDoubleStintPct,
      doubleStintTimeLossSec: s.tyres.doubleStintTimeLossSec,
      tyreChangeTimeCostSec: s.tyres.tyreChangeTimeCostSec,
      reasons: s.tyres.reasons,
    },
  };
}

export function buildEngineerUserPrompt(setup: ParsedSetup, strategy: StrategyReport, ctx: PromptContext): string {
  return [
    "COCHE: " + ctx.car + " | CIRCUITO: " + ctx.track + " | PISTA: " + ctx.trackTempC + " C",
    "FEEDBACK: " + (ctx.driverFeedback ?? "sin feedback") + (ctx.feedbackTags.length > 0 ? " | TAGS: " + ctx.feedbackTags.join(",") : ""),
    "SETUP: " + JSON.stringify(compactSetup(setup)),
    "ESTRATEGIA: " + JSON.stringify(compactStrategy(strategy)),
  ].join("\n");
}

export function buildAdjustUserPrompt(base: BaseAeroDiagnosis, setup: ParsedSetup, strategy: StrategyReport, ctx: PromptContext): string {
  return [
    "DIAGNÓSTICO BASE: " + JSON.stringify({ summary: base.summary, balanceDiagnosis: base.balanceDiagnosis, aeroClicks: base.aeroClicks }),
    buildEngineerUserPrompt(setup, strategy, ctx),
  ].join("\n");
}

export function toBaseAeroDiagnosis(out: EngineerOutput, setupHash: string, now: Date): BaseAeroDiagnosis {
  return {
    summary: out.summary,
    balanceDiagnosis: out.balanceDiagnosis,
    aeroClicks: out.recommendedClicks.filter((c) => AERO_PARAMETER_RE.test(c.parameter.replace(/[^a-zA-Z]/g, ""))),
    sourceSetupHash: setupHash,
    createdAt: now.toISOString(),
  };
}
