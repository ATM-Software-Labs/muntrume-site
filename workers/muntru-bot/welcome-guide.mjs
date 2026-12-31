/**
 * Muntru Bot · Bilingual ES/EN welcome guide + language and interest-role onboarding. 0 Cloudflare D1 reads.
 *
 * Live Discord IDs (guild 1188239582865661992) stay in code: wrangler vars are already at the Free-plan cap.
 * Language roles are additive: picking Español or English never removes the other language.
 * New members pick a language and at least one interest role before writing in general / community channels.
 * ONLY Spanish and English. Role labels are one word.
 */

import { SELF_ROLES, SELF_ROLE_REASON, evaluateSelfRole, getCachedRole, setRoleCache } from "./self-roles.mjs";

export const LANGUAGE_ROLE_REASON = "Muntru language role";
export const ONBOARD_INTEREST_ID = "onboard:interests";
export const STAFF_ROLE_ID = "1188244948546506843";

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
export const PROFILE_BUTTON_ID = "onboard:profile";
export const PROFILE_MODAL_ID = "onboard:profile-modal";
export const SKINS_ORIGIN = "https://skins.muntru.me";

const SITE = "<" + WELCOME_GUIDE_IDS.siteOrigin + ">";
const SKINS = "<" + SKINS_ORIGIN + ">";
const RULES = "<#" + WELCOME_GUIDE_IDS.rulesChannelId + ">";
const ROLES = "<#" + WELCOME_GUIDE_IDS.rolesChannelId + ">";
const HELP = "<#" + WELCOME_GUIDE_IDS.helpChannelId + ">";
const GENERAL = "<#" + WELCOME_GUIDE_IDS.generalChannelId + ">";
const ES_CH = "<#" + LANGUAGE_ROLES.es.channelId + ">";
const EN_CH = "<#" + LANGUAGE_ROLES.en.channelId + ">";
const ROLE_LIST = "`iRacing`, `Endurance`, `Ingenieria`, `Partners`, `Fans`";
export const ONBOARD_ROLE_LABELS = Object.freeze({
  iracing: "iRacing",
  endurance: "Endurance",
  setups: "Ingenieria",
  partners: "Partners",
  fan: "Fans",
});

function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

function mention(id) { return "<#" + id + ">"; }

/** Short bilingual server guide used by /guia, /onboarding test and the welcome embed. */
export function buildServerGuideText(lang = "es") {
  const en = lang === "en";
  if (en) {
    return [
      "**Muntrume Motorsport · Server guide**",
      "1. Pick **Español** or **English**, then at least one role: " + ROLE_LIST + ".",
      "2. Optional profile card: leave every field empty unless you fill it. The bot never invents a licence or car number.",
      "3. Channels: welcome, " + RULES + ", " + ROLES + ", " + HELP + ", " + GENERAL + " after language + one role.",
      "4. Rules: respect on track and in chat, no personal data in public, do not overwrite someone else's .sto files.",
      "5. Setups and BoP: " + SITE + "/setups/ · " + SITE + "/garage/ · " + SITE + "/bop/",
      "6. Commands: `/laps`, `/tracks`, `/cars`, `/onboarding test`, `/guia`.",
      "Site: " + SITE + " · Skins: " + SKINS,
    ].join("\n");
  }
  return [
    "**Muntrume Motorsport · Guía del servidor**",
    "1. Elige **Español** o **English** y al menos un rol: " + ROLE_LIST + ".",
    "2. Ficha opcional: deja cada campo vacío si no lo rellenas. El bot no inventa licencia ni dorsal.",
    "3. Canales: welcome, " + RULES + ", " + ROLES + ", " + HELP + ", " + GENERAL + " cuando idioma + un rol están activos.",
    "4. Normas: respeto en pista y en el chat, nada de datos personales en público, no pises los .sto de otra persona.",
    "5. Setups y BoP: " + SITE + "/setups/ · " + SITE + "/garage/ · " + SITE + "/bop/",
    "6. Comandos: `/laps`, `/tracks`, `/cars`, `/onboarding test`, `/guia`.",
    "Web: " + SITE + " · Skins: " + SKINS,
  ].join("\n");
}

export function buildServerGuidePayload(lang = "es") {
  return {
    embeds: [{ title: lang === "en" ? "Server guide" : "Guía del servidor", description: buildServerGuideText(lang), color: 0xe1251b }],
    allowed_mentions: { parse: [] },
  };
}

