/**
 * Muntru Bot · Bilingual ES/EN welcome guide + language onboarding buttons. 0 Cloudflare D1 reads.
 *
 * Live Discord IDs (guild 1188239582865661992) stay in code: wrangler vars are already at the Free-plan cap.
 * Language roles are additive: picking Español or English never removes the other language.
 * ONLY Spanish and English.
 */

export const LANGUAGE_ROLE_REASON = "Muntru language role";

export const LANGUAGE_ROLES = Object.freeze({
  es: Object.freeze({
    key: "es",
    id: "1586100222948413440",
    label: "Español",
    emoji: "🇪🇸",
    customId: "lang:es",
    channelId: "1586100230473121983",
  }),
  en: Object.freeze({
    key: "en",
    id: "1586100226240938227",
    label: "English",
    emoji: "🇬🇧",
    customId: "lang:en",
    channelId: "1586100231966171176",
  }),
});

export const WELCOME_GUIDE_IDS = Object.freeze({
  guildId: "1188239582865661992",
  welcomeChannelId: "1310642995489538168",
  welcomeMessageId: "1586092540350701700",
  rulesChannelId: "1218986853147873331",
  rolesChannelId: "1218986888275296447",
  helpChannelId: "1581462692743356499",
  generalChannelId: "1188239583478022167",
  partnersRoleId: "1586088157340766289",
  siteOrigin: "https://muntru.me",
});

export const WELCOME_GUIDE_STORAGE_KEY = "welcome_guide_message";
export const LANGUAGE_BUTTON_IDS = Object.freeze(["lang:es", "lang:en"]);

const SITE = "<" + WELCOME_GUIDE_IDS.siteOrigin + ">";
const RULES = "<#" + WELCOME_GUIDE_IDS.rulesChannelId + ">";
const ROLES = "<#" + WELCOME_GUIDE_IDS.rolesChannelId + ">";
const HELP = "<#" + WELCOME_GUIDE_IDS.helpChannelId + ">";
const GENERAL = "<#" + WELCOME_GUIDE_IDS.generalChannelId + ">";
const ES_CH = "<#" + LANGUAGE_ROLES.es.channelId + ">";
const EN_CH = "<#" + LANGUAGE_ROLES.en.channelId + ">";
const ROLE_LIST = "`iRacing`, `Endurance Team`, `Ingeniería`, `Partners`, `Fans`";

function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

function mention(id) { return "<#" + id + ">"; }

/** Public bilingual welcome-guide embed + ES / EN / Partners action row. */
export function buildWelcomeGuidePayload() {
  const embed = {
    title: "Bienvenida · Welcome | Muntrume Motorsport",
    color: 0xe1251b,
    description: [
      "Elige tu idioma para desbloquear tu canal y recibir la guía de bienvenida.",
      "Pick your language to unlock your channel and get the welcome guide.",
      "",
      "**Español** → " + ES_CH,
      "**English** → " + EN_CH,
      "",
      "**Mapa rápido · Quick map**",
      "• Normas · Rules: " + RULES,
      "• Roles: " + ROLES + " — " + ROLE_LIST,
      "• Ayuda · Help: " + HELP,
      "• Lobby compartido · Shared lobby: " + GENERAL + " (`💬┃general`)",
      "",
      "Web: " + SITE,
    ].join("\n"),
    footer: { text: "Muntrume Motorsport · ES / EN" },
  };
  const components = [{
    type: 1,
    components: [
      { type: 2, style: 1, custom_id: LANGUAGE_ROLES.es.customId, label: LANGUAGE_ROLES.es.label, emoji: { name: LANGUAGE_ROLES.es.emoji } },
      { type: 2, style: 2, custom_id: LANGUAGE_ROLES.en.customId, label: LANGUAGE_ROLES.en.label, emoji: { name: LANGUAGE_ROLES.en.emoji } },
      { type: 2, style: 3, custom_id: "selfrole:partners", label: "Partners", emoji: { name: "🤝" } },
    ],
  }];
  const payload = { content: "", embeds: [embed], components, allowed_mentions: { parse: [] } };
  return { hash: fnv1a(JSON.stringify(payload)), payload };
}

/** Localized welcome guide shown ephemerally after a language button click. */
export function buildLanguageWelcomeGuide(lang) {
  const L = lang === "en" ? "en" : "es";
  const role = LANGUAGE_ROLES[L];
  const channel = mention(role.channelId);
  if (L === "en") {
    return {
      title: "Welcome to Muntrume Motorsport",
      description: [
        "Your **English** role is on, and " + channel + " is unlocked for you.",
        "",
        "**Quick channel map**",
        "• Rules: " + RULES,
        "• Self-roles: " + ROLES + " — " + ROLE_LIST,
        "• Help: " + HELP,
        "• Shared lobby: " + GENERAL + " (`💬┃general`)",
        "",
        "Team site: " + SITE,
      ].join("\n"),
    };
  }
  return {
    title: "Bienvenido a Muntrume Motorsport",
    description: [
      "Tu rol **Español** está activo y el canal " + channel + " queda desbloqueado.",
      "",
      "**Mapa rápido de canales**",
      "• Normas: " + RULES,
      "• Roles: " + ROLES + " — " + ROLE_LIST,
      "• Ayuda: " + HELP,
      "• Lobby compartido: " + GENERAL + " (`💬┃general`)",
      "",
      "Web del equipo: " + SITE,
    ].join("\n"),
  };
}

