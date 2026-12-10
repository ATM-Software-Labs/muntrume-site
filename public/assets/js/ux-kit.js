/* Muntrume UX kit: copiar enlace, atajos (/ y Esc), enlaces externos seguros y aviso de red.
   Sin dependencias, sin llamadas de red propias (0 lecturas D1). */
(function () {
  "use strict";
  if (window.__mmtUxKit) return;
  window.__mmtUxKit = true;

  function isTyping(el) {
    if (!el || el === document.body) return false;
    if (el.isContentEditable) return true;
    var tag = el.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
  }

  function isVisible(el) {
    if (!el || el.hidden || el.closest("[hidden],[inert]")) return false;
    if (el.classList.contains("hidden") || el.classList.contains("sk-hidden")) return false;
    return el.getClientRects().length > 0;
  }

  // ---------- Toast (accesible, no bloquea) ----------
  var toastEl = null;
  var toastTimer = 0;
  function toast(msg, action) {
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.className = "mmt-ux-toast";
      toastEl.setAttribute("role", "status");
      toastEl.setAttribute("aria-live", "polite");
      document.body.appendChild(toastEl);
    }
    toastEl.replaceChildren();
    var span = document.createElement("span");
    span.textContent = msg;
    toastEl.appendChild(span);
    if (action) {
      var b = document.createElement("button");
      b.type = "button";
      b.textContent = action.label;
      b.addEventListener("click", function () { hide(); action.run(); }, { once: true });
      toastEl.appendChild(b);
    }
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hide, action ? 9000 : 2600);
    function hide() { if (toastEl) toastEl.hidden = true; }
  }
  window.mmtToast = toast;

  // ---------- Copiar enlace directo ----------
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;top:-1000px;opacity:0";
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
      ta.remove();
      ok ? resolve() : reject(new Error("copy"));
    });
  }
  window.mmtCopyText = copyText;

  function resolveShareUrl(raw) {
    var u;
    try { u = new URL(raw || location.href, location.href); } catch (e) { return location.href; }
    // Mantiene el host actual (muntru.me o eu.muntru.me) para que el enlace abra en el mismo nodo.
    if (/(^|\.)muntru\.me$/i.test(u.hostname) && /(^|\.)muntru\.me$/i.test(location.hostname)) {
      u.protocol = location.protocol;
      u.host = location.host;
    }
    return u.toString();
  }

  document.addEventListener("click", function (ev) {
    var t = ev.target;
    var btn = t && t.closest ? t.closest("[data-copy-url]") : null;
    if (!btn) return;
    ev.preventDefault();
    var url = resolveShareUrl(btn.getAttribute("data-copy-url"));
    var label = btn.getAttribute("data-copy-label") || (btn.textContent || "").trim() || "Copiar enlace";
    btn.setAttribute("data-copy-label", label);
    copyText(url).then(function () {
      btn.textContent = "Enlace copiado";
      toast("Enlace copiado: " + url);
    }).catch(function () {
      btn.textContent = "Copia manual";
      window.prompt("Copia el enlace:", url);
    }).finally(function () {
      setTimeout(function () { btn.textContent = label; }, 1800);
    });
  });

  // ---------- Atajos: "/" busca, "Esc" cierra ----------
  var CLOSE_SEL = [
    "[data-close]",
    "[data-modal-close]",
    "[id$='Close']",
    "[id$='close']",
    "[id$='CloseBtn']",
    "button[aria-label*='errar']",
    "button[aria-label*='lose']",
  ].join(",");

  document.addEventListener("keydown", function (e) {
    if (e.defaultPrevented || e.isComposing) return;
    if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (isTyping(document.activeElement)) return;
      var cands = document.querySelectorAll("[data-search-shortcut], input[type='search']");
      for (var i = 0; i < cands.length; i++) {
        if (isVisible(cands[i]) && !cands[i].disabled) {
          e.preventDefault();
          cands[i].focus();
          if (cands[i].select) cands[i].select();
          return;
        }
      }
      return;
    }
    if (e.key === "Escape") {
      // 1) <dialog> nativo abierto
      var dlg = document.querySelector("dialog[open]");
      if (dlg && typeof dlg.close === "function") { dlg.close(); return; }
      // 2) Modal/panel visible con botón de cierre propio (se reutiliza su lógica)
      var modals = document.querySelectorAll("[role='dialog'][aria-modal='true'], [data-esc-close]");
      for (var j = modals.length - 1; j >= 0; j--) {
        var m = modals[j];
        if (!isVisible(m)) continue;
        var closer = m.querySelector(CLOSE_SEL);
        if (closer) { closer.click(); return; }
      }
      // 3) Si estás en un buscador, Esc lo suelta para volver a usar los atajos
      var a = document.activeElement;
      if (a && a.matches && a.matches("input[type='search'], [data-search-shortcut]")) a.blur();
    }
  });

  // ---------- Enlaces externos seguros ----------
  function hardenLink(a) {
    if (!a || a.target !== "_blank") return;
    var rel = (a.getAttribute("rel") || "").split(/\s+/).filter(Boolean);
    if (rel.indexOf("noopener") === -1) rel.push("noopener");
    if (rel.indexOf("noreferrer") === -1) rel.push("noreferrer");
    a.setAttribute("rel", rel.join(" "));
  }
  // Se aplica en el momento del clic (cubre también enlaces creados dinámicamente).
  document.addEventListener("click", function (ev) {
    var a = ev.target && ev.target.closest ? ev.target.closest("a[target='_blank']") : null;
    if (a) hardenLink(a);
  }, true);
  document.addEventListener("auxclick", function (ev) {
    var a = ev.target && ev.target.closest ? ev.target.closest("a[target='_blank']") : null;
    if (a) hardenLink(a);
  }, true);

  // ---------- Resiliencia de red ----------
  var lastNetToast = 0;
  function isNetworkError(reason) {
    if (!reason) return false;
    var msg = String((reason && reason.message) || reason);
    return reason.name === "AbortError" ? false : /Failed to fetch|NetworkError|Load failed|network|ERR_/i.test(msg);
  }
  function netToast() {
    var now = Date.now();
    if (now - lastNetToast < 30000) return;
    lastNetToast = now;
    toast("Conexión inestable: una parte no se ha podido cargar.", {
      label: "Reintentar",
      run: function () { location.reload(); },
    });
  }
  window.addEventListener("unhandledrejection", function (ev) {
    if (isNetworkError(ev.reason)) { netToast(); ev.preventDefault(); }
  });
  window.addEventListener("offline", function () { toast("Sin conexión. Lo ya cargado sigue disponible."); });
  window.addEventListener("online", function () { toast("Conexión recuperada."); });

  /**
   * fetch con tiempo límite y 1 reintento solo para GET de recursos estáticos
   * (nunca /api/: así no se duplican lecturas en Workers ni en D1).
   */
  window.mmtFetch = function (input, init, opts) {
    var o = opts || {};
    var method = ((init && init.method) || "GET").toUpperCase();
    var url = typeof input === "string" ? input : (input && input.url) || "";
    var path = "";
    try { path = new URL(url, location.href).pathname; } catch (e) { path = url; }
    var retries = method === "GET" && path.indexOf("/api/") !== 0 ? (o.retries == null ? 1 : o.retries) : 0;
    var timeoutMs = o.timeoutMs || 12000;
    function attempt(left) {
      var ctrl = typeof AbortController === "function" ? new AbortController() : null;
      var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, timeoutMs) : 0;
      var req = Object.assign({}, init || {}, ctrl ? { signal: ctrl.signal } : {});
      return fetch(input, req).then(function (res) {
        clearTimeout(timer);
        if (!res.ok && res.status >= 500 && left > 0) throw new Error("HTTP " + res.status);
        return res;
      }).catch(function (err) {
        clearTimeout(timer);
        if (left > 0) {
          return new Promise(function (r) { setTimeout(r, 600); }).then(function () { return attempt(left - 1); });
        }
        throw err;
      });
    }
    return attempt(retries);
  };

  // ---------- Estilos mínimos ----------
  var css = document.createElement("style");
  css.textContent =
    ".mmt-ux-toast{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:2147483000;display:flex;gap:10px;align-items:center;max-width:min(92vw,560px);padding:10px 14px;border-radius:10px;background:#0d1412;border:1px solid rgba(0,230,153,.45);color:#f2f5f4;font:600 13px/1.35 system-ui,sans-serif;box-shadow:0 8px 28px rgba(0,0,0,.45)}" +
    ".mmt-ux-toast[hidden]{display:none}" +
    ".mmt-ux-toast span{overflow:hidden;text-overflow:ellipsis;word-break:break-all}" +
    ".mmt-ux-toast button{flex:none;padding:5px 10px;border-radius:7px;border:0;background:#00e699;color:#04120c;font-weight:800;cursor:pointer}" +
    ".mmt-empty{display:grid;justify-items:center;gap:10px;padding:28px 16px;margin:8px 0;border:1px dashed var(--r-line-2,#2a3633);border-radius:12px;text-align:center;color:var(--r-muted,#a3b0ac);font-size:13.5px}" +
    ".mmt-empty[hidden]{display:none!important}" +
    ".mmt-empty strong{color:var(--r-text,#f2f5f4);font-size:15px}" +
    ".mmt-empty button{padding:8px 14px;border-radius:9px;border:1px solid var(--r-accent,#00e699);background:transparent;color:var(--r-accent,#00e699);font-weight:800;cursor:pointer}" +
    ".mmt-empty button:hover{background:var(--r-accent,#00e699);color:var(--r-accent-ink,#04120c)}" +
    "kbd.mmt-kbd{display:inline-block;min-width:1.4em;padding:0 5px;border:1px solid var(--r-line-2,#2a3633);border-bottom-width:2px;border-radius:5px;font:700 11px/1.6 var(--r-mono,monospace);color:var(--r-muted,#a3b0ac);text-align:center}";
  document.head.appendChild(css);
})();
