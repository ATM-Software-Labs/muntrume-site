/**
 * Current-week track/series scope for bot posts and answers (0 D1).
 * If the schedule is unknown, callers must say so instead of inventing tracks.
 */
import { resolveActiveWeekNum } from "./weekly-briefing.mjs";
import { trackKey } from "./guides-hotlaps.mjs";

export const UNKNOWN_WEEK_ES = "No tengo el calendario de esta semana; no voy a inventar circuitos.";
export const UNKNOWN_WEEK_EN = "This week's schedule is unknown; I will not invent tracks.";

export function currentWeekRecord(weeklyData, now = new Date()) {
  const weekNum = resolveActiveWeekNum(weeklyData, now);
  const week = (weeklyData?.weeks || []).find((w) => Number(w.weekNum) === Number(weekNum)) || null;
  return { weekNum, week, known: Boolean(week && ((week.tracks && week.tracks.length) || week.imsaTrack || week.gtSprintTrack || week.necTrack)) };
}

export function currentWeekTracks(weeklyData, now = new Date()) {
  const { week, known } = currentWeekRecord(weeklyData, now);
  if (!known) return [];
  const tracks = [];
  for (const t of [week.imsaTrack, week.gtSprintTrack, week.necTrack, ...(week.tracks || [])]) {
    const name = String(t || "").trim();
    if (name && !tracks.includes(name)) tracks.push(name);
  }
  return tracks;
}

export function currentWeekTrackKeys(weeklyData, now = new Date()) {
  return currentWeekTracks(weeklyData, now).map((t) => trackKey(t)).filter(Boolean);
}

export function currentWeekSessions(weeklyData, now = new Date()) {
  const { weekNum, week, known } = currentWeekRecord(weeklyData, now);
  if (!known) return { weekNum, known: false, sessions: [] };
  const sessions = [];
  if (week.gtSprintTrack) sessions.push({ series: "GT3", track: week.gtSprintTrack, config: week.gtSprintConfig || "" });
  if (week.imsaTrack) sessions.push({ series: "IMSA", track: week.imsaTrack, config: week.imsaConfig || "" });
  if (week.necTrack) sessions.push({ series: "NEC", track: week.necTrack, config: week.necConfig || "" });
  return { weekNum, known: true, sessions };
}

export function trackIsInPlay(trackName, weeklyData, now = new Date()) {
  const keys = currentWeekTrackKeys(weeklyData, now);
  if (!keys.length) return false;
  const key = trackKey(trackName);
  if (key && keys.includes(key)) return true;
  const low = String(trackName || "").toLowerCase();
  return currentWeekTracks(weeklyData, now).some((t) => low.includes(String(t).toLowerCase()) || String(t).toLowerCase().includes(low));
}

export function userAskedAboutTrack(text, trackName) {
  const low = String(text || "").toLowerCase();
  const name = String(trackName || "").toLowerCase();
  if (!low || !name) return false;
  if (low.includes(name)) return true;
  const key = trackKey(trackName);
  return Boolean(key && low.includes(key));
}

export function formatWeekScopeLine(weeklyData, lang = "es", now = new Date()) {
  const { weekNum, known, sessions } = currentWeekSessions(weeklyData, now);
  if (!known) return lang === "en" ? UNKNOWN_WEEK_EN : UNKNOWN_WEEK_ES;
  const bits = sessions.map((s) => s.series + " " + s.track);
  return (lang === "en" ? "Week " : "Semana ") + weekNum + ": " + bits.join(" · ");
}

export function setupPageUrl(origin, carSlug, trackSlug) {
  const site = String(origin || "https://muntru.me").replace(/\/+$/, "");
  if (carSlug && trackSlug) return site + "/setups/" + carSlug + "/" + trackSlug + "/";
  return site + "/setups/";
}

export function slugifyTrack(name) {
  return String(name || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
