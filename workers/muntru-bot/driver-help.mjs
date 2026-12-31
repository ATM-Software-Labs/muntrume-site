/**
 * Muntru Bot · Quick help for setups, overlay, BoP and skins doubts (ES/EN only, 0 D1).
 * Answers with this week's series/track when known, the driver's roles, and the exact muntru.me page.
 */
import { sendOwnerDmText } from "./owner-dm.mjs";
import { memberRoleSummary } from "./team-commands.mjs";
import { currentWeekSessions, formatWeekScopeLine, slugifyTrack, UNKNOWN_WEEK_EN, UNKNOWN_WEEK_ES } from "./week-scope.mjs";

export const HELP_BUTTON_PREFIX = "help:alberto:";
const SITE = "https://muntru.me";

const TOPICS = [
  { id: "fuel", re: /\b(fuel|combustible|litros|consumo)\b/i },
  { id: "setups", re: /\b(setup|setups|reglaje|reglajes|\.sto|garage\s*61|g61)\b/i },
  { id: "overlay", re: /\b(overlay|overlays|hud|mmt\s*sync|relative|standings)\b/i },
  { id: "bop", re: /\b(bop|balance of performance|vueltas?\s+bop|bop-?laps)\b/i },
  { id: "skins", re: /\b(skin|skins|livery|liveries|pintura|lineas?\s+amarill|yellow[-\s]?lines|trading\s+paints|subir.*(skin|livery)|upload.*(skin|livery))\b/i },
];

export function detectHelpTopic(text) {
  const s = String(text || "");
  if (!s.trim()) return null;
  for (const t of TOPICS) {
    if (t.re.test(s)) return t.id;
  }
  return null;
}

export function helpLang(text, locale) {
  const loc = String(locale || "").toLowerCase();
  if (loc.startsWith("en")) return "en";
  if (/\b(where|how do|can you|please|help)\b/i.test(String(text || ""))) return "en";
  return "es";
}

function askedTrack(text, sessions) {
  const low = String(text || "").toLowerCase();
  for (const s of sessions || []) {
    if (s.track && low.includes(String(s.track).toLowerCase().split(" ")[0])) return s;
  }
  const m = low.match(/\b(monza|spa|watkins|imola|suzuka|daytona|sebring|bathurst|nurburgring|fuji|interlagos)\b/);
  return m ? { series: "asked", track: m[1] } : null;
}

function askedCar(text) {
  const m = String(text || "").match(/\b(porsche|ferrari|bmw|mercedes|mclaren|audi|ford|chevy|chevrolet|corvette|lamborghini|acura|cadillac|aston)\b/i);
  return m ? m[1] : "";
}

