/**
 * One-shot scheduling of the bot's periodic tasks (pure helpers, unit-tested).
 * The Gateway DO alarm is set to the NEXT real task time; no polling loop.
 */
import { planAutomations, AUTOMATION_SLOTS } from "./channel-automations.mjs";
const TZ = "Europe/Madrid";
const HOUR = 3600_000;
export const RACE_PHRASES_EVERY_MS = 90 * 60_000;

export function madridParts(ms) {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(ms));
  const g = (t) => Number(p.find((x) => x.type === t)?.value);
  return { y: g("year"), m: g("month"), d: g("day"), h: g("hour") % 24, min: g("minute") };
}
export const madridDateKey = (ms) => { const p = madridParts(ms); return p.y + "-" + String(p.m).padStart(2, "0") + "-" + String(p.d).padStart(2, "0"); };

/** UTC ms of today's (Madrid) HH:00. */
export function madridHourToday(nowMs, hour) {
  const p = madridParts(nowMs);
  // find UTC ms for Madrid local hour: guess from offset
  const guess = Date.UTC(p.y, p.m - 1, p.d, hour, 0) ;
  const q = madridParts(guess);
  const diffH = hour - q.h;
  return guess + diffH * HOUR;
}
/** Next occurrence (strictly after now) of Madrid HH:00. */
export function nextMadridHour(nowMs, hour) {
  const today = madridHourToday(nowMs, hour);
  return today > nowMs ? today : madridHourToday(nowMs + 24 * HOUR, hour) > nowMs + 23 * HOUR ? madridHourToday(nowMs + 24 * HOUR, hour) : today + 24 * HOUR;
}

export const TASK_DEFS = {
  newsletter: { label: "Boletín diario (10:00)", hour: 10 },
  ownerDigest: { label: "Resumen diario del dueño (21:00)", hour: 21 },
  dailyDigest: { label: "Parte diario (21:00)", hour: 21 },
  radar: { label: "Radar (cada 6 h)", intervalMs: 6 * HOUR },
  serverHealth: { label: "Salud del servidor (cada 24 h)", intervalMs: 24 * HOUR },
  siteHealth: { label: "Salud web publica (cada 15 min)", intervalMs: 15 * 60_000 },
  onboardSweep: { label: "Onboarding pendiente 24 h (cada 1 h)", intervalMs: 60 * 60_000 },
  bopLaps: { label: "Tabla BoP/vueltas (cada 24 h)", intervalMs: 24 * HOUR },
  weeklyBriefing: { label: "Briefing semanal (revisión diaria 09:00)", hour: 9 },
  setupsUpdates: { label: "Novedades de setups (revisión diaria 09:00)", hour: 9 },
  appUpdates: { label: "Novedades de MMT Sync en #app-updates (revisión diaria 09:00)", hour: 9 },
  iracingNews: { label: "Noticias oficiales de iRacing con foto en #race-forum (cada 6 h)", intervalMs: 6 * HOUR },
  reminders: { label: "Recordatorios" },
  racesMotivation: { label: "Mensaje motivador en #races (19:00)", hour: 19 },
  racePhrases: { label: "Frase por carrera en #races (cada 90 min, 08:00–01:00)", intervalMs: 90 * 60_000 },
  ...Object.fromEntries(Object.entries(AUTOMATION_SLOTS).map(([k, v]) => [k, { label: v.label }])),
  gatewayWindow: { label: "Conexión del Gateway (ventana 08:00–01:00)" },
};

/**
 * state: { newsletterDoneDay, ownerDoneDay, dailyDoneDay, radarLast, healthLast, bopLast, nextReminderMs }
 * returns { due: [names], next: { name, at } | null, schedule: [{name, at}] }
 */
export function planTasks(nowMs, state = {}, env = {}) {
  const today = madridDateKey(nowMs);
  const due = [];
  const sched = [];
  const daily = (name, hour, doneDay, enabled = true) => {
    if (!enabled) return;
    const at = madridHourToday(nowMs, hour);
    if (nowMs >= at && doneDay !== today) { due.push(name); sched.push({ name, at: nowMs }); }
    else sched.push({ name, at: nextMadridHour(nowMs, hour) });
  };
  daily("newsletter", 10, state.newsletterDoneDay, env.NEWSLETTER_TRIGGER_ENABLED !== "0");
  const digestHour = Number.isFinite(Number(state.digestHour)) ? Number(state.digestHour) : 21;
  daily("ownerDigest", digestHour, state.ownerDoneDay, state.digestEnabled !== false);
  daily("dailyDigest", 21, state.dailyDoneDay, env.DAILY_DIGEST_ENABLED === "1");
  const interval = (name, last, ms) => {
    const at = last ? Number(last) + ms : 0;
    if (!last || nowMs >= at) { due.push(name); sched.push({ name, at: nowMs }); }
    else sched.push({ name, at });
  };
  interval("radar", state.radarLast, 6 * HOUR);
  interval("serverHealth", state.healthLast, 24 * HOUR);
  interval("siteHealth", state.siteHealthLast, 15 * 60_000);
  interval("onboardSweep", state.onboardSweepLast, 60 * 60_000);
  interval("bopLaps", state.bopLast, 24 * HOUR);
  if (env.IRACING_NEWS_ENABLED !== "0") interval("iracingNews", state.iracingNewsLast, 6 * HOUR);
  for (const name of ["weeklyBriefing", "setupsUpdates", ...(env.APP_UPDATES_ENABLED !== "0" ? ["appUpdates"] : [])]) {
    const at = madridHourToday(nowMs, 9);
    if (nowMs >= at && state[name + "Day"] !== today) { due.push(name); sched.push({ name, at: nowMs }); }
    else sched.push({ name, at: nextMadridHour(nowMs, 9) });
  }
  if (env.RACES_MOTIVATION_ENABLED !== "0") {
    const at = madridHourToday(nowMs, 19);
    if (nowMs >= at && state.racesMotivationDay !== madridDateKey(nowMs)) { due.push("racesMotivation"); sched.push({ name: "racesMotivation", at: nowMs }); }
    else sched.push({ name: "racesMotivation", at: nextMadridHour(nowMs, 19) });
  }
  if (env.RACE_PHRASES_ENABLED !== "0") { // one phrase per race result; inside 08:00–01:00 Madrid (sleeps 01:00–08:00, no 24/7 loop)
    const inWin = (ms) => { const h = madridParts(ms).h; return h >= 8 || h < 1; };
    const last = Number(state.racePhrasesLast || 0);
    const at = last ? last + RACE_PHRASES_EVERY_MS : nowMs;
    if (inWin(nowMs) && nowMs >= at) { due.push("racePhrases"); sched.push({ name: "racePhrases", at: nowMs }); }
    else sched.push({ name: "racePhrases", at: inWin(nowMs) && inWin(at) ? at : nextMadridHour(nowMs, 8) });
  }
  { const a = planAutomations(nowMs, state.automationMarks || {}, env); due.push(...a.due); sched.push(...a.sched); }
  if (state.windowEdgeMs) sched.push({ name: "gatewayWindow", at: state.windowEdgeMs });
  if (state.nextReminderMs) {
    if (nowMs >= state.nextReminderMs) due.push("reminders");
    sched.push({ name: "reminders", at: Math.max(state.nextReminderMs, nowMs) });
  }
  const future = sched.filter((s) => s.at > nowMs).sort((a, b) => a.at - b.at);
  return { due, next: future[0] || null, schedule: sched };
}
