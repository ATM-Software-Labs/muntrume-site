/**
 * Muntrume Motorsport · Centralized Official Social & Brand Links.
 * Only verified official accounts are listed here (zero invented profiles).
 */

export const OFFICIAL_BRAND = {
  name: "Muntrume Motorsport",
  shortName: "MMT",
  website: "https://muntru.me/",
  location: "Sant Andreu, Barcelona, Catalonia, Spain",
  email: "info@muntru.me",
  legalEmail: "legal@muntru.me",
} as const;

export const OFFICIAL_SOCIAL = {
  instagram: {
    label: "Instagram",
    handle: "@muntrume.motorsport",
    url: "https://www.instagram.com/muntrume.motorsport/",
  },
  discord: {
    label: "Discord",
    handle: "Muntrume Motorsport",
    url: "https://discord.gg/ehX6B8JUtE",
  },
  garage61: {
    label: "Garage 61",
    handle: "muntrume-motorsport",
    url: "https://garage61.net/app/teams/muntrume-motorsport",
  },
  github: {
    label: "GitHub",
    handle: "ATM-Software-Labs",
    url: "https://github.com/ATM-Software-Labs/muntrume-site",
  },
} as const;

export const VERIFIED_SAME_AS: string[] = [
  OFFICIAL_SOCIAL.discord.url,
  OFFICIAL_SOCIAL.instagram.url,
  OFFICIAL_SOCIAL.garage61.url,
  OFFICIAL_SOCIAL.github.url,
  "https://github.com/ATM-Software-Labs",
  "https://forum.muntru.me/",
  "https://docs.muntru.me/",
  "https://ai.muntru.me/",
  "https://support.muntru.me/",
];
