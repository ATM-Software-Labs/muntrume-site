/** Staff commands of the AutoSort feature. Registered by workers/muntru-bot/register.mjs together with the assistant commands. */
import { TARGET_LABELS } from "./classify.mjs";
import { buildRolesCommand } from "./self-roles.mjs";
import { buildTeammateOpinion } from "./teammate.mjs";
import { resolveInteractionLang, pickLang, ui } from "./lang.mjs";
import { TEAM_COMMANDS } from "./team-commands.mjs";
import { OWNER_OPS_COMMANDS } from "./owner-ops.mjs";

export const MENU_FORWARD_NAME = "Reenviar a…";
const MANAGE_MESSAGES = "8192";
const MANAGE_ROLES = "268435456";
const ADMINISTRATOR = "8";
export const AUTOSORT_COMMANDS = [

  {
    name: "autosort", description: "Staff: ordenar automáticamente los mensajes mal colocados", default_member_permissions: MANAGE_MESSAGES, contexts: [0], integration_types: [0],
    options: [
      { type: 1, name: "on", description: "Activar el reenvío automático" },
      { type: 1, name: "off", description: "Desactivar el reenvío automático" },
      { type: 1, name: "status", description: "Ver estado, modo y límites" },
      { type: 1, name: "dry", description: "Modo prueba: solo anota en bot-log, no reenvía" },
      { type: 1, name: "live", description: "Modo real: reenvía una copia al canal correcto" },
      { type: 1, name: "wake", description: "Despertar el bot temporalmente (se duerme solo tras inactividad)" },
      { type: 1, name: "sleep", description: "Dormir el bot ahora (cierra la conexión y cancela alarmas)" },
    ],
  },
  { name: MENU_FORWARD_NAME, type: 3, default_member_permissions: MANAGE_MESSAGES, contexts: [0], integration_types: [0] },
  {
    name: "anunciar",
    name_localizations: { "en-US": "announce", "en-GB": "announce" },
    description: "Admin: publicar anuncio bilingüe de Muntru Bot con selector ES/EN",
    description_localizations: { "en-US": "Admin: post bilingual Muntru Bot launch announcement with ES/EN selector", "en-GB": "Admin: post bilingual Muntru Bot launch announcement with ES/EN selector" },
    default_member_permissions: ADMINISTRATOR,
    contexts: [0],
    integration_types: [0],
    options: [
      { type: 7, name: "canal", description: "Canal destino (por defecto el canal actual)", required: false },
      {
        type: 3, name: "modo", description: "Vista previa (dry-run) o publicar en el canal", required: false,
        choices: [
          { name: "Vista previa (dry-run, solo para mí)", value: "dry" },
          { name: "Publicar en el canal (live)", value: "live" },
        ],
      },
    ],
  },
  {
    name: "organizar",
    name_localizations: { "en-US": "organize", "en-GB": "organize" },
    description: "Staff: revisar y estructurar archivo antiguo (#archive-*) y canales sin borrar nada",
    description_localizations: { "en-US": "Staff: review & structure archive channels and server layout non-destructively", "en-GB": "Staff: review & structure archive channels and server layout non-destructively" },
    default_member_permissions: MANAGE_MESSAGES,
    contexts: [0],
    integration_types: [0],
    options: [
      {
        type: 3, name: "modo", description: "Simulación (dry-run) o publicar embeds estructurados (live)", required: false,
        choices: [
          { name: "Simulación (dry-run)", value: "dry" },
          { name: "Publicar y registrar en #bot-log (live)", value: "live" },
        ],
      },
      {
        type: 3, name: "objetivo", description: "Qué revisar", required: false,
        choices: [
          { name: "Todo (archivo + canales)", value: "all" },
          { name: "Solo archivo (#archive-*)", value: "archive" },
          { name: "Solo auditoría de canales", value: "channels" },
        ],
      },
    ],
  },
  {
    name: "colores-roles",
    description: "Staff: aplicar paleta oficial de colores HEX a los roles del servidor",
    default_member_permissions: MANAGE_ROLES,
    contexts: [0],
    integration_types: [0],
    options: [
      {
        type: 3, name: "modo", description: "Aplicar en vivo o simular (dry-run)", required: false,
        choices: [
          { name: "Aplicar colores (live)", value: "live" },
          { name: "Simular (dry-run)", value: "dry" },
        ],
      },
    ],
  },
  {
    name: "bop",
    description: "Consultar categorías BoP multimarca (>3 fabricantes) de 2027 Season 1 (0 D1)",
    contexts: [0, 1, 2],
    integration_types: [0, 1],
    options: [
      {
        type: 3, name: "categoria", description: "Categoría road", required: false,
        choices: [
          { name: "Todas (GT3, GTP, GT4)", value: "ALL" },
          { name: "GT3 (11 marcas · GT Sprint / IMSA)", value: "GT3" },
          { name: "GTP (6 marcas · IMSA)", value: "GTP" },
          { name: "GT4", value: "GT4" },
        ],
      },
      { type: 5, name: "solo_para_mi", description: "Responder solo para mí (efímero)", required: false },
    ],
  },
  {
    name: "combustible",
    description: "Calculadora rápida de combustible para carrera o stint",
    contexts: [0, 1, 2],
    integration_types: [0, 1],
    options: [
      { type: 10, name: "minutos", description: "Duración de la carrera o stint en minutos", required: true },
      { type: 10, name: "tiempo_vuelta_seg", description: "Tiempo medio por vuelta en segundos (ej. 106.5)", required: true },
      { type: 10, name: "litros_vuelta", description: "Consumo medio por vuelta en litros (ej. 3.15)", required: true },
      { type: 10, name: "deposito_max", description: "Capacidad máxima del depósito en litros (opcional)", required: false },
      { type: 5, name: "solo_para_mi", description: "Responder solo para mí (efímero)", required: false },
    ],
  },
  {
    name: "estado-bot",
    description: "Estado de Muntru Bot y ajuste rápido de tono, frecuencia e idioma (0 D1)",
    contexts: [0, 1, 2],
    integration_types: [0, 1],
    options: [
      {
        type: 3, name: "tono", description: "Staff: personalidad del bot", required: false,
        choices: [
          { name: "Box (colega cercano)", value: "box" },
          { name: "Ingeniero (técnico/setups)", value: "ingeniero" },
          { name: "Coach (motivación/mentalidad)", value: "coach" },
          { name: "Brief (ultra corto)", value: "brief" },
        ],
      },
      {
        type: 3, name: "frecuencia", description: "Staff: frecuencia en canales permitidos", required: false,
        choices: [
          { name: "Solo menciones y DMs", value: "mentions" },
          { name: "Normal (dudas y conversación útil)", value: "normal" },
          { name: "Activa (debates y resultados)", value: "active" },
        ],
      },
      {
        type: 3, name: "idioma", description: "Staff: idioma de respuesta", required: false,
        choices: [
          { name: "Auto (ES / EN / CA)", value: "auto" },
          { name: "Español", value: "es" },
          { name: "English", value: "en" },
          { name: "Català", value: "ca" },
        ],
      },
      { type: 5, name: "solo_para_mi", description: "Responder solo para mí (efímero)", required: false },
    ],
  },
  {
    name: "pack-promo",
    description: "Pedir 1 pack promocional de setups de un coche (caduca si no aportas al equipo)",
    contexts: [0, 1, 2],
    integration_types: [0, 1],
    options: [
      {
        type: 3, name: "accion", description: "Qué quieres hacer", required: true,
        choices: [
          { name: "Pedir 1 pack por coche", value: "pedir" },
          { name: "Ver mi estado y aportes", value: "estado" },
          { name: "Renovar / desbloquear por mérito", value: "renovar" },
        ],
      },
      { type: 3, name: "coche", description: "Coche elegido (ej. Chevy Z06 GT3.R, Porsche 911 GT3 R)", required: false },
    ],
  },
  {
    name: "opina",
    description: "Opinión rápida de compañero de equipo sobre setup, ritmo o estrategia",
    contexts: [0, 1, 2],
    integration_types: [0, 1],
    options: [
      { type: 3, name: "tema", description: "Qué quieres consultar (ej. lluvia, fuel, gomas, Monza GT3)", required: true },
      { type: 5, name: "solo_para_mi", description: "Responder solo para mí (efímero)", required: false },
    ],
  },
  {
    name: "invitar",
    name_localizations: { "en-US": "invite", "en-GB": "invite" },
    description: "Admin: enviar UNA invitación (bienvenida o vuelta) por DM a una persona",
    description_localizations: { "en-US": "Admin: send ONE welcome or come-back invitation by DM to one person", "en-GB": "Admin: send ONE welcome or come-back invitation by DM to one person" },
    default_member_permissions: ADMINISTRATOR,
    contexts: [0],
    integration_types: [0],
    options: [
      { type: 6, name: "usuario", description: "Persona a invitar (una sola)", required: true },
      { type: 3, name: "tipo", description: "Bienvenida o vuelta", required: false, choices: [{ name: "Bienvenida", value: "join" }, { name: "Vuelta al equipo", value: "comeback" }] },
      { type: 3, name: "idioma", description: "Idioma (auto = según sus mensajes)", required: false, choices: [{ name: "Auto", value: "auto" }, { name: "Español", value: "es" }, { name: "English", value: "en" }] },
      { type: 3, name: "modo", description: "Vista previa o enviar", required: false, choices: [{ name: "Vista previa (solo para mí)", value: "dry" }, { name: "Enviar DM (live)", value: "live" }] },
    ],
  },
  {
    name: "niveles",
    name_localizations: { "en-US": "levels", "en-GB": "levels" },
    description: "Admin: ver el plan de desbloqueo por niveles o el nivel de una persona (no aplica nada)",
    description_localizations: { "en-US": "Admin: preview the level unlock plan or one member's level (applies nothing)", "en-GB": "Admin: preview the level unlock plan or one member's level (applies nothing)" },
    default_member_permissions: ADMINISTRATOR,
    contexts: [0],
    integration_types: [0],
    options: [
      { type: 3, name: "accion", description: "Qué ver", required: false, choices: [{ name: "Plan de permisos (dry-run)", value: "plan" }, { name: "Nivel de una persona", value: "miembro" }, { name: "Enviar resumen diario al dueño ahora", value: "resumen" }, { name: "Campaña DM: contar público (dry-run)", value: "campana" }] },
      { type: 6, name: "usuario", description: "Persona (para ver su nivel)", required: false },
    ],
  },];

