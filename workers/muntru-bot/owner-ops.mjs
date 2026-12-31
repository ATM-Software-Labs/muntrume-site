/**
 * Small dispatcher for /alerts, /digest and the Talk to Alberto button.
 * Gateway and the Worker HTTP path both call this; storage stays in the Durable Object.
 */
import { handleAlertsInteraction, ALERTS_COMMAND } from "./owner-alerts.mjs";
import { handleDigestInteraction, DIGEST_COMMAND } from "./owner-activity-digest.mjs";
import { handleHelpButton, HELP_BUTTON_PREFIX } from "./driver-help.mjs";

export const OWNER_OPS_COMMANDS = [ALERTS_COMMAND, DIGEST_COMMAND];

export function isOwnerOpsInteraction(interaction) {
  if (!interaction) return false;
  if (interaction.type === 2) {
    const name = String(interaction.data?.name || "");
    return name === "alerts" || name === "digest";
  }
  if (interaction.type === 3) return String(interaction.data?.custom_id || "").startsWith(HELP_BUTTON_PREFIX);
  return false;
}

export async function handleOwnerOpsInteraction(interaction, ctx = {}) {
  if (!isOwnerOpsInteraction(interaction)) return null;
  if (interaction.type === 3) return handleHelpButton(interaction, ctx);
  const alerts = await handleAlertsInteraction(interaction, ctx);
  if (alerts) return alerts;
  return handleDigestInteraction(interaction, ctx);
}
