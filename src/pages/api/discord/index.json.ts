import type { APIRoute } from "astro";
import discordData from "../../../data/discord-channels.json";

export const prerender = true;

export const GET: APIRoute = () => {
  const items = discordData.channels.map((ch) => ({
    ...ch,
    url: `/discord/${ch.slug}/`,
    apiUrl: `/api/discord/${ch.slug}.json`,
    inviteUrl: discordData.inviteUrl,
  }));

  return new Response(
    JSON.stringify({
      serverName: discordData.serverName,
      inviteUrl: discordData.inviteUrl,
      onboardingCommand: discordData.onboardingCommand,
      categories: discordData.categories,
      count: items.length,
      items,
    }),
    { headers: { "Content-Type": "application/json; charset=utf-8" } }
  );
};
