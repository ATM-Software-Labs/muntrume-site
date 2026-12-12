/**
 * MCP server for Muntrume Assistant (JSON-RPC 2.0): tools over the shared core for AI clients.
 * Transports: stdio (npm run assistant:mcp) and HTTP (POST /assistant/mcp with a bearer token). Pure module.
 */
import { buildIcs, parseLocalDateTime, isValidTimeZone, cleanText, TIP_TOPICS, CLASSES, ASSISTANT_NAME, fuelPlan, fuelText, parseLapTime } from "./core.mjs";

const S = (props, required = []) => ({ type: "object", properties: props, required, additionalProperties: false });
const str = (description, extra = {}) => ({ type: "string", description, ...extra });
const lang = str("Language: es or en", { enum: ["es", "en"] });
const cls = str("Car class", { enum: CLASSES });
export const MCP_TOOLS = [
  { name: "get_week", description: "Series and tracks of the current (or given) week of the active season, optionally for one class.", inputSchema: S({ class: cls, week: { type: "integer", minimum: 1, maximum: 12 }, lang }) },
  { name: "next_race", description: "Next special events (exact UTC times) for a class, formatted in a timezone.", inputSchema: S({ class: cls, timezone: str("IANA timezone, e.g. Europe/Madrid"), lang }) },
  { name: "endurance_events", description: "Upcoming endurance races and the stint planner link.", inputSchema: S({ lang }) },
  { name: "find_setup", description: "Find team setups by car and optional track. Returns links.", inputSchema: S({ car: str("Car name or slug"), track: str("Track name or slug") }, ["car"]) },
  { name: "get_tip", description: "A short race-engineer tip.", inputSchema: S({ topic: str("Topic", { enum: TIP_TOPICS }), class: cls, lang }) },
  { name: "search_team_docs", description: "Search the team FAQ, site pages and llms.txt.", inputSchema: S({ question: str("Question"), lang }, ["question"]) },
  { name: "ask_engineer", description: "Ask the race engineer (AI when configured, local search otherwise).", inputSchema: S({ question: str("Question"), name: str("Driver name"), class: cls, car: str("Favourite car"), timezone: str("IANA timezone"), lang }, ["question"]) },
  { name: "community_news", description: "Latest community news from sim-racing and racing-game sources (updates, rumours, videos, events). Filter by sim id and type.", inputSchema: S({ sim: str("Sim id from the sources file (see sims in assistant/config/x-sources.json)"), type: str("Type", { enum: ["update", "leak", "video", "event", "news"] }), limit: { type: "integer", minimum: 1, maximum: 30 }, lang }) },
  { name: "fuel_calculator", description: "Fuel and stint plan: total fuel, fuel at the start, stints and pit stops. Give minutes + lap_time (timed race) or laps.", inputSchema: S({ fuel_per_lap: { type: "number", exclusiveMinimum: 0, description: "Litres per lap" }, minutes: { type: "number", minimum: 1 }, lap_time: str("Lap time, e.g. 1:40.5 or 100.5"), laps: { type: "integer", minimum: 1 }, tank: { type: "number", minimum: 1, description: "Tank size in litres" }, safety_laps: { type: "integer", minimum: 0, maximum: 10 }, lang }, ["fuel_per_lap"]) },
  { name: "convert_time", description: "Convert a race time to UTC, Europe/Madrid and a timezone, with chat timestamp snippets.", inputSchema: S({ when: str("YYYY-MM-DD HH:MM (in timezone), HH:MM (today) or ISO UTC; append utc for UTC"), timezone: str("IANA timezone"), lang }, ["when"]) },
  { name: "series_explorer", description: "Season series filtered by class, category, license (R/D/C/B/A) or name, with the track of a given week; one match returns its 12 weeks.", inputSchema: S({ query: str("Series name words"), class: cls, category: str("SPORTS CAR or FORMULA CAR"), license: str("License letter", { enum: ["R", "D", "C", "B", "A"] }), week: { type: "integer", minimum: 1, maximum: 12 }, lang }) },
  { name: "agenda_list", description: "List a user's personal race agenda.", inputSchema: S({ user: str("User id in your integration") }, ["user"]) },
  { name: "agenda_add", description: "Add an entry to a user's agenda (start as ISO UTC or 'YYYY-MM-DD HH:MM' in timezone).", inputSchema: S({ user: str("User id"), title: str("Title"), start: str("Start"), timezone: str("IANA timezone"), hours: { type: "number", minimum: 0.25, maximum: 48 } }, ["user", "title", "start"]) },
  { name: "agenda_remove", description: "Remove an agenda entry by id.", inputSchema: S({ user: str("User id"), id: { type: "integer" } }, ["user", "id"]) },
  { name: "agenda_ics", description: "A user's agenda as iCalendar (.ics) text.", inputSchema: S({ user: str("User id") }, ["user"]) },
];