/** Empty optional profile modal. Never pre-fills licence or car number. */
export function buildProfileModal(lang = "es") {
  const en = lang === "en";
  const field = (id, label, max) => ({
    type: 1,
    components: [{
      type: 4,
      custom_id: id,
      label,
      style: 1,
      required: false,
      max_length: max,
    }],
  });
  return {
    type: 9,
    data: {
      custom_id: PROFILE_MODAL_ID,
      title: en ? "Optional profile" : "Ficha opcional",
      components: [
        field("iracing_name", en ? "iRacing name" : "Nombre iRacing", 48),
        field("license", en ? "Licence" : "Licencia", 24),
        field("dorsal", en ? "Car number" : "Dorsal", 4),
        field("car", en ? "Usual car" : "Coche habitual", 48),
      ],
    },
  };
}

export function readProfileModal(interaction) {
  const rows = interaction?.data?.components || [];
  const out = { iracing_name: "", license: "", dorsal: "", car: "" };
  for (const row of rows) {
    for (const comp of row.components || []) {
      const id = String(comp.custom_id || "");
      if (Object.prototype.hasOwnProperty.call(out, id)) out[id] = String(comp.value || "").trim();
    }
  }
  return out;
}

/** Public bilingual welcome-guide embed + 3 buttons and optional profile. */
export function buildWelcomeGuidePayload() {
  const embed = {
    title: "Bienvenida · Welcome | Muntrume Motorsport",
    color: 0xe1251b,
    description: [
      "Tres botones: Español, English o Ficha opcional. Luego elige al menos un rol.",
      "Three buttons: Español, English or optional profile. Then pick at least one role.",
      "",
      "**Español** → " + ES_CH,
      "**English** → " + EN_CH,
      "",
      "**Mapa rápido · Quick map**",
      "• Normas · Rules: " + RULES,
      "• Roles: " + ROLES + " — " + ROLE_LIST,
      "• Ayuda · Help: " + HELP,
      "• Lobby compartido · Shared lobby: " + GENERAL + " (`💬┃general`) — se abre al terminar este paso · opens after this step",
      "",
      "Web: " + SITE,
      "Skins: " + SKINS,
      "Guía · Guide: `/guia` · `/onboarding test`",
    ].join("\n"),
    footer: { text: "Muntrume Motorsport · ES / EN" },
  };
  const components = [
    {
      type: 1,
      components: [
        { type: 2, style: 1, custom_id: LANGUAGE_ROLES.es.customId, label: LANGUAGE_ROLES.es.label, emoji: { name: LANGUAGE_ROLES.es.emoji } },
        { type: 2, style: 2, custom_id: LANGUAGE_ROLES.en.customId, label: LANGUAGE_ROLES.en.label, emoji: { name: LANGUAGE_ROLES.en.emoji } },
        { type: 2, style: 2, custom_id: PROFILE_BUTTON_ID, label: "Ficha" },
      ],
    },
    {
      type: 1,
      components: [{
        type: 3,
        custom_id: ONBOARD_INTEREST_ID,
        min_values: 1,
        max_values: SELF_ROLES.length,
        placeholder: "Roles · iRacing / Endurance / Ingenieria / Partners / Fans",
        options: SELF_ROLES.map((r) => ({
          label: ONBOARD_ROLE_LABELS[r.key] || r.label,
          value: r.key,
          description: String(r.es || "").slice(0, 100),
        })),
      }],
    },
  ];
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
        "Next: pick at least one interest role below. General opens after language + one role.",
        "",
        "**Quick channel map**",
        "• Rules: " + RULES,
        "• Self-roles: " + ROLES + " — " + ROLE_LIST,
        "• Help: " + HELP,
        "• Shared lobby: " + GENERAL + " (`💬┃general`)",
        "",
        "Team site: " + SITE,
        "Skins: " + SKINS,
        "Guide: `/guia` · `/onboarding test`",
      ].join("\n"),
    };
  }
  return {
    title: "Bienvenido a Muntrume Motorsport",
    description: [
      "Tu rol **Español** está activo y el canal " + channel + " queda desbloqueado.",
      "Siguiente: elige al menos un rol de interés. General se abre con idioma + un rol.",
      "",
      "**Mapa rápido de canales**",
      "• Normas: " + RULES,
      "• Roles: " + ROLES + " — " + ROLE_LIST,
      "• Ayuda: " + HELP,
      "• Lobby compartido: " + GENERAL + " (`💬┃general`)",
      "",
      "Web del equipo: " + SITE,
      "Skins: " + SKINS,
      "Guía: `/guia` · `/onboarding test`",
    ].join("\n"),
  };
}

const eph = (data) => ({ response: { type: 4, data: { flags: 64, allowed_mentions: { parse: [] }, ...data } } });

function interestSelectRow() {
  return {
    type: 1,
    components: [{
      type: 3,
      custom_id: ONBOARD_INTEREST_ID,
      min_values: 1,
      max_values: SELF_ROLES.length,
      placeholder: "Roles · iRacing / Endurance / Ingenieria / Partners / Fans",
      options: SELF_ROLES.map((r) => ({
        label: ONBOARD_ROLE_LABELS[r.key] || r.label,
        value: r.key,
        description: String(r.es || "").slice(0, 100),
      })),
    }],
  };
}