// /roles: open self-selectable roles from the shared allowlist (self-roles.mjs), same as the roles channel.
AUTOSORT_COMMANDS.push(buildRolesCommand());
for (const cmd of TEAM_COMMANDS) AUTOSORT_COMMANDS.push(cmd);
for (const cmd of OWNER_OPS_COMMANDS) AUTOSORT_COMMANDS.push(cmd);

/**
 * Essential slash commands allowed in guild registration: removes duplicates/redundant aliases
 * and prevents registering the same command in both guild + global scopes (which causes 2x duplicates in Discord).
 */
export const ESSENTIAL_COMMAND_NAMES = new Set([
  "roles",
  "invitar",
  "niveles",
  "autosort",
  "anunciar",
  "organizar",
  "colores-roles",
  "bop",
  "bop-laps",
  "combustible",
  "estado-bot",
  "pack-promo",
  "opina",
  "alta",
  "semana",
  "condiciones",
  "novedades-setups",
  "radar",
  "setup",
  "calendario",
  "proxima-carrera",
  "preguntar",
  "ayuda",
  "canales",
  "perfil",
  "pista",
  "recordatorio",
  "alerts",
  "digest",
  MENU_FORWARD_NAME.toLowerCase(),
]);

export function buildDeduplicatedCommandSets(onboardingCommands = [], autosortCommands = []) {
  const seen = new Set();
  const guildPayload = [];
  for (const cmd of [...autosortCommands, ...onboardingCommands]) {
    if (!cmd || !cmd.name) continue;
    const key = String(cmd.name).trim().toLowerCase();
    if (!ESSENTIAL_COMMAND_NAMES.has(key) || seen.has(key)) continue;
    seen.add(key);
    guildPayload.push(cmd);
  }
  // Keep global list empty when syncing guild-scoped commands so Discord never shows duplicate commands.
  return { guildPayload, globalPayload: [] };
}
const PERM_ADMIN = 1n << 3n, PERM_MANAGE_GUILD = 1n << 5n, PERM_MANAGE_MESSAGES = 1n << 13n;
export function isStaffMember(member) {
  try { const p = BigInt(member?.permissions || "0"); return (p & (PERM_ADMIN | PERM_MANAGE_GUILD | PERM_MANAGE_MESSAGES)) !== 0n; } catch { return false; }
}
export function isAdminMember(member) {
  try { const p = BigInt(member?.permissions || "0"); return (p & PERM_ADMIN) !== 0n; } catch { return false; }
}
const eph = (content, extra = {}) => ({ type: 4, data: { flags: 64, content, allowed_mentions: { parse: [] }, ...extra } });
// One language per reply (resolved from the interaction): never two languages glued in the same message.
let replyLang = "es";
const T3 = (es, en, ca) => (replyLang === "ca" ? ca : replyLang === "en" ? en : es);
const NO_TEXT = () => ui("staffOnly", replyLang);
const NO_ADMIN_TEXT = () => ui("adminOnly", replyLang);