export function parseStart(start, tz = "Europe/Madrid") {
  const s = String(start || "").trim();
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}$/.test(s)) return parseLocalDateTime(s.replace("T", " "), isValidTimeZone(tz) ? tz : "Europe/Madrid");
  const ms = Date.parse(s);
  return Number.isFinite(ms) && /Z|[+-]\d{2}:?\d{2}$/.test(s) ? ms : null;
}

/** Shared agenda operations (any channel); userKey is namespaced by the caller (e.g. "mcp:42", "api:42", "tg:42"). */
export function agendaOps({ store, env = {}, now = () => Date.now() }) {
  const max = Number(env.ASSISTANT_MAX_AGENDA) || 30;
  return {
    list: (userKey) => store.listAgenda(userKey).map((a) => ({ id: a.id, title: a.title, startUtc: new Date(a.startMs).toISOString(), endUtc: new Date(a.endMs).toISOString(), url: a.url || "" })),
    add(userKey, { title, startMs, endMs, url = "", note = "", leadMin = 0, lang = "es", name = "" }) {
      if (!cleanText(title, 90)) return { error: "title required" };
      if (!Number.isFinite(startMs)) return { error: "invalid start" };
      if (startMs < now()) return { error: "start is in the past" };
      if (store.listAgenda(userKey).length >= max) return { error: "agenda full (" + max + ")" };
      const a = store.addAgenda({ userId: userKey, title: cleanText(title, 90), startMs, endMs: endMs || startMs + 3600000, url, note: cleanText(note, 200), leadMin });
      if (leadMin > 0 && startMs - leadMin * 60000 > now()) store.addReminder({ userId: userKey, atMs: startMs, leadMin, title: a.title, note: "", lang, name, agendaId: a.id, createdAt: new Date(now()).toISOString() });
      return { entry: { id: a.id, title: a.title, startUtc: new Date(a.startMs).toISOString(), endUtc: new Date(a.endMs).toISOString() } };
    },
    remove: (userKey, id) => store.removeAgenda(userKey, Number(id)),
    ics: (userKey) => buildIcs(store.listAgenda(userKey), now()),
  };
}

