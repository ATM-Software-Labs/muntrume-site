/** Staff commands of the AutoSort feature. Registered by workers/muntru-bot/register.mjs together with the assistant commands. */
import { TARGET_LABELS } from "./classify.mjs";

export const MENU_FORWARD_NAME = "Reenviar a…";
const MANAGE_MESSAGES = "8192";
export const AUTOSORT_COMMANDS = [
  {
    name: "autosort", description: "Staff: ordenar automáticamente los mensajes mal colocados", default_member_permissions: MANAGE_MESSAGES, contexts: [0], integration_types: [0],
    options: [
      { type: 1, name: "on", description: "Activar el reenvío automático" },
      { type: 1, name: "off", description: "Desactivar el reenvío automático" },
      { type: 1, name: "status", description: "Ver estado, modo y límites" },
      { type: 1, name: "dry", description: "Modo prueba: solo anota en bot-log, no reenvía" },
      { type: 1, name: "live", description: "Modo real: reenvía una copia al canal correcto" },
    ],
  },
  { name: MENU_FORWARD_NAME, type: 3, default_member_permissions: MANAGE_MESSAGES, contexts: [0], integration_types: [0] },
];

const PERM_ADMIN = 1n << 3n, PERM_MANAGE_GUILD = 1n << 5n, PERM_MANAGE_MESSAGES = 1n << 13n;
export function isStaffMember(member) {
  try { const p = BigInt(member?.permissions || "0"); return (p & (PERM_ADMIN | PERM_MANAGE_GUILD | PERM_MANAGE_MESSAGES)) !== 0n; } catch { return false; }
}
const eph = (content, extra = {}) => ({ type: 4, data: { flags: 64, content, allowed_mentions: { parse: [] }, ...extra } });
const NO = "Solo el staff puede usar esto. · Staff only.";

export function modeText(s) {
  const m = s.mode === "live" ? "🟢 **activo (reenvía)**" : s.mode === "dry" ? "🧪 **modo prueba** (solo anota en bot-log)" : "⚫ **desactivado**";
  return "AutoSort: " + m + "\nOrigen: " + s.sources.map((c) => "<#" + c + ">").join(", ") + " · confianza mínima " + Math.round(s.threshold * 100) + " % · máx. " + s.maxPerHour + "/hora · reenviados en la última hora: " + s.forwardedLastHour + "\nLos mensajes originales nunca se borran ni se editan.";
}

/** Handles /autosort, the "Reenviar a…" message menu and its select. Returns { response, after? } or null when not ours. */
export function handleAutosortInteraction(interaction, { stub, env }) {
  const d = interaction?.data || {};
  if (interaction.type === 2 && d.name === "autosort") {
    if (!isStaffMember(interaction.member)) return { response: eph(NO) };
    const sub = d.options?.[0]?.name || "status";
    const patch = { on: { enabled: true }, off: { enabled: false }, dry: { enabled: true, dry: true }, live: { enabled: true, dry: false }, status: null }[sub];
    return {
      response: { type: 5, data: { flags: 64 } },
      after: async () => {
        const s = await stub.autosort(patch || undefined);
        await followup(interaction, env, { content: modeText(s) });
      },
    };
  }
  if (interaction.type === 2 && d.type === 3 && d.name === MENU_FORWARD_NAME) {
    if (!isStaffMember(interaction.member)) return { response: eph(NO) };
    const options = Object.entries(TARGET_LABELS).map(([value, label]) => ({ label: label.replace(/^\S+\s/, ""), value, emoji: { name: label.split(" ")[0] } }));
    return { response: eph("¿A qué canal reenvío una copia? El mensaje original no se toca.", { components: [{ type: 1, components: [{ type: 3, custom_id: "fwd:" + interaction.channel_id + ":" + d.target_id, placeholder: "Elegir canal…", options }] }] }) };
  }
  if (interaction.type === 3 && String(d.custom_id || "").startsWith("fwd:")) {
    const m = String(d.custom_id).match(/^fwd:(\d{15,22}):(\d{15,22})$/);
    if (!isStaffMember(interaction.member) || !m) return { response: eph(NO) };
    const target = d.values?.[0];
    return {
      response: { type: 6 },
      after: async () => {
        const by = "<@" + (interaction.member?.user?.id || "") + ">";
        const r = await stub.manualForward({ channelId: m[1], messageId: m[2], target, by });
        const content = r.ok ? "✅ Copia reenviada a " + (TARGET_LABELS[target] || target) + (r.url ? " · " + r.url : "") : "⚠️ No se pudo reenviar (" + r.error + ").";
        await followup(interaction, env, { content, components: [] }, "PATCH");
      },
    };
  }
  return null;
}

async function followup(interaction, env, body, method = "PATCH") {
  await fetch("https://discord.com/api/v10/webhooks/" + env.DISCORD_APPLICATION_ID + "/" + interaction.token + "/messages/@original", {
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ allowed_mentions: { parse: [] }, ...body }),
  });
}
