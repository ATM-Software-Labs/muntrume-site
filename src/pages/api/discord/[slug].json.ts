import type { APIRoute, GetStaticPaths } from "astro";
import discordData from "../../../data/discord-channels.json";

export const prerender = true;

export const getStaticPaths: GetStaticPaths = () => {
  return discordData.channels.map((ch) => ({
    params: { slug: ch.slug },
    props: { channel: ch },
  }));
};

export const GET: APIRoute = ({ props }) => {
  const { channel } = props as { channel: (typeof discordData.channels)[number] };
  const payload = {
    ...channel,
    serverName: discordData.serverName,
    inviteUrl: discordData.inviteUrl,
    onboardingCommand: discordData.onboardingCommand,
    url: `/discord/${channel.slug}/`,
    apiUrl: `/api/discord/${channel.slug}.json`,
  };
  return new Response(JSON.stringify(payload), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
};