export function createMcp({ engine, store, env = {}, now = () => Date.now(), prefix = "mcp:" }) {
  const agenda = store ? agendaOps({ store, env, now }) : null;
  const L = (a) => (a && a.lang === "en" ? "en" : "es");
  const tz = (a) => (a && isValidTimeZone(a.timezone) ? a.timezone : "Europe/Madrid");
  const key = (a) => prefix + cleanText(a.user, 64);
  const text = (t, data, isError = false) => ({ content: [{ type: "text", text: String(t) }], ...(data ? { structuredContent: data } : {}), isError });
  async function call(name, a = {}) {
    switch (name) {
      case "get_week": { const r = await engine.week({ cls: a.class || null, week: a.week || null, lang: L(a), tz: tz(a) }); return text(r.text, r.data, !r.ok); }
      case "next_race": { const r = await engine.nextRace({ cls: a.class || null, lang: L(a), tz: tz(a) }); return text(r.text, r.data, !r.ok); }
      case "endurance_events": { const r = await engine.endurance({ lang: L(a), tz: tz(a) }); return text(r.text, r.data, !r.ok); }
      case "find_setup": { const r = await engine.setup({ car: a.car, track: a.track || "", lang: L(a) }); return text(r.text, r.data, !r.ok); }
      case "get_tip": { const r = engine.tip({ topic: a.topic, lang: L(a), cls: a.class || null, seed: "mcp" }); return text(r.text, r.data); }
      case "search_team_docs": { const r = await engine.search({ question: a.question, lang: L(a) }); return text(r.text, r.data); }
      case "community_news": { const r = await engine.news({ sim: a.sim || "", type: a.type || "", lang: L(a), limit: Math.min(30, Number(a.limit) || 8) }); return text(r.text, r.data, !r.ok); }
      case "fuel_calculator": { const p = fuelPlan({ minutes: a.minutes, lapSec: parseLapTime(a.lap_time) || 0, laps: a.laps, perLap: a.fuel_per_lap, tank: a.tank, safetyLaps: a.safety_laps ?? 1 }); return text(fuelText(p, L(a)), p, !p.ok); }
      case "convert_time": { const r = engine.time({ when: String(a.when || ""), tz: tz(a), lang: L(a) }); return text(r.text, r.data, !r.ok); }
      case "series_explorer": { const r = await engine.series({ query: a.query || "", cls: a.class || null, category: a.category || "", license: a.license || "", week: a.week || null, lang: L(a) }); return text(r.text, r.data, !r.ok); }
      case "ask_engineer": { const r = await engine.reply({ key: "mcp", profile: { name: a.name, cls: a.class, car: a.car, tz: a.timezone, lang: L(a) }, text: a.question }); return text(r.text, { source: r.source }); }
      case "agenda_list": case "agenda_add": case "agenda_remove": case "agenda_ics": {
        if (!agenda) return text("Agenda storage is not available in this deployment.", null, true);
        if (!cleanText(a.user, 64)) return text("user is required", null, true);
        if (name === "agenda_list") { const l = agenda.list(key(a)); return text(JSON.stringify(l), { entries: l }); }
        if (name === "agenda_ics") return text(agenda.ics(key(a)));
        if (name === "agenda_remove") { const ok = agenda.remove(key(a), a.id); return text(ok ? "removed" : "not found", { removed: ok }, !ok); }
        const startMs = parseStart(a.start, a.timezone);
        const hours = Math.min(48, Math.max(0.25, Number(a.hours) || 1));
        const r = agenda.add(key(a), { title: a.title, startMs, endMs: startMs + hours * 3600000 });
        return r.error ? text(r.error, null, true) : text(JSON.stringify(r.entry), r.entry);
      }
      default: return null;
    }
  }
  /** Handles one JSON-RPC message; returns the response object, or null for notifications. */
  async function handle(msg) {
    if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return { jsonrpc: "2.0", id: msg && msg.id != null ? msg.id : null, error: { code: -32600, message: "Invalid Request" } };
    const isNote = msg.id === undefined || msg.id === null;
    const ok = (result) => (isNote ? null : { jsonrpc: "2.0", id: msg.id, result });
    const err = (code, message) => (isNote ? null : { jsonrpc: "2.0", id: msg.id, error: { code, message } });
    try {
      if (msg.method === "initialize") return ok({ protocolVersion: (msg.params && msg.params.protocolVersion) || "2025-06-18", capabilities: { tools: { listChanged: false } }, serverInfo: { name: "muntrume-assistant", title: ASSISTANT_NAME, version: "1.0.0" }, instructions: "Sim-racing calendar, setups, tips and personal agenda of the Muntrume Motorsport team." });
      if (msg.method === "ping") return ok({});
      if (msg.method.startsWith("notifications/")) return null;
      if (msg.method === "tools/list") return ok({ tools: MCP_TOOLS });
      if (msg.method === "tools/call") {
        const p = msg.params || {};
        const r = await call(p.name, p.arguments || {});
        return r ? ok(r) : err(-32602, "Unknown tool: " + cleanText(p.name, 40));
      }
      return err(-32601, "Method not found");
    } catch (e) { return err(-32603, "Internal error"); }
  }
  return { handle, call, tools: MCP_TOOLS };
}
