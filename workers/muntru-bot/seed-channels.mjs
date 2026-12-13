/**
 * Muntrume Motorsport · Creative real-life-inspired channel launch messages (0 D1 reads).
 *
 * Sends at most ONE minimalist, no-preview (<url>, flags: 4) opening message per configured
 * channel, with strict anti-duplicate tracking stored inside GatewayBot's DO storage (never D1).
 */

import { suppressLinkPreviews } from "../../discord-bot/inactivity-watcher.mjs";

export const SEED_CHANNEL_DEFAULTS = [
  {
    key: "general",
    channelId: "1188239583478022167",
    message: (site, bot) =>
      `📻 **Radio check, paddock.** Muntru Bot está operativo en servidor y DM: \`/consejo\` para cortes reales de boxes, \`/preguntar\` con Muntrume AI (<https://ai.muntru.me>) y \`/canales\` para ubicarte. Sin previews gigantes · <${bot}>`,
  },
  {
    key: "setups",
    channelId: "1218987338600939590",
    message: (site) =>
      `🔧 **Muro de ingeniería abierto.** Antes de cambiar cinco clics a la vez, compara con la base del equipo en <${site}/setups/> o lanza \`/setup\` y \`/setups\` aquí mismo.`,
  },
  {
    key: "races",
    channelId: "1374758830977712148",
    message: (site) =>
      `🏁 **Resistencia & estrategia.** No se ganan 24 horas en la primera curva: se ganan cuadrando relevos, lift & coast y salidas limpias. Usa \`/combustible\`, \`/hora\`, \`/iracing\` y el planificador en <${site}/endurance/>.`,
  },
  {
    key: "telemetry",
    channelId: "1302272941643272243",
    message: (site) =>
      `📈 **Telemetría & trazada.** La décima real está en soltar el freno suave hasta el vértice. Comparte referencias aquí, revisa <${site}/telemetry/> o lanza \`/preguntar\` para analizar cualquier curva.`,
  },
  {
    key: "designs",
    channelId: "1310645684059504640",
    message: () =>
      `🎨 **Box de diseño.** Plantillas, dorsales y estudio 2D/3D listos en <https://skins.muntru.me> — compartid aquí vuestras pinturas para la próxima carrera.`,
  },
  {
    key: "help",
    channelId: "1581462692743356499",
    message: (site) =>
      `🛟 **Soporte conectado.** Usa \`/ayuda\`, \`/rapido\`, \`/iracing\` o \`/preguntar\` aquí o por DM directo a Muntru Bot. Guías completas en <${site}/recursos/>.`,
  },
];

export function buildSeedEntries({ origin = "https://muntru.me", botUrl = "https://bot.muntru.me" } = {}) {
  const site = String(origin || "https://muntru.me").replace(/\/+$/, "");
  const bot = String(botUrl || "https://bot.muntru.me").replace(/\/+$/, "");
  return SEED_CHANNEL_DEFAULTS.map((item) => ({
    key: item.key,
    channelId: item.channelId,
    content: suppressLinkPreviews(item.message(site, bot)),
  }));
}

/**
 * Seeds configured channels once with strict DO storage anti-duplicate (0 D1 reads).
 */
export async function runSeedChannels({
  env = {},
  api,
  store,
  dryRun = false,
  force = false,
  onlyChannels = null,
  now = () => Date.now(),
} = {}) {
  const entries = buildSeedEntries({
    origin: env.PUBLIC_SITE_ORIGIN || "https://muntru.me",
    botUrl: env.BOT_PUBLIC_URL || env.PUBLIC_BOT_ORIGIN || "https://bot.muntru.me",
  });
  const filterSet = Array.isArray(onlyChannels) && onlyChannels.length ? new Set(onlyChannels.map(String)) : null;
  const seeded = (store && (await store.get("seededChannels"))) || {};
  const nextSeeded = { ...seeded };
  const results = [];

  for (const entry of entries) {
    if (filterSet && !filterSet.has(entry.channelId) && !filterSet.has(entry.key)) continue;
    if (!force && nextSeeded[entry.channelId]) {
      results.push({ key: entry.key, channelId: entry.channelId, action: "already_seeded", at: nextSeeded[entry.channelId] });
      continue;
    }
    if (dryRun) {
      results.push({ key: entry.key, channelId: entry.channelId, action: "dry_run", content: entry.content });
      continue;
    }
    const r = await api("POST", `/channels/${entry.channelId}/messages`, {
      content: entry.content,
      flags: 4, // SUPPRESS_EMBEDS
      allowed_mentions: { parse: [] },
    });
    if (r && r.ok) {
      const ts = new Date(now()).toISOString();
      nextSeeded[entry.channelId] = ts;
      results.push({ key: entry.key, channelId: entry.channelId, action: "sent", at: ts });
    } else {
      results.push({ key: entry.key, channelId: entry.channelId, action: "failed", status: r ? r.status : 0 });
    }
  }

  if (!dryRun && store) {
    await store.put("seededChannels", nextSeeded);
  }
  return { ok: true, dryRun: Boolean(dryRun), results };
}
