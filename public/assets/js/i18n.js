/* Spanish is the HTML source. en/ca/fr/pt/it/de are key dictionaries.
   Choice persists in muntrume_lang and mm_lang. ?lang= overrides. */
(function () {
  "use strict";
  var LANGS = ["es", "en", "ca", "fr", "pt", "it", "de"];
  var V = "t381";
  var dict = null;
  var DICT_CACHE = {};
  var lang = "es";
  var TRANSLATE_API = "https://api.muntru.me/api/i18n/translate";

  // Track original Spanish values so ES <-> EN switching is instant with zero reload and zero stale text
  var origTextNodes = new Map();
  var origElements = new Map();
  var origAttrs = new Map();

  function rememberTextNode(node) {
    if (!origTextNodes.has(node)) origTextNodes.set(node, node.nodeValue || "");
  }
  function rememberElText(el) {
    if (!origElements.has(el)) origElements.set(el, el.textContent || "");
  }
  function rememberAttr(el, attr) {
    var rec = origAttrs.get(el);
    if (!rec) { rec = {}; origAttrs.set(el, rec); }
    if (!Object.prototype.hasOwnProperty.call(rec, attr)) {
      rec[attr] = el.getAttribute(attr);
    }
  }
  function rememberMeta() {
    if (!document.documentElement.dataset.origTitle) {
      document.documentElement.dataset.origTitle = document.title || "";
    }
    var metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc && !metaDesc.getAttribute("data-orig-content")) {
      metaDesc.setAttribute("data-orig-content", metaDesc.getAttribute("content") || "");
    }
    var ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle && !ogTitle.getAttribute("data-orig-content")) {
      ogTitle.setAttribute("data-orig-content", ogTitle.getAttribute("content") || "");
    }
    var ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc && !ogDesc.getAttribute("data-orig-content")) {
      ogDesc.setAttribute("data-orig-content", ogDesc.getAttribute("content") || "");
    }
    var twTitle = document.querySelector('meta[name="twitter:title"]');
    if (twTitle && !twTitle.getAttribute("data-orig-content")) {
      twTitle.setAttribute("data-orig-content", twTitle.getAttribute("content") || "");
    }
    var twDesc = document.querySelector('meta[name="twitter:description"]');
    if (twDesc && !twDesc.getAttribute("data-orig-content")) {
      twDesc.setAttribute("data-orig-content", twDesc.getAttribute("content") || "");
    }
  }
  function restoreMeta(selector) {
    var el = document.querySelector(selector);
    if (el && el.getAttribute("data-orig-content")) {
      el.setAttribute("content", el.getAttribute("data-orig-content"));
    }
  }
  function restoreSpanish() {
    if (document.documentElement.dataset.origTitle) {
      document.title = document.documentElement.dataset.origTitle;
    }
    restoreMeta('meta[name="description"]');
    restoreMeta('meta[property="og:title"]');
    restoreMeta('meta[property="og:description"]');
    restoreMeta('meta[name="twitter:title"]');
    restoreMeta('meta[name="twitter:description"]');
    var metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc && metaDesc.getAttribute("data-orig-content")) {
      metaDesc.setAttribute("content", metaDesc.getAttribute("data-orig-content"));
    }
    origElements.forEach(function (val, el) {
      if (el && el.isConnected) el.textContent = val;
    });
    origTextNodes.forEach(function (val, node) {
      if (node && node.isConnected) node.nodeValue = val;
    });
    origAttrs.forEach(function (rec, el) {
      if (!el || !el.isConnected) return;
      for (var k in rec) {
        if (!Object.prototype.hasOwnProperty.call(rec, k)) continue;
        if (rec[k] == null) el.removeAttribute(k);
        else el.setAttribute(k, rec[k]);
      }
    });
  }

  function allowed(code) {
    code = String(code || "").toLowerCase();
    return LANGS.indexOf(code) >= 0 ? code : "";
  }
  function readStored() {
    try {
      return allowed(localStorage.getItem("muntrume_lang")) || allowed(localStorage.getItem("mm_lang"));
    } catch (e) { return ""; }
  }
  function persist(code) {
    try {
      localStorage.setItem("muntrume_lang", code);
      localStorage.setItem("mm_lang", code);
    } catch (e) {}
  }
  function pick() {
    var q = "";
    try { q = allowed(new URLSearchParams(location.search).get("lang")); } catch (e) {}
    if (q) { persist(q); return q; }
    return readStored() || "es";
  }
  function lookup(key) {
    if (!key || !dict || !Object.prototype.hasOwnProperty.call(dict, key)) return null;
    var value = dict[key];
    return typeof value === "string" ? value : null;
  }
  function applyNums() {
    var loc = { es: "es-ES", en: "en-GB", ca: "ca-ES", fr: "fr-FR", pt: "pt-PT", it: "it-IT", de: "de-DE" }[lang] || "es-ES";
    var nodes = document.querySelectorAll("[data-i18n-num]");
    for (var i = 0; i < nodes.length; i++) {
      var n = Number(nodes[i].getAttribute("data-i18n-num"));
      if (!isFinite(n)) continue;
      try { nodes[i].textContent = n.toLocaleString(loc); }
      catch (e) { nodes[i].textContent = String(n); }
    }
  }
  function applyAttrs() {
    var map = [
      ["data-i18n-placeholder", "placeholder"],
      ["data-i18n-aria", "aria-label"],
      ["data-i18n-title", "title"],
      ["data-i18n-alt", "alt"],
      ["data-i18n-content", "content"]
    ];
    for (var m = 0; m < map.length; m++) {
      var nodes = document.querySelectorAll("[" + map[m][0] + "]");
      for (var i = 0; i < nodes.length; i++) {
        var value = lookup(nodes[i].getAttribute(map[m][0]));
        if (value != null) {
          rememberAttr(nodes[i], map[m][1]);
          nodes[i].setAttribute(map[m][1], value);
        }
      }
    }
  }
  function applyText() {
    var nodes = document.querySelectorAll("[data-i18n]");
    for (var i = 0; i < nodes.length; i++) {
      var value = lookup(nodes[i].getAttribute("data-i18n"));
      if (value != null) {
        rememberElText(nodes[i]);
        nodes[i].textContent = value;
      }
    }
  }
  function applyLocale() {
    document.documentElement.lang = lang;
    var loc = { es: "es_ES", en: "en_US", ca: "ca_ES", fr: "fr_FR", pt: "pt_PT", it: "it_IT", de: "de_DE" }[lang];
    var og = document.querySelector('meta[property="og:locale"]');
    if (og && loc) og.setAttribute("content", loc);
  }
  var LANG_FLAGS = {
    es: '<svg viewBox="0 0 18 12" width="18" height="12" aria-hidden="true"><rect width="18" height="12" rx="2" fill="#AA151B"/><rect y="3" width="18" height="6" fill="#F1BF00"/></svg>',
    ca: '<svg viewBox="0 0 18 12" width="18" height="12" aria-hidden="true"><rect width="18" height="12" rx="2" fill="#FCDD09"/><rect y="1.33" width="18" height="1.33" fill="#DA121A"/><rect y="4" width="18" height="1.33" fill="#DA121A"/><rect y="6.66" width="18" height="1.33" fill="#DA121A"/><rect y="9.33" width="18" height="1.33" fill="#DA121A"/></svg>',
    en: '<svg viewBox="0 0 18 12" width="18" height="12" aria-hidden="true"><rect width="18" height="12" rx="2" fill="#012169"/><path d="M0 0l18 12M18 0L0 12" stroke="#FFF" stroke-width="2.2"/><path d="M0 0l18 12M18 0L0 12" stroke="#C8102E" stroke-width="1.1"/><path d="M9 0v12M0 6h18" stroke="#FFF" stroke-width="3.6"/><path d="M9 0v12M0 6h18" stroke="#C8102E" stroke-width="2"/></svg>',
    fr: '<svg viewBox="0 0 18 12" width="18" height="12" aria-hidden="true"><rect width="6" height="12" rx="2" fill="#002395"/><rect x="6" width="6" height="12" fill="#FFF"/><rect x="12" width="6" height="12" rx="2" fill="#ED2939"/><rect x="4" width="2" height="12" fill="#002395"/><rect x="12" width="2" height="12" fill="#ED2939"/></svg>',
    pt: '<svg viewBox="0 0 18 12" width="18" height="12" aria-hidden="true"><rect width="18" height="12" rx="2" fill="#006600"/><rect x="7" width="11" height="12" fill="#FF0000"/><circle cx="7" cy="6" r="2.2" fill="#FFCC00"/></svg>',
    it: '<svg viewBox="0 0 18 12" width="18" height="12" aria-hidden="true"><rect width="6" height="12" rx="2" fill="#009246"/><rect x="6" width="6" height="12" fill="#FFF"/><rect x="12" width="6" height="12" rx="2" fill="#CE2B37"/></svg>',
    de: '<svg viewBox="0 0 18 12" width="18" height="12" aria-hidden="true"><rect width="18" height="4" rx="2" fill="#000"/><rect y="4" width="18" height="4" fill="#DD0000"/><rect y="8" width="18" height="4" rx="2" fill="#FFCE00"/></svg>'
  };
  function paintSwitch() {
    var code = lang.toUpperCase();
    var labels = document.querySelectorAll("[data-lang-code]");
    for (var i = 0; i < labels.length; i++) labels[i].textContent = code;
    var flags = document.querySelectorAll("[data-lang-flag]");
    for (var f = 0; f < flags.length; f++) {
      var targetLang = flags[f].getAttribute("data-lang-flag") || lang;
      if (targetLang === "active") targetLang = lang;
      flags[f].innerHTML = LANG_FLAGS[targetLang] || LANG_FLAGS.es;
    }
    var setters = document.querySelectorAll("[data-set-lang]");
    for (var j = 0; j < setters.length; j++) {
      var on = setters[j].getAttribute("data-set-lang") === lang;
      if (setters[j].getAttribute("role") === "option") setters[j].setAttribute("aria-selected", on ? "true" : "false");
      else setters[j].setAttribute("aria-pressed", on ? "true" : "false");
    }
    var full = document.body && document.body.getAttribute("data-i18n-coverage") === "full";
    var show = lang !== "es" && !full;
    var notes = document.querySelectorAll("[data-lang-fallback]");
    for (var n = 0; n < notes.length; n++) {
      if (show) notes[n].removeAttribute("hidden");
      else notes[n].setAttribute("hidden", "");
    }
  }
  function closeMenus() {
    var menus = document.querySelectorAll("[data-lang-menu]");
    for (var i = 0; i < menus.length; i++) {
      menus[i].hidden = true;
      var btn = document.querySelector('[aria-controls="' + menus[i].id + '"]');
      if (btn) btn.setAttribute("aria-expanded", "false");
    }
  }
  function bindSwitch() {
    document.addEventListener("click", function (e) {
      var target = e.target;
      var setter = target && target.closest ? target.closest("[data-set-lang]") : null;
      if (setter) {
        e.preventDefault();
        var next = allowed(setter.getAttribute("data-set-lang"));
        if (next) window.muntruI18n.set(next);
        return;
      }
      var toggle = target && target.closest ? target.closest("[data-lang-toggle]") : null;
      if (toggle) {
        e.preventDefault();
        e.stopPropagation();
        var menu = document.getElementById(toggle.getAttribute("aria-controls") || "");
        if (!menu) return;
        var open = menu.hidden;
        closeMenus();
        if (open) {
          menu.hidden = false;
          toggle.setAttribute("aria-expanded", "true");
          var current = menu.querySelector('[aria-selected="true"]') || menu.querySelector("button");
          if (current) current.focus();
        }
        return;
      }
      if (!target || !target.closest || !target.closest("[data-lang-root]")) closeMenus();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeMenus();
    });
    document.addEventListener("muntru:close-lang", closeMenus);
  }
  // Purge any old m2m100 caches (mm_tr_, mm_tr2_, mm_tr3_) that may contain mangled short strings
  try {
    for (var sIdx = sessionStorage.length - 1; sIdx >= 0; sIdx--) {
      var sk = sessionStorage.key(sIdx);
      if (sk && /^mm_tr[0-3]?_/.test(sk)) sessionStorage.removeItem(sk);
    }
  } catch (e) {}

  function isTranslatableText(str) {
    var s = String(str || "").trim();
    // Neural MT (m2m100-1.2b) hallucinates prefixes ("by ...", "Tagged with ...", "The kids are.") on short 1-2 word labels, slugs, and acronyms.
    // Only auto-translate genuine multi-word prose sentences/phrases (>= 14 chars and >= 3 words). Short UI labels must use explicit data-i18n keys.
    if (s.length < 14 || s.length > 580) return false;
    var words = s.split(/\s+/);
    if (words.length < 3) return false;
    // Skip lowercase/alphanumeric slugs or file paths
    if (/^[a-z0-9_./-]+$/i.test(s)) return false;
    if (/^[\d\s.,:%+\-–—/()[\]<>→←↗·•|#]+$/.test(s)) return false;
    if (/^(https?:\/\/|mailto:|\/[a-z0-9/_-]+$)/i.test(s)) return false;
    if (/^#[0-9A-Fa-f]{3,8}\b/.test(s)) return false;
    return /[a-zA-ZáéíóúÁÉÍÓÚñÑüÜçÇ]{3,}/.test(s);
  }
  function collectAutoNodes() {
    var roots = document.querySelectorAll("main, article, .mdoc-page, .mm-login-page");
    if (!roots.length) roots = [document.body];
    var skipTags = { SCRIPT: 1, STYLE: 1, CODE: 1, PRE: 1, SVG: 1, NOSCRIPT: 1, TEXTAREA: 1, INPUT: 1, OPTION: 1, KBD: 1 };
    var out = [];
    var seen = new Set();
    for (var r = 0; r < roots.length; r++) {
      var root = roots[r];
      if (!root) continue;
      var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
      var node;
      while ((node = walker.nextNode())) {
        if (seen.has(node)) continue;
        var p = node.parentElement;
        if (!p || skipTags[p.tagName]) continue;
        if (p.closest("code, pre, script, style, svg, kbd, [data-i18n], [data-no-translate], [data-lang-root], .ov-spec__val, .rc-brand, .sim-stage, .sim-toolbar, .brand-card, .brand-mini-card, .brand-standings-row, .hud-box")) continue;
        var raw = node.nodeValue || "";
        if (!isTranslatableText(raw)) continue;
        seen.add(node);
        out.push({ node: node, raw: raw, trimmed: raw.trim() });
      }
    }
    return out;
  }
  function sanitizeTranslation(src, tr) {
    if (!tr || typeof tr !== "string") return null;
    var clean = tr.trim();
    // Guard against m2m100 hallucinating "by X" or "Tagged with X" when original Spanish did not start with "por " or "etiquetado"
    if (/^(by|tagged(\s+with)?)\s+/i.test(clean) && !/^(por|etiquetad)/i.test(src.trim())) {
      clean = clean.replace(/^(by|tagged(\s+with)?)\s+/i, "");
    }
    return clean;
  }
  function cacheKey(code, txt) {
    return "mm_tr4_" + code + "_" + txt.slice(0, 120) + "_" + txt.length;
  }
  function applyEdgeTranslation(entries) {
    if (!entries.length) return;
    var uncachedMap = {};
    var uncachedList = [];
    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      var hit = null;
      try { hit = sessionStorage.getItem(cacheKey(lang, e.trimmed)); } catch (err) {}
      if (hit) {
        rememberTextNode(e.node);
        e.node.nodeValue = e.raw.replace(e.trimmed, hit);
      } else if (!uncachedMap[e.trimmed]) {
        uncachedMap[e.trimmed] = [];
        uncachedList.push(e.trimmed);
        uncachedMap[e.trimmed].push(e);
      } else {
        uncachedMap[e.trimmed].push(e);
      }
    }
    if (!uncachedList.length) {
      document.querySelectorAll("[data-lang-fallback]").forEach(function (el) { el.setAttribute("hidden", ""); });
      return;
    }
    var batches = [];
    for (var b = 0; b < uncachedList.length; b += 28) batches.push(uncachedList.slice(b, b + 28));
    var chain = Promise.resolve();
    batches.forEach(function (batch) {
      chain = chain.then(function () {
        return fetch(TRANSLATE_API, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ target: lang, texts: batch })
        })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (data) {
            if (!data || !Array.isArray(data.translations)) return;
            for (var k = 0; k < batch.length; k++) {
              var src = batch[k];
              var tr = sanitizeTranslation(src, data.translations[k]);
              if (!tr) continue;
              try { sessionStorage.setItem(cacheKey(lang, src), tr); } catch (err) {}
              var targets = uncachedMap[src] || [];
              for (var t = 0; t < targets.length; t++) {
                rememberTextNode(targets[t].node);
                targets[t].node.nodeValue = targets[t].raw.replace(src, tr);
              }
            }
          })
          .catch(function () {});
      });
    });
    chain.then(function () {
      document.querySelectorAll("[data-lang-fallback]").forEach(function (el) { el.setAttribute("hidden", ""); });
    });
  }
  var isApplying = false;
  var moTimer = null;

  // Built-in local ES -> EN dictionary for short UI labels, dynamic states, <option>, placeholders & /join /overlay /setups
  // ES -> EN phrases now live in src/i18n/dict.mjs as "ph.<djb2>" keys (emitted to en.json).
  function phraseKey(s) {
    var x = 5381;
    for (var i = 0; i < s.length; i++) x = ((x << 5) + x + s.charCodeAt(i)) >>> 0;
    return "ph." + x.toString(36);
  }

  function translatePhraseEn(str) {
    if (!str) return null;
    var trimmed = String(str).trim();
    if (!trimmed) return null;
    var phk = phraseKey(trimmed);
    if (dict && Object.prototype.hasOwnProperty.call(dict, phk)) return dict[phk];
    var mCount = trimmed.match(/^Mostrando\s+(\d+)\s+de\s+(\d+)(.*)$/i);
    if (mCount) return "Showing " + mCount[1] + " of " + mCount[2] + mCount[3];
    var mDesc = trimmed.match(/^Descargar\s+(v[\d.]+)$/i);
    if (mDesc) return "Download " + mDesc[1];
    var mArch = trimmed.match(/^(\d+)\s+series\s+\(archivo\)$/i);
    if (mArch) return mArch[1] + " series (archive)";
    var mArchMeta = trimmed.match(/^(\d+)\s+series\s+archivadas\s*·\s*solo\s+lectura$/i);
    if (mArchMeta) return mArchMeta[1] + " archived series · read-only";
    var mSent = trimmed.match(/^Mensaje enviado correctamente(\s*\(#[^)]+\))?\.\s*Te responderemos lo antes posible\.$/i);
    if (mSent) return "Message sent successfully" + (mSent[1] || "") + ". We will get back to you as soon as possible.";
    return null;
  }

  function applyLocalEnPass(root) {
    if (lang !== "en") return;
    var scope = root || document;
    // 1. Metadata: <title> and <meta name="description">
    if (scope === document) {
      if (document.title) {
        if (!document.documentElement.dataset.origTitle) document.documentElement.dataset.origTitle = document.title;
        var tEn = translatePhraseEn(document.title) || lookup("page.title");
        if (tEn) document.title = tEn;
      }
      var metaDesc = document.querySelector('meta[name="description"]');
      if (metaDesc) {
        var curDesc = metaDesc.getAttribute("content") || "";
        if (!metaDesc.getAttribute("data-orig-content")) metaDesc.setAttribute("data-orig-content", curDesc);
        var dEn = translatePhraseEn(curDesc) || lookup("page.description");
        if (dEn) metaDesc.setAttribute("content", dEn);
      }
    }
    // 2. Attributes (placeholder, title, aria-label, alt) even without data-i18n-*
    var attrNames = ["placeholder", "title", "aria-label", "alt"];
    var attrEls = scope.querySelectorAll ? scope.querySelectorAll("[placeholder],[title],[aria-label],[alt]") : [];
    for (var a = 0; a < attrEls.length; a++) {
      var el = attrEls[a];
      if (el.closest && el.closest("[data-no-translate],[data-lang-root]")) continue;
      for (var k = 0; k < attrNames.length; k++) {
        var an = attrNames[k];
        var val = el.getAttribute(an);
        if (!val) continue;
        var tr = translatePhraseEn(val);
        if (tr && tr !== val) {
          rememberAttr(el, an);
          el.setAttribute(an, tr);
        }
      }
    }
    // 3. <option> elements & short UI text nodes
    var opts = scope.querySelectorAll ? scope.querySelectorAll("option") : [];
    for (var o = 0; o < opts.length; o++) {
      var opt = opts[o];
      var otr = translatePhraseEn(opt.textContent);
      if (otr && otr !== opt.textContent) {
        rememberElText(opt);
        opt.textContent = otr;
      }
    }
    var walkRoot = scope === document ? document.body : scope;
    if (!walkRoot) return;
    var skipTags = { SCRIPT: 1, STYLE: 1, CODE: 1, PRE: 1, SVG: 1, NOSCRIPT: 1 };
    var walker = document.createTreeWalker(walkRoot, NodeFilter.SHOW_TEXT, null);
    var node;
    while ((node = walker.nextNode())) {
      var p = node.parentElement;
      if (!p || skipTags[p.tagName]) continue;
      if (p.closest && p.closest("code, pre, script, style, svg, [data-no-translate], [data-lang-root]")) continue;
      var raw = node.nodeValue || "";
      var trimmed = raw.trim();
      if (!trimmed) continue;
      var hit = translatePhraseEn(trimmed);
      if (hit && hit !== trimmed) {
        rememberTextNode(node);
        node.nodeValue = raw.replace(trimmed, hit);
      }
    }
  }

  function startObserver() {
    if (typeof MutationObserver === "undefined" || !document.body || window.__mmtI18nObserver) return;
    window.__mmtI18nObserver = new MutationObserver(function () {
      if (isApplying || lang === "es") return;
      if (moTimer) clearTimeout(moTimer);
      moTimer = setTimeout(function () {
        if (isApplying || lang === "es") return;
        isApplying = true;
        try {
          applyText();
          applyAttrs();
          applyLocalEnPass(document.body);
          applyNums();
        } finally {
          isApplying = false;
        }
      }, 120);
    });
    window.__mmtI18nObserver.observe(document.body, { childList: true, subtree: true });
  }

  function apply() {
    isApplying = true;
    try {
      if (lang !== "es") {
        applyText();
        applyAttrs();
        applyLocalEnPass(document);
      }
      applyNums();
      applyLocale();
      paintSwitch();
      if (lang !== "es") {
        var full = document.body && document.body.getAttribute("data-i18n-coverage") === "full";
        if (!full) applyEdgeTranslation(collectAutoNodes());
        startObserver();
      }
    } finally {
      isApplying = false;
    }
    try { document.dispatchEvent(new CustomEvent("muntru:i18n", { detail: { lang: lang } })); } catch (e) {}
  }
  function whenReady(fn) {
    if (document.readyState !== "loading") fn();
    else document.addEventListener("DOMContentLoaded", fn, { once: true });
  }

  function loadDict(code) {
    if (code === "es") return Promise.resolve({});
    if (DICT_CACHE[code]) return Promise.resolve(DICT_CACHE[code]);
    return fetch("/assets/i18n/" + code + ".json?v=" + V)
      .then(function (r) { return r.ok ? r.json() : {}; })
      .catch(function () { return {}; })
      .then(function (data) {
        DICT_CACHE[code] = data || {};
        return DICT_CACHE[code];
      });
  }

  lang = pick();
  document.documentElement.lang = lang;
  rememberMeta();
  window.muntruI18n = {
    get lang() { return lang; },
    langs: { es: "Español", en: "English", ca: "Català", fr: "Français", pt: "Português", it: "Italiano", de: "Deutsch" },
    t: function (key) { return lookup(key); },
    translateText: function (str) {
      if (lang === "en") return translatePhraseEn(str) || str;
      return str;
    },
    refresh: function (root) {
      if (lang === "es" || isApplying) return;
      isApplying = true;
      try {
        applyText();
        applyAttrs();
        applyLocalEnPass(root || document);
        applyNums();
      } finally {
        isApplying = false;
      }
    },
    set: function (code) {
      code = allowed(code);
      if (!code) return;
      closeMenus();
      if (code === lang) return;
      persist(code);
      var u = new URL(location.href);
      if (code === "es") u.searchParams.delete("lang");
      else u.searchParams.set("lang", code);
      try { history.replaceState(null, "", u.pathname + u.search + u.hash); } catch (e) {}
      lang = code;
      document.documentElement.lang = code;
      isApplying = true;
      try { restoreSpanish(); } finally { isApplying = false; }
      if (code === "es") {
        dict = {};
        whenReady(apply);
      } else {
        loadDict(code).then(function (data) {
          dict = data;
          whenReady(apply);
        });
      }
    }
  };
  bindSwitch();
  if (lang === "es") whenReady(apply);
  else {
    loadDict(lang).then(function (data) { dict = data; whenReady(apply); });
  }
})();