export function buildAnnouncementPayload({ origin = "https://muntru.me", botUrl = "https://bot.muntru.me", lang = "es" } = {}) {
  const site = String(origin || "https://muntru.me").replace(/\/+$/, "");
  const bot = String(botUrl || "https://bot.muntru.me").replace(/\/+$/, "");
  // Shared channel notice: short and in ONE language; the buttons open the guide privately in es / en / ca.
  const content = pickLang(lang, {
    es: ["**Muntru Bot** está activo en el servidor.", "• `/semana` · `/setups` · `/condiciones` · `/proxima-carrera` · `/ayuda`", `Guía completa (elige idioma abajo) · <${site}/setups/> · <${bot}>`],
    en: ["**Muntru Bot** is live on the server.", "• `/week` · `/setups` · `/conditions` · `/next-race` · `/help`", `Full guide (pick a language below) · <${site}/setups/> · <${bot}>`],
    ca: ["**Muntru Bot** està actiu al servidor.", "• `/semana` · `/setups` · `/condiciones` · `/proxima-carrera` · `/ayuda`", `Guia completa (tria idioma a sota) · <${site}/setups/> · <${bot}>`],
  }).join("\n");
  return {
    content,
    flags: 4, // SUPPRESS_EMBEDS
    allowed_mentions: { parse: [] },
    components: [
      {
        type: 1,
        components: [
          { type: 2, style: 1, label: "Español", custom_id: "ann_lang:es" },
          { type: 2, style: 2, label: "English", custom_id: "ann_lang:en" },
          { type: 2, style: 2, label: "Català", custom_id: "ann_lang:ca" },
        ],
      },
    ],
  };
}