export function buildHelpGuide(topic, lang = "es", ctx = {}) {
  const L = lang === "en" ? "en" : "es";
  const week = ctx.weeklyData ? currentWeekSessions(ctx.weeklyData, ctx.now || new Date()) : { known: false, sessions: [], weekNum: null };
  const roles = ctx.rolesSummary || "";
  const car = ctx.car || askedCar(ctx.text || "");
  const asked = askedTrack(ctx.text || "", week.sessions);
  const session = asked && asked.series !== "asked"
    ? asked
    : (week.sessions.find((s) => /gt3/i.test(s.series) && /\bgt3\b/i.test(ctx.text || "")) || week.sessions[0] || null);
  const track = (asked && asked.track) || (session && session.track) || "";
  const weekLine = ctx.weeklyData ? formatWeekScopeLine(ctx.weeklyData, L, ctx.now || new Date()) : (L === "en" ? UNKNOWN_WEEK_EN : UNKNOWN_WEEK_ES);
  const roleBit = roles ? (L === "en" ? "Your roles: " + roles + ". " : "Tus roles: " + roles + ". ") : "";

  if (topic === "fuel") {
    if (!track) {
      return L === "en"
        ? roleBit + "Tell me the car, track and stint length and I will estimate fuel. This week: " + weekLine
        : roleBit + "Dime coche, circuito y duracion del stint y te calculo el fuel. Esta semana: " + weekLine;
    }
    return L === "en"
      ? roleBit + "Fuel for " + (car || "your car") + " at " + track + ": use `/combustible` with minutes, lap seconds and litres/lap.\n" + weekLine + "\nBoP: <" + SITE + "/bop/>"
      : roleBit + "Fuel para " + (car || "tu coche") + " en " + track + ": usa `/combustible` con minutos, segundos de vuelta y litros/vuelta.\n" + weekLine + "\nBoP: <" + SITE + "/bop/>";
  }
  if (topic === "setups") {
    if (!week.known && !asked) {
      return L === "en" ? roleBit + UNKNOWN_WEEK_EN + " Ask with car + track, or open <" + SITE + "/setups/>." : roleBit + UNKNOWN_WEEK_ES + " Pregunta con coche + circuito, o abre <" + SITE + "/setups/>.";
    }
    const trackSlug = slugifyTrack(track);
    const page = trackSlug ? SITE + "/setups/" : SITE + "/setups/";
    const carHint = car ? car : (L === "en" ? "your GT3 car" : "tu coche GT3");
    return L === "en"
      ? roleBit + "This week's setup for " + carHint + (track ? " at " + track : "") + ": `/setup` with car and track, or `/setups-semana`.\n" + weekLine + "\nPage: <" + page + "> · Garage 61 pack Muntrume Motorsport."
      : roleBit + "Setup de esta semana para " + carHint + (track ? " en " + track : "") + ": `/setup` con coche y circuito, o `/setups-semana`.\n" + weekLine + "\nPagina: <" + page + "> · pack Garage 61 Muntrume Motorsport.";
  }
  if (topic === "overlay") {
    return L === "en"
      ? roleBit + "If the overlay is not showing: start MMT Sync, enable the widget, then check the live page.\n<" + SITE + "/overlay/> · <" + SITE + "/overlay/brands/> · <" + SITE + "/app/>\nWhich widget is missing: Standings, Relative or Fuel?"
      : roleBit + "Si el overlay no se ve: abre MMT Sync, activa el widget y revisa la pagina en vivo.\n<" + SITE + "/overlay/> · <" + SITE + "/overlay/brands/> · <" + SITE + "/app/>\nQue widget falta: Standings, Relative o Fuel?";
  }
  if (topic === "bop") {
    return L === "en"
      ? roleBit + "BoP and team laps: `/bop` and `/bop-laps`.\n" + weekLine + "\nPage: <" + SITE + "/bop/>"
      : roleBit + "BoP y vueltas del equipo: `/bop` y `/bop-laps`.\n" + weekLine + "\nPagina: <" + SITE + "/bop/>";
  }
  if (topic === "skins") {
    return L === "en"
      ? roleBit + "To upload a skin: export from the studio, then Trading Paints. Yellow-line checks are on the guide page.\nStudio: <https://skins.muntru.me/> · Guide: <" + SITE + "/skins/guide/> · Join: <" + SITE + "/join>"
      : roleBit + "Para subir una skin: exporta desde el estudio y luego Trading Paints. Las lineas amarillas estan en la guia.\nEstudio: <https://skins.muntru.me/> · Guia: <" + SITE + "/skins/guide/> · Alta: <" + SITE + "/join>";
  }
  return null;
}

export function talkButton(lang, messageId) {
  return {
    type: 1,
    components: [{
      type: 2,
      style: 1,
      custom_id: HELP_BUTTON_PREFIX + String(messageId || "0"),
      label: lang === "en" ? "Talk to Alberto" : "Hablar con Alberto",
    }],
  };
}

