// Shared fixtures for assistant tests (fake public site + helpers). No network.
export const NOW = Date.parse("2027-01-06T10:00:00Z"); // Wednesday, week 4 of a season starting 2026-12-15
const weeks = (track) => Array.from({ length: 12 }, (_, i) => ({ week_num: i + 1, track_name: i === 3 ? track : "Track " + (i + 1), config: "GP", duration: "40 mins" }));
export const FIX = {
  "/api/calendar/index.json": { seasons: [{ role: "active", season: "2027 Season 1", file: "/data/s.json" }], specialEvents: { items: [
    { id: "road-cup", year: 2027, title: "Road Cup", dateLabel: "x", startUtc: "2027-01-08T19:00:00Z", endUtc: "2027-01-08T21:00:00Z", type: "SOLO EVENT", discipline: "Road", url: "/calendar/special-events/road-cup/" },
    { id: "d-12h", year: 2027, title: "Demo 12 Hours", dateLabel: "x", startUtc: "2027-01-20T12:00:00Z", endUtc: "2027-01-21T00:00:00Z", type: "TEAM EVENT", discipline: "Endurance", url: "/e/" },
  ] } },
  "/data/s.json": { season: "2027 Season 1", season_start: "2026-12-15", series: [
    { name: "GT Sprint - 2027 Season 1", category: "SPORTS CAR", featured: true, cars: ["X GT3"], weeks: weeks("Spa-Francorchamps") },
    { name: "Prototype Challenge - 2027 Season 1", category: "SPORTS CAR", cars: ["Y GTP"], weeks: weeks("Monza") },
    { name: "Formula Cup - 2027 Season 1", category: "FORMULA CAR", cars: ["F"], weeks: weeks("Suzuka") },
  ] },
  "/api/setups/index.json": { count: 2, items: [
    { car: "Porsche 911 GT3 R (992)", carSlug: "porsche-911-gt3-r-992", carClass: "GT3", track: "Spa-Francorchamps", trackSlug: "spa-francorchamps", url: "/setups/porsche-911-gt3-r-992/spa-francorchamps/" },
    { car: "Porsche 911 GT3 R (992)", carSlug: "porsche-911-gt3-r-992", carClass: "GT3", track: "Monza", trackSlug: "monza", url: "/setups/porsche-911-gt3-r-992/monza/" },
  ] },
  "/api/index.json": { pages: [{ path: "/docs/", title: { es: "Documentación", en: "Documentation" }, description: { es: "Megaguía del piloto", en: "Driver mega-guide" } }] },
};
/** fetch mock: site JSON + optional AI server + optional X API + capture of every call. */
export function mockFetch({ down = false, ai = null, x = null, calls = [] } = {}) {
  return async (url, init = {}) => {
    const u = String(url);
    calls.push({ url: u, init });
    if (u.startsWith("https://ai.test/v1")) {
      if (!ai) throw new Error("no ai");
      if (u.endsWith("/models")) return { ok: true, status: 200, json: async () => ({ data: [{ id: "detected-model" }] }) };
      const body = JSON.parse(init.body);
      const r = typeof ai === "function" ? ai(body) : ai;
      if (r === "fail") return { ok: false, status: 500 };
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: r } }] }) };
    }
    if (u.startsWith("https://api.x.com/")) { if (!x) throw new Error("no x"); return x(u, init); }
    if (u.startsWith("https://api.telegram.org/")) return { ok: true, status: 200, json: async () => ({ ok: true, result: [] }) };
    if (down) throw new Error("offline");
    const p = new URL(u).pathname;
    if (p === "/llms.txt") return { ok: true, status: 200, text: async () => "- [Endurance planner](https://muntru.me/endurance/): stint calculator\n" };
    const b = FIX[p];
    return b ? { ok: true, status: 200, json: async () => structuredClone(b) } : { ok: false, status: 404 };
  };
}
export const KNOWLEDGE = { topics: { lluvia: [{ es: "Con lluvia, frena antes y en línea recta.", en: "In the wet, brake earlier and in a straight line." }], combustible: [{ es: "Calcula combustible con una vuelta extra.", en: "Fuel for one extra lap." }] }, faq: [{ keywords: ["setup", "cargar"], q: { es: "¿Cómo cargo un setup?", en: "How do I load a setup?" }, a: { es: "Descárgalo y cópialo a la carpeta del coche.", en: "Download it and copy it to the car folder." }, url: "/setups/" }] };
