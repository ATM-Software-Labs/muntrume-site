import type { APIRoute } from "astro";
import events from "../../../data/iracing-special-events.json";
import active from "../../../../public/data/season_schedule_2027_s1.json";
import archive from "../../../../public/data/season_schedule_2026_s4.json";

export const prerender = true;

export const GET: APIRoute = () => {
  const body = {
    source: "static-build",
    d1_reads: 0,
    seasons: [
      {
        id: "2027s1",
        role: "active",
        season: active.season,
        code: active.season_code,
        start: active.season_start,
        totalSeries: active.total_series,
        file: "/data/season_schedule_2027_s1.json",
      },
      {
        id: "2026s4",
        role: "archive",
        season: archive.season,
        totalSeries: archive.total_series,
        file: "/data/season_schedule_2026_s4.json",
      },
    ],
    bop: "/data/reddit-bop-2027s1.json",
    pages: { calendar: "/calendar/", specialEvents: "/calendar/special-events/" },
    specialEvents: {
      count: events.length,
      items: events.map((e) => ({
        id: e.id,
        slug: e.slug,
        year: e.year,
        title: e.title,
        dateLabel: e.dateLabel,
        startUtc: e.startUtc,
        endUtc: e.endUtc,
        type: e.type,
        discipline: e.discipline,
        url: `/calendar/special-events/${e.slug}/`,
      })),
    },
  };
  return new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
};
