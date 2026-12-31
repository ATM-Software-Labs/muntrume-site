/**
 * Muntru Bot · Automatic Setups Update Detector & `/novedades-setups` (0 Cloudflare D1 reads).
 *
 * Compares the previous snapshot stored in local / Durable Object JSON storage against the latest
 * `public/data/garage61-team-audit.json` + `public/data/setups-self-improve-log.json` snapshot.
 * When new variants or updates are detected, posts a compact summary in `#setups` with:
 * - Updated cars/tracks & variants (`_Q`, `_R`, `_END`, `_W`)
 * - Garage 61 Telemetry Agent instructions (`Settings -> Setup Sync -> Muntrume Motorsport`)
 * Never starts messages with an emoji; wraps URLs in <...>; zero external/competitor brands.
 */

import { resolveInteractionLang } from "./lang.mjs";
import { isAutomatedPostBlocked, CHANNEL_ROUTES } from "./channel-policy.mjs";

const VARIANTS = ["_Q", "_R", "_END", "_W"];

function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/**
 * Builds a compact, deterministic snapshot from the local audit + self-improve + schedule JSONs.
 */
export function buildSetupsSnapshot({ auditJson = null, improveLogJson = null, scheduleJson = null } = {}) {
  const localTeam = auditJson?.localTeam2027S1 || {};
  const agent = auditJson?.garage61Agent || {};
  const stats = improveLogJson?.stats || {};

  const carsWithTeam2027 = Number(localTeam.carsWithTeam2027 || 0);
  const totalRealVariantSto = Number(localTeam.totalRealVariantSto || 0);
  const uploaded2027Count = Number(agent.uploaded2027Count || 0);
  const lastActivityIso = String(agent.lastActivityIso || improveLogJson?.ranAt || "");
  const gapsFilled = Number(stats.gapsFilled || 0);
  const shortUpgradedWithBackup = Number(stats.shortUpgradedWithBackup || 0);
  const ranAt = String(improveLogJson?.ranAt || lastActivityIso || "");

  const gtSprint = Array.isArray(scheduleJson?.series)
    ? scheduleJson.series.find((s) => s.id === "gt-sprint-series-by-simucube-2027-season-1")
    : null;
  const gt3Cars = Array.isArray(gtSprint?.cars) ? gtSprint.cars.map((c) => String(c).trim()).filter(Boolean) : [];

  const aeroEntries = Array.isArray(improveLogJson?.temerarioAeroCheck) ? improveLogJson.temerarioAeroCheck : [];
  const activeTracks = [];
  for (const e of aeroEntries.slice(0, 4)) {
    const label = e?.track ? `W${e.week} ${e.track}` : null;
    if (label && !activeTracks.includes(label)) activeTracks.push(label);
  }
  // If the improve log has no tracks, leave activeTracks empty rather than inventing Week 1 circuits.

  const keyStr = JSON.stringify({
    carsWithTeam2027,
    totalRealVariantSto,
    uploaded2027Count,
    gapsFilled,
    shortUpgradedWithBackup,
    ranAt,
    lastActivityIso,
  });

  return {
    schemaVersion: 1,
    season: String(scheduleJson?.season || "2027 Season 1"),
    fingerprint: fnv1a(keyStr),
    carsWithTeam2027,
    totalRealVariantSto,
    uploaded2027Count,
    gapsFilled,
    shortUpgradedWithBackup,
    ranAt,
    lastActivityIso,
    variants: [...VARIANTS],
    gt3Cars: gt3Cars.slice(0, 12),
    activeTracks: activeTracks.slice(0, 4),
    teamPackName: "Muntrume Motorsport",
  };
}

/**
 * Compares previous stored snapshot against current snapshot.
 */
export function diffSetupsSnapshots(prev, curr) {
  if (!curr) return { changed: false, isInitial: false, deltaVariants: 0, deltaCars: 0, deltaUploaded: 0 };
  if (!prev || typeof prev !== "object") {
    return {
      changed: true,
      isInitial: true,
      deltaVariants: curr.totalRealVariantSto,
      deltaCars: curr.carsWithTeam2027,
      deltaUploaded: curr.uploaded2027Count,
      gapsFilled: curr.gapsFilled,
      shortUpgraded: curr.shortUpgradedWithBackup,
    };
  }

  const deltaVariants = Number(curr.totalRealVariantSto || 0) - Number(prev.totalRealVariantSto || 0);
  const deltaCars = Number(curr.carsWithTeam2027 || 0) - Number(prev.carsWithTeam2027 || 0);
  const deltaUploaded = Number(curr.uploaded2027Count || 0) - Number(prev.uploaded2027Count || 0);
  const changed =
    String(prev.fingerprint || "") !== String(curr.fingerprint || "") ||
    deltaVariants !== 0 ||
    deltaCars !== 0 ||
    deltaUploaded !== 0 ||
    Number(curr.gapsFilled || 0) > Number(prev.gapsFilled || 0) ||
    Number(curr.shortUpgradedWithBackup || 0) > Number(prev.shortUpgradedWithBackup || 0);

  return {
    changed,
    isInitial: false,
    deltaVariants,
    deltaCars,
    deltaUploaded,
    gapsFilled: Number(curr.gapsFilled || 0),
    shortUpgraded: Number(curr.shortUpgradedWithBackup || 0),
  };
}