function languageGuideReply(lang) {
  const guide = buildLanguageWelcomeGuide(lang);
  return eph({
    embeds: [{ title: guide.title, description: guide.description, color: 0xe1251b }],
    components: [interestSelectRow()],
  });
}

export function memberRoleIds(member) {
  return (member?.roles || []).map(String);
}

export function hasLanguageRole(roles = []) {
  const set = new Set((roles || []).map(String));
  return set.has(LANGUAGE_ROLES.es.id) || set.has(LANGUAGE_ROLES.en.id);
}

export function hasInterestRole(roles = []) {
  const set = new Set((roles || []).map(String));
  return SELF_ROLES.some((r) => set.has(r.id));
}

export function isStaffMember(member) {
  const roles = memberRoleIds(member);
  if (roles.includes(STAFF_ROLE_ID)) return true;
  try { return (BigInt(member?.permissions || 0) & 8n) !== 0n; } catch { return false; }
}

/** Language + at least one interest role. Staff and bots skip the gate. */
export function hasCompletedOnboarding(member) {
  if (!member || member.user?.bot) return true;
  if (isStaffMember(member)) return true;
  const roles = memberRoleIds(member);
  return hasLanguageRole(roles) && hasInterestRole(roles);
}

export const GATED_CHANNEL_IDS = Object.freeze([
  WELCOME_GUIDE_IDS.generalChannelId,
  LANGUAGE_ROLES.es.channelId,
  LANGUAGE_ROLES.en.channelId,
  "1581462690357051534", // offtopic
  "1310645684059504640", // liveries
  "1310645521664311328", // clips
]);

export function isGatedChannel(channelId) {
  return GATED_CHANNEL_IDS.includes(String(channelId || ""));
}

export function onboardingReminder(lang = "es") {
  return lang === "en"
    ? "Pick **English** or **Español** and at least one role (iRacing, Endurance, Ingenieria, Partners, Fans) in <#" + WELCOME_GUIDE_IDS.welcomeChannelId + "> before writing here."
    : "Elige **Español** o **English** y al menos un rol (iRacing, Endurance, Ingenieria, Partners, Fans) en <#" + WELCOME_GUIDE_IDS.welcomeChannelId + "> antes de escribir aquí.";
}

/**
 * Deletes a gated-channel message from a member who has not finished onboarding, then DMs a reminder.
 * Never acts on bots, webhooks, staff, welcome/roles channels, or completed members.
 */
export async function enforceOnboardingGate(msg, { api, env = {} } = {}) {
  if (!msg || msg.author?.bot || msg.webhook_id) return { ok: true, skipped: true, reason: "bot" };
  if (!isGatedChannel(msg.channel_id)) return { ok: true, skipped: true, reason: "channel" };
  if (hasCompletedOnboarding(msg.member || { roles: [], user: msg.author })) return { ok: true, skipped: true, reason: "complete" };
  if (typeof api !== "function") return { ok: false, reason: "no_api" };
  const lang = memberRoleIds(msg.member).includes(LANGUAGE_ROLES.en.id) ? "en" : "es";
  if (msg.id && msg.channel_id) {
    await api("DELETE", "/channels/" + msg.channel_id + "/messages/" + msg.id).catch(() => null);
  }
  const userId = String(msg.author?.id || "");
  if (userId) {
    const dm = await api("POST", "/users/@me/channels", { recipient_id: userId }).catch(() => null);
    const dmId = dm && dm.ok && dm.data && dm.data.id ? String(dm.data.id) : "";
    if (dmId) {
      await api("POST", "/channels/" + dmId + "/messages", { content: onboardingReminder(lang), allowed_mentions: { parse: [] } }).catch(() => null);
    }
  }
  return { ok: true, action: "gated", userId };
}

/**
 * Handles `lang:es` and `lang:en` buttons. Returns null when the interaction is not ours.
 */
