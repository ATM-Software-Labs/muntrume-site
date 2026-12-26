/**
 * Pure weekly digest (Sunday 22:00 CET) and iRacing week-switch notice (Tuesday 00:10 UTC)
 * builders for muntru-bot. Zero extra bindings.
 */

import { MUNTRUME_GREEN } from "./scheduled-announcements.mjs";

export function buildWeeklySummaryEmbed(stats = {}) {
  const weekLabel = String(stats.weekLabel || "Esta semana");
  const races = Math.max(0, Math.floor(Number(stats.races) || 0));
  const podiums = Math.max(0, Math.floor(Number(stats.podiums) || 0));
  const cleanLaps = Math.max(0, Math.floor(Number(stats.cleanLaps) || 0));

  return {
    title: `Resumen semanal MMT · ${weekLabel}`,
    description:
      `**ES:** ${races} carreras disputadas · ${podiums} podios · ${cleanLaps} vueltas limpias.\n` +
      `**EN:** ${races} races completed · ${podiums} podiums · ${cleanLaps} clean laps.\n\n` +
      `🔗 https://muntru.me/overlay/ · https://muntru.me/endurance/`,
    color: MUNTRUME_GREEN,
    footer: { text: "Muntrume Motorsport · Domingo 22:00 CET" },
  };
}

export function buildWeekSwitchEmbed(info = {}) {
  const season = String(info.season || "27S1");
  const week = String(info.week || "W01");
  const combos = Array.isArray(info.combos) ? info.combos : [];
  const lines = combos.length
    ? combos.map((c) => `• **${c.category}:** ${c.track}`).join("\n")
    : "• Consulta el calendario actualizado en https://muntru.me/calendar/";

  return {
    title: `Nueva semana iRacing · ${season} ${week}`,
    description:
      `**ES:** Combos destacados de la semana:\n${lines}\n\n` +
      `**EN:** Featured combos this week — setups & overlay ready:\n` +
      `🔗 https://muntru.me/overlay/ · https://skins.muntru.me/`,
    color: MUNTRUME_GREEN,
    footer: { text: "Muntrume Motorsport · Martes 00:10 UTC" },
  };
}