/**
 * Builds a clean, compact Discord embed for `#setups` or `/novedades-setups`.
 * Never starts content or title with an emoji; wraps URLs in <...>.
 */
export function buildSetupsUpdatePayload({ snapshot, diff = null, lang = "es", origin = "https://muntru.me", isCommand = false }) {
  const isEn = String(lang || "es").toLowerCase().startsWith("en");
  const isCa = String(lang || "").toLowerCase() === "ca";
  const baseOrigin = String(origin || "https://muntru.me").replace(/\/+$/, "");
  const variantsStr = (snapshot?.variants || VARIANTS).map((v) => `\`${v}\``).join("  ");
  const tracksStr = (snapshot?.activeTracks || []).join(" · ") || (isEn ? "week schedule unknown" : "calendario de la semana desconocido");
  const carsPreview = (snapshot?.gt3Cars || []).length
    ? snapshot.gt3Cars.join(" · ")
    : "GT3 & Road 2027 S1";

  const deltaParts = [];
  if (diff && !diff.isInitial) {
    if (diff.deltaVariants > 0) deltaParts.push(`+${diff.deltaVariants} .sto`);
    if (diff.deltaCars > 0) deltaParts.push(`+${diff.deltaCars} ${isEn ? "cars" : (isCa ? "cotxes" : "coches")}`);
    if (diff.gapsFilled > 0) deltaParts.push(`${diff.gapsFilled} ${isEn ? "gaps filled" : (isCa ? "buits coberts" : "huecos cubiertos")}`);
    if (diff.shortUpgraded > 0) deltaParts.push(`${diff.shortUpgraded} ${isEn ? "upgraded" : (isCa ? "millorats" : "mejorados")}`);
  }
  const deltaLine = deltaParts.length
    ? (isEn ? `New in this batch: **${deltaParts.join(" · ")}**` : (isCa ? `Novetats en aquest lot: **${deltaParts.join(" · ")}**` : `Novedades en este lote: **${deltaParts.join(" · ")}**`))
    : (isEn
      ? `Active batch verified: **${snapshot.totalRealVariantSto}** setups across **${snapshot.carsWithTeam2027}** cars.`
      : (isCa ? `Lot actiu verificat: **${snapshot.totalRealVariantSto}** setups en **${snapshot.carsWithTeam2027}** cotxes.` : `Lote activo verificado: **${snapshot.totalRealVariantSto}** setups en **${snapshot.carsWithTeam2027}** coches.`));

  const title = isCommand
    ? (isEn ? `Latest Setups Batch · ${snapshot.season}` : (isCa ? `Últim lot de setups · ${snapshot.season}` : `Último lote de setups · ${snapshot.season}`))
    : (isEn ? `Setups Update Ready in Garage 61 · ${snapshot.season}` : (isCa ? `Actualització de setups a punt a Garage 61 · ${snapshot.season}` : `Actualización de setups lista en Garage 61 · ${snapshot.season}`));

  const syncSteps = isEn
    ? "Open **Garage 61 Telemetry Agent** -> `Settings -> Setup Sync -> Muntrume Motorsport` and keep the agent running in the background to download the new variants automatically."
    : (isCa ? "Obre **Garage 61 Telemetry Agent** -> `Settings -> Setup Sync -> Muntrume Motorsport` i deixa'l obert en segon pla per descarregar les noves variants automàticament." : "Abre **Garage 61 Telemetry Agent** -> `Settings -> Setup Sync -> Muntrume Motorsport` y déjalo abierto en segundo plano para descargar las nuevas variantes automáticamente.");

  const embed = {
    title,
    description: deltaLine,
    color: 0x0EA5E9,
    fields: [
      {
        name: isEn ? "Updated Tracks & Variants" : (isCa ? "Circuits i variants disponibles" : "Circuitos y variantes disponibles"),
        value: `${tracksStr}\n${isEn ? "Variants:" : (isCa ? "Variants:" : "Variantes:")} ${variantsStr} (${isEn ? "Qualy · Race · Endurance · Wet" : (isCa ? "Qualy · Cursa · Endurance · Moll" : "Qualy · Carrera · Endurance · Mojado")})`,
        inline: false,
      },
      {
        name: isEn ? `GT3 & Road Coverage (${snapshot.carsWithTeam2027} cars)` : (isCa ? `Cobertura GT3 i Road (${snapshot.carsWithTeam2027} cotxes)` : `Cobertura GT3 y Road (${snapshot.carsWithTeam2027} coches)`),
        value: carsPreview,
        inline: false,
      },
      {
        name: isEn ? "How to Receive Them in Garage 61" : (isCa ? "Com rebre'ls a Garage 61" : "Cómo recibirlos en Garage 61"),
        value: syncSteps,
        inline: false,
      },
      {
        name: isEn ? "Web & Calendar" : (isCa ? "Web i calendari" : "Web y calendario"),
        value: `<${baseOrigin}/setups/> · <${baseOrigin}/calendar/> · <${baseOrigin}/bop/>`,
        inline: false,
      },
    ],
    footer: {
      text: isEn
        ? `Muntru Bot · Batch #${snapshot.fingerprint} · Garage 61 uploaded: ${snapshot.uploaded2027Count}`
        : (isCa ? `Muntru Bot · Lot #${snapshot.fingerprint} · Pujats a Garage 61: ${snapshot.uploaded2027Count}` : `Muntru Bot · Lote #${snapshot.fingerprint} · Subidos en Garage 61: ${snapshot.uploaded2027Count}`),
    },
    timestamp: new Date().toISOString(),
  };

  return {
    content: isCommand
      ? (isEn ? `Latest ${snapshot.season} setups batch ready for Garage 61.` : (isCa ? `Últim lot de setups ${snapshot.season} a punt a Garage 61.` : `Último lote de setups ${snapshot.season} listo en Garage 61.`))
      : (isEn ? `New ${snapshot.season} setup variants ready in Garage 61.` : (isCa ? `Noves variants de setups ${snapshot.season} a punt a Garage 61.` : `Nuevas variantes de setups ${snapshot.season} listas en Garage 61.`)),
    embeds: [embed],
    flags: 4,
    allowed_mentions: { parse: [] },
  };
}

