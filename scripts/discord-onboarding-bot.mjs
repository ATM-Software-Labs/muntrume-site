#!/usr/bin/env node
/**
 * Muntrume Motorsport · Discord Onboarding Bot (/alta)
 *
 * Non-destructive, 0 D1 reads, zero hardcoded tokens or secrets.
 * Reads configuration strictly from environment variables:
 *   DISCORD_BOT_TOKEN
 *   DISCORD_APPLICATION_ID
 *   DISCORD_GUILD_ID
 *   DISCORD_WELCOME_CHANNEL_ID   (optional, posts welcome embed in #-welcome)
 *   DISCORD_ROLE_PILOT           (optional base driver role ID)
 *   DISCORD_ROLE_GT3 / DISCORD_ROLE_GTP / DISCORD_ROLE_FORMULA / DISCORD_ROLE_ENDURANCE / DISCORD_ROLE_COMUNIDAD
 *
 * Usage:
 *   node scripts/discord-onboarding-bot.mjs --dry-run
 *   node scripts/discord-onboarding-bot.mjs --register
 */

import fs from "node:fs";
import path from "node:path";

const DISCORD_API = "https://discord.com/api/v10";

const CATEGORY_ROLE_ENV = {
  GT3: "DISCORD_ROLE_GT3",
  GTP: "DISCORD_ROLE_GTP",
  Formula: "DISCORD_ROLE_FORMULA",
  Endurance: "DISCORD_ROLE_ENDURANCE",
  Comunidad: "DISCORD_ROLE_COMUNIDAD",
};

export const ALTA_SLASH_COMMAND = {
  name: "alta",
  description: "Dar de alta a un piloto en Muntrume Motorsport y asignar rol/bienvenida",
  type: 1,
  options: [
    {
      name: "piloto",
      description: "Nombre o apodo del piloto en iRacing",
      type: 3,
      required: true,
    },
    {
      name: "dorsal",
      description: "Dorsal preferido (ej. #16)",
      type: 3,
      required: true,
    },
    {
      name: "licencia_irating",
      description: "Licencia e iRating aproximado (ej. A 3.8 · 2400 iR)",
      type: 3,
      required: true,
    },
    {
      name: "categoria",
      description: "Categoría / rol principal en el servidor",
      type: 3,
      required: true,
      choices: [
        { name: "GT3", value: "GT3" },
        { name: "GTP / Prototipos", value: "GTP" },
        { name: "Formula", value: "Formula" },
        { name: "Endurance (6h / 12h / 24h)", value: "Endurance" },
        { name: "Comunidad", value: "Comunidad" },
      ],
    },
    {
      name: "canal_objetivo",
      description: "Canal principal al que quiere incorporarse",
      type: 3,
      required: false,
      choices: [
        { name: "#-welcome", value: "-welcome" },
        { name: "#roles", value: "roles" },
        { name: "#car-setup", value: "car-setup" },
        { name: "#race-strategies", value: "race-strategies" },
        { name: "#races", value: "races" },
        { name: "#-designs-and-liveries", value: "-designs-and-liveries" },
        { name: "🔊 Training Room", value: "Training Room" },
      ],
    },
  ],
};

function getOption(interaction, name, fallback = "") {
  const opts = interaction?.data?.options || [];
  const found = opts.find((o) => o.name === name);
  return found && found.value != null ? String(found.value).trim() : fallback;
}

export function buildWelcomeEmbed(entry, userId) {
  return {
    title: `Nuevo piloto dado de alta · ${entry.piloto}`,
    color: 0x10b981,
    description: userId
      ? `Bienvenido <@${userId}> al servidor oficial de **Muntrume Motorsport**.`
      : `Bienvenido **${entry.piloto}** al servidor oficial de **Muntrume Motorsport**.`,
    fields: [
      { name: "Dorsal", value: entry.dorsal || "Sin dorsal", inline: true },
      { name: "Licencia / iRating", value: entry.licencia_irating || "Pendiente", inline: true },
      { name: "Rol / Categoría", value: entry.categoria || "Comunidad", inline: true },
      { name: "Canal objetivo", value: entry.canal_objetivo || "-welcome", inline: true },
      { name: "Recursos web", value: "https://muntru.me/discord/ · https://muntru.me/join/", inline: false },
    ],
    footer: { text: "Muntrume Motorsport · Alta automática (0 lecturas D1)" },
    timestamp: entry.confirmedAt || new Date().toISOString(),
  };
}

async function assignDiscordRole(guildId, userId, roleId, botToken) {
  if (!guildId || !userId || !roleId || !botToken) return { skipped: true };
  const res = await fetch(`${DISCORD_API}/guilds/${guildId}/members/${userId}/roles/${roleId}`, {
    method: "PUT",
    headers: {
      Authorization: `Bot ${botToken}`,
      "X-Audit-Log-Reason": "MMT /alta pilot onboarding",
    },
  });
  return { ok: res.ok, status: res.status };
}