export function buildLangGuidePayload(lang = "es", { origin = "https://muntru.me", botUrl = "https://bot.muntru.me" } = {}) {
  const site = String(origin || "https://muntru.me").replace(/\/+$/, "");
  const bot = String(botUrl || "https://bot.muntru.me").replace(/\/+$/, "");
  const lines = {
    es: [
      "**Muntru Bot · guía rápida** (servidor y DM)",
      "• `/semana` · `/calendario` · `/proxima-carrera` — calendario 2027 S1",
      `• \`/setups\` · \`/setups-semana\` · \`/novedades-setups\` — setups del equipo (<${site}/setups/>)`,
      "• `/condiciones` · `/bop-laps` — clima, formato y tiempos de referencia",
      "• `/preguntar` — consultas técnicas a Muntrume AI · `/perfil` — clase, coche, idioma y zona horaria",
      "• **Voz:** Paddock Lounge · Training Room · Race Room · Pit Wall 1–2 · Pit Lane AFK",
      `<${bot}> · <${site}/calendar/> · <${site}/recursos/>`,
    ],
    en: [
      "**Muntru Bot · quick guide** (server and DM)",
      "• `/week` · `/calendar` · `/next-race` — 2027 S1 schedule",
      `• \`/setups\` · \`/weekly-setups\` · \`/setup-updates\` — team setups (<${site}/setups/>)`,
      "• `/conditions` · `/bop-laps` — weather, format and reference laps",
      "• `/ask-ai` — technical questions to Muntrume AI · `/profile` — class, car, language and timezone",
      "• **Voice:** Paddock Lounge · Training Room · Race Room · Pit Wall 1–2 · Pit Lane AFK",
      `<${bot}> · <${site}/calendar/> · <${site}/recursos/>`,
    ],
    ca: [
      "**Muntru Bot · guia ràpida** (servidor i DM)",
      "• `/semana` · `/calendario` · `/proxima-carrera` — calendari 2027 S1",
      `• \`/setups\` · \`/setups-semana\` · \`/novedades-setups\` — setups de l'equip (<${site}/setups/>)`,
      "• `/condiciones` · `/bop-laps` — clima, format i temps de referència",
      "• `/preguntar` — consultes tècniques a Muntrume AI · `/perfil` — classe, cotxe, idioma i zona horària",
      "• **Veu:** Paddock Lounge · Training Room · Race Room · Pit Wall 1–2 · Pit Lane AFK",
      `<${bot}> · <${site}/calendar/> · <${site}/recursos/>`,
    ],
  };
  return { content: pickLang(lang, lines).join("\n"), flags: 68, allowed_mentions: { parse: [] } }; // 64 (ephemeral) | 4 (SUPPRESS_EMBEDS)
}

export function tasksText(ts) {
  if (!ts) return "";
  const nx = ts.nextTask ? ts.nextTask.label + " · " + ts.nextTask.at : "—";
  return "Próxima alarma: " + (ts.nextAlarm || "sin programar") + " · próxima tarea: " + nx + (ts.due && ts.due.length ? " · pendientes ahora: " + ts.due.join(", ") : "");
}

export function powerText(p) {
  if (!p) return "";
  return p.power === "active"
    ? "Conexión: **activa** · se duerme en ~" + p.sleepsInMin + " min sin mensajes en #general (inactividad " + p.idleMinutes + " min)."
    : "Conexión: **dormida** (sin bucle ni alarmas; hiberna). Despiértala con /autosort wake.";
}

export function modeText(s) {
  const m = s.mode === "live" ? "**Activo (reenvía)**" : s.mode === "dry" ? "**Modo prueba** (solo anota en bot-log)" : "**Desactivado**";
  return "AutoSort: " + m + "\nOrigen: " + s.sources.map((c) => "<#" + c + ">").join(", ") + " · confianza mínima " + Math.round(s.threshold * 100) + " % · máx. " + s.maxPerHour + "/hora · reenviados en la última hora: " + s.forwardedLastHour + "\nLos mensajes originales nunca se borran ni se editan.";
}