/**
 * Checks snapshot diff against DO/local JSON storage (0 D1) and posts once to `#setups` if changed.
 */
export async function maybeNotifySetupsUpdate({
  env = {},
  api,
  store,
  snapshot,
  force = false,
  dryRun = false,
  now = new Date(),
}) {
  const storageKey = "setups_audit_last_snapshot";
  const prev = store ? await store.get(storageKey) : null;
  const diff = diffSetupsSnapshots(prev, snapshot);

  if (!force && !diff.changed) {
    return { ok: true, skipped: true, reason: "no_changes", fingerprint: snapshot.fingerprint, prev };
  }

  const channelId = String(
    env.SETUPS_UPDATES_CHANNEL_ID ||
    env.DISCORD_CH_FIXED_SETUPS ||
    env.AUTOSORT?.targets?.setups ||
    CHANNEL_ROUTES.setups
  ).trim();
  if (isAutomatedPostBlocked(channelId, env)) {
    return { ok: true, skipped: true, reason: "blocked_in_general", fingerprint: snapshot.fingerprint, channelId };
  }

  const payload = buildSetupsUpdatePayload({
    snapshot,
    diff,
    lang: env.SETUPS_UPDATES_LANG || "es",
    origin: env.PUBLIC_SITE_ORIGIN || "https://muntru.me",
    isCommand: false,
  });

  if (dryRun || !channelId) {
    return { ok: true, dryRun: true, diff, channelId, fingerprint: snapshot.fingerprint, payload };
  }

  const res = await api("POST", `/channels/${channelId}/messages`, payload);
  const record = {
    ...snapshot,
    notifiedAt: (now instanceof Date ? now : new Date()).toISOString(),
    channelId,
    status: res?.status || 0,
    messageId: res?.data?.id || null,
  };
  if (res?.ok && store) {
    await store.put(storageKey, record);
    await store.put("setups_last_batch_summary", { snapshot: record, diff });
  }
  return { ok: Boolean(res?.ok), skipped: false, diff, ...record };
}

/**
 * Fast-path handler for `/novedades-setups` (mobile & desktop, server & DM, < 5 ms, 0 D1).
 */
export function handleNovedadesSetupsInteraction(interaction, snapshot, env = {}) {
  if (!interaction || interaction.type !== 2 || interaction?.data?.name !== "novedades-setups") return null;
  const lang = resolveInteractionLang(interaction);
  const payload = buildSetupsUpdatePayload({
    snapshot,
    diff: null,
    lang,
    origin: env.PUBLIC_SITE_ORIGIN || "https://muntru.me",
    isCommand: true,
  });
  return { response: { type: 4, data: payload } };
}
