/**
 * Gateway Durable Object: one Discord Gateway WebSocket so Muntru Bot shows online ("Watching muntru.me").
 * Intents: GUILDS + GUILD_MESSAGES + MESSAGE_CONTENT (AutoSort needs to read new messages). Heartbeats are driven by the DO alarm; session_id/seq are persisted so a reconnect RESUMEs.
 * AutoSort (see autosort.mjs): forwards a COPY of misplaced messages; originals are never deleted or edited.
 */
import { DurableObject } from "cloudflare:workers";
import { createSorter } from "./autosort.mjs";
import { createAssistant, createMemoryStore, createSiteData } from "../../scripts/discord-assistant.mjs";
import { cacheDisk } from "./node-io.worker.mjs";
import { createInactivityWatcher } from "../../discord-bot/inactivity-watcher.mjs";
import { createMemberEngagement } from "../../discord-bot/member-engagement.mjs";
import { createDailyDigest } from "./daily-digest.mjs";
import { runSeedChannels } from "./seed-channels.mjs";
import { createAiFeedbackLoop } from "./ai-feedback-loop.mjs";
import { handleDiscordInteraction, ALL_COMMANDS as ONBOARDING_COMMANDS } from "../../scripts/discord-onboarding-bot.mjs";
import { handleRacesTranslateInteraction } from "./races-translate.mjs";
import { handleAutosortInteraction, AUTOSORT_COMMANDS, buildDeduplicatedCommandSets } from "./commands.mjs";
import { syncRegisteredCommands } from "./command-sync.mjs";
import { runArchiveOrganizer, auditChannelUtility } from "./archive-organizer.mjs";
import { stripLeadingEmoji } from "../../discord-bot/inactivity-watcher.mjs";
import { maybeSendWeeklyBriefing, handleSemanaBriefingInteraction } from "./weekly-briefing.mjs";
import weeklyBriefingData from "virtual:weekly-briefing-data";
import { maybeNotifySetupsUpdate, handleNovedadesSetupsInteraction } from "./setup-updates.mjs";
import setupsUpdatesSnapshot from "virtual:setups-updates-snapshot";
import { runRadarCycle, handleRadarInteraction } from "./radar.mjs";
import { buildRadarSourcesConfig } from "./radar-sources.mjs";
import raceForumFeed from "virtual:race-forum-feed";
import { runServerHealthAudit } from "./server-health.mjs";
import { auditGuildRoles, consolidateGuildRoles, syncGuildRoleColors, PROTECTED_ROLES } from "./roles-manager.mjs";
import { applyProgressiveAccess } from "./progressive-access.mjs";
import { handleSelfRoleInteraction, guardSelfRoleWrite, setRoleCache } from "./self-roles.mjs";
import { handleLanguageOnboardingInteraction, syncWelcomeGuideMessage, enforceOnboardingGate } from "./welcome-guide.mjs";
import { patchGarage61LapMessage } from "./garage61.mjs";
import { handleCondicionesInteraction } from "./event-conditions.mjs";
import eventConditionsData from "virtual:event-conditions-data";
import { handleTeamCommandInteraction } from "./team-commands.mjs";
import { maybeSendWeeklyLapsRecap } from "./weekly-laps-recap.mjs";
import { isGeneralChannel, canReplyToGeneralMention, sanitizeBotText, CHANNEL_ROUTES } from "./channel-policy.mjs";
import { syncBopLapsTable, handleBopLapsInteraction, handleBopLapsAutocomplete } from "./bop-laps.mjs";
import { runFullGeneralMaintenance } from "./general-cleanup-and-archive.mjs";
import { getActiveWindowStatus } from "./schedule-window.mjs";
import { idleMs, isActivityMessage, hasRecentActivity, shouldSleep, sleepsInMs } from "./idle-sleep.mjs";
import { planTasks, madridHourToday, TASK_DEFS } from "./task-schedule.mjs";
import {
  pickTeammateReaction,
  canReactInChannel,
  pickMilestoneComment,
  pickRaceOutcomeReply,
  pickUnmentionedReply,
  sendHumanReply,
  buildTeammateOpinion,
  isTeammateOpinionPrompt,
  createQuestionRescueTracker,
  runAutonomousPulse,
} from "./teammate.mjs";
import { processIracingProtest } from "./iracing-protest.mjs";
import { createChatReposter } from "./chat-reposter.mjs";
import { publishLiveryToDesigns } from "./liveries-sync.mjs";
import { createUnlockTracker, collectBotIds, guardBotDenyWrite, buildUnlockPlan, applyUnlockPlan, grantLevelRole, checkBotRequirements, formatPlanSummary, formatMemberLevel } from "./channel-unlocks.mjs";
import { ROLES, ROLE_BEHAVIOR, createChannelMeta, resolveChannelRole, guardDiscordWrite, enforceEphemeralInGeneral } from "./channel-roles.mjs";
import { buildSetupDiagnosis, buildSetupRequestReply, createG61Queue, detectSetupIssues, isSetupRequest } from "./setup-doctor.mjs";
import { createTeamReposter } from "./team-reposter.mjs";
import { createPhrasePicker } from "./team-voice.mjs";
import { createInviteRegistry, guardOptOutWrite, handleOptOutMessage, sendInvite, detectPromoQuestion, buildPromoReply, canPromoInRole } from "./invite-flow.mjs";
import { recordRaceReport, summarizeRaceReports } from "./race-summaries.mjs";
import { maybeTriggerNewsletter, newsletterTriggerStatus } from "./newsletter-trigger.mjs";
import { createPromoCampaign } from "./promo-campaign.mjs";
import { createOwnerCounters, classifySelfRoleReply, listDisabledFeatures, runOwnerDigest } from "./owner-digest.mjs";
import { handleOwnerOpsInteraction, isOwnerOpsInteraction } from "./owner-ops.mjs";
import { alertOnboardingComplete, notePendingOnboarding, sweepStaleOnboarding, alertLapsFailure, alertNewTeamRecords, afterOnboardingRoles, displayNameOf, favouriteCategoryOf, languageOfRoles } from "./owner-alerts.mjs";
import { runActivityDigest, loadDigestSettings, recordOnboardedPilot, recordNewLaps, recordBopOrBuildChange, DIGEST_LAST_KEY } from "./owner-activity-digest.mjs";
import { runSiteHealthWatch } from "./site-health.mjs";
import { formatWeekScopeLine } from "./week-scope.mjs";
import { buildHelpReply, looksLikeHelpQuestion, unresolvedHelpReply, escalateHelpToOwner } from "./driver-help.mjs";
import { hasCompletedOnboarding } from "./welcome-guide.mjs";
import { isOptOutMessage, recordOptOut, detectOutreachLang } from "./outreach-optout.mjs";
import { createCachedDoStore, createAlarmScheduler } from "./do-budget.mjs";
import { createConversationEngine, normalizeBotPersona, parseAndComputeNaturalFuel, buildQuickDebrief, buildPreStintBrief, buildQuickSetupHelp } from "./conversation-engine.mjs";
import { createPromoSetupsManager } from "./promo-setups.mjs";
import { toMarkdownLog, formatTasksSummary } from "./log-format.mjs";
import { inboundDropReason, createReplyGate, createDmCircuitBreaker, messagePostChannel } from "./dm-guard.mjs";

const GATEWAY = "https://gateway.discord.gg/?v=10&encoding=json";
// GUILDS + GUILD_MEMBERS (optional) + GUILD_MESSAGES + DIRECT_MESSAGES + MESSAGE_CONTENT.
// Falls back cleanly on 4014 (first drops GUILD_MEMBERS, then drops MESSAGE_CONTENT) so the bot always stays online.
const INTENTS_WITH_MEMBERS = 1 | (1 << 1) | (1 << 9) | (1 << 12) | (1 << 15);
const INTENTS_FULL = 1 | (1 << 9) | (1 << 12) | (1 << 15);
const INTENTS_BASE = 1 | (1 << 12);
const PRESENCE = { since: null, afk: false, status: "online", activities: [{ name: "muntru.me", type: 3 }] };
const log = (o) => console.log(JSON.stringify(o));

/** Bump when this file changes: the Worker passes it in configure(); a mismatch makes an old long-lived instance restart itself with the new code. */
export const CODE_REV = "73";
const DISCORD_API_TIMEOUT_MS = 8000;
import { runChannelAutomation, channelRecentlyPosted, AUTOMATION_SLOTS, weekKey as automationWeekKey } from "./channel-automations.mjs";
import { runAppUpdates } from "./app-updates.mjs";
import { runIracingNews } from "./iracing-news.mjs";
import { maybeSendRacesMotivation } from "./races-motivation.mjs";
import { catchUpRacePhrases, fetchTodayResults, replyToLiveRaceResult } from "./race-phrases.mjs";
import { createRaceDedupe, createMemberResolver } from "./races-feed.mjs";
import { isGarage61Request, buildGarage61Reply } from "./garage61.mjs";
import { detectChatLang } from "./teammate.mjs";
import { mentionFallbackReply, withReplyTimeout } from "./lang.mjs";
import { messageHasAudio, shouldHandleAudioMessage, handleInboundAudio } from "./audio.mjs";