export function buildHelpReply({ text, locale, messageId, weeklyData = null, member = null, now = new Date() }) {
  const topic = detectHelpTopic(text);
  if (!topic) return null;
  const lang = helpLang(text, locale);
  const { langs, interests } = memberRoleSummary(member?.roles || []);
  const rolesSummary = [...langs, ...interests].join(", ");
  const guide = buildHelpGuide(topic, lang, { weeklyData, now, text, rolesSummary, car: askedCar(text) });
  if (!guide) return null;
  const uncertain = /calendario de esta semana desconocido|schedule is unknown|Dime coche|Tell me the car|Que widget|Which widget/i.test(guide);
  return {
    topic,
    lang,
    resolved: !uncertain,
    payload: {
      content: guide,
      flags: 4,
      allowed_mentions: { parse: [] },
      components: [talkButton(lang, messageId)],
    },
  };
}

export function unresolvedHelpReply({ text, locale, messageId }) {
  const lang = helpLang(text, locale);
  const content = lang === "en"
    ? "I could not match a guide for that. Which car and track is it? Or use the button and Alberto gets the message link."
    : "No he podido encajar una guia para eso. Que coche y circuito es? O usa el boton y Alberto recibe el enlace del mensaje.";
  return {
    topic: "unknown",
    lang,
    resolved: false,
    payload: {
      content,
      flags: 4,
      allowed_mentions: { parse: [] },
      components: [talkButton(lang, messageId)],
    },
  };
}

export function messageLink({ guildId, channelId, messageId }) {
  if (guildId && channelId && messageId) return "https://discord.com/channels/" + guildId + "/" + channelId + "/" + messageId;
  if (channelId && messageId) return "https://discord.com/channels/@me/" + channelId + "/" + messageId;
  return "";
}

export function twoLineSummary(text) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return "-\n-";
  const first = clean.slice(0, 90);
  const second = clean.length > 90 ? clean.slice(90, 180) : "-";
  return first + "\n" + second;
}

export function formatHelpEscalation({ link, rolesSummary, summary }) {
  return [
    "Ayuda piloto",
    "Enlace    " + (link || "-"),
    "Roles     " + (rolesSummary || "-"),
    String(summary || "-").slice(0, 200),
  ].join("\n");
}

export async function escalateHelpToOwner({
  api, env, store, guildId, channelId, messageId, member, text, now,
} = {}) {
  const { langs, interests } = memberRoleSummary(member?.roles || []);
  const rolesSummary = [...langs, ...interests].join(", ") || "-";
  const content = formatHelpEscalation({
    link: messageLink({ guildId, channelId, messageId }),
    rolesSummary,
    summary: twoLineSummary(text),
  });
  return sendOwnerDmText({ api, env, store, content, kind: "help", cooldownMs: 15_000, now });
}

export async function handleHelpButton(interaction, { api, env, store, fetchMessage = null } = {}) {
  if (!interaction || interaction.type !== 3) return null;
  const cid = String(interaction.data?.custom_id || "");
  if (!cid.startsWith(HELP_BUTTON_PREFIX)) return null;
  const messageId = cid.slice(HELP_BUTTON_PREFIX.length);
  const lang = String(interaction.locale || "").toLowerCase().startsWith("en") ? "en" : "es";
  let text = "";
  if (typeof fetchMessage === "function") {
    const msg = await fetchMessage(interaction.channel_id, messageId).catch(() => null);
    text = msg && msg.content ? String(msg.content) : "";
  }
  const dm = await escalateHelpToOwner({
    api, env, store,
    guildId: interaction.guild_id,
    channelId: interaction.channel_id,
    messageId,
    member: interaction.member,
    text: text || (lang === "en" ? "Driver asked to talk to Alberto." : "El piloto pidio hablar con Alberto."),
  });
  const content = dm && dm.ok
    ? (lang === "en" ? "Alberto has the message link." : "Alberto ya tiene el enlace del mensaje.")
    : (lang === "en" ? "Could not reach Alberto right now." : "No se pudo avisar a Alberto ahora.");
  return { response: { type: 4, data: { flags: 64, content, allowed_mentions: { parse: [] } } } };
}

export function looksLikeHelpQuestion(text) {
  const s = String(text || "");
  return Boolean(detectHelpTopic(s)) && (/\?|donde|dónde|where|como|cómo|how|ayuda|help|duda|need|busco|necesito|no se ve|not showing|upload|subir/i.test(s) || s.length < 180);
}
