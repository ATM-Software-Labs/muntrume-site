#!/usr/bin/env node
/**
 * Muntrume Real Browser Auth Navigation, Redirect Policy & Controlled Discord OAuth Acceptance Runner.
 * - Uses real headless Chromium via Playwright (0 mocked browser APIs).
 * - Tests: no cookies, expired cookie, max-1 anti-loop breaker, multi-tab sync, AUTH_ERROR retry UI,
 *   and Live Discord OAuth Production Acceptance Steps 1-4 (stops honestly at Discord interactive consent).
 * - Never logs tokens, cookies, or personal credentials.
 */
import { chromium } from "playwright";

const args = process.argv.slice(2);
const baseIdx = args.indexOf("--base");
const BASE = (baseIdx >= 0 && args[baseIdx + 1] ? args[baseIdx + 1] : "https://muntru.me").replace(/\/+$/, "");

async function run() {
  const browser = await chromium.launch({ headless: true });
  const report = {
    executed_at: new Date().toISOString(),
    base_url: BASE,
    redirect_tests: [],
    acceptance_steps: [],
  };

  try {
    // ── SCENARIO A: Private route /admin/ WITHOUT cookies -> single redirect to /login/ ──
    {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      const navs = [];
      page.on("framenavigated", (f) => { if (f === page.mainFrame()) navs.push(f.url()); });
      const t0 = Date.now();
      await page.goto(`${BASE}/admin/`, { waitUntil: "domcontentloaded", timeout: 25000 });
      await page.waitForURL(/\/login\//, { timeout: 12000 });
      await page.waitForTimeout(800);
      const transitions = await page.evaluate(() => (window.__mmtAuthTransitions ? window.__mmtAuthTransitions() : []));
      const finalUrl = page.url();
      const loginHops = navs.filter((u) => u.includes("/login/")).length;
      report.redirect_tests.push({
        scenario: "A. Sin cookies -> /admin/",
        pass: finalUrl.includes("/login/") && loginHops === 1,
        elapsed_ms: Date.now() - t0,
        nav_count: navs.length,
        login_hops: loginHops,
        final_url: finalUrl,
        transitions,
      });
      await ctx.close();
    }

    // ── SCENARIO B: Expired/invalid mm_sso_tk cookie -> /admin/ -> SESSION_EXPIRED + cookie cleared + 1 redirect ──
    {
      const ctx = await browser.newContext();
      const u = new URL(BASE);
      await ctx.addCookies([{
        name: "mm_sso_tk",
        value: "expired.invalid.token",
        domain: u.hostname === "muntru.me" ? ".muntru.me" : u.hostname,
        path: "/",
        secure: u.protocol === "https:",
        httpOnly: true,
        sameSite: "Lax",
      }]);
      const page = await ctx.newPage();
      const navs = [];
      page.on("framenavigated", (f) => { if (f === page.mainFrame()) navs.push(f.url()); });
      const t0 = Date.now();
      await page.goto(`${BASE}/admin/`, { waitUntil: "domcontentloaded", timeout: 25000 });
      await page.waitForURL(/\/login\//, { timeout: 12000 });
      await page.waitForTimeout(800);
      const remainingCookies = (await ctx.cookies()).filter((c) => c.name === "mm_sso_tk" && c.value);
      const transitions = await page.evaluate(() => (window.__mmtAuthTransitions ? window.__mmtAuthTransitions() : []));
      const finalUrl = page.url();
      const loginHops = navs.filter((u2) => u2.includes("/login/")).length;
      report.redirect_tests.push({
        scenario: "B. Cookie expirada -> /admin/",
        pass: finalUrl.includes("/login/") && loginHops === 1 && remainingCookies.length === 0,
        elapsed_ms: Date.now() - t0,
        login_hops: loginHops,
        cookie_cleared: remainingCookies.length === 0,
        final_url: finalUrl,
        transitions,
      });
      await ctx.close();
    }

    // ── SCENARIO C: Max-1 auto-recovery breaker (2nd bounce within 15s blocked in AUTH_ERROR) ──
    {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      await page.goto(`${BASE}/login/`, { waitUntil: "domcontentloaded", timeout: 25000 });
      // Seed 1 prior redirect in sessionStorage to simulate an immediate 2nd bounce
      await page.evaluate(() => {
        sessionStorage.setItem("mmt_auth_redirect_guard", JSON.stringify({ count: 1, firstAt: Date.now(), lastReason: "admin_required", lastTraceId: "seed-tr-1" }));
      });
      const t0 = Date.now();
      await page.goto(`${BASE}/admin/`, { waitUntil: "domcontentloaded", timeout: 25000 });
      await page.waitForTimeout(1800);
      const state = await page.evaluate(() => ({
        url: location.href,
        authState: window.__mmtAuthState || "",
        bodyText: (document.body.innerText || "").slice(0, 240),
        transitions: window.__mmtAuthTransitions ? window.__mmtAuthTransitions() : [],
      }));
      const blocked = state.url.includes("/admin/") && state.authState === "AUTH_ERROR";
      report.redirect_tests.push({
        scenario: "C. Cortafuegos anti-bucle (max 1 recuperacion automatica)",
        pass: blocked,
        elapsed_ms: Date.now() - t0,
        stayed_on_admin: state.url.includes("/admin/"),
        auth_state: state.authState,
        transitions: state.transitions,
      });
      await ctx.close();
    }

    // ── SCENARIO D: Multi-tab sync (Tab 1 logout updates Tab 2 cleanly with 0 redirect storm) ──
    {
      const ctx = await browser.newContext();
      const tab1 = await ctx.newPage();
      const tab2 = await ctx.newPage();
      const tab2Navs = [];
      tab2.on("framenavigated", (f) => { if (f === tab2.mainFrame()) tab2Navs.push(f.url()); });
      const t0 = Date.now();
      await tab1.goto(`${BASE}/login/`, { waitUntil: "domcontentloaded", timeout: 25000 });
      await tab2.goto(`${BASE}/garage/`, { waitUntil: "domcontentloaded", timeout: 25000 });
      await tab1.evaluate(() => {
        localStorage.setItem("mrt_vault_user", JSON.stringify({ id: 99, email: "tab@muntru.me", name: "Tab", role: "member" }));
        localStorage.setItem("mmt_auth_state", "AUTHENTICATED");
      });
      await tab2.waitForTimeout(300);
      const stateBefore = await tab2.evaluate(() => window.__mmtAuthState || "");
      await tab1.evaluate(() => {
        if (window.__mmtLogout) window.__mmtLogout({ revoke: false });
      });
      await tab2.waitForTimeout(400);
      const stateAfter = await tab2.evaluate(() => window.__mmtAuthState || "");
      report.redirect_tests.push({
        scenario: "D. Multiples pestanas abiertas (sync logout sin tormenta de redirecciones)",
        pass: stateAfter === "ANONYMOUS" && tab2Navs.length === 1,
        elapsed_ms: Date.now() - t0,
        tab2_state_before: stateBefore,
        tab2_state_after: stateAfter,
        tab2_nav_count: tab2Navs.length,
      });
      await ctx.close();
    }

    // ── SCENARIO E: AUTH_ERROR on /login/ shows clear error + Retry button, NEVER restarts OAuth ──
    {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      const t0 = Date.now();
      await page.goto(`${BASE}/login/?auth_state=AUTH_ERROR&auth_reason=discord_access_denied&discord_error=Acceso+cancelado&trace_id=tr-retry-01`, {
        waitUntil: "domcontentloaded",
        timeout: 25000,
      });
      await page.waitForTimeout(600);
      const errVisible = await page.locator("#loginStatus").isVisible();
      const retryVisible = await page.locator("#btnAuthRetry").isVisible();
      const stayedOnLogin = page.url().includes("/login/");
      if (retryVisible) {
        await page.click("#btnAuthRetry");
        await page.waitForTimeout(300);
      }
      const errHiddenAfterRetry = !(await page.locator("#loginStatus").isVisible());
      const urlCleanAfterRetry = !page.url().includes("discord_error");
      report.redirect_tests.push({
        scenario: "E. AUTH_ERROR muestra error claro + boton Volver a intentar (sin reiniciar OAuth)",
        pass: errVisible && retryVisible && stayedOnLogin && errHiddenAfterRetry && urlCleanAfterRetry,
        elapsed_ms: Date.now() - t0,
        err_visible: errVisible,
        retry_visible: retryVisible,
        cleared_on_retry: errHiddenAfterRetry && urlCleanAfterRetry,
      });
      await ctx.close();
    }

    // ── SCENARIO F: CONTROLLED DISCORD OAUTH PRODUCTION ACCEPTANCE TEST (LIVE STEPS 1-4) ──
    {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      let botTraceId = "";
      let botStatus = 0;
      let botSetCookiePresent = false;
      let botLocation = "";

      page.on("response", (res) => {
        if (res.url().startsWith("https://bot.muntru.me/auth/discord") && !res.url().includes("/callback")) {
          botStatus = res.status();
          botTraceId = res.headers()["x-trace-id"] || "";
          botLocation = res.headers()["location"] || "";
          botSetCookiePresent = Boolean(res.headers()["set-cookie"] || "");
        }
      });

      // Step 1: Enter muntru.me
      const s1t = Date.now();
      const r1 = await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 25000 });
      report.acceptance_steps.push({ step: 1, name: "Entrar en muntru.me", status: r1?.status() === 200 ? "PASS" : "FAIL", http: r1?.status(), ms: Date.now() - s1t });

      // Step 2: Navigate to /login/
      const s2t = Date.now();
      const r2 = await page.goto(`${BASE}/login/`, { waitUntil: "domcontentloaded", timeout: 25000 });
      const discordBtnReady = await page.locator("#btnDiscordLogin").isVisible();
      report.acceptance_steps.push({ step: 2, name: "Acceder a /login/", status: r2?.status() === 200 && discordBtnReady ? "PASS" : "FAIL", http: r2?.status(), ms: Date.now() - s2t });

      // Step 3 & 4: Click Discord -> bot.muntru.me/auth/discord -> Discord OAuth screen
      const s3t = Date.now();
      await Promise.all([
        page.waitForURL(/discord\.com/i, { timeout: 20000 }),
        page.click("#btnDiscordLogin"),
      ]);
      const s3ms = Date.now() - s3t;
      const botCookies = (await ctx.cookies("https://bot.muntru.me")).filter((c) => c.name === "muntru_oauth_state");
      const stateCookieOk = botCookies.length === 1 && botCookies[0].httpOnly && botCookies[0].secure;

      report.acceptance_steps.push({
        step: 3,
        name: "Seleccionar Discord -> bot.muntru.me/auth/discord",
        status: botStatus === 302 && stateCookieOk && Boolean(botTraceId) ? "PASS" : "FAIL",
        http: botStatus,
        trace_id: botTraceId,
        state_cookie_httponly_secure: stateCookieOk,
        ms: s3ms,
      });

      const s4t = Date.now();
      await page.waitForTimeout(2000);
      const discordUrl = page.url();
      const discordTitle = await page.title();
      const discordBodySnippet = await page.evaluate(() => (document.body.innerText || "").replace(/\s+/g, " ").slice(0, 260));
      const hasInvalidRedirectErr = /invalid oauth2 redirect_uri|unknown application|invalid client/i.test(discordBodySnippet);
      report.acceptance_steps.push({
        step: 4,
        name: "Discord solicita autorizacion / login OAuth2",
        status: !hasInvalidRedirectErr && /discord\.com/i.test(discordUrl) ? "PASS" : "FAIL",
        trace_id: botTraceId,
        discord_host: new URL(discordUrl).hostname,
        discord_path: new URL(discordUrl).pathname,
        discord_title: discordTitle,
        oauth_config_rejected: hasInvalidRedirectErr,
        snippet: discordBodySnippet.slice(0, 140),
        ms: Date.now() - s4t,
      });

      // Steps 5-15 require interactive consent with an authorized Discord test account (cannot be automated without credentials/bypassing Discord auth)
      report.acceptance_steps.push({
        step: "5-15 + 2a prueba",
        name: "Callback Discord -> provision -> cookie -> dashboard -> reload -> ruta privada -> logout -> re-login sin duplicados",
        status: "PENDING_AUTHORIZED_DISCORD_TEST_ACCOUNT",
        trace_id: botTraceId,
        note: "Bloqueado legitimamente en la pantalla de inicio de sesion / consentimiento de Discord. Requiere cuenta de test autorizada de Discord sin eludir controles de Discord.",
      });
      await ctx.close();
    }
  } finally {
    await browser.close();
  }

  console.log(JSON.stringify(report, null, 2));
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
