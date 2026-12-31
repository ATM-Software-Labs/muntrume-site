/**
 * Muntru Bot · Public site health watcher (0 D1 reads, no cron).
 * Periodic GET with Cache-Control: no-cache; expect HTTP 200.
 * DM the owner only on state change (down or recovered), 30-minute cooldown per URL.
 */
import { sendOwnerDmText } from "./owner-dm.mjs";

export const SITE_HEALTH_STATE_KEY = "site_health_state_v1";
export const SITE_HEALTH_COOLDOWN_MS = 30 * 60 * 1000;
export const SITE_HEALTH_URLS = Object.freeze([
  "https://muntru.me/",
  "https://skins.muntru.me/",
  "https://muntru.me/overlay/brands/",
  "https://muntru.me/llms.txt",
  "https://muntru.me/robots.txt",
]);

export function formatHealthAlert({ url, up, status }) {
  const state = up ? "recuperado" : "caido";
  const lines = [
    "Salud web  " + state,
    "URL       " + String(url || "").replace(/^https?:\/\//, ""),
    "HTTP      " + String(status == null ? "-" : status),
  ];
  return lines.join("\n");
}

async function loadState(store) {
  const raw = store ? await store.get(SITE_HEALTH_STATE_KEY).catch(() => null) : null;
  return raw && typeof raw === "object" ? { ...raw } : {};
}

export async function probeUrl(url, fetchImpl = globalThis.fetch) {
  try {
    const res = await fetchImpl(url, {
      method: "GET",
      headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
      redirect: "follow",
    });
    return { url, status: res.status, up: res.status === 200 };
  } catch (e) {
    return { url, status: 0, up: false, error: String(e && e.message ? e.message : e).slice(0, 80) };
  }
}

export async function runSiteHealthWatch({
  store,
  api,
  env = {},
  fetchImpl = globalThis.fetch,
  now = () => Date.now(),
  urls = SITE_HEALTH_URLS,
} = {}) {
  const t = now();
  const state = await loadState(store);
  const results = [];
  const alerts = [];
  for (const url of urls) {
    const probe = await probeUrl(url, fetchImpl);
    const prev = state[url] || { up: true, lastAlertMs: 0 };
    const changed = Boolean(prev.seen) && Boolean(prev.up) !== Boolean(probe.up);
    const cooled = !prev.lastAlertMs || t - Number(prev.lastAlertMs) >= SITE_HEALTH_COOLDOWN_MS;
    let alerted = false;
    if (changed && cooled) {
      const dm = await sendOwnerDmText({
        api, env, store,
        content: formatHealthAlert({ url, up: probe.up, status: probe.status }),
        kind: "health:" + url,
        cooldownMs: SITE_HEALTH_COOLDOWN_MS,
        now,
      });
      alerted = Boolean(dm && dm.ok);
      if (alerted) alerts.push({ url, up: probe.up, status: probe.status });
    }
    state[url] = {
      up: probe.up,
      status: probe.status,
      seen: true,
      lastCheckMs: t,
      lastAlertMs: alerted ? t : Number(prev.lastAlertMs) || 0,
    };
    results.push({ ...probe, changed, alerted });
  }
  if (store) await store.put(SITE_HEALTH_STATE_KEY, state);
  return { ok: true, results, alerts };
}
