/**
 * Pure builder for the /announce admin-only slash command in muntru-bot.
 * Zero extra bindings. Supports ephemeral preview before publishing.
 */

import { MUNTRUME_GREEN } from "./scheduled-announcements.mjs";

const TYPE_LABELS = Object.freeze({
  team: "TEAM · EQUIPO",
  release: "RELEASE · VERSIÓN",
  event: "EVENT · EVENTO",
  holiday: "SPECIAL · ESPECIAL",
});

export const EPHEMERAL_FLAG = 64;

export function buildAnnouncePayload(input = {}, options = {}) {
  const isAdmin = Boolean(options.isAdmin);
  if (!isAdmin) {
    return {
      ok: false,
      error: "Solo administradores pueden usar /announce.",
      flags: EPHEMERAL_FLAG,
    };
  }

  const titulo = String(input.titulo || "").trim();
  const mensajeEs = String(input.mensaje_es || "").trim();
  if (!titulo || !mensajeEs) {
    return {
      ok: false,
      error: "Faltan parámetros obligatorios: titulo y mensaje_es.",
      flags: EPHEMERAL_FLAG,
    };
  }

  const mensajeEn = String(input.mensaje_en || "").trim() || mensajeEs;
  const tipo = TYPE_LABELS[input.tipo] ? input.tipo : "team";
  const ping = input.ping === "everyone" || input.ping === "pilots" ? input.ping : "none";
  const imageUrl = String(input.imagen_url || "").trim();

  const content =
    ping === "everyone"
      ? "@everyone"
      : ping === "pilots"
        ? (options.pilotsRoleMention || "@Pilots")
        : "";

  const embed = {
    title: `[${TYPE_LABELS[tipo]}] ${titulo}`,
    description: `**ES:** ${mensajeEs}\n\n**EN:** ${mensajeEn}`,
    color: MUNTRUME_GREEN,
    footer: { text: "Muntrume Motorsport · muntru.me" },
  };
  if (imageUrl && /^https:\/\//i.test(imageUrl)) {
    embed.image = { url: imageUrl };
  }

  const preview = Boolean(options.preview ?? input.preview ?? false);
  return {
    ok: true,
    content,
    embeds: [embed],
    ...(preview ? { flags: EPHEMERAL_FLAG } : {}),
  };
}
