/**
 * Muntru Bot · Server invite links. The live invite stays; any other discord.gg / discord.com/invite
 * is rewritten to the join page. gateway.discord.gg is the Discord Gateway host, not an invite.
 */

export const LIVE_DISCORD_INVITE = "https://discord.gg/AbVd6kFNzb";
export const JOIN_URL = "https://muntru.me/join";

const INVITE_RE = /https?:\/\/(?:www\.)?(?:discord\.gg|discord\.com\/invite)\/([A-Za-z0-9-]+)/gi;

export function rewriteDiscordInvites(text) {
  if (typeof text !== "string" || !text) return text;
  return text.replace(INVITE_RE, (full, code) => (String(code) === "AbVd6kFNzb" ? LIVE_DISCORD_INVITE : JOIN_URL));
}