const eph = (data) => ({ response: { type: 4, data: { flags: 64, allowed_mentions: { parse: [] }, ...data } } });

function languageGuideReply(lang) {
  const guide = buildLanguageWelcomeGuide(lang);
  return eph({
    embeds: [{ title: guide.title, description: guide.description, color: 0xe1251b }],
  });
}

/**
 * Handles `lang:es` and `lang:en` buttons. Returns null when the interaction is not ours.
 */
export async function handleLanguageOnboardingInteraction(interaction, { api } = {}) {
  if (interaction?.type !== 3) return null;
  const cid = String(interaction?.data?.custom_id || "");
  if (cid !== "lang:es" && cid !== "lang:en") return null;
  const lang = cid === "lang:en" ? "en" : "es";
  const role = LANGUAGE_ROLES[lang];
  const userId = String(interaction.member?.user?.id || interaction.user?.id || "");
  const guildId = String(interaction.guild_id || "");
  if (!guildId || !userId) {
    return eph({ content: lang === "en" ? "Use the welcome buttons inside the server." : "Usa los botones de bienvenida dentro del servidor." });
  }
  if (interaction.member?.user?.bot) {
    return eph({ content: lang === "en" ? "Bots keep their own roles." : "Los bots mantienen sus propios roles." });
  }
  if (typeof api !== "function") {
    return eph({ content: lang === "en" ? "Language role service unavailable." : "Servicio de roles de idioma no disponible." });
  }
  const current = (interaction.member?.roles || []).map(String);
  if (!current.includes(role.id)) {
    const res = await api("PUT", "/guilds/" + guildId + "/members/" + userId + "/roles/" + role.id, undefined, LANGUAGE_ROLE_REASON);
    if (!res?.ok) {
      const hint = res?.status === 403
        ? (lang === "en" ? " Staff: move the Muntru Bot role above " + role.label + "." : " Staff: sube el rol Muntru Bot por encima de " + role.label + ".")
        : "";
      return eph({
        content: (lang === "en"
          ? "Could not assign **" + role.label + "** (HTTP " + (res?.status || 0) + ")."
          : "No se pudo asignar **" + role.label + "** (HTTP " + (res?.status || 0) + ").") + hint,
      });
    }
  }
  return languageGuideReply(lang);
}

/**
 * Refresh the pinned welcome-guide message in 👋┃welcome. Never posts to #general.
 * Prefers the live pinned message id, then Durable Object storage, then a new pinned post.
 */
export async function syncWelcomeGuideMessage({ api, store, dryRun = false } = {}) {
  const channelId = WELCOME_GUIDE_IDS.welcomeChannelId;
  const knownId = WELCOME_GUIDE_IDS.welcomeMessageId;
  const { hash, payload } = buildWelcomeGuidePayload();
  if (typeof api !== "function") return { ok: false, action: "no_api", channelId };
  const prev = store ? await store.get(WELCOME_GUIDE_STORAGE_KEY) : null;
  const storedId = prev && prev.channelId === channelId && prev.messageId ? String(prev.messageId) : "";
  if (prev && prev.channelId === channelId && prev.messageId && prev.hash === hash) {
    return { ok: true, action: "unchanged", channelId, messageId: String(prev.messageId), hash };
  }
  if (dryRun) {
    return { ok: true, dryRun: true, action: "would_update", channelId, messageId: storedId || knownId, hash };
  }
  const candidates = [...new Set([knownId, storedId].filter(Boolean))];
  for (const messageId of candidates) {
    const patchRes = await api("PATCH", "/channels/" + channelId + "/messages/" + messageId, payload);
    if (patchRes?.ok) {
      const record = { channelId, messageId, hash, updatedAt: new Date().toISOString() };
      if (store) await store.put(WELCOME_GUIDE_STORAGE_KEY, record);
      return { ok: true, action: "updated", status: patchRes.status, ...record };
    }
  }
  const postRes = await api("POST", "/channels/" + channelId + "/messages", payload);
  if (!postRes?.ok || !postRes.data?.id) {
    return { ok: false, action: "post_failed", status: postRes?.status || 0, channelId };
  }
  const messageId = String(postRes.data.id);
  const pinRes = await api("PUT", "/channels/" + channelId + "/pins/" + messageId);
  const record = { channelId, messageId, hash, updatedAt: new Date().toISOString() };
  if (store) await store.put(WELCOME_GUIDE_STORAGE_KEY, record);
  return { ok: true, action: "created_and_pinned", status: postRes.status, pinStatus: pinRes?.status || 0, ...record };
}
