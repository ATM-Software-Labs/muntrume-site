/** Node-only helpers for the assistant core: site-links parsing, knowledge file, JSON file store, file cache. */
import { readFileSync, writeFileSync, mkdirSync, renameSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createMemoryStore, createSiteData as createSiteDataCore } from "./core.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, "../..");

// ---------------------------------------------------------------- site links (single source: src/lib/site-links.ts)
export function loadSiteLinks(file = path.join(ROOT, "src/lib/site-links.ts")) {
  const out = { ROUTES: {}, EXTERNAL: {} };
  try {
    const src = readFileSync(file, "utf8");
    for (const name of ["ROUTES", "EXTERNAL"]) {
      const m = src.match(new RegExp("export const " + name + " = \\{([\\s\\S]*?)\\n\\}"));
      if (!m) continue;
      for (const kv of m[1].matchAll(/^\s*([A-Za-z0-9_]+):\s*"([^"]+)"/gm)) out[name][kv[1]] = kv[2];
    }
  } catch {}
  const fallback = { home: "/", calendar: "/calendar/", setups: "/setups/", endurance: "/endurance/", skins: "/skins/", recursos: "/recursos/", docs: "/docs/", api: "/api/", discord: "/discord/", join: "/join/", calendarSpecialEvents: "/calendar/special-events/" };
  for (const [k, v] of Object.entries(fallback)) if (!out.ROUTES[k]) out.ROUTES[k] = v;
  return out;
}

/** JSON file store (atomic write). File: <dir>/assistant-store.json */
export function createFileStore(dir) {
  const file = path.join(dir, "assistant-store.json");
  let initial;
  try { initial = JSON.parse(readFileSync(file, "utf8")); } catch {}
  if (!initial || typeof initial !== "object" || !initial.users) initial = { users: {}, reminders: [], seq: 0 };
  const mem = createMemoryStore(initial);
  const save = () => {
    mkdirSync(dir, { recursive: true });
    const tmp = file + ".tmp";
    writeFileSync(tmp, JSON.stringify(mem.data, null, 1));
    renameSync(tmp, file);
  };
  const wrap = (fn) => (...a) => { const r = fn(...a); save(); return r; };
  return { ...mem, file, setUser: wrap(mem.setUser), deleteUser: wrap(mem.deleteUser), addReminder: wrap(mem.addReminder), removeReminder: wrap(mem.removeReminder), addAgenda: wrap(mem.addAgenda), removeAgenda: wrap(mem.removeAgenda), setMeta: wrap(mem.setMeta), save };
}

// ---------------------------------------------------------------- knowledge (tips + FAQ)
export function loadKnowledge(file = path.join(ROOT, "discord-bot/knowledge.json")) {
  try { return JSON.parse(readFileSync(file, "utf8")); } catch { return { topics: {}, faq: [] }; }
}

/** Community news sources (editable data file). */
export function loadXSources(file = path.join(ROOT, "assistant/config/x-sources.json")) {
  try { return JSON.parse(readFileSync(file, "utf8")); } catch { return { categories: {}, sims: {} }; }
}

/** Last-good copy of site JSON on disk: <dir>/cache/<key>.json */
export function fileDisk(dir) {
  const f = (k) => path.join(dir, "cache", k + ".json");
  return {
    read: (k) => (existsSync(f(k)) ? JSON.parse(readFileSync(f(k), "utf8")).data : null),
    write: (k, data) => { mkdirSync(path.dirname(f(k)), { recursive: true }); writeFileSync(f(k), JSON.stringify({ data })); },
  };
}
/** createSiteData with the Node file cache (cacheDir) wired in. */
export function createSiteData(opts = {}) {
  const { cacheDir, ...rest } = opts;
  return createSiteDataCore({ ...rest, disk: rest.disk || (cacheDir ? fileDisk(cacheDir) : null) });
}