export async function handleInterestOnboardingInteraction(interaction, { api, env = {} } = {}) {
  if (interaction?.type !== 3) return null;
  const cid = String(interaction?.data?.custom_id || "");
  if (cid !== ONBOARD_INTEREST_ID) return null;
  const values = Array.isArray(interaction?.data?.values) ? interaction.data.values.map(String) : [];
  const userId = String(interaction.member?.user?.id || interaction.user?.id || "");
  const guildId = String(interaction.guild_id || "");
  const lang = memberRoleIds(interaction.member).includes(LANGUAGE_ROLES.en.id) ? "en" : "es";
  if (!guildId || !userId) {
    return eph({ content: lang === "en" ? "Use the welcome menu inside the server." : "Usa el menú de bienvenida dentro del servidor." });
  }
  if (interaction.member?.user?.bot) {
    return eph({ content: lang === "en" ? "Bots keep their own roles." : "Los bots mantienen sus propios roles." });
  }
  if (typeof api !== "function") {
    return eph({ content: lang === "en" ? "Role service unavailable." : "Servicio de roles no disponible." });
  }
  if (!values.length) {
    return eph({ content: lang === "en" ? "Pick at least one role." : "Elige al menos un rol." });
  }
  const rolesRes = await api("GET", "/guilds/" + guildId + "/roles");
  if (rolesRes?.ok && Array.isArray(rolesRes.data)) setRoleCache(guildId, rolesRes.data);
  const current = memberRoleIds(interaction.member);
  const added = [];
  for (const key of values) {
    const entry = SELF_ROLES.find((r) => r.key === key);
    if (!entry) continue;
    const ev = evaluateSelfRole(entry.id, { env, roleMeta: getCachedRole(guildId, entry.id), action: "add" });
    if (!ev.ok) continue;
    if (current.includes(entry.id)) { added.push(ONBOARD_ROLE_LABELS[entry.key] || entry.label); continue; }
    const res = await api("PUT", "/guilds/" + guildId + "/members/" + userId + "/roles/" + entry.id, undefined, SELF_ROLE_REASON);
    if (res?.ok) added.push(ONBOARD_ROLE_LABELS[entry.key] || entry.label);
  }
  if (!added.length) {
    return eph({ content: lang === "en" ? "Could not assign those roles." : "No se pudieron asignar esos roles." });
  }
  const ready = hasLanguageRole(current) && (hasInterestRole(current) || added.length);
  const done = lang === "en"
    ? "Roles on: **" + added.join("**, **") + "**." + (ready && hasLanguageRole(current) ? " You can write in general." : " Now pick Español or English.")
    : "Roles activos: **" + added.join("**, **") + "**." + (ready && hasLanguageRole(current) ? " Ya puedes escribir en general." : " Ahora elige Español o English.");
  return eph({ content: done });
}

export function handleOnboardingTestInteraction(interaction) {
  if (interaction?.type !== 2 || interaction?.data?.name !== "onboarding") return null;
  const sub = interaction?.data?.options?.[0]?.name || "";
  if (sub && sub !== "test") return null;
  const lang = memberRoleIds(interaction.member).includes(LANGUAGE_ROLES.en.id) ? "en" : "es";
  const done = hasCompletedOnboarding(interaction.member || { roles: [], user: interaction.user });
  const status = lang === "en"
    ? (done ? "Onboarding is complete for this member." : "Onboarding is still open: pick a language and at least one role.")
    : (done ? "El onboarding de este miembro está completo." : "El onboarding sigue abierto: elige idioma y al menos un rol.");
  return {
    response: {
      type: 4,
      data: {
        flags: 64,
        content: status + "\n\n" + buildServerGuideText(lang),
        allowed_mentions: { parse: [] },
      },
    },
  };
}

export function handleGuideCommandInteraction(interaction) {
  if (interaction?.type !== 2) return null;
  const name = String(interaction?.data?.name || "");
  if (name !== "guia" && name !== "guide") return null;
  const lang = memberRoleIds(interaction.member).includes(LANGUAGE_ROLES.en.id) ? "en" : "es";
  return { response: { type: 4, data: { flags: 64, ...buildServerGuidePayload(lang) } } };
}

export async function handleLanguageOnboardingInteraction(interaction, { api, env = {} } = {}) {
  const testOut = handleOnboardingTestInteraction(interaction);
  if (testOut) return testOut;
  const guideOut = handleGuideCommandInteraction(interaction);
  if (guideOut) return guideOut;
  if (interaction?.type === 5 && String(interaction?.data?.custom_id || "") === PROFILE_MODAL_ID) {
    const lang = memberRoleIds(interaction.member).includes(LANGUAGE_ROLES.en.id) ? "en" : "es";
    const profile = readProfileModal(interaction);
    const filled = Object.entries(profile).filter(([, v]) => v);
    if (!filled.length) {
      return eph({ content: lang === "en" ? "Profile left empty. Nothing was invented." : "Ficha vacía. No se ha inventado ningún dato." });
    }
    const lines = filled.map(([k, v]) => k + ": " + v);
    return eph({ content: (lang === "en" ? "Profile saved as typed:\n" : "Ficha guardada tal cual:\n") + lines.join("\n") });
  }
  const interest = await handleInterestOnboardingInteraction(interaction, { api, env });
  if (interest) return interest;
  if (interaction?.type !== 3) return null;
  const cid = String(interaction?.data?.custom_id || "");
  if (cid === PROFILE_BUTTON_ID) {
    const lang = memberRoleIds(interaction.member).includes(LANGUAGE_ROLES.en.id) ? "en" : "es";
    return { response: buildProfileModal(lang) };
  }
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
