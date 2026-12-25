/**
 * Pure bilingual (ES/EN) scheduled announcements module for muntru-bot.
 * Zero extra bindings: caller persists `lastPublishedKey` in existing storage.
 */

export const MUNTRUME_GREEN = 0x00e699;

export function getDueEvents(isoDate, events, lastPublishedKeys = []) {
  const day = String(isoDate || "").slice(0, 10); // YYYY-MM-DD
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return [];
  const mmdd = day.slice(5);
  const seen = new Set(Array.isArray(lastPublishedKeys) ? lastPublishedKeys : [lastPublishedKeys].filter(Boolean));

  const due = [];
  for (const ev of Array.isArray(events) ? events : []) {
    if (!ev || !ev.id || !ev.date) continue;
    const matches = ev.recurring ? ev.date === mmdd : ev.date === day;
    if (!matches) continue;
    const dedupeKey = `${day}:${ev.id}`;
    if (seen.has(dedupeKey)) continue;
    due.push({ ...ev, dedupeKey });
  }
  return due;
}

export function formatAnnouncementEmbed(event) {
  const title = `${event.titleEs} / ${event.titleEn}`;
  const description = `**ES:** ${event.bodyEs}\n\n**EN:** ${event.bodyEn}`;
  const embed = {
    title,
    description,
    color: MUNTRUME_GREEN,
    footer: { text: "Muntrume Motorsport · muntru.me" },
  };
  if (event.imageUrl && /^https:\/\//i.test(event.imageUrl)) {
    embed.image = { url: event.imageUrl };
  }
  return embed;
}