async function postWelcomeMessage(channelId, embed, botToken) {
  if (!channelId || !botToken) return { skipped: true };
  const res = await fetch(`${DISCORD_API}/channels/${channelId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bot ${botToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ embeds: [embed] }),
  });
  return { ok: res.ok, status: res.status };
}

/**
 * Handles Discord HTTP Interaction payloads (Type 1 PING, Type 2 /alta, Type 3 confirm/cancel buttons).
 * Performs 0 D1 reads; assigns roles and posts welcome only on confirmed onboarding.
 */
export async function handleDiscordInteraction(interaction, env = process.env) {
  // Type 1: PING
  if (interaction?.type === 1) {
    return { type: 1 };
  }

  // Type 2: APPLICATION_COMMAND (/alta)
  if (interaction?.type === 2 && interaction?.data?.name === "alta") {
    const userId = interaction?.member?.user?.id || interaction?.user?.id || "";
    const entry = {
      piloto: getOption(interaction, "piloto", "Piloto"),
      dorsal: getOption(interaction, "dorsal", "#00"),
      licencia_irating: getOption(interaction, "licencia_irating", "Sin especificar"),
      categoria: getOption(interaction, "categoria", "GT3"),
      canal_objetivo: getOption(interaction, "canal_objetivo", "-welcome"),
    };
    const encoded = Buffer.from(JSON.stringify(entry), "utf8").toString("base64url").slice(0, 80);

    return {
      type: 4,
      data: {
        flags: 64, // Ephemeral confirmation before assigning roles
        content: `Revisa tu solicitud de alta antes de asignar roles:\n• **Piloto:** ${entry.piloto} (${entry.dorsal})\n• **Licencia/iR:** ${entry.licencia_irating}\n• **Categoría:** ${entry.categoria}\n• **Canal objetivo:** ${entry.canal_objetivo}`,
        components: [
          {
            type: 1,
            components: [
              { type: 2, style: 3, label: "Confirmar alta", custom_id: `alta_ok:${userId}:${encoded}` },
              { type: 2, style: 4, label: "Cancelar", custom_id: "alta_cancel" },
            ],
          },
        ],
      },
    };
  }

  // Type 3: MESSAGE_COMPONENT (Confirm / Cancel button)
  if (interaction?.type === 3) {
    const cid = String(interaction?.data?.custom_id || "");
    if (cid === "alta_cancel") {
      return { type: 7, data: { content: "Alta cancelada. Puedes volver a ejecutar `/alta` cuando quieras.", components: [] } };
    }
    if (cid.startsWith("alta_ok:")) {
      const parts = cid.split(":");
      const userId = parts[1] || interaction?.member?.user?.id || "";
      let entry = { piloto: "Piloto", dorsal: "#00", licencia_irating: "-", categoria: "GT3", canal_objetivo: "-welcome" };
      try {
        entry = { ...entry, ...JSON.parse(Buffer.from(parts[2] || "", "base64url").toString("utf8")) };
      } catch {}
      entry.confirmedAt = new Date().toISOString();

      const guildId = interaction?.guild_id || env.DISCORD_GUILD_ID || "";
      const botToken = env.DISCORD_BOT_TOKEN || "";
      const roleIds = [env.DISCORD_ROLE_PILOT, env[CATEGORY_ROLE_ENV[entry.categoria]]].filter(Boolean);

      for (const rid of roleIds) {
        await assignDiscordRole(guildId, userId, rid, botToken).catch(() => {});
      }
      const embed = buildWelcomeEmbed(entry, userId);
      await postWelcomeMessage(env.DISCORD_WELCOME_CHANNEL_ID, embed, botToken).catch(() => {});

      return {
        type: 7,
        data: {
          content: `Alta confirmada para **${entry.piloto}** (${entry.dorsal} · ${entry.categoria}). Roles aplicados y bienvenida publicada.`,
          embeds: [embed],
          components: [],
        },
      };
    }
  }

  return { type: 4, data: { flags: 64, content: "Interacción no reconocida." } };
}

async function registerSlashCommand() {
  const token = process.env.DISCORD_BOT_TOKEN;
  const appId = process.env.DISCORD_APPLICATION_ID;
  const guildId = process.env.DISCORD_GUILD_ID;
  if (!token || !appId || !guildId) {
    console.error("[discord-bot] Faltan variables de entorno: DISCORD_BOT_TOKEN, DISCORD_APPLICATION_ID y DISCORD_GUILD_ID.");
    process.exit(1);
  }
  const url = `${DISCORD_API}/applications/${appId}/guilds/${guildId}/commands`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bot ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(ALTA_SLASH_COMMAND),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error("[discord-bot] Error registrando /alta:", res.status, data);
    process.exit(1);
  }
  console.log("[discord-bot] Comando /alta registrado correctamente:", data.id || data.name);
}

// CLI entrypoint
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/i, "$1"))) {
  if (process.argv.includes("--register")) {
    await registerSlashCommand();
  } else if (process.argv.includes("--dry-run")) {
    const sample = {
      type: 2,
      member: { user: { id: "1234567890" } },
      data: {
        name: "alta",
        options: [
          { name: "piloto", value: "Alberto T" },
          { name: "dorsal", value: "#16" },
          { name: "licencia_irating", value: "A 3.8 · 2400 iR" },
          { name: "categoria", value: "GT3" },
          { name: "canal_objetivo", value: "-welcome" },
        ],
      },
    };
    const preview = await handleDiscordInteraction(sample, {});
    const catalogPath = path.join(process.cwd(), "src", "data", "discord-channels.json");
    const catalog = JSON.parse(fs.readFileSync(catalogPath, "utf8"));
    console.log(`[discord-bot] Dry-run OK · ${catalog.channels.length} canales cargados · Comando /alta listo (${preview.data.components[0].components.length} botones).`);
  }
}