export class GatewayBot extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.store = createCachedDoStore(ctx.storage);
    this.alarmBudget = createAlarmScheduler({
      maintenanceIntervalMs: Number(env.DO_MAINTENANCE_INTERVAL_MS || 15 * 60_000),
      fastIntervalMs: Number(env.DO_FAST_INTERVAL_MS || 2 * 60_000),
      seqPersistIntervalMs: Number(env.DO_SEQ_PERSIST_INTERVAL_MS || 10 * 60_000),
    });
    this.sorter = null; this.assistant = null; this.idleWatcher = null; this.engagement = null; this.digest = null; this.aiLoop = null; this.promoCampaign = null;
    this.lastGeneralMentionReplyMs = 0;
    this.lastReactByChannel = new Map();
    this.lastMilestoneByChannel = new Map();
    this.lastRaceOutcomeByChannel = new Map();
    this.lastUnmentionedByChannel = new Map();
    this.lastUnmentionedByUser = new Map();
    this.conversation = createConversationEngine({ env, origin: env.PUBLIC_SITE_ORIGIN || "https://muntru.me" });
    this.promoSetups = createPromoSetupsManager({ store: this.store, env });
    this.chatReposter = createChatReposter();
    this.questionRescue = createQuestionRescueTracker();
    this.unlockTracker = null; this.guildRoles = []; this.botIdSet = null; // progressive unlocks (DO storage only)
    this.channelMeta = createChannelMeta(); // in-memory guild channel tree for per-channel roles (no storage, no D1)
    this.teamReposter = createTeamReposter();
    this.lastTeamReplyByChannel = new Map();
    this.phrasePicker = null; this.g61Queue = null;
    this.inviteRegistry = null; // invitations, opt-outs and language hints (existing DO storage, 0 D1)
    this.intents = env.DISCORD_ENGAGE_ENABLED === "1" ? INTENTS_WITH_MEMBERS : INTENTS_FULL;
    this.ws = null; this.seq = null; this.botId = env.DISCORD_APPLICATION_ID || null;
    this.acked = true; this.lastAck = null; this.interval = 41250; this.ready = false; this.connecting = null;
    this.lastIdleTick = 0; this.lastCloseCode = null; this.lastError = null;
    // Idle sleep: a fresh instance (deploy, eviction, restart) starts ASLEEP: no socket, no alarm, until staff wakes it.
    this.awake = false; this.lastActivityMs = 0; this.sleepReason = "boot"; this.sourcesCache = null;
    this.manualSleep = false; this.manualWake = false;
  }
  async status() {
    await this.syncPresence("status"); // daytime window: come online even if the Worker skipped configure() after an eviction
    const s = (await this.store.get(["session", "lastReady", "lastAck"])) || new Map();
    const idle = await this.getIdleWatcher();
    const eng = await this.getEngagement();
    const dailyDigest = await (await this.getDigest()).snapshot();
    const aiLoop = (await this.getAiLoop()).status();
    const bootVerify = (await this.store.get("boot_verified_rev")) || null;
    return {
      ok: true,
      connected: !!this.ws && this.ready,
      hasWs: !!this.ws,
      power: this.awake ? "active" : "sleeping",
      sleepsInMs: sleepsInMs({ awake: this.awake, lastActivityMs: this.lastActivityMs, nowMs: Date.now(), idle: idleMs(this.env) }),
      sleepsInMin: Math.ceil(sleepsInMs({ awake: this.awake, lastActivityMs: this.lastActivityMs, nowMs: Date.now(), idle: idleMs(this.env) }) / 60000),
      idleMinutes: idleMs(this.env) / 60000,
      sleepReason: this.awake ? null : this.sleepReason,
      alarmAt: await this.ctx.storage.getAlarm(),
      tasks: await this.tasksStatus(),
      lastReady: s.get("lastReady") || null,
      lastAck: this.lastAck || s.get("lastAck") || null,
      lastCloseCode: this.lastCloseCode,
      lastError: this.lastError,
      intents: this.intents,
      autoSort: await (await this.getSorter()).status(),
      idle: idle ? { enabled: true, channels: idle.channels.length, idleAfterMin: Math.round(idle.idleAfterMs / 60000), cooldownMin: Math.round(idle.cooldownMs / 60000), dryRun: idle.defaultDryRun } : { enabled: false },
      engagement: eng ? { enabled: true, ...eng.getSnapshot(), dryRun: eng.defaultDryRun } : { enabled: false },
      dailyDigest,
      ownerFeatures: { ownerDigest: true, newsletterTrigger: await newsletterTriggerStatus(this.getTeamStore()) },
      aiLoop,
      bootVerify,
      doBudget: { store: this.store.stats(), alarm: this.alarmBudget.snapshot() },
      codeRev: CODE_REV,
    };
  }
  /** Called by the Worker with its current vars: deploys reach this long-lived object this way (a plain deploy does not restart it). */
  /** Active window 08:00–01:00 Madrid (sleep 01:00–08:00, config BOT_ACTIVE_WINDOW). */
  async windowNow() {
    const env = await this.mergedEnv();
    return getActiveWindowStatus({ now: new Date(), env });
  }
  windowEdgeMs(win, nowMs = Date.now()) {
    if (!win.isActive) return nowMs + win.msUntilNextActive; // next 08:00
    let minsLeft = (win.endHour - win.localHour) * 60 - win.localMinute;
    if (minsLeft <= 0) minsLeft += 24 * 60;
    return nowMs + Math.max(1, minsLeft) * 60_000; // next 01:00
  }
  /** Inside 08:00–01:00 the bot is online without manual wake; outside 01:00–08:00 it stays awake while recent activity continues. */
  async syncPresence(reason = "sync") {
    if (this.env.GATEWAY_ENABLED === "0") return;
    const win = await this.windowNow();
    const nowMs = Date.now();
    if (win.isActive && !this.awake && !this.manualSleep) {
      this.awake = true; this.sleepReason = null; this.lastActivityMs = nowMs;
      log({ msg: "gateway_window_online", reason, localTime: win.localTime });
      await this.ensure();
      if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(nowMs + this.interval);
    } else if (!win.isActive && this.awake && !this.manualWake && !hasRecentActivity({ lastActivityMs: this.lastActivityMs, nowMs, idle: idleMs(this.env) })) {
      await this.goToSleep("outside_window");
    }
  }

  async configure(conf) {
    if (!this.awake) { const pend = await this.ctx.storage.getAlarm(); if (!pend || pend < Date.now() - 60_000) await this.scheduleTasks({ catchUp: true }); } // one-shot alarm for the next task; status checks never pull an existing alarm earlier
    if (conf?.codeRev && conf.codeRev !== CODE_REV) {
      log({ msg: "gateway_code_outdated", have: CODE_REV, want: conf.codeRev });
      await this.ctx.storage.delete(["session", "seq", "resumeUrl"]);
      this.ctx.abort("code update");
      return { ok: false, restarting: true };
    }
    const rev = String(conf?.rev || "");
    const stored = await this.ctx.storage.get("conf");
    if (stored && stored.codeRev === CODE_REV && stored.rev === rev) { this.conf = stored; await this.syncPresence("configure"); return { ok: true, changed: false }; }
    const next = { codeRev: CODE_REV, rev, vars: conf?.vars || {} };
    await this.ctx.storage.put("conf", next); await this.ctx.storage.delete("autosort"); // a new config revision resets the runtime /autosort override
    this.conf = next; this.sorter = null; this.assistant = null; this.idleWatcher = null; this.engagement = null; this.digest = null; this.aiLoop = null; this.promoCampaign = null;
    this.memberResolver = null; this.botIdSet = null;
    await this.syncPresence("configure");
    return { ok: true, changed: true };
  }
  async mergedEnv() {
    if (!this.conf) this.conf = (await this.ctx.storage.get("conf")) || { rev: "", vars: {} };
    return { ...this.env, ...this.conf.vars };
  }
  async getSorter() {
    const env = await this.mergedEnv();
    if (!this.sorter) {
      this.sorter = createSorter({
        env,
        api: (method, route, body, reason) => this.api(method, route, body, reason),
        store: { get: (k) => this.ctx.storage.get(k), put: (k, v) => this.ctx.storage.put(k, v) },
        log,
      });
    }
    return this.sorter;
  }
  async getAssistant() {
    if (!this.assistant) {
      const env = await this.mergedEnv();
      const origin = String(env.PUBLIC_SITE_ORIGIN || "https://muntru.me").replace(/\/+$/, "");
      const site = createSiteData({ origin, disk: cacheDisk(), ttlMs: (Number(env.ASSISTANT_CACHE_TTL_SECONDS) || 900) * 1000 });
      const mem = createMemoryStore();
      // Hydrate persistent JSON state from DO embedded storage (0 Cloudflare D1 reads).
      try {
        const saved = await this.ctx.storage.get("assistant_state_json");
        if (saved && typeof saved === "object") {
          if (saved.users && typeof saved.users === "object") {
            for (const [uid, prefs] of Object.entries(saved.users)) mem.setUser(uid, prefs);
          }
          if (Array.isArray(saved.reminders)) {
            for (const r of saved.reminders) mem.addReminder(r);
          }
          if (Array.isArray(saved.agenda)) {
            for (const a of saved.agenda) mem.addAgenda(a);
          }
        }
      } catch {}
      const persist = () => {
        try {
          const users = {};
          if (typeof mem.snapshot === "function") {
            const snap = mem.snapshot();
            this.ctx.storage.put("assistant_state_json", snap).catch(() => {});
            return;
          }
          this.ctx.storage.put("assistant_state_json", {
            users: mem.data && mem.data.users ? mem.data.users : users,
            reminders: mem.allReminders ? mem.allReminders() : [],
            agenda: mem.data && Array.isArray(mem.data.agenda) ? mem.data.agenda : [],
          }).catch(() => {});
        } catch {}
      };
      const store = {
        ...mem,
        setUser(uid, patch) { const r = mem.setUser(uid, patch); persist(); return r; },
        deleteUser(uid) { const r = mem.deleteUser(uid); persist(); return r; },
        addReminder(r) { const out = mem.addReminder(r); persist(); return out; },
        removeReminder(uid, id) { const out = mem.removeReminder(uid, id); persist(); return out; },
        addAgenda(a) { const out = mem.addAgenda(a); persist(); return out; },
        removeAgenda(uid, id) { const out = mem.removeAgenda(uid, id); persist(); return out; },
      };
      this.assistant = createAssistant({ env, store, site });
    }
    return this.assistant;
  }
  async getIdleWatcher() {
    const env = await this.mergedEnv();
    if (env.DISCORD_IDLE_ENABLED !== "1" || !env.DISCORD_IDLE_CHANNELS) return null;
    if (!this.idleWatcher) {
      this.idleWatcher = createInactivityWatcher({
        env,
        api: (method, route, body) => this.api(method, route, body),
        botId: this.botId || env.DISCORD_APPLICATION_ID || null,
        log: (entry) => log({ msg: "idle_watcher", ...entry }),
      });
    }
    return this.idleWatcher;
  }
  async getEngagement() {
    const env = await this.mergedEnv();
    if (env.DISCORD_ENGAGE_ENABLED !== "1") return null;
    if (!this.engagement) {
      this.engagement = createMemberEngagement({
        env,
        api: (method, route, body) => this.api(method, route, body),
        log: (entry) => log({ msg: "member_engage", ...entry }),
      });
    }
    return this.engagement;
  }
  async api(method, route, body, reason) {
    // Hard guard: never write to #general, never hide AUTOMATED/RACES/SETUPS/RACE FORUM/COMMUNITY from @everyone.
    const blocked = guardDiscordWrite(method, route, body, { env: (this.conf && this.conf.vars) ? { ...this.env, ...this.conf.vars } : this.env, meta: this.channelMeta });
    if (blocked) { log({ msg: "discord_write_blocked", reason: blocked, method, route: String(route).slice(0, 80) }); this.countOwner((k) => k.guardBlock()); return { ok: false, status: 403, data: { blocked } }; }
    const selfRoleBlocked = guardSelfRoleWrite(method, route, reason, { env: (this.conf && this.conf.vars) ? { ...this.env, ...this.conf.vars } : this.env }); // admin/founder/level/bot/dangerous roles never self-assigned
    if (selfRoleBlocked) { log({ msg: "discord_write_blocked", reason: selfRoleBlocked, method, route: String(route).slice(0, 80) }); this.countOwner((k) => k.guardBlock()); return { ok: false, status: 403, data: { blocked: selfRoleBlocked } }; }
    const botDeny = guardBotDenyWrite(method, route, body, this.getBotIds()); // bots are never denied by a generated overwrite
    if (botDeny) { log({ msg: "discord_write_blocked", reason: botDeny, method, route: String(route).slice(0, 80) }); this.countOwner((k) => k.guardBlock()); return { ok: false, status: 403, data: { blocked: botDeny } }; }
    if (String(method).toUpperCase() === "POST") { // central opt-out guard: nothing is ever sent again to someone who opted out
      const reg = this.getInviteRegistry(); await reg.load();
      const optBlocked = guardOptOutWrite(method, route, body, reg);
      if (optBlocked) { log({ msg: "discord_write_blocked", reason: optBlocked, route: String(route).slice(0, 80) }); this.countOwner((k) => k.guardBlock()); return { ok: false, status: 403, data: { blocked: optBlocked } }; }
    }
    const dmBreaker = this.getDmBreaker();
    const postCh = messagePostChannel(method, route);
    if (postCh) { // DM circuit breaker: a burst into a DM channel is dropped, never retried
      const verdict = dmBreaker.check(postCh);
      if (!verdict.allowed) {
        if (verdict.trace) log({ msg: "dm_circuit_breaker_tripped", channel: postCh, reason: verdict.reason });
        return { ok: false, status: 429, data: { blocked: "dm_circuit_breaker" } };
      }
    }
    for (let i = 0; i < 2; i++) {
      const headers = { Authorization: "Bot " + this.env.DISCORD_BOT_TOKEN, "Content-Type": "application/json" };
      if (reason) headers["X-Audit-Log-Reason"] = encodeURIComponent(reason);
      let res;
      try { // short bound on every Discord REST call: a stuck request never blocks the DO
        res = await fetch("https://discord.com/api/v10" + route, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(DISCORD_API_TIMEOUT_MS) : undefined });
      } catch (e) {
        log({ msg: "discord_api_error", route: String(route).slice(0, 80), error: String(e && e.name || e).slice(0, 40) });
        return { ok: false, status: 0, data: { error: e && e.name === "TimeoutError" ? "timeout" : "network" } };
      }
      let data = null; try { data = res.status === 204 ? null : await res.json(); } catch {}
      if (res.ok && data && data.id && data.type === 1 && String(route) === "/users/@me/channels") dmBreaker.noteDmChannel(data.id);
      if (res.status === 429 && postCh && dmBreaker.isDmChannel(postCh)) return { ok: false, status: 429, data }; // never retry DM sends
      if (res.status === 429 && i === 0) { await new Promise((r) => setTimeout(r, Math.min(5000, ((data && data.retry_after) || 1) * 1000))); continue; }
      return { ok: res.ok, status: res.status, data };
    }
  }
  /** Owner digest counters: existing DO storage only (0 D1 reads). Never throws into the caller. */
  getOwnerCounters() {
    if (!this.ownerCounters) this.ownerCounters = createOwnerCounters({ store: this.getTeamStore() });
    return this.ownerCounters;
  }
  countOwner(fn) {
    try { Promise.resolve(fn(this.getOwnerCounters())).catch(() => {}); } catch {}
  }
  /** RPC from the interactions Worker (self-role buttons are handled there). */
  async countSelfRoleRemote(r) {
    if (!r || typeof r !== "object") return { ok: false };
    if (r.blocked) await this.getOwnerCounters().role(null, false, false);
    else if (r.label) await this.getOwnerCounters().role(String(r.label).slice(0, 80), Boolean(r.added));
    return { ok: true };
  }
  countSelfRole(out) {
    const r = classifySelfRoleReply(out);
    if (r) this.countOwner((k) => (r.blocked ? k.role(null, false, false) : k.role(r.label, r.added)));
  }
  async ownerDigestSnapshots() {
    const env = await this.mergedEnv();
    const s = (await this.ctx.storage.get(["lastReady"])) || new Map();
    let g61 = null;
    try { const items = await this.getG61Queue().list(); g61 = { total: items.length, pending: items.filter((it) => it.status === "pending_access").length }; } catch {}
    const connected = !!this.ws && this.ready;
    let campaign = null;
    try { campaign = await this.getPromoCampaign().summary(); } catch {}
    let newsletter = null;
    try { newsletter = await newsletterTriggerStatus(this.getTeamStore()); } catch {}
    return {
      newsletter,
      campaign,
      g61,
      gateway: { connected, lastReady: s.get("lastReady") || null, lastError: this.lastError },
      disabled: listDisabledFeatures(env, { intents: this.intents }),
    };
  }
  /** Daily owner digest (21:00 Madrid) or admin manual trigger. DMs only OWNER_USER_ID. */
  async runOwnerDigestNow({ mode = "scheduled", atMs = null } = {}) {
    const env = await this.mergedEnv();
    return runOwnerDigest({
      env, store: this.getTeamStore(), api: (m, r, b) => this.api(m, r, b),
      counters: this.getOwnerCounters(), snapshots: () => this.ownerDigestSnapshots(), mode, log,
      ...(atMs ? { now: () => atMs } : {}),
    });
  }
  getPromoCampaign() {
    if (!this.promoCampaign) {
      const env = (this.conf && this.conf.vars) ? { ...this.env, ...this.conf.vars } : this.env;
      this.promoCampaign = createPromoCampaign({
        store: this.getTeamStore(), api: (m, r, b) => this.api(m, r, b), registry: this.getInviteRegistry(), env,
        isActive: () => this.campaignWindowActive !== false, log,
      });
    }
    return this.promoCampaign;
  }
  /** Admin: audience count only (never sends). */
  async promoCampaignDryRun() { return this.getPromoCampaign().dryRun(); }
  async promoCampaignSummary() { return this.getPromoCampaign().summary(); }
  getDmBreaker() { return this.dmBreaker || (this.dmBreaker = createDmCircuitBreaker()); }
  getReplyGate() { return this.replyGate || (this.replyGate = createReplyGate()); }
  async replyWithTyping(channelId, payload, env = null) {
    const eventId = payload && payload.message_reference && payload.message_reference.message_id ? String(payload.message_reference.message_id) : null;
    const who = eventId && this.inboundAuthors ? this.inboundAuthors.get(eventId) : null;
    const gateBlock = this.getReplyGate().allow({ channelId, eventId, userId: who ? who.userId : null, isDm: Boolean((who && who.isDm) || this.getDmBreaker().isDmChannel(channelId)), content: payload && payload.content });
    if (gateBlock) { log({ msg: "reply_gate_blocked", reason: gateBlock, channel: String(channelId).slice(0, 24) }); return { ok: false, status: 429, data: { blocked: gateBlock } }; }
    const effEnv = env || ((this.conf && this.conf.vars) ? { ...this.env, ...this.conf.vars } : this.env);
    return sendHumanReply({
      channelId,
      payload,
      env: effEnv,
      api: (m, r, b) => this.api(m, r, b),
    });
  }
  /** Multipart Discord upload for a short TTS clip. Audio bytes stay in memory and are not stored. */
  async postChannelAudio(channelId, payload, audio, env = null) {
    const eventId = payload && payload.message_reference && payload.message_reference.message_id ? String(payload.message_reference.message_id) : null;
    const who = eventId && this.inboundAuthors ? this.inboundAuthors.get(eventId) : null;
    const gateBlock = this.getReplyGate().allow({ channelId, eventId, userId: who ? who.userId : null, isDm: Boolean((who && who.isDm) || this.getDmBreaker().isDmChannel(channelId)), content: payload && payload.content });
    if (gateBlock) { log({ msg: "reply_gate_blocked", reason: gateBlock, channel: String(channelId).slice(0, 24) }); return { ok: false, status: 429, data: { blocked: gateBlock } }; }
    const effEnv = env || ((this.conf && this.conf.vars) ? { ...this.env, ...this.conf.vars } : this.env);
    const blocked = guardDiscordWrite("POST", "/channels/" + channelId + "/messages", payload, { env: effEnv, meta: this.channelMeta });
    if (blocked) { log({ msg: "discord_write_blocked", reason: blocked, method: "POST", route: "/channels/" + String(channelId).slice(0, 24) + "/messages" }); return { ok: false, status: 403, data: { blocked } }; }
    const form = new FormData();
    form.append("payload_json", JSON.stringify(payload || {}));
    const filename = String(audio && audio.filename || "muntru-reply.mp3");
    const type = String(audio && audio.contentType || "audio/mpeg");
    form.append("files[0]", new Blob([audio.bytes], { type }), filename);
    try {
      const res = await fetch("https://discord.com/api/v10/channels/" + channelId + "/messages", {
        method: "POST",
        headers: { Authorization: "Bot " + this.env.DISCORD_BOT_TOKEN },
        body: form,
        signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(DISCORD_API_TIMEOUT_MS) : undefined,
      });
      let data = null; try { data = res.status === 204 ? null : await res.json(); } catch {}
      return { ok: res.ok, status: res.status, data };
    } catch (e) {
      log({ msg: "discord_api_error", route: "/channels/messages", error: String(e && e.name || e).slice(0, 40) });
      return { ok: false, status: 0, data: { error: "network" } };
    }
  }
  getTeamStore() {
    return this.store;
  }
  /** RACES: in-memory dedupe shared by the live reply and the catch-up (0 D1, 0 extra DO writes). */
  getRaceDedupe() {
    if (!this.raceDedupe) this.raceDedupe = createRaceDedupe();
    return this.raceDedupe;
  }
  /** Driver -> Discord mention resolver (alias map + in-memory member cache, bounded REST search, 0 D1). */
  getMemberResolver(env = null) {
    if (!this.memberResolver) {
      const e = env || ((this.conf && this.conf.vars) ? { ...this.env, ...this.conf.vars } : this.env);
      this.memberResolver = createMemberResolver({ api: (m, r, b) => this.api(m, r, b), guildId: String(e.DISCORD_GUILD_ID || "1188239582865661992"), env: e });
    }
    return this.memberResolver;
  }
  getPhrasePicker() {
    if (!this.phrasePicker) this.phrasePicker = createPhrasePicker({ store: this.getTeamStore() });
    return this.phrasePicker;
  }
  getG61Queue() {
    if (!this.g61Queue) this.g61Queue = createG61Queue({ store: this.getTeamStore() });
    return this.g61Queue;
  }
  getBotIds() {
    if (!this.botIdSet) this.botIdSet = collectBotIds({ env: (this.conf && this.conf.vars) ? { ...this.env, ...this.conf.vars } : this.env, selfId: this.botId || null });
    return this.botIdSet;
  }
  getUnlockTracker() {
    if (!this.unlockTracker) this.unlockTracker = createUnlockTracker({ store: this.getTeamStore() });
    return this.unlockTracker;
  }
  /** Counts real milestones (COMMUNITY / RACE FORUM messages, .sto shared, feed mentions, linked role). 0 D1 reads. */
  async trackUnlock(msg, env = {}) {
    const role = resolveChannelRole(msg.channel_id, { env, meta: this.channelMeta });
    if (role === ROLES.GENERAL) return null;
    const tracker = this.getUnlockTracker();
    const bots = this.getBotIds();
    const ups = [];
    if (msg.author?.bot || msg.webhook_id) {
      ups.push(...(await tracker.observeFeed(msg, { role })));
    } else {
      if (bots.userIds.has(String(msg.author?.id || ""))) return null;
      const linked = String(env.UNLOCK_LINKED_ROLE_IDS || "").split(/[\s,]+/).filter(Boolean);
      const r = await tracker.observe(msg, { role, linkedRoleIds: linked });
      if (r.changed) ups.push(r);
    }
    for (const u of ups) {
      if (!u.levelUp) continue;
      const g = await grantLevelRole({ api: (mm, rr, b, why) => this.api(mm, rr, b, why), env, guildId: String(msg.guild_id || env.DISCORD_GUILD_ID || ""), userId: u.uid, level: u.level, botIds: bots });
      log({ msg: "unlock_level_up", level: u.level, action: g.action, reason: g.reason || null });
      if (g.action === "granted") this.countOwner((k) => k.levelUp());
    }
    return ups;
  }
  /** Admin preview: plan summary, phases or one member's level (never applies anything). */
  async getUnlockPreview({ action = "plan", userId = null, isBot = false } = {}) {
    const env = await this.mergedEnv();
    const bots = this.getBotIds();
    if (action === "miembro" && userId) {
      const bot = isBot || bots.userIds.has(String(userId));
      const p = bot ? null : await this.getUnlockTracker().get(userId);
      return { content: formatMemberLevel(p || {}, { isBot: bot }) };
    }
    const plan = buildUnlockPlan({ meta: this.channelMeta, env, guildId: env.DISCORD_GUILD_ID, botIds: bots });
    const req = checkBotRequirements({ roles: this.guildRoles, selfId: this.botId || null, env });
    return { content: formatPlanSummary(plan, req), plan, requirements: req, enabled: env.UNLOCKS_ENABLED === "1", apply: env.UNLOCKS_APPLY === "1" };
  }
  /** Applies the overwrite plan only with UNLOCKS_ENABLED=1 and UNLOCKS_APPLY=1 (dry-run otherwise). */
  async applyUnlocks({ dryRun = true } = {}) {
    const env = await this.mergedEnv();
    const bots = this.getBotIds();
    const plan = buildUnlockPlan({ meta: this.channelMeta, env, guildId: env.DISCORD_GUILD_ID, botIds: bots });
    return applyUnlockPlan({ plan, api: (mm, r, b, why) => this.api(mm, r, b, why), env, meta: this.channelMeta, botIds: bots, dryRun });
  }
  getInviteRegistry() {
    if (!this.inviteRegistry) this.inviteRegistry = createInviteRegistry({ store: this.getTeamStore() });
    return this.inviteRegistry;
  }
  /**
   * One-time welcome / come-back invitation by DM (trigger: member join, or the admin-only /invitar command).
   * Refused for opted-out or already-invited users; comeback when the bot has seen the user talk before.
   */
  async sendMemberInvite({ userId, member = null, kind = null, lang = null, source = "member_join", dryRun = false } = {}) {
    const env = await this.mergedEnv();
    const user = member && (member.user || member);
    if (!userId || (user && user.bot)) return { action: "skip", reason: "invalid" };
    const reg = this.getInviteRegistry();
    const prev = await reg.get(userId);
    const k = kind === "join" || kind === "comeback" ? kind : (prev && prev.langHint ? "comeback" : "join");
    const res = await sendInvite({ userId: String(userId), api: (mm, r, b) => this.api(mm, r, b), registry: reg, kind: k, lang, locale: user?.locale || member?.locale || null, name: member?.nick || user?.global_name || "", source, dryRun, env });
    log({ msg: "invite", action: res.action, reason: res.reason || null, source, lang: res.lang || null });
    if (res.action === "sent") this.countOwner((k) => k.invite());
    return res;
  }
  /** Promo reply only when someone asks; respects roles, #general, opt-out and the 24h per-user cooldown. */
  async maybePromoReply(msg, { env = {}, role = null, isDm = false, viaMention = false } = {}) {
    const topic = detectPromoQuestion(msg.content);
    if (!topic) return false;
    const r = isDm ? "other" : (role || resolveChannelRole(msg.channel_id, { env, meta: this.channelMeta }));
    if (!isDm && !canPromoInRole(r)) return false;
    const uid = String(msg.author?.id || "");
    const reg = this.getInviteRegistry();
    const ok = await reg.canSend(uid, "promo");
    if (!ok.ok) return false;
    const reply = buildPromoReply(msg.content, { topic, picker: this.getPhrasePicker(), scope: String(msg.channel_id || "dm") });
    await reg.markPromo(uid);
    if (env.DRY_RUN === "1") return true;
    this.countOwner((k) => k.promo());
    await this.api("POST", "/channels/" + msg.channel_id + "/messages", { content: reply.content, message_reference: msg.id ? { message_id: msg.id } : undefined, allowed_mentions: { parse: [] }, flags: 4 });
    return true;
  }
  /** Garage 61 upload queue (trace only; no G61 API calls until there is a token). */
  async getG61QueueSnapshot() {
    const items = await this.getG61Queue().list();
    return { ok: true, total: items.length, pending: items.filter((it) => it.status === "pending_access").length, items: items.slice(0, 50), d1Reads: 0 };
  }
  /**
   * Per-channel teammate role (SETUPS diagnosis + G61 trace, setup requests, curated reposts).
   * Never runs for #general or bot authors; replies use a per-channel cooldown; 0 D1 reads.
   */
  async handleTeamRole(msg, { env = {}, isMention = false } = {}) {
    const role = resolveChannelRole(msg.channel_id, { env, meta: this.channelMeta });
    if (role === ROLES.GENERAL) return { skipped: "general" };
    const behavior = ROLE_BEHAVIOR[role] || ROLE_BEHAVIOR.other;
    const picker = this.getPhrasePicker();
    await picker.load();
    const dryRun = env.DRY_RUN === "1";
    const chId = String(msg.channel_id || "");
    const nowMs = Date.now();
    const cooldownMs = Number(env.TEAM_REPLY_COOLDOWN_MS || 90000);
    const canReply = () => !isMention && nowMs - (this.lastTeamReplyByChannel.get(chId) || 0) >= cooldownMs;
    const reply = async (content) => {
      this.lastTeamReplyByChannel.set(chId, nowMs);
      if (dryRun) return;
      await this.api("POST", "/channels/" + chId + "/messages", { content, message_reference: msg.id ? { message_id: msg.id } : undefined, allowed_mentions: { parse: [] } });
    };
    const out = { role };
    if (behavior.g61Queue) {
      const hasSto = (msg.attachments || []).some((a) => /\.sto$/i.test(String(a?.filename || a?.name || "")));
      const det = detectSetupIssues(msg.content);
      let queued = false;
      if (hasSto || det.issues.includes("g61_missing")) {
        const q = await this.getG61Queue().enqueueFromMessage(msg, hasSto && !det.issues.includes("g61_missing") ? "sto_shared" : "g61_missing_report");
        queued = q.queued; out.g61 = q.queued ? "queued" : "duplicate";
        if (q.queued) this.countOwner((k) => k.g61());
      }
      if (behavior.diagnose && det.actionable && canReply()) {
        const diag = buildSetupDiagnosis(msg.content, { picker, scope: chId, g61Queued: queued });
        if (diag) { await reply(diag.content); out.diagnosis = true; if (!dryRun) this.countOwner((k) => k.diagnosis()); }
      }
    }
    if (!out.diagnosis && env.PROMO_ENABLED !== "0" && behavior.chat && !isMention && canReply() && (await this.maybePromoReply(msg, { env, role }))) {
      this.lastTeamReplyByChannel.set(chId, nowMs);
      out.promo = true;
    }
    if (!out.diagnosis && !out.promo && behavior.setupRequests && canReply() && isSetupRequest(msg.content, msg.attachments)) {
      await reply(buildSetupRequestReply(msg.content, { origin: env.PUBLIC_SITE_ORIGIN || "https://muntru.me", picker, scope: chId }).content);
      out.setupRequest = true;
      if (!dryRun) this.countOwner((k) => k.setupRequest());
    }
    if (env.TEAM_REPOSTER_ENABLED !== "0") {
      out.repost = await this.teamReposter.processMessage(msg, { env, meta: this.channelMeta, api: (mm, r, b) => this.api(mm, r, b), store: this.getTeamStore(), origin: env.PUBLIC_SITE_ORIGIN || "https://muntru.me", picker, dryRun });
      if (out.repost && out.repost.reposted) this.countOwner((k) => k.repost(out.repost.targetChannelId));
      if (out.repost && out.repost.ok === false) this.countOwner((k) => k.error("repost: " + (out.repost.error || "failed")));
    }
    picker.persist();
    return out;
  }
  async getAiLoop() {
    if (!this.aiLoop) {
      const env = await this.mergedEnv();
      this.aiLoop = createAiFeedbackLoop({ env, log });
    }
    return this.aiLoop;
  }
  async getDigest() {
    if (!this.digest) {
      const env = await this.mergedEnv();
      this.digest = createDailyDigest({
        env,
        api: (method, route, body) => this.api(method, route, body),
        store: { get: (k) => this.ctx.storage.get(k), put: (k, v) => this.ctx.storage.put(k, v) },
        aiSummaryProvider: async () => (await this.getAiLoop()).pullAiSummary(),
        log,
      });
    }
    return this.digest;
  }
  /** RPC helpers for the interactions Worker. */
  async trackCommand(info) {
    await (await this.getDigest()).recordCommand(info);
    if (info && info.query) {
      (await this.getAiLoop()).enqueue({ kind: info.unresolved ? "unresolved" : "question", text: info.query, source: "discord_cmd", fromBot: false });
    }
    return { ok: true };
  }
  async postMessage(channelId, body) { return this.api("POST", "/channels/" + channelId + "/messages", body); }
  async organizeArchive(opts = {}) {
    const env = await this.mergedEnv();
    return runArchiveOrganizer({
      env,
      api: (method, route, body) => this.api(method, route, body),
      store: { get: (k) => this.ctx.storage.get(k), put: (k, v) => this.ctx.storage.put(k, v) },
      scope: opts.scope || "all",
      dryRun: opts.dryRun !== false,
      limitPerChannel: opts.limitPerChannel || 25,
    });
  }
  async seedChannels(opts = {}) {
    const env = await this.mergedEnv();
    return runSeedChannels({
      env,
      api: (method, route, body) => this.api(method, route, body),
      store: { get: (k) => this.ctx.storage.get(k), put: (k, v) => this.ctx.storage.put(k, v) },
      dryRun: Boolean(opts.dryRun),
      force: Boolean(opts.force),
      onlyChannels: opts.channels || null,
    });
  }
  async sendWeeklyBriefing(opts = {}) {
    const env = await this.mergedEnv();
    return maybeSendWeeklyBriefing({
      env,
      api: (method, route, body) => this.api(method, route, body),
      store: { get: (k) => this.ctx.storage.get(k), put: (k, v) => this.ctx.storage.put(k, v) },
      data: weeklyBriefingData,
      now: new Date(),
      weekNum: opts.weekNum ? Number(opts.weekNum) : null,
      force: Boolean(opts.force),
      dryRun: Boolean(opts.dryRun),
    });
  }
  async sendWeeklyLapsRecap(opts = {}) {
    const env = await this.mergedEnv();
    const cache = await this.getBopLapsCache({ refreshIfStale: false }).catch(() => null);
    return maybeSendWeeklyLapsRecap({
      env,
      api: (method, route, body) => this.api(method, route, body),
      store: { get: (k) => this.ctx.storage.get(k), put: (k, v) => this.ctx.storage.put(k, v) },
      weeklyData: weeklyBriefingData,
      parsedLaps: Array.isArray(cache?.parsedLaps) ? cache.parsedLaps : [],
      now: new Date(),
      weekNum: opts.weekNum ? Number(opts.weekNum) : null,
      force: Boolean(opts.force),
      dryRun: Boolean(opts.dryRun),
    });
  }
  /** Persist /perfil set|borrar, /recordatorio and /agenda in DO storage (HTTP isolate memory is not durable). */
  async handlePersistedAssistant(interaction) {
    const env = await this.mergedEnv();
    const asst = await this.getAssistant();
    const out = await asst.handle(interaction);
    let payload = out && out.response ? out.response : { type: 4, data: { flags: 64, content: "…" } };
    if (out && out.response && out.response.type === 5 && typeof out.after === "function") {
      let built = null;
      await out.after(async (_m, _r, body) => { built = body; return { ok: true, status: 200 }; });
      payload = { type: 4, data: built || { flags: 64, content: "…" } };
    } else if (out && typeof out.after === "function") {
      await Promise.resolve().then(out.after).catch(() => {});
    }
    if (interaction?.data?.name === "recordatorio" || interaction?.data?.name === "reminder") {
      await this.scheduleTasks().catch(() => {});
    }
    return payload;
  }
  /** MMT Sync release notes -> #app-updates, once per version (DO storage + channel scan, 0 D1). */
  async runAppUpdates({ env = null, dryRun = false } = {}) {
    const e = { ...this.env, ...(env || (await this.mergedEnv())) };
    const store = { get: (k) => this.ctx.storage.get(k), put: (k, v) => this.ctx.storage.put(k, v) };
    return runAppUpdates({ env: e, api: (m, rr, b) => this.api(m, rr, b), store, dryRun, log });
  }
  /** Official iRacing news -> #race-forum threads, always with the article photo (DO storage dedupe, 0 D1). */
  async runIracingNews({ env = null, now = Date.now(), dryRun = false } = {}) {
    const e = { ...this.env, ...(env || (await this.mergedEnv())) };
    const store = { get: (k) => this.ctx.storage.get(k), put: (k, v) => this.ctx.storage.put(k, v) };
    return runIracingNews({ env: e, api: (m, rr, b) => this.api(m, rr, b), store, now, dryRun, log });
  }
  async checkSetupsUpdates(opts = {}) {
    const env = await this.mergedEnv();
    const result = await maybeNotifySetupsUpdate({
      env,
      api: (method, route, body) => this.api(method, route, body),
      store: { get: (k) => this.ctx.storage.get(k), put: (k, v) => this.ctx.storage.put(k, v) },
      snapshot: setupsUpdatesSnapshot,
      force: Boolean(opts.force),
      dryRun: Boolean(opts.dryRun),
      now: new Date(),
    });
    if (result && result.diff && result.diff.changed && !result.diff.isInitial) {
      const cars = Array.isArray(setupsUpdatesSnapshot?.gt3Cars) ? setupsUpdatesSnapshot.gt3Cars.slice(0, 3).join(", ") : "GT3, GT4, Porsche Cup";
      await recordBopOrBuildChange(this.getTeamStore(), { kind: "build", label: "setups " + cars }).catch(() => null);
      await recordBopOrBuildChange(this.getTeamStore(), { kind: "bop", label: "BoP/build GT3 GT4 Porsche Cup" }).catch(() => null);
    }
    return result;
  }
  async runRadar(opts = {}) {
    const env = await this.mergedEnv();
    const runtimeCfg = await this.ctx.storage.get("radar_runtime_config").catch(() => null);
    return runRadarCycle({
      env,
      api: (method, route, body) => this.api(method, route, body),
      store: { get: (k) => this.ctx.storage.get(k), put: (k, v) => this.ctx.storage.put(k, v) },
      fallbackFeed: raceForumFeed,
      sourcesConfig: runtimeCfg || null,
      force: Boolean(opts.force),
      dryRun: Boolean(opts.dryRun),
      now: new Date(),
      weeklyData: weeklyBriefingData,
    });
  }
  async handlePromoSetupsAction({ userId, action = "estado", car = "" } = {}) {
    if (action === "pedir") {
      const r = await this.promoSetups.claimPack({ userId, car });
      if (r.ok) {
        return {
          ...r,
          message: `Pack promocional activado para **${r.grant.carLabel}** durante **${r.grant.daysLeft} días** (hasta \`${r.grant.expiresAt}\`). Suma **${r.grant.requiredMerit} aportaciones** al equipo (debriefs, telemetría/vueltas o ayuda en setups/foro) para desbloquearlo de forma permanente.`,
        };
      }
      if (r.reason === "expired_needs_merit") {
        return {
          ...r,
          message: `Tu pack promocional de **${r.grant.carLabel}** caducó el \`${r.grant.expiredAt}\` y está bloqueado (${r.grant.meritPoints}/${r.grant.requiredMerit} aportes). Comparte debriefs, vueltas o ayuda en setups/foro y usa \`/pack-promo accion:renovar\`.`,
        };
      }
      return {
        ...r,
        message: `Ya tienes asignado tu pack promocional para **${r.grant?.carLabel || "tu coche"}** (estado: \`${r.grant?.status || "activo"}\`, aportes: ${r.grant?.meritPoints || 0}/${r.grant?.requiredMerit || 2}).`,
      };
    }
    if (action === "renovar") {
      const r = await this.promoSetups.renewOrUnlock({ userId });
      if (r.ok) {
        return { ...r, message: `Acceso desbloqueado por mérito para **${r.grant.carLabel}** (${r.grant.meritPoints}/${r.grant.requiredMerit} aportes). Gracias por sumar al equipo.` };
      }
      if (r.reason === "insufficient_merit") {
        return { ...r, message: `Te faltan **${r.missing}** aportaciones válidas al equipo para renovar **${r.grant.carLabel}** (${r.grant.meritPoints}/${r.grant.requiredMerit}).` };
      }
      return { ...r, message: "Aún no has pedido ningún pack promocional. Usa `/pack-promo accion:pedir coche:...`." };
    }
    const st = await this.promoSetups.getStatus({ userId });
    if (st.status === "none") {
      return { ...st, message: "No tienes ningún pack promocional activo. Puedes elegir **1 coche** con `/pack-promo accion:pedir coche:...`." };
    }
    if (st.status === "unlocked") {
      return { ...st, message: `Pack **${st.carLabel}**: desbloqueado por mérito (${st.meritPoints}/${st.requiredMerit} aportes).` };
    }
    if (st.status === "expired_locked") {
      return { ...st, message: `Pack **${st.carLabel}**: caducado y bloqueado desde \`${st.expiredAt}\` (${st.meritPoints}/${st.requiredMerit} aportes). Aporta al equipo y usa \`/pack-promo accion:renovar\`.` };
    }
    return { ...st, message: `Pack **${st.carLabel}**: activo (${st.daysLeft} días restantes, caduca \`${st.expiresAt}\` · aportes: ${st.meritPoints}/${st.requiredMerit}).` };
  }
  async getBotPersona() {
    const saved = await this.store.get("bot_persona_config").catch(() => null);
    return normalizeBotPersona(saved || {});
  }
  async setBotPersona(patch = {}) {
    const prev = await this.getBotPersona();
    const next = normalizeBotPersona({ ...prev, ...patch });
    const changed = await this.store.put("bot_persona_config", next);
    return { ok: true, d1Reads: 0, saved: Boolean(changed), botPersona: next };
  }
  async getActiveWindow() {
    const env = await this.mergedEnv();
    const override = await this.store.get("active_window_config").catch(() => null);
    return getActiveWindowStatus({ now: new Date(), env, override });
  }
  async setActiveWindow(patch = {}) {
    const env = await this.mergedEnv();
    const prev = (await this.store.get("active_window_config").catch(() => null)) || {};
    const next = {
      startHour: patch.startHour !== undefined ? Number(patch.startHour) : (prev.startHour ?? Number(env.BOT_ACTIVE_START_HOUR ?? 8)),
      endHour: patch.endHour !== undefined ? Number(patch.endHour) : (prev.endHour ?? Number(env.BOT_ACTIVE_END_HOUR ?? 1)),
      timeZone: String(patch.timeZone || prev.timeZone || env.BOT_ACTIVE_TZ || "Europe/Madrid").trim() || "Europe/Madrid",
      updatedAt: new Date().toISOString(),
    };
    await this.store.put("active_window_config", next);
    const status = getActiveWindowStatus({ now: new Date(), env, override: next });
    return { ok: true, d1Reads: 0, saved: true, activeWindow: status };
  }
  async getPanelState() {
    const env = await this.mergedEnv();
    const runtimeCfg = await this.store.get("radar_runtime_config").catch(() => null);
    const effective = buildRadarSourcesConfig(env, runtimeCfg);
    const bopCache = await this.store.get("bop_laps_cache").catch(() => null);
    const dedicated = await this.store.get("dedicated_channels_map").catch(() => null);
    const lastBoot = await this.store.get("last_boot_verify").catch(() => null);
    const raceHistory = (await this.store.get("race_reports_history").catch(() => null)) || [];
    const liveriesMap = (await this.store.get("liveries_published_map").catch(() => null)) || {};
    const optOutMap = (await this.store.get("outreach_optout_map").catch(() => null)) || {};
    const activeWindow = await this.getActiveWindow();
    const botPersona = await this.getBotPersona();
    const raceSummaries = summarizeRaceReports(Array.isArray(raceHistory) ? raceHistory : []);
    const guildId = String(env.DISCORD_GUILD_ID || "1188239582865661992");
    const protectedRoles = PROTECTED_ROLES.map((r) => ({ id: r.id, name: r.name, preserve: true }));
    // Resumen por servidor construido solo con lo ya leído arriba (0 lecturas extra, 0 D1).
    const guildSummary = {
      id: guildId,
      name: "Muntrume Motorsport",
      isDefault: true,
      activeWindow: activeWindow || null,
      bopLaps: bopCache ? Number(bopCache.parsedLapsCount || 0) : 0,
      bopUpdatedAt: bopCache?.updatedAt || null,
      dedicatedChannels: dedicated && typeof dedicated === "object" ? Object.keys(dedicated).length : 0,
      lastBootAt: lastBoot?.at || null,
      protectedRoles,
    };
    return {
      ok: true,
      d1Reads: 0,
      codeRev: CODE_REV,
      guildId,
      guilds: [guildSummary],
      protectedRoles,
      activeWindow,
      botPersona,
      radarConfig: {
        minBatch: Number(runtimeCfg?.minBatch || 2) || 2,
        youtube: { enabled: effective.youtube.enabled, channelIds: effective.youtube.channelIds, playlistIds: effective.youtube.playlistIds },
        reddit: { enabled: effective.reddit.enabled, subreddits: effective.reddit.subreddits },
        x: { enabled: effective.x.enabled, handles: effective.x.handles, endpoint: effective.x.endpoint },
      },
      bopSummary: bopCache ? {
        updatedAt: bopCache.updatedAt || null,
        parsedLapsCount: bopCache.parsedLapsCount || 0,
        emojiDiag: bopCache.emojiDiag || null,
      } : null,
      dedicatedChannels: dedicated || null,
      botEmail: {
        address: String(env.BOT_EMAIL_FROM || "bot@muntru.me"),
        providerConfigured: Boolean(env.RESEND_API_KEY || env.BREVO_API_KEY),
      },
      raceSummaries,
      liveriesCount: Object.keys(liveriesMap).length,
      optedOutCount: Object.keys(optOutMap).length,
      lastBootVerify: lastBoot ? { at: lastBoot.at || null, progressiveAccess: lastBoot.progressiveAccess || null, bopLaps: lastBoot.bopLaps || null } : null,
    };
  }
  async setRadarConfig(patch = {}) {
    const env = await this.mergedEnv();
    const prev = (await this.ctx.storage.get("radar_runtime_config").catch(() => null)) || {};
    const split = (v) => Array.isArray(v)
      ? v.map((x) => String(x || "").trim()).filter(Boolean)
      : String(v || "").split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);
    const next = {
      minBatch: Math.max(1, Math.min(10, Number(patch.minBatch ?? prev.minBatch ?? 2) || 2)),
      youtube: {
        enabled: patch.youtube?.enabled !== undefined ? Boolean(patch.youtube.enabled) : (prev.youtube?.enabled ?? true),
        channelIds: patch.youtube?.channelIds !== undefined ? split(patch.youtube.channelIds) : (prev.youtube?.channelIds || []),
        playlistIds: patch.youtube?.playlistIds !== undefined ? split(patch.youtube.playlistIds) : (prev.youtube?.playlistIds || []),
      },
      reddit: {
        enabled: patch.reddit?.enabled !== undefined ? Boolean(patch.reddit.enabled) : (prev.reddit?.enabled ?? true),
        subreddits: patch.reddit?.subreddits !== undefined ? split(patch.reddit.subreddits) : (prev.reddit?.subreddits || ["iRacing"]),
      },
      x: {
        enabled: patch.x?.enabled !== undefined ? Boolean(patch.x.enabled) : Boolean(prev.x?.enabled ?? false),
        handles: patch.x?.handles !== undefined ? split(patch.x.handles) : (prev.x?.handles || []),
        endpoint: patch.x?.endpoint !== undefined ? String(patch.x.endpoint || "").trim() : String(prev.x?.endpoint || ""),
      },
      updatedAt: new Date().toISOString(),
    };
    await this.ctx.storage.put("radar_runtime_config", next);
    const effective = buildRadarSourcesConfig(env, next);
    return {
      ok: true,
      d1Reads: 0,
      saved: true,
      radarConfig: {
        minBatch: next.minBatch,
        youtube: { enabled: effective.youtube.enabled, channelIds: effective.youtube.channelIds, playlistIds: effective.youtube.playlistIds },
        reddit: { enabled: effective.reddit.enabled, subreddits: effective.reddit.subreddits },
        x: { enabled: effective.x.enabled, handles: effective.x.handles, endpoint: effective.x.endpoint },
      },
    };
  }
  async registerSlashCommands(opts = {}) {
    if (!this.env.DISCORD_BOT_TOKEN) {
      return { ok: false, skipped: true, reason: "missing_token", d1Reads: 0, guildCount: 0, guildStatus: 0, globalCount: 0, globalStatus: 0 };
    }
    const env = await this.mergedEnv();
    const appId = String(env.DISCORD_APPLICATION_ID || "1581452035994292278");
    const guildId = String(opts.guildId || env.DISCORD_GUILD_ID || "1188239582865661992");
    const { guildPayload, globalPayload } = buildDeduplicatedCommandSets(ONBOARDING_COMMANDS, AUTOSORT_COMMANDS);
    const prune = opts.prune === true;
    const synced = await syncRegisteredCommands({
      guildUrl: `/applications/${appId}/guilds/${guildId}/commands`,
      globalUrl: `/applications/${appId}/commands`,
      guildPayload,
      globalPayload,
      prune,
      request: (method, route, body) => this.api(method, route, body),
      token: this.env.DISCORD_BOT_TOKEN,
      log: () => {},
    });
    const unauthorized = synced.guild?.status === 401;
    return {
      ok: Boolean(synced.ok),
      skipped: unauthorized,
      reason: unauthorized ? "unauthorized_token" : undefined,
      d1Reads: 0,
      prune,
      guildCount: guildPayload.length,
      guildCreated: synced.guild?.created || 0,
      guildUpdated: synced.guild?.updated || 0,
      guildDeleted: synced.guild?.deleted || 0,
      globalCount: globalPayload.length,
      globalSkipped: Boolean(synced.global?.skippedScope),
      globalDeleted: synced.global?.deleted || 0,
    };
  }
  async runServerHealth(opts = {}) {
    const env = await this.mergedEnv();
    return runServerHealthAudit({
      env,
      api: (method, route, body) => this.api(method, route, body),
      store: { get: (k) => this.ctx.storage.get(k), put: (k, v) => this.ctx.storage.put(k, v) },
      force: Boolean(opts.force),
      dryRun: Boolean(opts.dryRun),
      now: new Date(),
    });
  }
  async auditRoles() {
    const env = await this.mergedEnv();
    const res = await auditGuildRoles({
      env,
      api: (method, route, body) => this.api(method, route, body),
      store: { get: (k) => this.ctx.storage.get(k), put: (k, v) => this.ctx.storage.put(k, v) },
    });
    return { ...res, memberRoleMap: undefined };
  }
  async consolidateRoles(opts = {}) {
    const env = await this.mergedEnv();
    return consolidateGuildRoles({
      env,
      api: (method, route, body) => this.api(method, route, body),
      store: { get: (k) => this.ctx.storage.get(k), put: (k, v) => this.ctx.storage.put(k, v) },
      botUserId: this.botId || env.DISCORD_APPLICATION_ID || null,
      removeRoleIds: opts.removeRoleIds || null,
      fallbackRoleId: opts.fallbackRoleId || null,
      renameMap: opts.renameMap || null,
      dryRun: opts.dryRun !== false,
    });
  }
  async applyProgressiveAccess(opts = {}) {
    const baseEnv = await this.mergedEnv();
    const env = opts.guildId ? { ...baseEnv, DISCORD_GUILD_ID: String(opts.guildId) } : baseEnv;
    return applyProgressiveAccess({
      env,
      api: (method, route, body) => this.api(method, route, body),
      store: { get: (k) => this.ctx.storage.get(k), put: (k, v) => this.ctx.storage.put(k, v) },
      dryRun: Boolean(opts.dryRun),
    });
  }
  async syncRoleColors(opts = {}) {
    const baseEnv = await this.mergedEnv();
    const env = opts.guildId ? { ...baseEnv, DISCORD_GUILD_ID: String(opts.guildId) } : baseEnv;
    return syncGuildRoleColors({
      env,
      api: (method, route, body) => this.api(method, route, body),
      store: { get: (k) => this.ctx.storage.get(k), put: (k, v) => this.ctx.storage.put(k, v) },
      botUserId: this.botId || env.DISCORD_APPLICATION_ID || null,
      dryRun: Boolean(opts.dryRun),
    });
  }
  async syncBopLaps(opts = {}) {
    const env = await this.mergedEnv();
    const store = { get: (k) => this.ctx.storage.get(k), put: (k, v) => this.ctx.storage.put(k, v) };
    const prev = await store.get("bop_laps_table_message").catch(() => null);
    let result;
    try {
      result = await syncBopLapsTable({
        env,
        api: (method, route, body) => this.api(method, route, body),
        store,
        weeklyData: weeklyBriefingData,
        weekNum: opts.weekNum ? Number(opts.weekNum) : null,
        force: Boolean(opts.force),
        dryRun: Boolean(opts.dryRun),
        now: new Date(),
      });
    } catch (e) {
      await alertLapsFailure({ api: (m, r, b) => this.api(m, r, b), env, store: this.getTeamStore(), source: "bop-laps", detail: String(e && e.message).slice(0, 80) }).catch(() => null);
      throw e;
    }
    if (result && result.ok === false) {
      await alertLapsFailure({ api: (m, r, b) => this.api(m, r, b), env, store: this.getTeamStore(), source: "bop-laps", detail: result.action || ("HTTP " + (result.status || 0)) }).catch(() => null);
    } else if (result && result.recordsSnapshot) {
      const recs = await alertNewTeamRecords({
        api: (m, r, b) => this.api(m, r, b), env, store: this.getTeamStore(),
        prevSnapshot: prev && prev.recordsSnapshot ? prev.recordsSnapshot : {},
        currSnapshot: result.recordsSnapshot,
      }).catch(() => ({ sent: [] }));
      if (recs && recs.sent && recs.sent.length) await recordNewLaps(this.getTeamStore(), recs.sent).catch(() => null);
    }
    return result;
  }
  async runSiteHealthWatch() {
    const env = await this.mergedEnv();
    const out = await runSiteHealthWatch({ store: this.getTeamStore(), api: (m, r, b) => this.api(m, r, b), env });
    await this.ctx.storage.put("site_health_last_run_ms", Date.now());
    return out;
  }
  async sweepOnboardingPending() {
    const env = await this.mergedEnv();
    const out = await sweepStaleOnboarding({ api: (m, r, b) => this.api(m, r, b), env, store: this.getTeamStore() });
    await this.ctx.storage.put("onboard_sweep_last_run_ms", Date.now());
    return out;
  }
  async runMergedOwnerDigest({ mode = "scheduled", weekly = false } = {}) {
    const env = await this.mergedEnv();
    return runActivityDigest({
      env, store: this.getTeamStore(), api: (m, r, b) => this.api(m, r, b),
      counters: this.getOwnerCounters(), snapshots: () => this.ownerDigestSnapshots(),
      mode, weekly, log,
    });
  }
  async handleOwnerOpsRemote(interaction) {
    const env = await this.mergedEnv();
    const out = await handleOwnerOpsInteraction(interaction, {
      env, store: this.getTeamStore(), api: (m, r, b) => this.api(m, r, b),
      runNow: () => this.runMergedOwnerDigest({ mode: "manual" }),
      fetchMessage: async (channelId, messageId) => {
        const res = await this.api("GET", "/channels/" + channelId + "/messages/" + messageId);
        return res && res.ok ? res.data : null;
      },
    });
    return out && out.response ? out.response : { type: 4, data: { flags: 64, content: "…" } };
  }
  async noteOnboardingInteraction(interaction, langOut) {
    if (!interaction || !langOut) return;
    const env = await this.mergedEnv();
    const cid = String(interaction.data?.custom_id || "");
    const assignedLang = cid === "lang:en" ? "en" : cid === "lang:es" ? "es" : null;
    const assignedInterest = cid === "onboard:interests";
    if (!assignedLang && !assignedInterest) return;
    const roles = afterOnboardingRoles(interaction, assignedLang, assignedInterest);
    const member = { ...(interaction.member || {}), roles, user: interaction.member?.user || interaction.user };
    const user = member.user || {};
    const store = this.getTeamStore();
    if (hasCompletedOnboarding(member)) {
      const alert = await alertOnboardingComplete({ api: (m, r, b) => this.api(m, r, b), env, store, member, user }).catch(() => null);
      if (alert && alert.ok && !alert.skipped) {
        await recordOnboardedPilot(store, {
          displayName: displayNameOf(member, user),
          category: favouriteCategoryOf(roles),
          language: languageOfRoles(roles),
        }).catch(() => null);
      }
    } else {
      await notePendingOnboarding({ store, userId: user.id, displayName: displayNameOf(member, user), roles }).catch(() => null);
    }
  }
  async getBopLapsCache(opts = {}) {
    const cached = (await this.ctx.storage.get("bop_laps_cache")) || null;
    const ageMs = cached?.updatedAt ? (Date.now() - Date.parse(String(cached.updatedAt))) : Infinity;
    if (opts.refreshIfStale && (!cached || !Number.isFinite(ageMs) || ageMs > 15_000)) {
      await this.syncBopLaps({ dryRun: false }).catch(() => {});
      return (await this.ctx.storage.get("bop_laps_cache")) || cached;
    }
    return cached;
  }
  async runGeneralMaintenance(opts = {}) {
    const env = await this.mergedEnv();
    return runFullGeneralMaintenance({
      env,
      api: (method, route, body) => this.api(method, route, body),
      store: { get: (k) => this.ctx.storage.get(k), put: (k, v) => this.ctx.storage.put(k, v) },
      botUserId: this.botId || env.DISCORD_APPLICATION_ID || "1581452035994292278",
      dryRun: Boolean(opts.dryRun),
    });
  }
  async publishIracingProtest(payload = {}) {
    const env = await this.mergedEnv();
    return processIracingProtest({
      payload,
      env,
      api: (method, route, body) => this.api(method, route, body),
      store: { get: (k) => this.ctx.storage.get(k), put: (k, v) => this.ctx.storage.put(k, v) },
      dryRun: Boolean(payload.dryRun),
    });
  }
  async publishLivery(payload = {}) {
    const env = await this.mergedEnv();
    return publishLiveryToDesigns({
      payload,
      env,
      api: (method, route, body) => this.api(method, route, body),
      store: { get: (k) => this.ctx.storage.get(k), put: (k, v) => this.ctx.storage.put(k, v) },
      dryRun: Boolean(payload.dryRun),
    });
  }
  async getPublishedLiveries() {
    const map = (await this.ctx.storage.get("liveries_published_map").catch(() => null)) || {};
    return Object.entries(map).map(([dedupeKey, v]) => ({ dedupeKey, ...v }));
  }
  async getRaceSummaries() {
    const list = (await this.ctx.storage.get("race_reports_history").catch(() => null)) || [];
    return summarizeRaceReports(Array.isArray(list) ? list : []);
  }
  async runBootVerifyOnce() {
    const prev = await this.ctx.storage.get("boot_verified_rev");
    if (prev && prev.rev === CODE_REV) return prev;
    if (!this.env.DISCORD_BOT_TOKEN) return null;
    const env = await this.mergedEnv();
    const appId = String(env.DISCORD_APPLICATION_ID || "1581452035994292278");
    const guildId = String(env.DISCORD_GUILD_ID || "1188239582865661992");
    const botLogId = String(env.AUTOSORT?.targets?.log || "1581462727489232987");

    // 1) Never auto-sync slash commands on boot (prevents 401 storms & duplicate global/guild commands; use explicit admin sync).
    const guildReg = { ok: true, status: 0, skipped: true };
    const globalReg = { ok: true, status: 0, skipped: true };

    // 2) Run non-destructive channel-by-channel & archive sweep + real channel utility audit
    const sweep = await this.organizeArchive({ scope: "all", dryRun: false, limitPerChannel: 25 });
    const chRes = await this.api("GET", `/guilds/${guildId}/channels`);
    const utility = auditChannelUtility(chRes?.ok && Array.isArray(chRes.data) ? chRes.data : []);

    // 3) Post one clean 2027 S1 Race Forum digest thread in #race-forum (deduped via DO storage, 0 D1)
    const raceForumId = String(env.AUTOSORT?.targets?.raceForum || "1351882142078079017");
    const postedForum = (await this.ctx.storage.get("race_forum_posted_ids")) || [];
    const postedSet = new Set(Array.isArray(postedForum) ? postedForum : []);
    let raceForumStatus = 0;
    const digestKey = "2027s1-w1-digest";
    if (raceForumId && !postedSet.has(digestKey)) {
      const forumCh = chRes?.ok && Array.isArray(chRes.data) ? chRes.data.find((c) => String(c.id) === raceForumId) : null;
      const digestText = stripLeadingEmoji([
        "Resumen de la semana activa 2027 Season 1 (solo road/formula, sin ovalos ni fixed):",
        "• " + formatWeekScopeLine(weeklyBriefingData, "es"),
        "• Setups del equipo (`_Q`, `_R`, `_END`, `_W`): <https://muntru.me/setups/> · Calendario: <https://muntru.me/calendar/> · BoP: <https://muntru.me/bop/>",
      ].join("\n"));
      let threadRes;
      if (forumCh && forumCh.type === 15) {
        const firstTag = Array.isArray(forumCh.available_tags) && forumCh.available_tags.length > 0 ? [forumCh.available_tags[0].id] : [];
        const payload = {
          name: "2027 Season 1 · Semana activa",
          message: { content: digestText, flags: 4, allowed_mentions: { parse: [] } },
        };
        if (firstTag.length > 0) payload.applied_tags = firstTag;
        threadRes = await this.api("POST", `/channels/${raceForumId}/threads`, payload);
      } else {
        threadRes = await this.api("POST", `/channels/${raceForumId}/messages`, {
          content: digestText,
          flags: 4,
          allowed_mentions: { parse: [] },
        });
      }
      raceForumStatus = threadRes?.status || 0;
      if (threadRes?.ok) {
        postedSet.add(digestKey);
        await this.ctx.storage.put("race_forum_posted_ids", [...postedSet]);
      }
    }

    // 3b) Publish weekly 2027 S1 briefing (deduped by week_num in DO JSON storage, 0 D1)
    const weeklyBriefing = await this.sendWeeklyBriefing({ dryRun: false });

    // 3c) Detect Garage 61 setup report changes and notify `#setups` if new variants/updates exist (0 D1)
    const setupsUpdate = await this.checkSetupsUpdates({ dryRun: false });

    // 3d) Run initial Radar cycle (deduped by URL/ID in DO JSON storage, 0 D1)
    const radar = await this.runRadar({ dryRun: false });

    // 3e) Run periodic Server Health & Pinned Index sync (0 D1, 0 deletions)
    const serverHealth = await this.runServerHealth({ dryRun: false });

    // 3f) Run Roles Audit + safe consolidation of non-iRacing/empty redundant roles (0 D1, backup first)
    const rolesAudit = await this.auditRoles();
    const emptyRedundantIds = (rolesAudit.roles || [])
      .filter((r) => !r.managed && r.name !== "@everyone" && r.memberCount === 0 && /^(Staff|Piloto|Clase\s)/i.test(r.name))
      .map((r) => r.id);
    const otherSimIds = (rolesAudit.roles || [])
      .filter((r) => !r.managed && r.category === "other_sim")
      .map((r) => r.id);
    const rolesConsolidation = await this.consolidateRoles({
      removeRoleIds: [...new Set([...otherSimIds, ...emptyRedundantIds])],
      fallbackRoleId: "1218981826954006692", // Iracing
      dryRun: false,
    });

    // 3g) Apply progressive channel access & pinned role selector (backup overwrites first, 0 D1)
    const progressiveAccess = await this.applyProgressiveAccess({ dryRun: false });
    const welcomeGuide = await syncWelcomeGuideMessage({
      api: (method, route, body) => this.api(method, route, body),
      store: { get: (k) => this.ctx.storage.get(k), put: (k, v) => this.ctx.storage.put(k, v) },
      dryRun: false,
    });

    // 3h) Force-push clean #setups BoP Lap Table once on CODE_REV 36 (removes old SUPPRESS_EMBEDS & refreshes #laps)
    const bopLaps = await this.syncBopLaps({ dryRun: false, force: true });

    // 3h) Clean ONLY Muntru Bot's unpinned messages in #general, index historical eras & audit abandoned channels (0 D1)
    const generalMaintenance = await this.runGeneralMaintenance({ dryRun: false });

    // 4) Post one single verification message strictly to #bot-log (NEVER #general)
    const nowIso = new Date().toISOString();
    const testContent = [
      `Verificación de política de silencio en #general y enrutado por canal (${nowIso})`,
      `• #general (<#${CHANNEL_ROUTES.general}>): avisos automáticos bloqueados (idle=OFF, engage=OFF); solo @mención explícita con cooldown de 120 s o comandos públicos`,
      `• Enrutado activo (0 D1): logs/pruebas -> <#${CHANNEL_ROUTES.logs}> · setups/Garage 61 -> <#${CHANNEL_ROUTES.setups}> · briefing/condiciones -> <#${CHANNEL_ROUTES.series}> · radar noticias -> <#${CHANNEL_ROUTES.raceForum}> + <#${CHANNEL_ROUTES.series}>`,
      `• Redacción con datos reales: sin relleno genérico, citando 2027 Season 1 (IMSA, GT Sprint, NEC W13), circuitos y variantes _Q/_R/_END/_W`,
      `• Comandos sincronizados: ${guildReg?.ok ? allCmds.length : 0} servidor (HTTP ${guildReg?.status || 0}) · ${globalReg?.ok ? globalCmds.length : 0} globales (HTTP ${globalReg?.status || 0}) · <https://bot.muntru.me>`,
    ].join("\n");
    const pingRes = await this.api("POST", `/channels/${botLogId}/messages`, {
      content: toMarkdownLog(stripLeadingEmoji(testContent)),
      flags: 4,
      allowed_mentions: { parse: [] },
    });

    const summary = {
      rev: CODE_REV,
      at: nowIso,
      guildCmdsStatus: guildReg?.status || 0,
      guildCmdsCount: guildReg?.ok ? allCmds.length : 0,
      globalCmdsStatus: globalReg?.status || 0,
      globalCmdsCount: globalReg?.ok ? globalCmds.length : 0,
      channelsAudited: sweep.channelsAudited,
      channelUtility: {
        active: utility.active.length,
        quietEssential: utility.quietEssential.length,
        reviewCandidates: utility.reviewCandidates.map((c) => c.name),
      },
      raceForumStatus,
      weeklyBriefing: {
        weekNum: weeklyBriefing.weekNum,
        skipped: Boolean(weeklyBriefing.skipped),
        status: weeklyBriefing.status || 0,
        channelId: weeklyBriefing.channelId || null,
        messageId: weeklyBriefing.messageId || null,
      },
      setupsUpdate: {
        fingerprint: setupsUpdate.fingerprint,
        skipped: Boolean(setupsUpdate.skipped),
        status: setupsUpdate.status || 0,
        channelId: setupsUpdate.channelId || null,
        messageId: setupsUpdate.messageId || null,
      },
      radar: {
        skipped: Boolean(radar.skipped),
        reason: radar.reason || null,
        newCount: radar.newCount || 0,
        raceForumStatus: radar.raceForumStatus || 0,
        forumThreadId: radar.forumThreadId || null,
        digestStatus: radar.digestStatus || 0,
        digestChannelId: radar.digestChannelId || null,
        digestMessageId: radar.digestMessageId || null,
      },
      serverHealth: {
        skipped: Boolean(serverHealth.skipped),
        indexAction: serverHealth.index?.action || null,
        indexMessageId: serverHealth.index?.messageId || null,
        indexPinStatus: serverHealth.index?.pinStatus || 0,
        inactiveCount: Array.isArray(serverHealth.inactiveChannels) ? serverHealth.inactiveChannels.length : 0,
        duplicateThreadsCount: Array.isArray(serverHealth.duplicateThreads) ? serverHealth.duplicateThreads.length : 0,
        botLogStatus: serverHealth.botLogStatus || 0,
      },
      rolesAudit: {
        totalRoles: rolesAudit.totalRoles,
        totalMembersFetched: rolesAudit.totalMembersFetched,
        membersStatus: rolesAudit.membersStatus,
        otherSimCount: otherSimIds.length,
        deletedCount: (rolesConsolidation.deletions || []).filter((d) => d.status === 204 || d.status === 200).length,
        skippedHierarchy: (rolesConsolidation.skipped || []).map((s) => `${s.name} (${s.reason})`),
        remainingHumanCount: (rolesConsolidation.remainingHumanRoles || []).length,
        botLogStatus: rolesConsolidation.botLogStatus || 0,
      },
      progressiveAccess: {
        createdSetupsRole: Boolean(progressiveAccess.createdSetupsRole),
        setupsRoleId: progressiveAccess.roles?.setups || null,
        lapsPublicStatus: progressiveAccess.lapsPublicStatus || 0,
        dedicatedChannels: progressiveAccess.dedicatedChannels || null,
        updatedChannels: progressiveAccess.updatedCount || 0,
        failedChannels: progressiveAccess.failedCount || 0,
        tiers: progressiveAccess.tiers || null,
        selectorAction: progressiveAccess.selector?.action || null,
        selectorMessageId: progressiveAccess.selector?.messageId || null,
        botLogStatus: progressiveAccess.botLogStatus || 0,
      },
      welcomeGuide: {
        action: welcomeGuide.action || null,
        messageId: welcomeGuide.messageId || null,
        status: welcomeGuide.status || 0,
      },
      bopLaps: {
        action: bopLaps.action || null,
        skipped: Boolean(bopLaps.skipped),
        reason: bopLaps.reason || null,
        channelId: bopLaps.channelId || null,
        messageId: bopLaps.messageId || null,
        channelsScanned: bopLaps.channelsScanned || [],
        activeCategories: bopLaps.activeCategories || [],
        messagesScanned: bopLaps.messagesScanned || 0,
        latestMessageAt: bopLaps.latestMessageAt || null,
        latestHasEmbed: Boolean(bopLaps.latestHasEmbed),
        latestIsWebhook: Boolean(bopLaps.latestIsWebhook),
        parsedLapsCount: bopLaps.parsedLapsCount || 0,
        tracks: bopLaps.tracks || [],
        totalRecorded: bopLaps.totalRecorded || 0,
        emojiDiag: bopLaps.emojiDiag || null,
      },
      generalMaintenance: {
        botDeletedInGeneral: generalMaintenance.cleanup?.deletedCount || 0,
        botFoundInGeneral: generalMaintenance.cleanup?.foundBotMessages || 0,
        scannedInGeneral: generalMaintenance.cleanup?.scannedTotal || 0,
        erasIndexed: generalMaintenance.erasIndexed || [],
        archiveEmbedsPosted: generalMaintenance.embedsPosted || 0,
        emptyChannels: generalMaintenance.emptyChannels || [],
        abandonedCandidates: generalMaintenance.abandonedCandidates || [],
        botLogStatus: generalMaintenance.botLogStatus || 0,
      },
      embedsPosted: sweep.embedsPosted,
      testMsgStatus: pingRes?.status || 0,
      testMsgId: pingRes?.data?.id || null,
      testChannelId: botLogId,
    };
    await this.ctx.storage.put("boot_verified_rev", summary);
    log({ msg: "boot_verify_done", ...summary });
    return summary;
  }

  // ---------- scheduled tasks (one-shot alarms, REST only, no WebSocket) ----------
  async taskState() {
    const st = async (k) => { try { return await this.ctx.storage.get(k); } catch { return null; } };
    let nl = null; try { nl = await this.getTeamStore().get("newsletter_offd1_v1"); } catch {} // off-D1 bulletin (team store)
    const od = await st(DIGEST_LAST_KEY);
    const digestSettings = await loadDigestSettings(this.getTeamStore()).catch(() => ({ enabled: true, hour: 21 }));
    const bop = await st("bop_laps_table_message");
    const marks = (await st("sched_marks_v1")) || {};
    const asst = await st("assistant_state_json");
    let nextReminderMs = null;
    for (const r of (asst && Array.isArray(asst.reminders) ? asst.reminders : [])) {
      if (r && !r.sent && Number.isFinite(Number(r.atMs))) { const due = Number(r.atMs) - (Number(r.leadMin) || 0) * 60000; if (nextReminderMs == null || due < nextReminderMs) nextReminderMs = due; }
    }
    return {
      newsletterDoneDay: nl && (nl.ok || (nl.attempts || 0) >= 3) ? nl.day : null,
      ownerDoneDay: od && od.dailyDate ? od.dailyDate : null,
      digestHour: digestSettings.hour,
      digestEnabled: digestSettings.enabled,
      dailyDoneDay: marks.dailyDigestDay || null,
      radarLast: Number((await st("radar_last_run_ms")) || 0),
      healthLast: Number((await st("server_health_last_run_ms")) || 0),
      siteHealthLast: Number((await st("site_health_last_run_ms")) || 0),
      onboardSweepLast: Number((await st("onboard_sweep_last_run_ms")) || 0),
      bopLast: Math.max(Number((bop && bop.lastPublishedMs) || 0), Number(marks.bopLastMs || 0)),
      weeklyBriefingDay: marks.weeklyBriefingDay || null,
      setupsUpdatesDay: marks.setupsUpdatesDay || null,
      appUpdatesDay: marks.appUpdatesDay || null,
      iracingNewsLast: Number(marks.iracingNewsLastMs || 0),
      nextReminderMs,
      racesMotivationDay: marks.racesMotivationDay || null,
      racePhrasesLast: Number(marks.racePhrasesLastMs || 0),
      automationMarks: marks.automations || {},
    };
  }
  async planNow() {
    const env = await this.mergedEnv();
    const state = await this.taskState();
    const win = getActiveWindowStatus({ now: new Date(), env });
    state.windowEdgeMs = this.windowEdgeMs(win);
    return planTasks(Date.now(), state, env);
  }
  /** Sets ONE alarm at the next task time (or a few seconds ahead if something is overdue). Never a short polling loop. */
  async scheduleTasks({ catchUp = false } = {}) {
    const plan = await this.planNow();
    const now = Date.now();
    let at;
    if (plan.due.length && catchUp) at = now + 5000;
    else if (plan.next) at = plan.next.at;
    else at = now + 6 * 3600_000;
    if (plan.due.length && !catchUp) at = Math.min(at, now + 15 * 60_000);
    if (this.awake) return plan; // heartbeat alarm owns the timer while awake
    const cur = await this.ctx.storage.getAlarm();
    if (!cur || Math.abs(cur - at) > 30_000) await this.ctx.storage.setAlarm(at);
    return plan;
  }
  async tasksStatus() {
    const plan = await this.planNow();
    const alarm = await this.ctx.storage.getAlarm();
    const fmt = (ms) => ms ? new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(ms)) + " (Madrid)" : null;
    const last = (await this.ctx.storage.get("sched_last_run_v1")) || null;
    return {
      nextAlarmAt: alarm, nextAlarm: fmt(alarm),
      nextTask: plan.next ? { name: plan.next.name, label: TASK_DEFS[plan.next.name]?.label || plan.next.name, at: fmt(plan.next.at) } : null,
      due: plan.due,
      schedule: plan.schedule.map((s) => ({ name: s.name, at: fmt(s.at) })),
      lastRun: last,
    };
  }
  /** Runs the due tasks through the Discord REST API. Does not open the Gateway WebSocket. Each task keeps its own dedupe. */
  async runScheduledTasks({ force = false } = {}) {
    const env = await this.mergedEnv();
    const plan = await this.planNow();
    const due = force ? Object.keys(TASK_DEFS) : plan.due;
    const now = Date.now();
    const results = {};
    const marks = (await this.ctx.storage.get("sched_marks_v1")) || {};
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date(now));
    const run = async (name, fn) => { if (!due.includes(name)) return; try { const r = await fn(); results[name] = r && typeof r === "object" ? { action: r.action || (r.skipped ? "skipped" : "ok"), skipped: !!r.skipped, reason: r.reason, ok: r.ok } : r; } catch (e) { results[name] = { error: String(e && e.message).slice(0, 100) }; } };
    await run("newsletter", () => this.runNewsletterOffD1({ env, now }));
    await run("ownerDigest", async () => {
      const daily = await this.runMergedOwnerDigest({ mode: "scheduled", weekly: false });
      const weekly = await this.runMergedOwnerDigest({ mode: "scheduled", weekly: true });
      return daily && daily.action === "sent" ? daily : weekly;
    });
    await run("dailyDigest", async () => { const d = await this.getDigest(); const r = typeof d.maybeSendDaily === "function" ? await d.maybeSendDaily() : null; marks.dailyDigestDay = today; return r; });
    await run("radar", () => this.runRadar({ dryRun: false }));
    await run("serverHealth", () => this.runServerHealth({ dryRun: false }));
    await run("siteHealth", () => this.runSiteHealthWatch());
    await run("onboardSweep", () => this.sweepOnboardingPending());
    await run("bopLaps", async () => { const r = await this.syncBopLaps({ dryRun: false }); marks.bopLastMs = now; return r; });
    await run("weeklyBriefing", async () => {
      const r = await this.sendWeeklyBriefing({ dryRun: false });
      const recap = await this.sendWeeklyLapsRecap({ dryRun: false }).catch((e) => ({ ok: false, error: String(e && e.message).slice(0, 80) }));
      marks.weeklyBriefingDay = today;
      return { ...r, recap };
    });
    await run("setupsUpdates", async () => { const r = await this.checkSetupsUpdates({ dryRun: false }); marks.setupsUpdatesDay = today; return r; });
    await run("appUpdates", async () => { marks.appUpdatesDay = today; return this.runAppUpdates({ env }); }); // marked first: one check per day
    await run("iracingNews", async () => { marks.iracingNewsLastMs = now; return this.runIracingNews({ env, now }); }); // marked first: one pass per 6 h
    const autoStore = { get: (k) => this.ctx.storage.get(k), put: (k, v) => this.ctx.storage.put(k, v) };
    for (const name of Object.keys(AUTOMATION_SLOTS)) { // weekly channel posts; marked as handled for the week whatever the outcome (no retry loop)
      await run(name, async () => {
        marks.automations = { ...(marks.automations || {}), [name]: automationWeekKey(now) }; // marked first: even a throw is not retried this week
        return runChannelAutomation(name, { env: { ...this.env, ...env }, api: (m, rr, b) => this.api(m, rr, b), store: autoStore, data: weeklyBriefingData, meta: this.channelMeta, now, log });
      });
    }
    await run("racesMotivation", async () => {
      const r = await maybeSendRacesMotivation({ env: { ...this.env, ...env }, api: (m, rr, b) => this.api(m, rr, b), store: autoStore, log, channelBusy: (ch, t) => channelRecentlyPosted(autoStore, ch, t) });
      marks.racesMotivationDay = today;
      return r;
    });
    await run("racePhrases", async () => {
      marks.racePhrasesLastMs = now; // marked first: one pass per interval whatever the outcome
      return catchUpRacePhrases({ env: { ...this.env, ...env }, api: (m, rr, b) => this.api(m, rr, b), store: autoStore, now, log, resolver: this.getMemberResolver(), dedupe: this.getRaceDedupe() });
    });
    await run("reminders", async () => { const a = await this.getAssistant(); return { sent: await a.runDueReminders((m, r, b) => this.api(m, r, b)) }; });
    await this.ctx.storage.put("sched_marks_v1", marks);
    const summary = { at: new Date(now).toISOString(), ran: Object.keys(results), results, wsOpened: false };
    await this.ctx.storage.put("sched_last_run_v1", summary);
    log({ msg: "scheduled_tasks", ran: summary.ran });
    const logMd = formatTasksSummary(results, { at: now });
    if (logMd) { // one short Markdown summary in the staff log, only when something was sent or failed; never throws
      const logCh = String(env.AUTOSORT?.targets?.log || "1581462727489232987");
      await this.api("POST", "/channels/" + logCh + "/messages", { content: logMd, flags: 4, allowed_mentions: { parse: [] } }).catch(() => null);
    }
    return summary;
  }

  /** Daily bulletin built and delivered by the bot itself (0 D1 reads, never api.muntru.me). */
  async runNewsletterOffD1({ env = null, now = Date.now(), force = false, dryRun = false } = {}) {
    const e = { ...this.env, ...(env || (await this.mergedEnv())) };
    const api = (m, rr, b) => this.api(m, rr, b);
    const races = async () => ((await fetchTodayResults({ env: e, api, now }).catch(() => null)) || {}).results || [];
    return maybeTriggerNewsletter({ env: e, store: this.getTeamStore(), api, now: () => now, log, data: weeklyBriefingData, setups: setupsUpdatesSnapshot, feed: raceForumFeed, races, force, dryRun });
  }

  /**
   * Explicit, admin-only immediate run of today's channel posts (POST /automations/now).
   * Same dedupe as the scheduler (weekly per automation, daily cap for the #races motivator, one reply per race result,
   * one bulletin per day); only the slot time and the 2 h per-channel gap are skipped so the posts do not block each other.
   */
  async runImmediateAutomations({ dryRun = false, tasks = null } = {}) {
    const env = { ...this.env, ...(await this.mergedEnv()) };
    const now = Date.now();
    const order = ["racePhrases", "raceSession", "racesMotivation", "setupsStatus", "automatedStatus", "communityDigest", "guidesHotlaps", "newsletter"];
    const want = Array.isArray(tasks) && tasks.length ? order.filter((n) => tasks.includes(n)) : order;
    const api = (m, rr, b) => this.api(m, rr, b);
    const autoStore = { get: (k) => this.ctx.storage.get(k), put: (k, v) => this.ctx.storage.put(k, v) };
    const marks = (await this.ctx.storage.get("sched_marks_v1")) || {};
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date(now));
    const results = {};
    for (const name of want) {
      try {
        let r;
        if (name === "racePhrases") { r = await catchUpRacePhrases({ env, api, store: autoStore, now, dryRun, log, resolver: this.getMemberResolver(), dedupe: this.getRaceDedupe() }); if (!dryRun) marks.racePhrasesLastMs = now; }
        else if (name === "racesMotivation") { r = await maybeSendRacesMotivation({ env, api, store: autoStore, log, dryRun, explicit: true }); if (!dryRun && r && r.sent) marks.racesMotivationDay = today; }
        else if (name === "newsletter") r = await this.runNewsletterOffD1({ env, now, force: true, dryRun });
        else {
          r = await runChannelAutomation(name, { env, api, store: autoStore, data: weeklyBriefingData, meta: this.channelMeta, now, dryRun, log, explicit: true });
          if (!dryRun && r && (r.action === "sent" || r.reason === "already_posted")) marks.automations = { ...(marks.automations || {}), [name]: automationWeekKey(now) };
        }
        results[name] = r;
      } catch (err) { results[name] = { error: String((err && err.message) || err).slice(0, 100) }; }
    }
    if (dryRun) return { ok: true, dryRun: true, results };
    await this.ctx.storage.put("sched_marks_v1", marks);
    const logMd = formatTasksSummary(results, { at: now, title: "Publicación inmediata" });
    let logMessageId = null;
    if (logMd) {
      const logCh = String(env.AUTOSORT?.targets?.log || "1581462727489232987");
      const lr = await this.api("POST", "/channels/" + logCh + "/messages", { content: logMd, flags: 4, allowed_mentions: { parse: [] } }).catch(() => null);
      logMessageId = (lr && lr.ok && lr.data && lr.data.id) || null;
    }
    await this.scheduleTasks().catch(() => {});
    const brief = Object.fromEntries(Object.entries(results).map(([k, r]) => [k, r && typeof r === "object" ? { action: r.action || (r.skipped ? "skipped" : r.ok ? "ok" : "failed"), reason: r.reason || r.error || undefined, channelId: r.channelId || (r.discord && r.discord.channelId) || undefined, messageId: r.messageId || undefined, sent: typeof r.sent === "number" ? r.sent : undefined, replies: r.replies || undefined, email: r.email || undefined } : r]));
    return { ok: true, results: brief, logMessageId };
  }

  /** On-demand wake: opens a temporary Gateway session that sleeps again after IDLE minutes without activity in #general. */
  async wakeTemporary(reason = "manual") {
    this.manualSleep = false; this.manualWake = true;
    this.awake = true; this.sleepReason = null; this.lastActivityMs = Date.now();
    log({ msg: "gateway_wake", reason });
    if (this.env.GATEWAY_ENABLED !== "0") await this.ensure();
    if (!this.awake) return { ok: true, power: "sleeping", connected: false };
    if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now() + this.interval);
    return { ok: true, power: "active", connected: !!this.ws && this.ready, sleepsInMin: Math.ceil(idleMs(this.env) / 60000) };
  }
  /** Close the outbound socket and delete the alarm: the DO can then hibernate. No storage writes. */
  async goToSleep(reason = "idle") {
    if (reason === "autosort_sleep" || reason === "autosort_off") this.manualSleep = true;
    this.manualWake = false;
    this.awake = false; this.sleepReason = reason;
    const ws = this.ws; this.ws = null; this.ready = false;
    try { ws && ws.close(1000); } catch {}
    try { await this.ctx.storage.deleteAlarm(); } catch {}
    await this.scheduleTasks().catch(() => {});
    log({ msg: "gateway_sleep", reason });
    return { ok: true, power: "sleeping" };
  }
  async powerStatus() {
    const idle = idleMs(this.env);
    const left = sleepsInMs({ awake: this.awake, lastActivityMs: this.lastActivityMs, nowMs: Date.now(), idle });
    return { power: this.awake ? "active" : "sleeping", connected: !!this.ws && this.ready, sleepsInMin: Math.ceil(left / 60000), idleMinutes: idle / 60000 };
  }
  async sources() {
    if (!this.sourcesCache) {
      const env = await this.mergedEnv();
      const raw = env.AUTOSORT && typeof env.AUTOSORT === "object" ? env.AUTOSORT.sources : null;
      this.sourcesCache = Array.isArray(raw) && raw.length ? raw.map(String) : [String(env.GENERAL_CHANNEL_ID || "1188239583478022167")];
    }
    return this.sourcesCache;
  }
  async wake() {
    if (!this.awake) return { ok: true, power: "sleeping", connected: false, note: "asleep: use /autosort wake" };
    if (this.env.GATEWAY_ENABLED !== "0") await this.ensure();
    const curAlarm = await this.ctx.storage.getAlarm();
    if (!curAlarm) await this.ctx.storage.setAlarm(Date.now() + this.interval);
    const bootVerify = await this.runBootVerifyOnce().catch((e) => ({ error: String(e && e.message).slice(0, 80) }));
    return { ok: true, connected: !!this.ws && this.ready, codeRev: CODE_REV, bootVerify };
  }
  async autosort(patch) { const s = await this.getSorter(); return patch ? s.setMode(patch) : s.status(); }
  async manualForward(args) { return (await this.getSorter()).manualForward(args); }
  async ensure() {
    if (!this.awake) return { ok: true, connected: false, sleeping: true };
    if (this.ws && this.ready) return { ok: true, connected: true };
    if (!this.ws) await this.connect();
    // Give the Discord handshake up to 1.5s to emit READY/RESUMED before returning status.
    for (let i = 0; i < 6 && this.ws && !this.ready; i++) {
      await new Promise((r) => setTimeout(r, 250));
    }
    return { ok: true, connected: !!this.ws && this.ready };
  }
  async connect() {
    if (this.connecting) return this.connecting;
    this.connecting = (async () => {
      if (!this.env.DISCORD_BOT_TOKEN) { this.lastError = "no_token"; this.countOwner((k) => k.error(this.lastError)); log({ msg: "gateway_no_token" }); return; }
      if (!this.awake) return;
      try { this.ws && this.ws.close(1000); } catch {}
      this.ws = null; this.ready = false; this.lastError = null;
      const resumeUrl = await this.ctx.storage.get("resumeUrl");
      let target = resumeUrl ? resumeUrl.replace(/^wss:/, "https:").replace(/\/+$/, "") + "/?v=10&encoding=json" : GATEWAY;
      let res = null;
      try {
        res = await fetch(target, { headers: { Upgrade: "websocket" } });
      } catch (e) {
        this.lastError = "fetch_failed:" + String((e && e.message) || e).slice(0, 60); this.countOwner((k) => k.error(this.lastError));
      }
      if ((!res || !res.webSocket) && resumeUrl) {
        await this.ctx.storage.delete(["session", "seq", "resumeUrl"]);
        try {
          res = await fetch(GATEWAY, { headers: { Upgrade: "websocket" } });
        } catch (e) {
          this.lastError = "gateway_fetch_failed:" + String((e && e.message) || e).slice(0, 60); this.countOwner((k) => k.error(this.lastError));
        }
      }
      const ws = res && res.webSocket;
      if (!ws) {
        this.lastError = this.lastError || ("upgrade_failed_" + (res ? res.status : 0)); this.countOwner((k) => k.error(this.lastError));
        log({ msg: "gateway_upgrade_failed", status: res ? res.status : 0 });
        await this.ctx.storage.delete(["session", "seq", "resumeUrl"]);
        await this.ctx.storage.setAlarm(Date.now() + 5000);
        return;
      }
      ws.accept();
      this.ws = ws; this.acked = true;
      ws.addEventListener("message", (ev) => this.onMessage(ws, ev.data).catch((e) => { this.lastError = "msg:" + String(e && e.message).slice(0, 80); log({ msg: "gateway_msg_error", error: this.lastError }); }));
      ws.addEventListener("close", (ev) => this.onClose(ws, ev.code));
      ws.addEventListener("error", () => this.onClose(ws, 1006));
    })().finally(() => { this.connecting = null; });
    return this.connecting;
  }
  send(op, d) { try { this.ws && this.ws.send(JSON.stringify({ op, d })); } catch {} }
  async onMessage(ws, data) {
    if (ws !== this.ws) return;
    const m = JSON.parse(typeof data === "string" ? data : new TextDecoder().decode(data));
    if (m.s != null) this.seq = m.s;
    switch (m.op) {
      case 10: { // HELLO
        this.interval = m.d.heartbeat_interval;
        let session = await this.ctx.storage.get("session");
        const seq = await this.ctx.storage.get("seq");
        const usedIntents = await this.ctx.storage.get("intents");
        if (usedIntents !== this.intents) { // intents changed (new deploy): a RESUME would keep the old ones, so identify again
          session = null; await this.ctx.storage.delete(["session", "seq", "resumeUrl"]);
        }
        if (session && seq != null) this.send(6, { token: this.env.DISCORD_BOT_TOKEN, session_id: session, seq });
        else this.send(2, { token: this.env.DISCORD_BOT_TOKEN, intents: this.intents, presence: PRESENCE, properties: { os: "linux", browser: "muntru-bot", device: "muntru-bot" } });
        if (!session) await this.ctx.storage.put("intents", this.intents);
        await this.ctx.storage.setAlarm(Date.now() + Math.floor(this.interval * Math.random()));
        break;
      }
      case 11: this.acked = true; break;
      case 1: this.send(1, this.seq); break;
      case 7: try { ws.close(4000); } catch {} break; // RECONNECT -> resume
      case 9: { // INVALID SESSION
        if (!m.d) await this.ctx.storage.delete(["session", "seq", "resumeUrl"]);
        try { ws.close(4000); } catch {}
        break;
      }
      case 0: {
        if (m.t === "READY") {
          this.ready = true;
          if (m.d && m.d.user && m.d.user.id) this.botId = String(m.d.user.id);
          await this.ctx.storage.put({ session: m.d.session_id, resumeUrl: m.d.resume_gateway_url, seq: this.seq, lastReady: new Date().toISOString() });
          log({ msg: "gateway_ready", intents: this.intents });
        } else if (m.t === "RESUMED") {
          this.ready = true; log({ msg: "gateway_resumed" });
        } else if (m.t === "INTERACTION_CREATE") {
          const interaction = m.d;
          if (!interaction || !interaction.id || !interaction.token) break;
          const env = await this.mergedEnv();
          const uid = interaction.member?.user?.id || interaction.user?.id || "";
          if (interaction.type === 2 && interaction.data && interaction.data.name) {
            const qOpt = (interaction.data.options || []).find((o) => o.name === "consulta" || o.name === "texto" || o.name === "tema");
            this.trackCommand({ name: interaction.data.name, userId: uid, query: qOpt ? String(qOpt.value || "") : "", isAi: interaction.data.name === "preguntar" || interaction.data.name === "pregunta" }).catch(() => {});
          }
          try {
            if (isOwnerOpsInteraction(interaction)) {
              await this.api("POST", `/interactions/${interaction.id}/${interaction.token}/callback`, { type: 5, data: { flags: 64 } });
              const opsResp = await this.handleOwnerOpsRemote(interaction);
              const appIdOps = String(env.DISCORD_APPLICATION_ID || this.env.DISCORD_APPLICATION_ID || "");
              await this.api("PATCH", `/webhooks/${appIdOps}/${interaction.token}/messages/@original`, { allowed_mentions: { parse: [] }, ...(opsResp.data || opsResp) });
              break;
            }
            if (interaction.type === 2 && interaction.data?.name === "alta") {
              await this.api("POST", `/interactions/${interaction.id}/${interaction.token}/callback`, { type: 5, data: { flags: 64 } });
              const altaOut = await handleDiscordInteraction(interaction, env, (method, route, body, reason) => this.api(method, route, body, reason), await this.getAssistant());
              const altaData = altaOut && altaOut.response && altaOut.response.data ? altaOut.response.data : { flags: 64, content: "No se pudo enviar tu solicitud al staff." };
              const appId = String(env.DISCORD_APPLICATION_ID || this.env.DISCORD_APPLICATION_ID || "");
              await this.api("PATCH", `/webhooks/${appId}/${interaction.token}/messages/@original`, { allowed_mentions: { parse: [] }, ...altaData });
              if (altaOut && typeof altaOut.after === "function") Promise.resolve().then(altaOut.after).catch((e) => log({ msg: "gw_interaction_followup_failed", error: String(e && e.message).slice(0, 120) }));
              break;
            }
            const racesTr = await handleRacesTranslateInteraction(interaction);
            if (racesTr) {
              await this.api("POST", `/interactions/${interaction.id}/${interaction.token}/callback`, racesTr);
              break;
            }
            const bopAutoOut = interaction.type === 4 ? handleBopLapsAutocomplete(interaction, weeklyBriefingData) : null;
            if (bopAutoOut) {
              await this.api("POST", `/interactions/${interaction.id}/${interaction.token}/callback`, bopAutoOut.response);
              break;
            }
            const own = handleAutosortInteraction(interaction, { stub: this, env });
            const selfRoleOut = own ? null : await handleSelfRoleInteraction(interaction, { env, api: (m, r, b, why) => this.api(m, r, b, why) });
            if (selfRoleOut) this.countSelfRole(selfRoleOut);
            const langOut = (own || selfRoleOut) ? null : await handleLanguageOnboardingInteraction(interaction, { api: (m, r, b, why) => this.api(m, r, b, why) });
            if (langOut) this.noteOnboardingInteraction(interaction, langOut).catch(() => {});
            const lapsCmd = interaction?.data?.name === "bop-laps" || interaction?.data?.name === "laps";
            const cachedLaps = lapsCmd ? await this.getBopLapsCache({ refreshIfStale: false }) : null;
            if (lapsCmd) this.getBopLapsCache({ refreshIfStale: true }).catch(() => {});
            const briefingOut = (own || selfRoleOut || langOut) ? null : (handleSemanaBriefingInteraction(interaction, weeklyBriefingData, env) || handleNovedadesSetupsInteraction(interaction, setupsUpdatesSnapshot, env) || handleRadarInteraction(interaction, raceForumFeed, { ...env, weeklyData: weeklyBriefingData }) || handleCondicionesInteraction(interaction, eventConditionsData, env) || handleBopLapsInteraction(interaction, { weeklyData: weeklyBriefingData, cachedLaps, env }) || handleTeamCommandInteraction(interaction, { weeklyData: weeklyBriefingData, conditions: eventConditionsData, env }));
            const out = own || selfRoleOut || langOut || briefingOut || await handleDiscordInteraction(interaction, env, (method, route, body, reason) => this.api(method, route, body, reason), await this.getAssistant());
            if (interaction?.data?.name === "recordatorio" || interaction?.data?.name === "reminder") this.scheduleTasks().catch(() => {});
            const resp = enforceEphemeralInGeneral(interaction, out && out.response ? out.response : { type: 4, data: { flags: 64, content: "…" } }, env);
            if (resp && resp.data && typeof resp.data.content === "string") {
              resp.data.content = stripLeadingEmoji(resp.data.content);
            }
            await this.api("POST", `/interactions/${interaction.id}/${interaction.token}/callback`, resp);
            if (out && typeof out.after === "function") {
              Promise.resolve().then(out.after).catch((e) => log({ msg: "gw_interaction_followup_failed", error: String(e && e.message).slice(0, 120) }));
            }
          } catch (e) {
            log({ msg: "gw_interaction_failed", command: interaction?.data?.name, error: String(e && e.message).slice(0, 120) });
            await this.api("POST", `/interactions/${interaction.id}/${interaction.token}/callback`, {
              type: 4,
              data: { flags: 64, content: "Error interno, inténtalo de nuevo en un momento. · Internal error, please try again shortly." },
            }).catch(() => {});
          }
        } else if (m.t === "GUILD_CREATE") {
          this.channelMeta.ingestGuild(m.d);
          if (Array.isArray(m.d?.roles)) setRoleCache(m.d.id, m.d.roles);
          this.guildRoles = Array.isArray(m.d?.roles) ? m.d.roles.map((r) => ({ id: r.id, position: r.position, permissions: r.permissions, tags: r.tags || null })) : [];
          this.botIdSet = collectBotIds({ guild: m.d, env: await this.mergedEnv(), selfId: this.botId || null });
        } else if (m.t === "CHANNEL_CREATE" || m.t === "CHANNEL_UPDATE" || m.t === "THREAD_CREATE" || m.t === "THREAD_UPDATE") {
          this.channelMeta.upsert(m.d);
        } else if (m.t === "CHANNEL_DELETE" || m.t === "THREAD_DELETE") {
          this.channelMeta.remove(m.d && m.d.id);
        } else if (m.t === "GUILD_MEMBER_REMOVE") {
          if (!m.d?.user?.bot) this.countOwner((k) => k.memberLeave());
        } else if (m.t === "GUILD_MEMBER_ADD") {
          if (!m.d?.user?.bot) this.countOwner((k) => k.memberJoin());
          if (!m.d?.user?.bot) this.getTeamStore() && notePendingOnboarding({ store: this.getTeamStore(), userId: m.d.user.id, displayName: displayNameOf(m.d, m.d.user), roles: m.d.roles || [] }).catch(() => {});
          const envJ = await this.mergedEnv();
          if (envJ.INVITES_ENABLED !== "0" && envJ.INVITE_ON_JOIN !== "0") {
            // Single invitation flow replaces the generic welcome DM (never both; never #general).
            await this.sendMemberInvite({ userId: m.d?.user?.id, member: m.d, source: "member_join", dryRun: envJ.DRY_RUN === "1" }).catch((e) => log({ msg: "invite_err", error: String(e && e.message).slice(0, 120) }));
          } else {
            const eng = await this.getEngagement();
            if (eng) await eng.onGuildMemberAdd(m.d);
          }
        } else if (m.t === "MESSAGE_CREATE") {
          // Hard loop guard (first line): never react to own / bot / webhook / system messages in DMs,
          // never react to own messages anywhere, and never process the same message id twice.
          if (m.d && !m.d.guild_id && m.d.channel_id) this.getDmBreaker().noteDmChannel(m.d.channel_id);
          if (inboundDropReason(m.d, { selfId: this.botId || this.env.DISCORD_APPLICATION_ID || null, env: (this.conf && this.conf.vars) ? { ...this.env, ...this.conf.vars } : this.env, seen: this.seenMessageIds || (this.seenMessageIds = new Map()) })) break;
          if (m.d?.id && m.d?.author?.id) { (this.inboundAuthors || (this.inboundAuthors = new Map())).set(String(m.d.id), { userId: String(m.d.author.id), isDm: !m.d.guild_id }); if (this.inboundAuthors.size > 2000) this.inboundAuthors.delete(this.inboundAuthors.keys().next().value); }
          const actEnv = (this.conf && this.conf.vars) ? { ...this.env, ...this.conf.vars } : this.env;
          const actRacesCh = String(actEnv.DISCORD_CH_RACES || CHANNEL_ROUTES.series || "1374758830977712148");
          const actResultsBots = String(actEnv.RACE_RESULTS_BOT_IDS || "1374759229096722495").split(",").map((x) => x.trim()).filter(Boolean);
          if (isActivityMessage(m.d, await this.sources(), { racesChannelId: actRacesCh, resultsBotIds: actResultsBots })) this.lastActivityMs = Date.now();
          const isBotOrHook = Boolean(m.d?.author?.bot || m.d?.webhook_id);
          if (!isBotOrHook) {
            await (await this.getDigest()).recordMessage(m.d);
            if (m.d?.channel_id && m.d?.content) {
              this.conversation.remember(m.d.channel_id, {
                author: m.d.member?.nick || m.d.author?.global_name || m.d.author?.username || "Piloto",
                text: m.d.content,
                isBot: false,
              });
            }
          }
          (await this.getAiLoop()).recordDiscordMessage(m.d);
          const env = await this.mergedEnv();
          const selfId = this.botId || this.env.DISCORD_APPLICATION_ID || null;
          const isDm = !m.d.guild_id;
          const isMention = Boolean(selfId && (m.d.mentions || []).some((u) => String(u.id) === String(selfId)));
          const inGeneral = isGeneralChannel(m.d.channel_id, env);
          if (!isDm && !isBotOrHook) {
            const gated = await enforceOnboardingGate(m.d, { api: (mm, rr, bb) => this.api(mm, rr, bb), env }).catch(() => null);
            if (gated && gated.action === "gated") {
              notePendingOnboarding({ store: this.getTeamStore(), userId: m.d.author?.id, displayName: displayNameOf(m.d.member, m.d.author), roles: m.d.member?.roles || [] }).catch(() => {});
              break;
            }
          }
          if (env.UNLOCKS_ENABLED === "1" && !isDm && !inGeneral) {
            await this.trackUnlock(m.d, env).catch((e) => log({ msg: "unlock_err", error: String(e && e.message).slice(0, 120) }));
          }
          if (isDm && !m.d.author?.bot) {
            const pc = await this.getPromoCampaign().onDirectMessage(m.d).catch(() => ({ handled: false }));
            if (pc && pc.handled && pc.status !== "interested") break; // declined/closed: no further replies
          }
          if (env.INVITES_ENABLED !== "0" && !m.d.author?.bot) {
            const reg = this.getInviteRegistry();
            const oo = await handleOptOutMessage(m.d, { registry: reg, api: (mm, r, b) => this.api(mm, r, b), selfId, isDm });
            if (oo.optedOut) { log({ msg: "invite_opt_out", changed: oo.changed }); if (oo.changed) this.countOwner((k) => k.optOut()); break; } // quiet reaction only, no further replies
            if (m.d.author?.id) reg.noteLang(m.d.author.id, m.d.content).catch(() => {});
          }
          if ((isDm || isMention) && selfId && !inGeneral && !isBotOrHook && String(m.d.author?.id || "") !== String(selfId)) { // #general: the bot never posts (hard guard in api())
            if (isDm && m.d.author?.id && !m.d.author?.bot && isOptOutMessage(m.d.content)) {
              const lang = detectOutreachLang({ recentMessages: [m.d.content] });
              await recordOptOut({
                userId: m.d.author.id,
                reason: "dm_opt_out",
                store: { get: (k) => this.ctx.storage.get(k), put: (k, v) => this.ctx.storage.put(k, v) },
              });
              this.countOwner((k) => k.optOut());
              const ack = lang === "en"
                ? "Got it—you've been opted out and I won't send you any further outreach messages."
                : "Entendido, te he dado de baja de cualquier aviso. No volveré a escribirte.";
              await this.replyWithTyping(m.d.channel_id, {
                content: ack,
                flags: 4,
                message_reference: m.d.id ? { message_id: m.d.id } : undefined,
                allowed_mentions: { parse: [] },
              }, env);
              break;
            }
            if (inGeneral && !canReplyToGeneralMention(this.lastGeneralMentionReplyMs, Date.now(), Number(env.GENERAL_MENTION_COOLDOWN_MS || 120000))) {
              break; // Respect strict anti-spam cooldown in #general
            }
            if (isMention && isTeammateOpinionPrompt(m.d.content)) {
              const opinion = sanitizeBotText(buildTeammateOpinion(m.d.content, { origin: env.PUBLIC_SITE_ORIGIN || "https://muntru.me", channelKey: String(m.d.channel_id || "") }));
              if (inGeneral) this.lastGeneralMentionReplyMs = Date.now();
              await this.replyWithTyping(m.d.channel_id, {
                content: opinion,
                message_reference: m.d.id ? { message_id: m.d.id } : undefined,
                allowed_mentions: { parse: [] },
              }, env);
              break;
            }
            if (isGarage61Request(m.d.content) || (m.d.embeds || []).some((e) => /garage61\.net/i.test(String(e?.url || "")))) {
              await this.replyWithTyping(m.d.channel_id, {
                content: sanitizeBotText(buildGarage61Reply(m.d, detectChatLang(m.d.content, "es"))),
                flags: 4,
                message_reference: m.d.id ? { message_id: m.d.id } : undefined,
                allowed_mentions: { parse: [] },
              }, env);
              break;
            }
            if (env.PROMO_ENABLED !== "0" && (await this.maybePromoReply(m.d, { env, isDm, viaMention: true }))) break;
            // Voice notes / audio attachments: in-memory STT, never persisted. Same DM/mention gate as text.
            if (messageHasAudio(m.d) && shouldHandleAudioMessage({ isDm, isMention, inGeneral })) {
              const audioEnv = { ...env, AI: this.env.AI, WHISPER_API_KEY: this.env.WHISPER_API_KEY, WHISPER_API_URL: this.env.WHISPER_API_URL };
              const cachedLaps = await this.getBopLapsCache({ refreshIfStale: false }).catch(() => null);
              const botPersonaAudio = await this.getBotPersona();
              const audioOut = await handleInboundAudio({
                message: m.d,
                env: audioEnv,
                isDm,
                isOwner: String(m.d.author?.id || "") === String(env.OWNER_USER_ID || ""),
                conversation: this.conversation,
                persona: botPersonaAudio,
                weeklyData: weeklyBriefingData,
                cachedLaps,
                log,
              });
              if (audioOut && audioOut.handled) {
                const audioPayload = {
                  ...(audioOut.payload || {}),
                  flags: 4,
                  message_reference: m.d.id ? { message_id: m.d.id } : undefined,
                  allowed_mentions: { parse: [] },
                };
                if (audioOut.tts && audioOut.tts.bytes) {
                  await this.postChannelAudio(m.d.channel_id, audioPayload, audioOut.tts, env);
                  audioOut.tts.bytes = null;
                } else {
                  await this.replyWithTyping(m.d.channel_id, audioPayload, env);
                }
                break;
              }
            }
            if (looksLikeHelpQuestion(m.d.content)) {
              const help = buildHelpReply({ text: m.d.content, locale: m.d.author?.locale, messageId: m.d.id, weeklyData: weeklyBriefingData, member: m.d.member })
                || unresolvedHelpReply({ text: m.d.content, locale: m.d.author?.locale, messageId: m.d.id });
              if (inGeneral) this.lastGeneralMentionReplyMs = Date.now();
              await this.replyWithTyping(m.d.channel_id, {
                ...help.payload,
                message_reference: m.d.id ? { message_id: m.d.id } : undefined,
              }, env);
              if (!help.resolved) {
                escalateHelpToOwner({
                  api: (mm, rr, bb) => this.api(mm, rr, bb), env, store: this.getTeamStore(),
                  guildId: m.d.guild_id, channelId: m.d.channel_id, messageId: m.d.id,
                  member: m.d.member, text: m.d.content,
                }).catch(() => {});
              }
              break;
            }
            const botPersona = await this.getBotPersona();
            // Bounded (8 s) with a deterministic fallback: a mention always gets one short answer, never silence or a hang.
            const convOut = (await withReplyTimeout(() => this.conversation.reply({
              text: m.d.content,
              channelId: m.d.channel_id,
              authorName: m.d.member?.nick || m.d.author?.global_name || m.d.author?.username || "Piloto",
              persona: botPersona,
              env,
              extraContext: formatWeekScopeLine(weeklyBriefingData, detectChatLang(m.d.content, "es")),
            }))) || { content: mentionFallbackReply(detectChatLang(m.d.content, "es"), env.PUBLIC_SITE_ORIGIN) };
            const finalContent = convOut && convOut.content ? convOut.content : mentionFallbackReply(detectChatLang(m.d.content, "es"), env.PUBLIC_SITE_ORIGIN);
            if (inGeneral) this.lastGeneralMentionReplyMs = Date.now();
            await this.replyWithTyping(m.d.channel_id, {
              content: finalContent,
              flags: 4,
              message_reference: m.d.id ? { message_id: m.d.id } : undefined,
              allowed_mentions: { parse: [] },
            }, env);
            break;
          }
          // Subtle teammate reaction with per-channel cooldown (never in #general) & unanswered question tracker
          if (!isDm) {
            const chId = String(m.d.channel_id || "");
            const nowMs = Date.now();
            const isBotAuthor = Boolean(m.d.author?.bot) || (selfId && String(m.d.author?.id || "") === String(selfId));
            const emoji = pickTeammateReaction(m.d.content, { attachments: m.d.attachments });
            if (emoji && m.d.id && canReactInChannel({
              channelId: chId,
              isBot: isBotAuthor,
              isDm,
              lastReactMs: this.lastReactByChannel.get(chId) || 0,
              nowMs,
              cooldownMs: Number(env.TEAMMATE_REACT_COOLDOWN_MS || 300000),
              env,
            })) {
              this.lastReactByChannel.set(chId, nowMs);
              this.api("PUT", `/channels/${chId}/messages/${m.d.id}/reactions/${encodeURIComponent(emoji)}/@me`).catch(() => {});
            }
            const isSelfAuthor = Boolean(selfId && String(m.d.author?.id || "") === String(selfId));
            const botPersona = await this.getBotPersona();
            const freq = botPersona.frequency;
            let repliedInChannel = false;
            // Human reaction to good vs bad race outcomes (skipped if frequency === "mentions")
            const raceOutcome = !isSelfAuthor && freq !== "mentions" ? pickRaceOutcomeReply({
              content: m.d.content,
              channelId: chId,
              isSelfBot: isSelfAuthor,
              isDm,
              lastReplyMs: this.lastRaceOutcomeByChannel.get(chId) || 0,
              nowMs,
              cooldownMs: Number(env.RACE_OUTCOME_COOLDOWN_MS || (freq === "active" ? 180000 : 300000)),
              env,
            }) : null;
            if (raceOutcome && m.d.id) {
              this.lastRaceOutcomeByChannel.set(chId, nowMs);
              repliedInChannel = true;
              this.replyWithTyping(chId, {
                content: raceOutcome.content,
                flags: 4,
                message_reference: { message_id: m.d.id },
                allowed_mentions: { parse: [] },
              }, env).catch(() => {});
            }
            // Fast team utilities without @mention (natural fuel/stint calc & quick stint debrief, never #general)
            const authorUid = String(m.d.author?.id || "");
            // Credit team merit ONLY for members who already hold a promo grant (0 DO writes for everyone else)
            if (authorUid && !isBotAuthor && !inGeneral) {
              const hasSto = Array.isArray(m.d.attachments) && m.d.attachments.some((a) => /\.sto$/i.test(String(a?.filename || a?.name || "")));
              const meritKind = hasSto
                ? "setup_help"
                : buildQuickDebrief(m.d.content, "es")
                  ? "debrief"
                  : /\b\d{1,2}:[0-5]\d[.,]\d{2,3}\b/.test(String(m.d.content || ""))
                    ? "lap_telemetry"
                    : null;
              if (meritKind) {
                this.promoSetups.recordContribution({ userId: authorUid, kind: meritKind, note: String(m.d.content || "").slice(0, 60) }).catch(() => {});
              }
            }
            if (!isMention && !repliedInChannel && !isBotAuthor && !inGeneral && freq !== "mentions" && m.d.id) {
              const effLang = botPersona.language !== "auto" ? botPersona.language : undefined;
              const fuelHit = parseAndComputeNaturalFuel(m.d.content, effLang || "es");
              const preStintHit = !fuelHit ? buildPreStintBrief(m.d.content, effLang || "es") : null;
              const setupHelpHit = !fuelHit && !preStintHit ? buildQuickSetupHelp(m.d.content, effLang || "es", env.PUBLIC_SITE_ORIGIN || "https://muntru.me") : null;
              const debriefHit = !fuelHit && !preStintHit && !setupHelpHit ? buildQuickDebrief(m.d.content, effLang || "es") : null;
              const quickUtil = fuelHit?.content || preStintHit || setupHelpHit || debriefHit || null;
              const chCool = Number(env.UNMENTIONED_CHANNEL_COOLDOWN_MS || (freq === "active" ? 45000 : 90000));
              if (quickUtil && nowMs - (this.lastUnmentionedByChannel.get(chId) || 0) >= chCool) {
                this.lastUnmentionedByChannel.set(chId, nowMs);
                if (authorUid) this.lastUnmentionedByUser.set(authorUid, nowMs);
                repliedInChannel = true;
                this.conversation.remember(chId, { author: "Muntru Bot", text: quickUtil, isBot: true });
                this.replyWithTyping(chId, {
                  content: quickUtil,
                  flags: 4,
                  message_reference: { message_id: m.d.id },
                  allowed_mentions: { parse: [] },
                }, env).catch(() => {});
              }
            }
            const milestone = !isMention && !repliedInChannel && freq !== "mentions" ? pickMilestoneComment({
              content: m.d.content,
              attachments: m.d.attachments,
              channelId: chId,
              isBot: isBotAuthor,
              isDm,
              lastCommentMs: this.lastMilestoneByChannel.get(chId) || 0,
              nowMs,
              cooldownMs: Number(env.TEAMMATE_MILESTONE_COOLDOWN_MS || 1200000),
              env,
            }) : null;
            if (milestone && m.d.id) {
              this.lastMilestoneByChannel.set(chId, nowMs);
              repliedInChannel = true;
              this.replyWithTyping(chId, {
                content: milestone.content,
                flags: 4,
                message_reference: { message_id: m.d.id },
                allowed_mentions: { parse: [] },
              }, env).catch(() => {});
            }
            // Natural reply without @mention in allowed channels (respects persona frequency, anti-loop, cooldown, never #general)
            const unmentioned = !isMention && !repliedInChannel && !isBotAuthor && freq !== "mentions" ? pickUnmentionedReply({
              content: m.d.content,
              channelId: chId,
              userId: authorUid,
              isBot: isBotAuthor,
              isDm,
              isMention,
              lastChannelReplyMs: this.lastUnmentionedByChannel.get(chId) || 0,
              lastUserReplyMs: authorUid ? (this.lastUnmentionedByUser.get(authorUid) || 0) : 0,
              nowMs,
              channelCooldownMs: Number(env.UNMENTIONED_CHANNEL_COOLDOWN_MS || (freq === "active" ? 45000 : 90000)),
              userCooldownMs: Number(env.UNMENTIONED_USER_COOLDOWN_MS || (freq === "active" ? 35000 : 60000)),
              origin: env.PUBLIC_SITE_ORIGIN || "https://muntru.me",
              env,
            }) : null;
            if (unmentioned && m.d.id) {
              this.lastUnmentionedByChannel.set(chId, nowMs);
              if (authorUid) this.lastUnmentionedByUser.set(authorUid, nowMs);
              this.conversation.remember(chId, { author: "Muntru Bot", text: unmentioned.content, isBot: true });
              this.replyWithTyping(chId, {
                content: unmentioned.content,
                flags: 4,
                message_reference: { message_id: m.d.id },
                allowed_mentions: { parse: [] },
              }, env).catch(() => {});
            }
            this.questionRescue.onMessage(m.d, { env, nowMs, selfId });
            if (env.TEAM_ROLES_ENABLED !== "0" && !isBotAuthor && !inGeneral) {
              this.handleTeamRole(m.d, { env, isMention }).catch((e) => log({ msg: "team_role_err", error: String(e && e.message).slice(0, 120) }));
            }
            if (env.CHAT_REPOSTER_ENABLED !== "0") {
              this.chatReposter.processMessage(m.d, {
                env,
                api: (method, route, body) => this.api(method, route, body),
                store: { get: (k) => this.ctx.storage.get(k), put: (k, v) => this.ctx.storage.put(k, v) },
                origin: env.PUBLIC_SITE_ORIGIN || "https://muntru.me",
                dryRun: env.DRY_RUN === "1",
              }).then((rr) => {
                if (rr && rr.reposted) this.countOwner((k) => k.repost(rr.targetChannelId));
                if (rr && rr.ok === false) this.countOwner((k) => k.error("chat_repost: " + (rr.error || "failed")));
              }).catch((e) => { log({ msg: "chat_reposter_err", error: String(e && e.message).slice(0, 120) }); this.countOwner((k) => k.error("chat_repost: " + String(e && e.message))); });
            }
          }
          const out = await (await this.getSorter()).handleMessage(m.d);
          if (out === "forwarded" || out === "failed" || out === "dry" || out === "rate_limited") log({ msg: "autosort", out });
          if (out === "forwarded") this.countOwner((k) => k.autosort());
          if (out === "failed") this.countOwner((k) => k.error("autosort_failed"));
          // Incremental BoP table refresh when a new lap is posted in #laps (0 D1, in-place PATCH in #setups)
          const lapsChId = String(env.AUTOSORT?.targets?.laps || env.DISCORD_CH_TELEMETRY || "1302272941643272243");
          if (String(m.d.channel_id) === lapsChId) {
            patchGarage61LapMessage({ msg: m.d, channelId: lapsChId, api: (mm, rr, bb) => this.api(mm, rr, bb) }).catch((e) => log({ msg: "g61_logo_err", error: String(e && e.message).slice(0, 120) }));
            this.syncBopLaps({ dryRun: false }).catch((e) => log({ msg: "bop_laps_incremental_err", error: String(e && e.message).slice(0, 120) }));
          }
          const racesChId = String(env.DISCORD_CH_RACES || CHANNEL_ROUTES.series || "1374758830977712148");
          if (String(m.d.channel_id) === racesChId) {
            const resultsBots = new Set(String(env.RACE_RESULTS_BOT_IDS || "1374759229096722495").split(",").map((x) => x.trim()).filter(Boolean));
            const fromResultsBot = Boolean(m.d.author && resultsBots.has(String(m.d.author.id)));
            if (fromResultsBot) { // one clean reply per real race (tests / duplicates / summaries ignored), real driver mention
              // Same channel the Gateway matched above, so DISCORD_CH_RACES can never disagree with RACES_RESULTS_CHANNEL_ID.
              replyToLiveRaceResult({ msg: m.d, env: { RACES_RESULTS_CHANNEL_ID: racesChId, ...env }, api: (mm, rr, bb) => this.api(mm, rr, bb), store: this.getTeamStore(), resolver: this.getMemberResolver(env), dedupe: this.getRaceDedupe(), selfId, log })
                .then((out) => { if (out && out.action) log({ msg: "race_live_reply", action: out.action, reason: out.reason || null }); })
                .catch(() => {});
            }
            recordRaceReport({
              msg: m.d,
              store: this.getTeamStore(),
            }).then((rec) => {
              if (fromResultsBot) return; // the results bot already got its single reply above
              if (!rec || !rec.recorded || !rec.report || !m.d.id) return;
              const isSelfAuthor = Boolean(selfId && String(m.d.author?.id || "") === String(selfId));
              const outReply = pickRaceOutcomeReply({
                content: m.d.content || "",
                parsedReport: rec.report,
                channelId: racesChId,
                isSelfBot: isSelfAuthor,
                isDm: false,
                lastReplyMs: this.lastRaceOutcomeByChannel.get(racesChId) || 0,
                nowMs: Date.now(),
                cooldownMs: Number(env.RACE_OUTCOME_COOLDOWN_MS || 300000),
                env,
              });
              if (outReply) {
                this.lastRaceOutcomeByChannel.set(racesChId, Date.now());
                this.replyWithTyping(racesChId, {
                  content: outReply.content,
                  flags: 4,
                  message_reference: { message_id: m.d.id },
                  allowed_mentions: { parse: [] },
                }, env).catch(() => {});
              }
            }).catch(() => {});
          }
          if (!inGeneral && env.DISCORD_ENGAGE_ENABLED !== "0") {
            const eng = await this.getEngagement();
            if (eng && m.d.guild_id) await eng.onMemberMessage(m.d, selfId);
          }
        }
        break;
      }
    }
  }
  onClose(ws, code) {
    if (ws !== this.ws) return;
    if (!this.awake) { this.ws = null; this.ready = false; return; }
    this.ws = null; this.ready = false; this.lastCloseCode = code;
    log({ msg: "gateway_closed", code });
    if (code === 4014 && this.intents === INTENTS_WITH_MEMBERS) { // Server Members intent not enabled in portal: keep Message Content + DMs
      this.intents = INTENTS_FULL; log({ msg: "gateway_intents_downgraded", to: "full_no_members" }); this.ctx.storage.setAlarm(Date.now() + 2000); return;
    }
    if (code === 4014 && this.intents !== INTENTS_BASE) { // privileged intent refused: stay online without message content
      this.intents = INTENTS_BASE; log({ msg: "gateway_intents_downgraded", to: "base" }); this.ctx.storage.setAlarm(Date.now() + 2000); return;
    }
    if ([4004, 4010, 4011, 4012, 4013, 4014].includes(code)) return; // fatal (auth/intents): wait for /gateway/status to retry
    if (code === 1006 || code >= 4000) this.store.delete(["session", "seq", "resumeUrl"]);
    else if (this.alarmBudget.shouldPersistSeq(this.seq, Date.now(), { force: true })) {
      this.store.put({ seq: this.seq, lastAck: this.lastAck || new Date().toISOString() }).catch(() => {});
    }
    this.ctx.storage.setAlarm(Date.now() + 2000);
  }
  async alarm() {
    if (this.env.GATEWAY_ENABLED === "0") { try { this.ws && this.ws.close(1000); } catch {} return; }
    const nowMs = Date.now();
    if (!this.awake) { // asleep: this alarm is a scheduled-task alarm. Run due tasks over REST, schedule the next one, hibernate.
      try { this.ws && this.ws.close(1000); } catch {}
      this.ws = null; this.ready = false;
      await this.runScheduledTasks().catch((e) => log({ msg: "scheduled_tasks_err", error: String(e && e.message).slice(0, 120) }));
      await this.syncPresence("alarm");
      if (!this.awake) await this.scheduleTasks();
      return;
    }
    {
      const winNow = await this.windowNow();
      if (!winNow.isActive) {
        const activeRecently = hasRecentActivity({ lastActivityMs: this.lastActivityMs, nowMs, idle: idleMs(this.env) });
        if (!activeRecently) {
          const reason = this.manualWake ? "idle" : "outside_window";
          this.manualWake = false;
          await this.goToSleep(reason);
          return;
        }
      }
    }
    const win = await this.getActiveWindow();
    this.campaignWindowActive = true;
    if (false) {
      if (this.alarmBudget.shouldPersistSeq(this.seq, nowMs, { force: true })) {
        await this.store.put({ seq: this.seq, lastAck: this.lastAck || new Date(nowMs).toISOString() }).catch(() => {});
      }
      if (this.digest && typeof this.digest.flush === "function") await this.digest.flush().catch(() => {});
      try { this.ws && this.ws.close(1000); } catch {}
      this.ws = null; this.ready = false;
      await this.ctx.storage.setAlarm(nowMs + win.msUntilNextActive);
      log({ msg: "alarm_sleep_window", localTime: win.localTime, nextActiveInMin: Math.ceil(win.msUntilNextActive / 60000) });
      return;
    }
    if (!this.ws) { await this.connect(); return; }
    if (!this.acked) { try { this.ws.close(4000); } catch {} this.ws = null; await this.connect(); return; } // zombie
    this.acked = false;
    this.send(1, this.seq);
    this.lastAck = new Date(nowMs).toISOString();
    // Persist seq/lastAck only when seq changed AND >=10 min elapsed (saves ~99% of DO storage writes).
    if (this.alarmBudget.shouldPersistSeq(this.seq, nowMs)) {
      await this.store.put({ seq: this.seq, lastAck: this.lastAck });
    }
    try {
      const env = await this.mergedEnv();
      // Fast in-memory checks (every ~2 min; 0 storage reads)
      if (this.alarmBudget.shouldRunFast(nowMs)) {
        const rescues = this.questionRescue.collectDueRescues({
          nowMs,
          isActiveWindow: win.isActive,
          origin: env.PUBLIC_SITE_ORIGIN || "https://muntru.me",
        });
        for (const r of rescues) {
          await this.api("POST", `/channels/${r.channelId}/messages`, {
            content: r.content,
            message_reference: r.replyToMessageId ? { message_id: r.replyToMessageId } : undefined,
            allowed_mentions: { parse: [] },
          }).catch(() => {});
        }
        await (await this.getAiLoop()).flush();
      }
      // Heavy periodic maintenance batch (every ~15 min instead of every 41s heartbeat -> >95% fewer DO reads/GB-s)
      if (this.alarmBudget.shouldRunMaintenance(nowMs)) {
        if (env.DISCORD_IDLE_ENABLED === "1") {
          const idle = await this.getIdleWatcher();
          if (idle && nowMs - this.lastIdleTick >= idle.pollMs) {
            this.lastIdleTick = nowMs;
            await idle.tick();
          }
        }
        const digest = await this.getDigest();
        if (typeof digest.flush === "function") await digest.flush().catch(() => {});
        await digest.maybeSendDaily();
        await this.runNewsletterOffD1({ env }).catch((e) => log({ msg: "newsletter_trigger_err", error: String(e && e.message).slice(0, 120) }));
        if (env.PROMO_CAMPAIGN_ENABLED === "1") {
          await this.getPromoCampaign().tick().catch((e) => log({ msg: "promo_campaign_err", error: String(e && e.message).slice(0, 120) }));
        }
        await this.runMergedOwnerDigest({ mode: "scheduled" }).catch((e) => log({ msg: "owner_digest_err", error: String(e && e.message).slice(0, 120) }));
        await this.runSiteHealthWatch().catch((e) => log({ msg: "site_health_err", error: String(e && e.message).slice(0, 120) }));
        await this.sweepOnboardingPending().catch((e) => log({ msg: "onboard_sweep_err", error: String(e && e.message).slice(0, 120) }));
        await this.sendWeeklyBriefing({ dryRun: false });
        await this.syncBopLaps({ dryRun: false });
        await this.runRadar({ dryRun: false });
        await this.runServerHealth({ dryRun: false });
        const bopCacheForPulse = await this.store.get("bop_laps_cache").catch(() => null);
        await runAutonomousPulse({
          env,
          api: (method, route, body) => this.api(method, route, body),
          store: this.getTeamStore(),
          weeklyData: weeklyBriefingData,
          conditionsData: eventConditionsData,
          setupsSnapshot: setupsUpdatesSnapshot,
          bopCache: bopCacheForPulse,
          isActiveWindow: win.isActive,
          nowMs,
          dryRun: false,
        });
      }
    } catch (e) {
      log({ msg: "idle_tick_error", error: String(e && e.message).slice(0, 120) });
    }
    await this.ctx.storage.setAlarm(Date.now() + this.interval);
  }
}

