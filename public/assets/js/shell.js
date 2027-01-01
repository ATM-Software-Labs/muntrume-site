/* Muntrume shared shell: header, footer, cookie banner, PWA install and copy-email.
   One cached file instead of four inline blocks per page; each part is isolated so a page without that element cannot break the rest. */
function __mmtIdle(fn) { if ("requestIdleCallback" in window) window.requestIdleCallback(fn, { timeout: 1200 }); else setTimeout(fn, 300); }
try {
(function () {
  var header = document.getElementById("siteHeader");
  var themeBtn = document.getElementById("themeToggleBtn");
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var roster = [];
  try { roster = JSON.parse(document.getElementById("navRoster").textContent || "[]"); } catch (e) {}

  function onScroll() {
    if (!header) return;
    header.classList.toggle("is-scrolled", window.scrollY > 4);
  }
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });

  function t(key, fallback) {
    var value = window.muntruI18n && window.muntruI18n.t && window.muntruI18n.t(key);
    return value == null ? fallback : value;
  }
  function paintThemeLabel() {
    if (!themeBtn) return;
    var light = document.documentElement.classList.contains("light") || document.documentElement.getAttribute("data-theme") === "light";
    themeBtn.setAttribute("aria-label", light ? t("nav.theme.dark", "Cambiar a tema oscuro") : t("nav.theme.light", "Cambiar a tema claro"));
  }
  function toggleTheme() {
    var light = document.documentElement.classList.contains("light");
    var next = light ? "dark" : "light";
    document.documentElement.classList.toggle("light", next === "light");
    document.documentElement.classList.toggle("dark", next === "dark");
    document.documentElement.setAttribute("data-theme", next);
    try { localStorage.setItem("muntrume_theme", next); } catch (e) {}
    paintThemeLabel();
  }
  if (themeBtn) themeBtn.addEventListener("click", toggleTheme);
  var menuTheme = document.getElementById("menuTheme");
  var panelTheme = document.getElementById("panelTheme");
  if (menuTheme) menuTheme.addEventListener("click", toggleTheme);
  if (panelTheme) panelTheme.addEventListener("click", toggleTheme);
  paintThemeLabel();
  document.addEventListener("muntru:i18n", paintThemeLabel);

  var ADMIN = "atrumin16@gmail.com";
  function readUser() {
    try {
      var token = localStorage.getItem("mrt_vault_token") || sessionStorage.getItem("mrt_vault_token");
      var serverAuthed = window.__mmtAuthState === "AUTHENTICATED" || sessionStorage.getItem("mmt_auth_state") === "AUTHENTICATED" || localStorage.getItem("mmt_auth_state") === "AUTHENTICATED";
      if ((!token || token === "guest_token" || token === "local_session") && !serverAuthed) return null;
      var raw = localStorage.getItem("mrt_vault_user") || sessionStorage.getItem("mrt_vault_user");
      if (!raw) return null;
      var user = JSON.parse(raw);
      if (!user || !user.email || user.role === "guest" || user.role === "local") return null;
      return user;
    } catch (e) { return null; }
  }
  function show(el, on) {
    if (!el) return;
    if (on) el.removeAttribute("hidden");
    else el.setAttribute("hidden", "");
  }
  function matchPilot(user) {
    var email = String(user.email || "").trim().toLowerCase();
    var name = String(user.name || "").trim().toLowerCase();
    var slug = String(user.slug || "").trim().toLowerCase();
    var i;
    for (i = 0; i < roster.length; i++) {
      if (slug && roster[i].slug === slug) return roster[i];
    }
    if (email === ADMIN) {
      for (i = 0; i < roster.length; i++) if (roster[i].slug === "albertot") return roster[i];
    }
    if (name) {
      for (i = 0; i < roster.length; i++) if (String(roster[i].name || "").toLowerCase() === name) return roster[i];
    }
    return null;
  }
  function pictureOf(user, pilot) {
    var keys = ["helmet_url", "avatar_url", "photo", "avatar", "image"];
    for (var i = 0; i < keys.length; i++) {
      var value = user[keys[i]];
      if (typeof value === "string" && (value.charAt(0) === "/" || value.indexOf("https://") === 0)) return value;
    }
    return pilot && pilot.helmet ? pilot.helmet : "";
  }
  function initialsOf(user) {
    var name = String(user.name || "").trim();
    if (name) return name.split(/\s+/).slice(0, 2).map(function (part) { return part.charAt(0); }).join("").toUpperCase();
    return String(user.email || "?").split("@")[0].slice(0, 2).toUpperCase();
  }
  function firstOf(user) {
    var name = String(user.name || "").trim();
    if (name) return name.split(/\s+/)[0];
    return String(user.email || "").split("@")[0];
  }
  function paintAvatar(rootId, photoId, initialsId, src, initials) {
    var root = document.getElementById(rootId);
    var photo = document.getElementById(photoId);
    var text = document.getElementById(initialsId);
    if (photo) {
      if (src) { photo.src = src; photo.removeAttribute("hidden"); }
      else { photo.removeAttribute("src"); photo.setAttribute("hidden", ""); }
    }
    if (text) {
      if (!src && initials) { text.textContent = initials; text.removeAttribute("hidden"); }
      else { text.textContent = ""; text.setAttribute("hidden", ""); }
    }
    if (root) root.classList.toggle("has-photo", Boolean(src));
  }
  function syncAccount() {
    var user = readUser();
    var email = user && user.email ? String(user.email).trim().toLowerCase() : "";
    var authed = Boolean(email);
    var admin = authed && (email === ADMIN || user.role === "admin");
    var pilot = authed ? matchPilot(user) : null;
    var root = document.getElementById("accountRoot");
    var label = document.getElementById("accountLabel");
    var btn = document.getElementById("accountBtn");
    if (root) root.classList.toggle("is-in", authed);
    var first = authed ? firstOf(user) : "";
    var initials = authed ? initialsOf(user) : "";
    var src = authed ? pictureOf(user, pilot) : "";
    paintAvatar("accountAvatar", "accountPhoto", "accountInitials", src, initials);
    paintAvatar("menuAvatar", "menuPhoto", "menuInitials", src, initials);
    if (label) {
      if (authed) {
        label.textContent = first;
        label.removeAttribute("data-i18n");
      } else {
        label.setAttribute("data-i18n", "nav.enter");
        label.textContent = t("nav.enter", "Entrar");
      }
    }
    if (btn) {
      var narrow = window.matchMedia("(max-width: 1279px)").matches;
      if (authed && narrow) btn.setAttribute("aria-label", first);
      else btn.removeAttribute("aria-label");
    }
    var head = document.getElementById("profileHead");
    var nameEl = document.getElementById("profileName");
    var metaEl = document.getElementById("profileMeta");
    show(head, authed);
    if (authed && nameEl) nameEl.textContent = user.name || first;
    if (authed && metaEl) {
      var bits = [];
      if (user.email) bits.push(user.email);
      if (user.role) bits.push(String(user.role));
      metaEl.textContent = bits.join(" · ");
      show(metaEl, bits.length > 0);
    }
    var profile = document.getElementById("accountProfile");
    var panelProfile = document.getElementById("panelProfile");
    var href = pilot ? "/d/" + pilot.slug + "/" : "/garage/";
    if (profile) profile.setAttribute("href", href);
    if (panelProfile) panelProfile.setAttribute("href", href);
    show(document.getElementById("accountLogin"), !authed);
    show(document.getElementById("panelLogin"), !authed);
    ["accountProfile", "panelProfile", "accountSettings", "panelSettings", "accountSetups", "panelSetups", "accountLogout", "panelLogout"].forEach(function (id) {
      show(document.getElementById(id), authed);
    });
    var sala = document.getElementById("accountSala");
    var panelSala = document.getElementById("panelSala");
    show(sala, authed);
    show(panelSala, authed);
    if (authed) {
      if (sala) sala.setAttribute("href", "/paddock/sala/");
      if (panelSala) panelSala.setAttribute("href", "/paddock/sala/");
    } else {
      if (sala) sala.removeAttribute("href");
      if (panelSala) panelSala.removeAttribute("href");
    }
    var adminLink = document.getElementById("accountAdmin");
    var panelAdmin = document.getElementById("panelAdmin");
    show(adminLink, admin);
    show(panelAdmin, admin);
    if (admin) {
      if (adminLink) adminLink.setAttribute("href", "/admin/");
      if (panelAdmin) panelAdmin.setAttribute("href", "/admin/");
    } else {
      if (adminLink) adminLink.removeAttribute("href");
      if (panelAdmin) panelAdmin.removeAttribute("href");
    }
  }

  function logout() {
    // Revoca la sesión en el Worker y borra cookies SSO + estado local (Layout · __mmtLogout).
    if (window.__mmtLogout) window.__mmtLogout();
    else try {
      ["mrt_vault_token", "mm_token", "mrt_vault_user", "muntrume_user_email", "muntrume_auth_state", "muntrume_is_admin"].forEach(function (key) {
        localStorage.removeItem(key);
      });
      sessionStorage.clear();
    } catch (e) {}
    closeAccount();
    closePanel();
    syncAccount();
    window.dispatchEvent(new Event("muntrume-auth-change"));
    if (window.location.pathname.indexOf("/admin") === 0 || window.location.pathname.indexOf("/paddock/sala") === 0) {
      window.location.replace("/garage/");
    }
  }
  var accountBtn = document.getElementById("accountBtn");
  var accountMenu = document.getElementById("accountMenu");
  var closing = false;
  function menuItems() {
    if (!accountMenu) return [];
    return Array.prototype.filter.call(accountMenu.querySelectorAll("[role='menuitem']"), function (el) {
      return !el.hasAttribute("hidden") && el.offsetParent !== null;
    });
  }
  function closeAccount() {
    if (!accountMenu || accountMenu.hidden || closing) return;
    closing = true;
    accountMenu.classList.remove("is-open");
    if (accountBtn) accountBtn.setAttribute("aria-expanded", "false");
    var finish = function () {
      if (!closing) return;
      closing = false;
      accountMenu.hidden = true;
    };
    if (reduce) finish();
    else window.setTimeout(finish, 180);
  }
  function openAccount() {
    if (!accountMenu || !accountBtn) return;
    closing = false;
    document.dispatchEvent(new Event("muntru:close-lang"));
    closePanel();
    accountMenu.hidden = false;
    accountBtn.setAttribute("aria-expanded", "true");
    if (reduce) accountMenu.classList.add("is-open");
    else requestAnimationFrame(function () { accountMenu.classList.add("is-open"); });
    var first = menuItems()[0];
    if (first) first.focus();
  }
  if (accountBtn && accountMenu) {
    accountBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      if (accountMenu.hidden) openAccount();
      else closeAccount();
    });
    document.addEventListener("click", function (e) {
      if (!accountMenu.hidden && !accountMenu.contains(e.target) && e.target !== accountBtn && !accountBtn.contains(e.target)) closeAccount();
    });
  }
  var logoutBtn = document.getElementById("accountLogout");
  var panelLogout = document.getElementById("panelLogout");
  if (logoutBtn) logoutBtn.addEventListener("click", logout);
  if (panelLogout) panelLogout.addEventListener("click", logout);
  window.addEventListener("muntrume-auth-change", syncAccount);
  window.addEventListener("storage", syncAccount);
  window.addEventListener("resize", syncAccount);
  syncAccount();

  var openBtn = document.getElementById("navDrawerOpenBtn");
  var closeBtn = document.getElementById("navDrawerCloseBtn");
  var panel = document.getElementById("navPanel");
  var scrim = document.getElementById("navScrim");
  var lockY = 0;
  function focusables(root) {
    if (!root) return [];
    return Array.prototype.filter.call(root.querySelectorAll("a[href], button:not([disabled])"), function (el) {
      return !el.hasAttribute("hidden");
    });
  }
  function lockBody() {
    lockY = window.scrollY || 0;
    document.body.classList.add("nav-lock");
    document.body.style.top = "-" + lockY + "px";
  }
  function unlockBody() {
    document.body.classList.remove("nav-lock");
    document.body.style.top = "";
    window.scrollTo(0, lockY);
  }
  function closePanel() {
    if (!panel || panel.hidden) return;
    panel.hidden = true;
    panel.setAttribute("inert", "");
    if (scrim) scrim.hidden = true;
    if (openBtn) openBtn.setAttribute("aria-expanded", "false");
    unlockBody();
    if (openBtn) openBtn.focus();
  }
  function openPanel() {
    if (!panel) return;
    document.dispatchEvent(new Event("muntru:close-lang"));
    closeAccount();
    panel.hidden = false;
    panel.removeAttribute("inert");
    if (scrim) scrim.hidden = false;
    if (openBtn) openBtn.setAttribute("aria-expanded", "true");
    lockBody();
    var list = focusables(panel);
    (closeBtn || list[0] || panel).focus();
  }
  if (openBtn) openBtn.addEventListener("click", openPanel);
  if (closeBtn) closeBtn.addEventListener("click", closePanel);
  if (scrim) scrim.addEventListener("click", closePanel);
  if (panel) {
    panel.addEventListener("click", function (e) {
      var link = e.target.closest && e.target.closest("a[href]");
      if (link) closePanel();
    });
  }
  document.addEventListener("keydown", function (e) {
    var menuOpen = accountMenu && !accountMenu.hidden;
    var panelOpen = panel && !panel.hidden;
    if (e.key === "Escape") {
      if (panelOpen) { e.preventDefault(); closePanel(); return; }
      if (menuOpen) { e.preventDefault(); closeAccount(); if (accountBtn) accountBtn.focus(); }
      return;
    }
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && menuOpen) {
      var items = menuItems();
      if (!items.length) return;
      e.preventDefault();
      var index = items.indexOf(document.activeElement);
      var next = e.key === "ArrowDown" ? (index + 1) % items.length : (index <= 0 ? items.length - 1 : index - 1);
      items[next].focus();
      return;
    }
    if (e.key !== "Tab") return;
    var root = panelOpen ? panel : (menuOpen ? accountMenu : null);
    if (!root) return;
    var list = panelOpen ? focusables(panel) : menuItems();
    if (!list.length) return;
    var first = list[0];
    var last = list[list.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === accountBtn)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  if (reduce && panel) panel.style.transition = "none";
})();
} catch (e) {}
__mmtIdle(function () { try {
(function () {
  if (typeof window === "undefined" || window.__mmtFooterInit) return;
  window.__mmtFooterInit = true;
  var host = (window.location.hostname || "").toLowerCase();
  var isEuNode = host === "eu.muntru.me" || host.endsWith(".amplifyapp.com") || host.endsWith(".amplify.app");
  var nodeBadge = document.getElementById("mmtNodeBadge");
  var nodeSwitch = document.getElementById("mmtNodeSwitch");
  var nodeClock = document.getElementById("mmtNodeClock");
  if (isEuNode) {
    if (!localStorage.getItem("mmt_lang")) document.documentElement.lang = "es";
    if (nodeBadge) {
      nodeBadge.textContent = "NODO EU · LOW LATENCY";
      nodeBadge.style.background = "rgba(16,185,129,.12)";
      nodeBadge.style.color = "#34d399";
      nodeBadge.style.borderColor = "rgba(16,185,129,.28)";
    }
    if (nodeSwitch) {
      nodeSwitch.textContent = "Portal Global";
      nodeSwitch.setAttribute("href", "https://muntru.me/");
    }
    if (nodeClock) {
      try {
        var euTime = new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" }).format(new Date());
        nodeClock.textContent = euTime + " CET/CEST";
      } catch {}
    }
  } else if (nodeClock) {
    try {
      var utcTime = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).format(new Date());
      nodeClock.textContent = utcTime + " UTC";
    } catch {}
  }

  // Comprobación limpia de API (0 D1): primero api.muntru.me/api/health; si falla/CORS, fallback estático local /api/resources/index.json.
  var apiBadge = document.getElementById("mmtFooterApiStatus");
  var apiText = document.getElementById("mmtFooterApiText");
  if (apiBadge && apiText) {
    var HEALTH_CACHE_KEY = "mmt_api_health_v2";
    var HEALTH_OK_TTL = 300000;
    var HEALTH_ERR_TTL = 30000;
    var cachedHealth = null;
    try {
      var rawH = sessionStorage.getItem(HEALTH_CACHE_KEY);
      if (rawH) {
        var parsedH = JSON.parse(rawH);
        var ttl = parsedH && parsedH.online ? HEALTH_OK_TTL : HEALTH_ERR_TTL;
        if (parsedH && Date.now() - parsedH.ts < ttl) cachedHealth = parsedH;
      }
    } catch {}

    function setBadge(online, label) {
      apiBadge.classList.toggle("is-online", Boolean(online));
      apiText.textContent = label;
      try { sessionStorage.setItem(HEALTH_CACHE_KEY, JSON.stringify({ ts: Date.now(), online: Boolean(online), label: label })); } catch {}
    }

    if (cachedHealth) {
      apiBadge.classList.toggle("is-online", Boolean(cachedHealth.online));
      apiText.textContent = cachedHealth.label;
    } else {
      var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
      var tId = ctrl ? setTimeout(function () { ctrl.abort(); }, 2800) : null;
      fetch("https://api.muntru.me/api/health", { method: "GET", cache: "default", signal: ctrl ? ctrl.signal : undefined })
        .then(function (r) {
          if (tId) clearTimeout(tId);
          if (r.ok || r.status < 500) { setBadge(true, "API Online"); return; }
          throw new Error("worker-down");
        })
        .catch(function () {
          if (tId) clearTimeout(tId);
          var c2 = typeof AbortController !== "undefined" ? new AbortController() : null;
          var t2 = c2 ? setTimeout(function () { c2.abort(); }, 2000) : null;
          fetch("/api/resources/index.json", { method: "HEAD", cache: "default", signal: c2 ? c2.signal : undefined })
            .then(function (r) {
              if (t2) clearTimeout(t2);
              if (r.ok) setBadge(true, "Edge API Online");
              else setBadge(false, "Offline");
            })
            .catch(function () {
              if (t2) clearTimeout(t2);
              setBadge(false, "Offline");
            });
        });
    }
  }

  function readCookie(name) {
    var m = document.cookie.match(new RegExp("(?:^|; )" + name + "=([^;]*)"));
    return m ? decodeURIComponent(m[1]) : "";
  }
  function jwtExpMs(rawTk) {
    try {
      var parts = String(rawTk || "").split(".");
      if (parts.length < 2) return 0;
      var b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
      var pad = b64.length % 4 ? "=".repeat(4 - (b64.length % 4)) : "";
      var payload = JSON.parse(atob(b64 + pad));
      var exp = Number(payload && payload.exp);
      if (!Number.isFinite(exp) || exp <= 0) return 0;
      return exp > 1e12 ? exp : exp * 1000;
    } catch (e) { return 0; }
  }
  function isExpiredTk(rawTk) {
    var expMs = jwtExpMs(rawTk);
    return expMs > 0 && expMs <= Date.now() + 10000;
  }
  function syncCrossSubdomainSession() {
    var tk = "";
    try { tk = (localStorage.getItem("mrt_vault_token") || localStorage.getItem("mm_token") || "").trim(); } catch (e) {}
    var cookieTk = readCookie("mm_sso_tk").trim();
    if (tk && isExpiredTk(tk)) {
      tk = "";
      try {
        localStorage.removeItem("mrt_vault_token");
        localStorage.removeItem("mm_token");
        localStorage.removeItem("mrt_vault_user");
      } catch (e) {}
    }
    if (cookieTk && isExpiredTk(cookieTk)) {
      cookieTk = "";
      document.cookie = "mm_sso_tk=; Domain=.muntru.me; Path=/; Max-Age=0; SameSite=Lax; Secure";
      document.cookie = "mm_sso_u=; Domain=.muntru.me; Path=/; Max-Age=0; SameSite=Lax; Secure";
    }
    if (cookieTk && (!tk || jwtExpMs(cookieTk) > jwtExpMs(tk))) {
      try {
        localStorage.setItem("mrt_vault_token", cookieTk);
        localStorage.setItem("mm_token", cookieTk);
      } catch (e) {}
    } else if (tk && !cookieTk && host.indexOf("muntru.me") !== -1) {
      document.cookie = "mm_sso_tk=" + encodeURIComponent(tk) + "; Domain=.muntru.me; Path=/; Max-Age=604800; SameSite=Lax; Secure";
    }
  }
  syncCrossSubdomainSession();
  window.addEventListener("mm-auth-changed", syncCrossSubdomainSession);
  window.addEventListener("storage", syncCrossSubdomainSession);
})();
} catch (e) {} });
__mmtIdle(function () { try {
  (function () {
    var KEY = "mmt_cookie_consent_v1";
    var banner = document.getElementById("mmtCmpBanner");
    var prefs = document.getElementById("mmtCmpPrefs");
    var chkAnalytics = document.getElementById("mmtCmpAnalytics");
    var btnReject = document.getElementById("mmtCmpReject");
    var btnConfig = document.getElementById("mmtCmpConfig");
    var btnSave = document.getElementById("mmtCmpSave");
    var btnAccept = document.getElementById("mmtCmpAccept");
    if (!banner) return;

    function readConsent() {
      try {
        var raw = localStorage.getItem(KEY);
        return raw ? JSON.parse(raw) : null;
      } catch (e) {
        return null;
      }
    }

    function applyConsent(consent) {
      window.__mmtConsent = consent;
      document.documentElement.dataset.mmtAnalytics = consent.analytics ? "granted" : "denied";
      // Preventively blocked scripts use type="text/plain" data-consent="analytics"
      if (consent.analytics) {
        document.querySelectorAll('script[type="text/plain"][data-consent="analytics"]').forEach(function (node) {
          if (node.dataset.loaded === "1") return;
          node.dataset.loaded = "1";
          var s = document.createElement("script");
          Array.from(node.attributes).forEach(function (attr) {
            if (attr.name !== "type" && attr.name !== "data-consent" && attr.name !== "data-loaded") {
              s.setAttribute(attr.name, attr.value);
            }
          });
          if (node.textContent) s.textContent = node.textContent;
          node.parentNode && node.parentNode.insertBefore(s, node.nextSibling);
        });
      }
      window.dispatchEvent(new CustomEvent("mmt:consent-updated", { detail: consent }));
    }

    function saveConsent(analytics) {
      var record = { necessary: true, analytics: Boolean(analytics), updatedAt: new Date().toISOString() };
      try {
        localStorage.setItem(KEY, JSON.stringify(record));
      } catch (e) {}
      applyConsent(record);
      banner.hidden = true;
    }

    window.mmtOpenCookieSettings = function () {
      var cur = readConsent();
      if (chkAnalytics) chkAnalytics.checked = Boolean(cur && cur.analytics);
      if (prefs) prefs.hidden = false;
      if (btnSave) btnSave.hidden = false;
      if (btnConfig) btnConfig.hidden = true;
      banner.hidden = false;
    };

    var existing = readConsent();
    if (existing) {
      applyConsent(existing);
    } else {
      window.__mmtConsent = { necessary: true, analytics: false };
      document.documentElement.dataset.mmtAnalytics = "denied";
      banner.hidden = false;
    }

    btnReject && btnReject.addEventListener("click", function () { saveConsent(false); });
    btnAccept && btnAccept.addEventListener("click", function () { saveConsent(true); });
    btnConfig && btnConfig.addEventListener("click", function () {
      if (prefs) prefs.hidden = false;
      if (btnSave) btnSave.hidden = false;
      btnConfig.hidden = true;
    });
    btnSave && btnSave.addEventListener("click", function () {
      saveConsent(Boolean(chkAnalytics && chkAnalytics.checked));
    });
  })();
} catch (e) {} });
try {
    (function () {
      if ("serviceWorker" in navigator) {
        var swHost = (location.hostname || "").toLowerCase();
        var allowSw = swHost === "muntru.me" || swHost === "eu.muntru.me" || swHost === "localhost" || swHost === "127.0.0.1";
        if (allowSw) {
          window.addEventListener("load", function () {
            navigator.serviceWorker.register("/sw.js").catch(function () {});
          });
        }
      }
      var deferredPrompt = null;
      var isStandalone = window.matchMedia && window.matchMedia("(display-mode: standalone)").matches;
      function syncPwaButtons() {
        var btns = document.querySelectorAll("[data-mmt-install-pwa]");
        btns.forEach(function (b) {
          if (isStandalone) {
            b.hidden = true;
          } else {
            b.hidden = false;
          }
        });
      }
      window.addEventListener("beforeinstallprompt", function (e) {
        e.preventDefault();
        deferredPrompt = e;
        window.__mmtDeferredPwaPrompt = e;
        syncPwaButtons();
      });
      window.addEventListener("appinstalled", function () {
        deferredPrompt = null;
        window.__mmtDeferredPwaPrompt = null;
        isStandalone = true;
        syncPwaButtons();
      });
      document.addEventListener("click", function (ev) {
        var target = ev.target && ev.target.closest ? ev.target.closest("[data-mmt-install-pwa]") : null;
        if (!target) return;
        ev.preventDefault();
        var promptEvent = deferredPrompt || window.__mmtDeferredPwaPrompt;
        if (promptEvent && promptEvent.prompt) {
          promptEvent.prompt();
          promptEvent.userChoice.finally(function () {
            deferredPrompt = null;
            window.__mmtDeferredPwaPrompt = null;
          });
        } else {
          var help = document.getElementById("mmtPwaInstallHint");
          if (help) {
            help.hidden = false;
          } else {
            alert("Para instalar Muntrume como App en Chrome, Brave o Edge: pulsa el icono «Instalar aplicación» (⊕) en el extremo derecho de la barra de direcciones.");
          }
        }
      });
      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", syncPwaButtons);
      } else {
        syncPwaButtons();
      }
      // Seamless SSO handoff from muntru.me -> ai.muntru.me on any link click
      document.addEventListener("click", function (ev) {
        if (location.hostname !== "muntru.me" && location.hostname !== "www.muntru.me") return;
        var a = ev.target && ev.target.closest ? ev.target.closest("a[href]") : null;
        if (!a || a.target === "_blank") return;
        var href = a.getAttribute("href") || "";
        if (!/^https:\/\/ai\.muntru\.me(\/|$)/i.test(href) || href.indexOf("#mm_auth=") !== -1) return;
        try {
          var tk = localStorage.getItem("mrt_vault_token") || localStorage.getItem("mm_token") || "";
          if (!tk) return;
          var uRaw = localStorage.getItem("mrt_vault_user") || "";
          var uClean = "";
          try {
            var p = JSON.parse(uRaw);
            if (p && p.email) uClean = JSON.stringify({ id: p.id, email: p.email, name: p.name, role: p.role, has_setup_access: p.has_setup_access ? 1 : 0 });
          } catch (e) {}
          var uEnc = uClean ? "&mm_user=" + encodeURIComponent(btoa(unescape(encodeURIComponent(uClean)))) : "";
          a.href = href.split("#")[0] + "#mm_auth=" + encodeURIComponent(tk) + uEnc;
        } catch (e) {}
      }, true);
    })();
  