/** Handles /autosort, the "Reenviar a…" message menu and its select. Returns { response, after? } or null when not ours. */
export function handleAutosortInteraction(interaction, { stub, env }) {
  const d = interaction?.data || {};
  const origin = env?.PUBLIC_SITE_ORIGIN || "https://muntru.me";
  const botUrl = env?.BOT_PUBLIC_URL || env?.PUBLIC_BOT_ORIGIN || "https://bot.muntru.me";
  replyLang = resolveInteractionLang(interaction); // sync replies below use this language

  if (interaction.type === 3 && /^ann_lang:(es|en|ca)$/.test(String(d.custom_id || ""))) {
    const lang = String(d.custom_id).slice("ann_lang:".length);
    return { response: { type: 4, data: buildLangGuidePayload(lang, { origin, botUrl }) } };
  }
  if (interaction.type === 2 && d.name === "anunciar") {
    if (!isAdminMember(interaction.member)) return { response: eph(NO_ADMIN_TEXT()) };
    const opts = d.options || [];
    const get = (n) => { const o = opts.find((x) => x.name === n); return o ? o.value : undefined; };
    const mode = String(get("modo") || "dry");
    const targetChannel = String(get("canal") || interaction.channel_id || "");
    const payload = buildAnnouncementPayload({ origin, botUrl, lang: replyLang });
    if (mode !== "live") {
      return { response: { type: 4, data: { ...payload, flags: 68 } } };
    }
    return {
      response: { type: 5, data: { flags: 64 } },
      after: async () => {
        const res = stub && typeof stub.postMessage === "function"
          ? await stub.postMessage(targetChannel, payload)
          : { ok: false, status: 0 };
        const msg = res && res.ok
          ? `Anuncio bilingüe publicado en <#${targetChannel}>.`
          : `No se pudo publicar en <#${targetChannel}> (HTTP ${res ? res.status : 0}).`;
        await followup(interaction, env, { content: msg });
      },
    };
  }
  if (interaction.type === 2 && d.name === "invitar") {
    if (!isAdminMember(interaction.member)) return { response: eph(T3("Solo administradores pueden usar /invitar.", "Administrators only (/invitar).", "Només administradors poden fer servir /invitar.")) };
    const opts = d.options || [];
    const get = (n) => { const o = opts.find((x) => x.name === n); return o ? o.value : undefined; };
    const userId = String(get("usuario") || "");
    const target = d.resolved?.users?.[userId] || null;
    if (!userId || (target && target.bot)) return { response: eph(T3("Elige una persona (no un bot).", "Pick a person (not a bot).", "Tria una persona (no un bot).")) };
    const mode = String(get("modo") || "dry");
    const kind = String(get("tipo") || "") || null;
    const idioma = String(get("idioma") || "auto");
    return {
      response: { type: 5, data: { flags: 64 } },
      after: async () => {
        const res = stub && typeof stub.sendMemberInvite === "function"
          ? await stub.sendMemberInvite({ userId, member: { user: target || { id: userId } }, kind, lang: idioma === "es" || idioma === "en" ? idioma : null, source: "admin_command", dryRun: mode !== "live" })
          : { action: "skip", reason: "gateway_unavailable" };
        const head = res.action === "sent" ? "Invitación enviada por DM (única; no habrá recordatorios)."
          : res.action === "dry_run" ? "Vista previa (no enviada):"
          : "No enviada: " + ({ opted_out: "se dio de baja", already_invited: "ya recibió su única invitación", dm_unavailable: "tiene los DMs cerrados", dm_closed: "tiene los DMs cerrados", disabled: "invitaciones desactivadas" }[res.reason] || res.reason || "error") + ".";
        await followup(interaction, env, { content: (head + (res.content && res.action === "dry_run" ? "\n\n" + res.content : "")).slice(0, 1900) });
      },
    };
  }
  if (interaction.type === 2 && d.name === "niveles") {
    if (!isAdminMember(interaction.member)) return { response: eph(T3("Solo administradores pueden usar /niveles.", "Administrators only (/niveles).", "Només administradors poden fer servir /niveles.")) };
    const opts = d.options || [];
    const get = (n) => { const o = opts.find((x) => x.name === n); return o ? o.value : undefined; };
    const userId = String(get("usuario") || "");
    const action = userId ? "miembro" : String(get("accion") || "plan");
    if (action === "miembro" && !userId) return { response: eph(T3("Elige una persona con la opción usuario.", "Pick a member with the user option.", "Tria una persona amb l'opció usuari.")) };
    if (action === "campana") {
      return {
        response: { type: 5, data: { flags: 64 } },
        after: async () => {
          const res = stub && typeof stub.promoCampaignDryRun === "function" ? await stub.promoCampaignDryRun() : { ok: false, reason: "gateway_unavailable" };
          const txt = res.ok
            ? "Campaña DM (dry-run, no se envía nada): " + res.eligible + " personas elegibles de " + res.members + " miembros. Excluidos: " + Object.entries(res.excluded || {}).map(([k, v]) => k + " " + v).join(", ") + ". Interruptor: " + (res.enabled ? "activado" : "apagado") + "."
            : "No se pudo contar el público: " + (res.reason || "error") + (res.status ? " (HTTP " + res.status + ")" : "") + ".";
          await followup(interaction, env, { content: txt });
        },
      };
    }
    if (action === "resumen") {
      return {
        response: { type: 5, data: { flags: 64 } },
        after: async () => {
          const res = stub && typeof stub.runOwnerDigestNow === "function"
            ? await stub.runOwnerDigestNow({ mode: "manual" })
            : { ok: false, reason: "gateway_unavailable" };
          const txt = res.action === "sent" ? "Resumen diario enviado por privado al dueño."
            : res.reason === "disabled" ? "El resumen diario está desactivado (OWNER_DIGEST_ENABLED=0)."
            : "No se pudo enviar el resumen: " + (res.reason || "error") + ".";
          await followup(interaction, env, { content: txt });
        },
      };
    }
    const target = userId ? (d.resolved?.users?.[userId] || null) : null;
    return {
      response: { type: 5, data: { flags: 64 } },
      after: async () => {
        const res = stub && typeof stub.getUnlockPreview === "function"
          ? await stub.getUnlockPreview({ action, userId: userId || null, isBot: Boolean(target && target.bot) })
          : { content: "Gateway no disponible." };
        await followup(interaction, env, { content: String(res.content || "").slice(0, 1900) });
      },
    };
  }
  if (interaction.type === 2 && d.name === "organizar") {
    if (!isStaffMember(interaction.member)) return { response: eph(NO_TEXT()) };
    const opts = d.options || [];
    const get = (n) => { const o = opts.find((x) => x.name === n); return o ? o.value : undefined; };
    const mode = String(get("modo") || "dry");
    const scope = String(get("objetivo") || "all");
    return {
      response: { type: 5, data: { flags: 64 } },
      after: async () => {
        const r = stub && typeof stub.organizeArchive === "function"
          ? await stub.organizeArchive({ scope, dryRun: mode !== "live" })
          : { ok: false };
        const msg = r && r.ok
          ? `Organización (${r.dryRun ? "dry-run" : "live"} · ${scope}): ${r.channelsAudited} canales auditados, ${r.embedsPosted}/${r.embedsPrepared} embeds de archivo procesados (duplicados omitidos: ${r.skippedAlreadyOrganized}).`
          : "No se pudo ejecutar la organización de archivo/canales.";
        await followup(interaction, env, { content: msg });
      },
    };
  }
  if (interaction.type === 2 && d.name === "bop") {
    const opts = d.options || [];
    const get = (n) => { const o = opts.find((x) => x.name === n); return o ? o.value : undefined; };
    const cat = String(get("categoria") || "ALL").toUpperCase();
    const isPrivate = get("solo_para_mi") === true || get("ephemeral") === true;
    const rows = {
      GT3: "GT3 (11 marcas · GT Sprint `#E1251B` & IMSA `#0057B8`): Acura, Aston Martin, Audi, BMW, Chevrolet, Ferrari, Ford, Lamborghini, McLaren, Mercedes-AMG, Porsche.",
      GTP: "GTP (6 marcas · IMSA `#0057B8`): Acura, Aston Martin, BMW, Cadillac, Ferrari, Porsche.",
      GT4: "GT4 (>3 marcas · Road): Aston Martin, BMW, Ford, McLaren, Mercedes-AMG, Porsche.",
    };
    const lines = cat !== "ALL" && rows[cat]
      ? [rows[cat]]
      : [rows.GT3, rows.GTP, rows.GT4];
    return {
      response: {
        type: 4,
        data: {
          content: `BoP 2027 Season 1 (solo road multimarca A–Z):\n${lines.map((l) => `• ${l}`).join("\n")}\nDetalle completo: <${origin}/bop/>`,
          ...(isPrivate ? { flags: 64 } : {}),
          allowed_mentions: { parse: [] },
        },
      },
    };
  }
  if (interaction.type === 2 && d.name === "combustible") {
    const opts = d.options || [];
    const get = (n) => { const o = opts.find((x) => x.name === n); return o ? o.value : undefined; };
    const mins = Number(get("minutos") || 0);
    const lapRaw = get("tiempo_vuelta_seg") ?? get("tiempo_vuelta") ?? 0;
    const lapSec = typeof lapRaw === "string" && lapRaw.includes(":")
      ? (() => { const p = lapRaw.split(":"); return Number(p[0]) * 60 + Number(p[1] || 0); })()
      : Number(lapRaw || 0);
    const lPerLap = Number(get("litros_vuelta") ?? get("consumo") ?? 0);
    const tankMax = Number(get("deposito_max") ?? get("deposito") ?? 0);
    const isPrivate = get("solo_para_mi") === true || get("ephemeral") === true;
    if (!(mins > 0 && lapSec > 0 && lPerLap > 0)) {
      return { response: eph("Indica valores positivos para minutos, tiempo_vuelta_seg y litros_vuelta.") };
    }
    const baseLaps = Math.ceil((mins * 60) / lapSec);
    const safeLaps = baseLaps + 1;
    const baseLiters = +(baseLaps * lPerLap).toFixed(1);
    const safeLiters = +(safeLaps * lPerLap).toFixed(1);
    const lines = [
      `Combustible (${mins} min · ${lapSec}s/vuelta · ${lPerLap} L/vuelta):`,
      `• Vueltas estimadas: \`${baseLaps}\` (con +1 margen: \`${safeLaps}\`)`,
      `• Litros carrera: \`${baseLiters} L\` · Con margen: \`${safeLiters} L\``,
    ];
    if (tankMax > 0) {
      const stops = Math.max(0, Math.ceil(safeLiters / tankMax) - 1);
      lines.push(`• Depósito \`${tankMax} L\`: \`${stops}\` ${stops === 1 ? "parada" : "paradas"}`);
    }
    return {
      response: {
        type: 4,
        data: {
          content: lines.join("\n"),
          ...(isPrivate ? { flags: 64 } : {}),
          allowed_mentions: { parse: [] },
        },
      },
    };
  }
  if (interaction.type === 2 && d.name === "pack-promo") {
    const opts = d.options || [];
    const get = (n) => { const o = opts.find((x) => x.name === n); return o ? o.value : undefined; };
    const accion = String(get("accion") || "estado").toLowerCase();
    const coche = String(get("coche") || "").trim();
    const uid = String(interaction.member?.user?.id || interaction.user?.id || "");
    if (!uid) return { response: eph(T3("No se pudo identificar tu usuario.", "Your user could not be identified.", "No s'ha pogut identificar el teu usuari.")) };
    if (accion === "pedir" && !coche) {
      return { response: eph("Indica el coche elegido en `coche` (ej. `Chevy Z06 GT3.R` o `Porsche 911 GT3 R`).") };
    }
    if (!stub || typeof stub.handlePromoSetupsAction !== "function") {
      return { response: eph(T3("Servicio de packs promocionales no disponible.", "Promo pack service unavailable.", "Servei de packs promocionals no disponible.")) };
    }
    return {
      response: { type: 5, data: { flags: 64 } },
      after: async () => {
        const res = await stub.handlePromoSetupsAction({ userId: uid, action: accion, car: coche });
        const content = res?.message || "Estado actualizado.";
        const appId = interaction.application_id || env?.DISCORD_APPLICATION_ID;
        if (appId && interaction.token) {
          await fetch(`https://discord.com/api/v10/webhooks/${appId}/${interaction.token}/messages/@original`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
          }).catch(() => {});
        }
      },
    };
  }
  if (interaction.type === 2 && d.name === "opina") {
    const opts = d.options || [];
    const get = (n) => { const o = opts.find((x) => x.name === n); return o ? o.value : undefined; };
    const topic = String(get("tema") || "").trim();
    const isPrivate = get("solo_para_mi") === true || get("ephemeral") === true;
    return {
      response: {
        type: 4,
        data: {
          content: buildTeammateOpinion(topic, { origin }),
          ...(isPrivate ? { flags: 64 } : {}),
          allowed_mentions: { parse: [] },
        },
      },
    };
  }
  if (interaction.type === 2 && d.name === "estado-bot") {
    const opts = d.options || [];
    const get = (n) => { const o = opts.find((x) => x.name === n); return o ? o.value : undefined; };
    const isPrivate = get("solo_para_mi") === true || get("ephemeral") === true;
    const tono = get("tono");
    const frecuencia = get("frecuencia");
    const idioma = get("idioma");
    if (tono !== undefined || frecuencia !== undefined || idioma !== undefined) {
      if (!isStaffMember(interaction.member)) return { response: eph(NO_TEXT()) };
      const patch = {};
      if (tono !== undefined) patch.tone = String(tono);
      if (frecuencia !== undefined) patch.frequency = String(frecuencia);
      if (idioma !== undefined) patch.language = String(idioma);
      const after = stub && typeof stub.setBotPersona === "function" ? async () => { await stub.setBotPersona(patch); } : undefined;
      return {
        response: eph(
          `Personalidad actualizada (0 D1): tono=\`${patch.tone || "sin cambios"}\` · frecuencia=\`${patch.frequency || "sin cambios"}\` · idioma=\`${patch.language || "sin cambios"}\`.`,
        ),
        after,
      };
    }
    return {
      response: {
        type: 4,
        data: {
          content: [
            `Muntru Bot operativo (0 lecturas nuevas a Cloudflare D1).`,
            `• Ventana activa: \`08:00–01:00 Europe/Madrid\` · Comandos on-demand: \`24/7\``,
            `• Módulos: BoP Laps A–Z, Radar agrupado, AutoSort y Roles HEX`,
            `• Consola: <${botUrl}/panel> · BoP Web: <${origin}/bop/>`,
          ].join("\n"),
          ...(isPrivate ? { flags: 64 } : {}),
          allowed_mentions: { parse: [] },
        },
      },
    };
  }
  if (interaction.type === 2 && d.name === "colores-roles") {
    if (!isAdminMember(interaction.member)) return { response: eph(NO_ADMIN_TEXT()) };
    const opts = d.options || [];
    const get = (n) => { const o = opts.find((x) => x.name === n); return o ? o.value : undefined; };
    const dryRun = String(get("modo") || "live") === "dry";
    return {
      response: { type: 5, data: { flags: 64 } },
      after: async () => {
        const r = stub && typeof stub.syncRoleColors === "function"
          ? await stub.syncRoleColors({ dryRun })
          : { ok: false, error: "Método syncRoleColors no disponible." };
        if (!r?.ok) {
          await followup(interaction, env, { content: `Error al sincronizar colores: ${r?.error || "HTTP " + (r?.status || 0)}` });
          return;
        }
        const upd = (r.updated || []).map((x) => `${x.name} (${x.hex})`).join(", ") || "ninguno";
        const fail = (r.failed || []).map((x) => `${x.name}: ${x.reason}`).join(" | ") || "ninguno";
        const miss = (r.missing || []).map((x) => x.name).join(", ") || "ninguno";
        const lines = [
          `Colores de roles (${r.dryRun ? "dry-run" : "live"} · 0 D1):`,
          `• Actualizados (${(r.updated || []).length}): ${upd}`,
          `• Sin cambios (${(r.unchanged || []).length})`,
          `• No encontrados (${(r.missing || []).length}): ${miss}`,
          `• Fallidos/bloqueados por jerarquía (${(r.failed || []).length}): ${fail}`,
        ];
        await followup(interaction, env, { content: lines.join("\n").slice(0, 1900) });
      },
    };
  }
  if (interaction.type === 2 && d.name === "autosort") {
    if (!isStaffMember(interaction.member)) return { response: eph(NO_TEXT()) };
    const sub = d.options?.[0]?.name || "status";
    const patch = { on: { enabled: true }, off: { enabled: false }, dry: { enabled: true, dry: true }, live: { enabled: true, dry: false }, status: null, wake: null, sleep: null }[sub];
    return {
      response: { type: 5, data: { flags: 64 } },
      after: async () => {
        if (sub === "wake" || sub === "on") await stub.wakeTemporary("autosort_" + sub);
        if (sub === "sleep" || sub === "off") await stub.goToSleep("autosort_" + sub);
        const s = await stub.autosort(patch || undefined);
        const p = typeof stub.powerStatus === "function" ? await stub.powerStatus() : null;
        const ts = typeof stub.tasksStatus === "function" ? await stub.tasksStatus().catch(() => null) : null;
        await followup(interaction, env, { content: modeText(s) + (p ? "\n" + powerText(p) : "") + (ts ? "\n" + tasksText(ts) : "") });
      },
    };
  }
  if (interaction.type === 2 && d.type === 3 && d.name === MENU_FORWARD_NAME) {
    if (!isStaffMember(interaction.member)) return { response: eph(NO_TEXT()) };
    const options = Object.entries(TARGET_LABELS).map(([value, label]) => ({ label: label.replace(/^\S+\s/, ""), value, emoji: { name: label.split(" ")[0] } }));
    return { response: eph("¿A qué canal reenvío una copia? El mensaje original no se toca.", { components: [{ type: 1, components: [{ type: 3, custom_id: "fwd:" + interaction.channel_id + ":" + d.target_id, placeholder: "Elegir canal…", options }] }] }) };
  }
  if (interaction.type === 3 && String(d.custom_id || "").startsWith("fwd:")) {
    const m = String(d.custom_id).match(/^fwd:(\d{15,22}):(\d{15,22})$/);
    if (!isStaffMember(interaction.member) || !m) return { response: eph(NO_TEXT()) };
    const target = d.values?.[0];
    return {
      response: { type: 6 },
      after: async () => {
        const by = "<@" + (interaction.member?.user?.id || "") + ">";
        const r = await stub.manualForward({ channelId: m[1], messageId: m[2], target, by });
        const cleanTarget = String(TARGET_LABELS[target] || target).replace(/^\S+\s/, "");
        const content = r.ok ? "Copia reenviada a " + cleanTarget + (r.url ? " · <" + r.url + ">" : "") : "No se pudo reenviar (" + r.error + ").";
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