if (!window.__mmtCopyEmailBound) {
  window.__mmtCopyEmailBound = true;
  document.addEventListener("click", function (e) {
    var btn = e.target && e.target.closest ? e.target.closest("[data-copy-email]") : null;
    if (!btn) return;
    var email = btn.getAttribute("data-copy-email");
    if (!email) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(email).catch(function () {});
    } else {
      var ta = document.createElement("textarea");
      ta.value = email;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch (err) {}
      ta.remove();
    }
    var orig = btn.getAttribute("data-orig-lbl") || btn.textContent;
    btn.setAttribute("data-orig-lbl", orig);
    btn.textContent = "¡Copiado!";
    setTimeout(function () { btn.textContent = orig; }, 1800);
  });
}

// Global 100% client-side Muntrume Ecosystem discovery tracker (localStorage, 0 D1 reads)
if (!window.__mmtEcoTrackerBound) {
  window.__mmtEcoTrackerBound = true;
  (function () {
    var KEY = "mmt_eco_visited_v1";
    function canonRoute(rawHref) {
      try {
        var u = new URL(rawHref, location.origin);
        var host = (u.hostname || "").toLowerCase();
        var path = (u.pathname || "/").replace(/\/+$/, "") + "/";
        if (path === "//") path = "/";
        if (/^(skins|ai|docs|forum|support)\.muntru\.me$/.test(host)) {
          return "https://" + host + "/";
        }
        if (/^(www\.|eu\.)?muntru\.me$/.test(host) || host === "localhost" || host === "127.0.0.1") {
          if (path === "/marca/") return "/paddock/marca/";
          if (path === "/montador/") return "/setup-builder/";
          if (path === "/directorio/") return "/recursos/";
          if (path.indexOf("/docs/en/") === 0) return "/docs/en/";
          if (path.indexOf("/docs/") === 0) return "/docs/";
          if (path.indexOf("/ai-docs/") === 0) return "/ai-docs/";
          if (path.indexOf("/discord/") === 0) return "/discord/";
          if (path.indexOf("/noticias/") === 0 || path.indexOf("/news/") === 0) return "/noticias/";
          if (path.indexOf("/logros/") === 0) return "/logros/";
          if (path.indexOf("/tracks/") === 0) return "/tracks/";
          if (path.indexOf("/series/") === 0) return "/series/";
          if (path.indexOf("/wallpapers/") === 0) return "/wallpapers/";
          if (path.indexOf("/setups/") === 0) return "/setups/";
          if (path.indexOf("/pilotos/") === 0 || path.indexOf("/driver/") === 0 || path.indexOf("/d/") === 0) return "/pilotos/";
          if (path.indexOf("/calendar/special-events/") === 0) return "/calendar/special-events/";
          return path;
        }
        return "";
      } catch (e) {
        return "";
      }
    }
    function markVisited(rawHref) {
      var id = canonRoute(rawHref);
      if (!id) return;
      try {
        var arr = JSON.parse(localStorage.getItem(KEY) || "[]");
        if (!Array.isArray(arr)) arr = [];
        if (arr.indexOf(id) === -1) {
          arr.push(id);
          localStorage.setItem(KEY, JSON.stringify(arr));
        }
      } catch (e) {}
    }
    markVisited(location.href);
    document.addEventListener("click", function (ev) {
      var a = ev.target && ev.target.closest ? ev.target.closest("a[href]") : null;
      if (!a) return;
      var href = a.getAttribute("href") || "";
      if (!href || href.charAt(0) === "#" || href.indexOf("mailto:") === 0) return;
      if (/^https?:\/\/(skins|ai|docs|forum|support)\.muntru\.me/i.test(href)) {
        markVisited(href);
      }
    }, true);
    window.__mmtEcoTracker = { key: KEY, canon: canonRoute, mark: markVisited };
  })();
}
} catch (e) {}
