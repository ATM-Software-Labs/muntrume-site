/* Spanish is the HTML source. en/ca/fr are key dictionaries.
   Choice persists in muntrume_lang and mm_lang. ?lang= overrides. */
(function () {
  "use strict";
  var LANGS = ["es", "en", "ca", "fr"];
  var V = "t354";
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
  function restoreSpanish() {
    if (document.documentElement.dataset.origTitle) {
      document.title = document.documentElement.dataset.origTitle;
    }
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
    var loc = { es: "es-ES", en: "en-GB", ca: "ca-ES", fr: "fr-FR" }[lang] || "es-ES";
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
    var loc = { es: "es_ES", en: "en_US", ca: "ca_ES", fr: "fr_FR" }[lang];
    var og = document.querySelector('meta[property="og:locale"]');
    if (og && loc) og.setAttribute("content", loc);
  }
  var LANG_FLAGS = {
    es: '<svg viewBox="0 0 18 12" width="18" height="12" aria-hidden="true"><rect width="18" height="12" rx="2" fill="#AA151B"/><rect y="3" width="18" height="6" fill="#F1BF00"/></svg>',
    ca: '<svg viewBox="0 0 18 12" width="18" height="12" aria-hidden="true"><rect width="18" height="12" rx="2" fill="#FCDD09"/><rect y="1.33" width="18" height="1.33" fill="#DA121A"/><rect y="4" width="18" height="1.33" fill="#DA121A"/><rect y="6.66" width="18" height="1.33" fill="#DA121A"/><rect y="9.33" width="18" height="1.33" fill="#DA121A"/></svg>',
    en: '<svg viewBox="0 0 18 12" width="18" height="12" aria-hidden="true"><rect width="18" height="12" rx="2" fill="#012169"/><path d="M0 0l18 12M18 0L0 12" stroke="#FFF" stroke-width="2.2"/><path d="M0 0l18 12M18 0L0 12" stroke="#C8102E" stroke-width="1.1"/><path d="M9 0v12M0 6h18" stroke="#FFF" stroke-width="3.6"/><path d="M9 0v12M0 6h18" stroke="#C8102E" stroke-width="2"/></svg>',
    fr: '<svg viewBox="0 0 18 12" width="18" height="12" aria-hidden="true"><rect width="6" height="12" rx="2" fill="#002395"/><rect x="6" width="6" height="12" fill="#FFF"/><rect x="12" width="6" height="12" rx="2" fill="#ED2939"/><rect x="4" width="2" height="12" fill="#002395"/><rect x="12" width="2" height="12" fill="#ED2939"/></svg>'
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
  var EN_PHRASES = {
    "Tengo": "Owned",
    "+ Carrito": "+ Cart",
    "En carrito": "In cart",
    "Enviando...": "Sending...",
    "Enviado": "Sent",
    "Copiar": "Copy",
    "Copiado": "Copied",
    "Comparar": "Compare",
    "Limpiar selección": "Clear selection",
    "Seco": "Dry",
    "Mojado": "Wet",
    "Carrera": "Race",
    "Clasificación": "Qualifying",
    "Resistencia": "Endurance",
    "Práctica": "Practice",
    "Libre": "Unlocked",
    "Bloqueado": "Locked",
    "Pantalla completa": "Fullscreen",
    "¡Aprobado desde tu teléfono!": "Approved from your phone!",
    "Solicitud rechazada desde tu teléfono.": "Request declined from your phone.",
    "🔓 Libre": "🔓 Unlocked",
    "🔒 Bloqueado": "🔒 Locked",
    "⊞ HUD Completo": "⊞ Full HUD",
    "⛶ Pantalla completa": "⛶ Fullscreen",
    "▶ Demo EU": "▶ EU Demo",
    "Lanzar HUD en navegador": "Launch Browser HUD",
    "Abrir HUD Nativo (iRacing)": "Open Native HUD (iRacing)",
    "Ver app": "View app",
    "Avanzado / F9": "Advanced / F9",
    "Sesión:": "Session:",
    "Perfil HUD:": "HUD Profile:",
    "Carrera / Endurance": "Race / Endurance",
    "Qualy / 1 vuelta": "Qualy / 1 lap",
    "Filtrar módulos HUD...": "Filter HUD modules...",
    "Saltar a Nodo Europeo (eu.muntru.me) →": "Switch to European Node (eu.muntru.me) →",
    "Ir al Portal Global (muntru.me) →": "Go to Global Hub (muntru.me) →",
    "Nodo Europeo": "European Node",
    "Portal Global": "Global Hub",
    "Aviso Legal": "Legal Notice",
    "Términos": "Terms",
    "Privacidad (RGPD)": "Privacy (GDPR)",
    "Volver al Garage": "Back to Garage",
    "Abrir Overlay HUD": "Open Overlay HUD",
    "Explorador y Comparador de Setups": "Setup Explorer & Comparator",
    "Buscar coche o circuito...": "Search car or track...",
    "Condición: Todas": "Condition: All",
    "Sesión: Todas": "Session: All",
    "Nodo: Todos": "Node: All",
    "Nuevos Pilotos": "New Drivers",
    "Pincha en cada tarjeta para acceder directamente.": "Click any card for direct access.",
    "Discord del Equipo": "Team Discord",
    "Presentación, entrenos y canal de carrera": "Introductions, practice & race channels",
    "Team en iRacing": "iRacing Team",
    "Calendario 2027 Season 1": "2027 Season 1 Schedule",
    "Road & Formula · 12 semanas · BoP r/iRacing": "Road & Formula · 12 weeks · r/iRacing BoP",
    "Setups (.sto no destructivos)": "Setups (non-destructive .sto)",
    "Provisionales 2027S1 y catálogo completo": "2027S1 provisional setups & full catalog",
    "HUD transparente nativo y visor web": "Native transparent HUD & web viewer",
    "Contacto del equipo": "Team Contact",
    "Conversación rápida con el equipo": "Quick Team Conversation",
    "Sin correo obligatorio. Escribe tu mensaje y se abrirá un hilo privado con enlace directo.": "No email required. Write your message and a private thread with a direct link will open.",
    "Nombre o piloto (opcional)": "Name or driver (optional)",
    "Ej. Piloto #42 o déjalo vacío (Anónimo)": "e.g. Driver #42 or leave blank (Anonymous)",
    "Iniciar conversación": "Start conversation",
    "Creando hilo...": "Creating thread...",
    "Hilo creado": "Thread created",
    "Abrir conversación →": "Open conversation →",
    "Copiar enlace": "Copy link",
    "Sin correo ni datos personales obligatorios. Consulta nuestra": "No email or personal data required. Read our",
    "Creando conversación y avisando al equipo...": "Creating conversation and notifying the team...",
    "Conversación creada y enlace enviado al equipo. Ya puedes abrir el hilo.": "Conversation created and link sent to the team. You can open the thread now.",
    "Hilo creado en modo local. Guarda o comparte el enlace de abajo para continuar la conversación.": "Thread created in local mode. Save or share the link below to continue the conversation.",
    "Conversación · Muntrume Motorsport": "Conversation · Muntrume Motorsport",
    "MUNTRUME MOTORSPORT · HILO PRIVADO SIN CORREO": "MUNTRUME MOTORSPORT · PRIVATE NO-EMAIL THREAD",
    "Conversación": "Conversation",
    "Intercambia mensajes mediante este enlace único sin necesidad de dejar correo electrónico.": "Exchange messages using this unique link without providing an email address.",
    "← Volver a /join": "← Back to /join",
    "Nombre o rol (opcional)": "Name or role (optional)",
    "Tipo": "Role",
    "Piloto": "Driver",
    "Equipo MMT": "MMT Team",
    "Respuesta *": "Reply *",
    "Escribe tu mensaje en el hilo...": "Write your message in the thread...",
    "Añadir mensaje": "Add message",
    "Mensaje añadido. Comparte el enlace actualizado si respondes desde otro dispositivo.": "Message added. Share the updated link if replying from another device.",
    "Aún no hay mensajes en este hilo. Escribe el primero abajo.": "No messages in this thread yet. Write the first one below.",
    "Discord · Canales y Alta de Pilotos · Muntrume Motorsport": "Discord · Channels & Driver Onboarding · Muntrume Motorsport",
    "Canales de Discord": "Discord Channels",
    "Entrar al Discord ↗": "Join Discord ↗",
    "Abrir apartado →": "Open section →",
    "TEXTO": "TEXT",
    "VOZ": "VOICE",
    "CANAL DE TEXTO": "TEXT CHANNEL",
    "CANAL DE VOZ": "VOICE CHANNEL",
    "Alta rápida de piloto en Discord": "Quick Driver Onboarding on Discord",
    "Nombre / Piloto": "Name / Driver",
    "Dorsal": "Car #",
    "Licencia / iRating": "License / iRating",
    "Categoría / Rol": "Category / Role",
    "Canal objetivo": "Target channel",
    "Copiar comando /alta": "Copy /alta command",
    "Comando copiado": "Command copied",
    "Abrir Discord ↗": "Open Discord ↗",
    "Abrir en Discord ↗": "Open in Discord ↗",
    "Qué encontrarás en este canal": "What you'll find in this channel",
    "Otros canales en Team Information": "Other channels in Team Information",
    "Otros canales en Community": "Other channels in Community",
    "Otros canales en Planning and Strategy": "Other channels in Planning and Strategy",
    "Otros canales en Voice Channels": "Other channels in Voice Channels",
    "Setups Provisionales 2027S1 · Muntrume Motorsport": "Provisional Setups 2027S1 · Muntrume Motorsport",
    "2027 SEASON 1 · CATÁLOGO ESTÁTICO (0 D1)": "2027 SEASON 1 · STATIC CATALOG (0 D1)",
    "Setups Provisionales 2027S1": "Provisional Setups 2027S1",
    "Abrir Garage Completo →": "Open Full Garage →",
    "Calendario 2027S1": "2027S1 Schedule",
    "Telemetría & Fuel": "Telemetry & Fuel",
    "Todos los coches": "All cars",
    "Todas las sesiones": "All sessions",
    "Todas (W01–W12)": "All (W01–W12)",
    "Mostrar más setups": "Show more setups",
    "No hay setups con esos filtros": "No setups match those filters",
    "Prueba con otra categoría, coche, circuito o semana.": "Try another category, car, track, or week.",
    "Limpiar filtros": "Clear filters",
    "Endurance Planner · Hoja de Stints & Estrategia IA · Muntrume Motorsport": "Endurance Planner · Stint Sheet & AI Strategy · Muntrume Motorsport",
    "Hoja de cálculo editable para stints, gestión de pilotos, generador automático con IA y exportación directa a Excel (.csv).": "Editable stint spreadsheet, driver roster manager, AI plan generator, and direct Excel (.csv) export.",
    "✨ Generar plan con IA": "✨ Generate AI plan",
    "⬇ Exportar CSV (Excel)": "⬇ Export CSV (Excel)",
    "Guardado local automático": "Auto-saved locally",
    "Evento": "Event",
    "Duración (h)": "Duration (h)",
    "Vuelta (mm:ss)": "Lap time (mm:ss)",
    "Consumo (L/vuelta)": "Fuel (L/lap)",
    "Depósito máx. (L)": "Max tank (L)",
    "Box (seg)": "Pit stop (s)",
    "Inicio (HH:MM)": "Start (HH:MM)",
    "Gestión de pilotos": "Driver Roster",
    "Añade o quita pilotos; aparecerán al instante en el selector de cada stint y en el reparto acumulado.": "Add or remove drivers; they appear instantly in every stint selector and cumulative breakdown.",
    "+ Añadir piloto": "+ Add driver",
    "Vueltas totales": "Total laps",
    "Combustible total": "Total fuel",
    "Tiempo acumulado": "Total time",
    "Hoja de Stints (edición directa tipo Excel)": "Stint Sheet (Excel-style inline editing)",
    "+ Añadir stint": "+ Add stint",
    "Vueltas": "Laps",
    "Combustible (L)": "Fuel (L)",
    "Duración": "Duration",
    "Parada / Neumáticos": "Stop / Tires",
    "Notas": "Notes",
    "Generando plan con IA...": "Generating AI plan...",
    "Plan generado con Muntrume AI": "Plan generated with Muntrume AI",
    "Plan optimizado (motor local determinista)": "Plan optimized (local deterministic engine)",
    "CSV exportado para Excel": "CSV exported for Excel",
    "Plan restablecido": "Plan reset",
    "Enlace de alta verificado y vigente. Completa tu comando /alta abajo para incorporarte al servidor.": "Onboarding invite link verified and active. Complete your /alta command below to join the server.",
    "El enlace de invitación ha caducado o no es válido. Solicita uno nuevo al equipo.": "The invite link has expired or is invalid. Please request a new one from the team.",
    "¿Dudas sobre acceso, entrenos o resistencia? Envíanos un mensaje.": "Questions about joining, practice, or endurance? Send us a message.",
    "Nombre o piloto *": "Name or driver *",
    "Correo de contacto *": "Contact email *",
    "Dorsal / iRating (opcional)": "Car # / iRating (optional)",
    "Mensaje *": "Message *",
    "Tu nombre en iRacing": "Your iRacing name",
    "Ej. #42 · 2100 iR · GT3": "e.g. #42 · 2100 iR · GT3",
    "tu@correo.com": "you@email.com",
    "Cuéntanos qué series corres o cualquier duda sobre el equipo...": "Tell us which series you race or any question about the team...",
    "Enviar mensaje": "Send message",
    "Centro de soporte →": "Support Center →",
    "Enviando mensaje...": "Sending message...",
    "Introduce tu nombre o piloto (mínimo 2 caracteres).": "Please enter your name or driver handle (min 2 characters).",
    "Introduce un correo electrónico válido.": "Please enter a valid email address.",
    "Escribe un mensaje de al menos 15 caracteres.": "Please write a message of at least 15 characters.",
    "No se pudo enviar ahora mismo. Inténtalo de nuevo o utiliza el Centro de soporte.": "Could not send right now. Please try again or use the Support Center.",
    "24h Daytona · Preparación": "Daytona 24h · Preparation",
    "Calculadora de combustible, stints y resistencia": "Fuel, stint & endurance calculator",
    "Herramienta y equipo comunitario independiente · Sin afiliación oficial con iRacing.com Motorsport Simulations, Inc.": "Independent community tool & team · Not officially affiliated with iRacing.com Motorsport Simulations, Inc.",
    "2027 Season 1 (Actual)": "2027 Season 1 (Current)",
    "2026 Season 4 (Archivo)": "2026 Season 4 (Archive)",
    "2026 Season 4 (Hemeroteca)": "2026 Season 4 (Archive)",
    "📚 Hemeroteca / Temporadas anteriores": "📚 Archive / Past Seasons",
    "Hemeroteca / Temporadas anteriores": "Archive / Past Seasons",
    "Hemeroteca / Temporada": "Archive / Season",
    "HEMEROTECA · ARCHIVO HISTÓRICO ESTÁTICO": "ARCHIVE · STATIC HISTORICAL DATA",
    "Hemeroteca de calendarios y recursos pasados": "Calendar Archive & Past Resources",
    "Seleccionar temporada": "Select season",
    "Temporada": "Season",
    "Archivo · Temporada pasada": "Archive · Past Season",
    "← Volver a 2027 Season 1": "← Back to 2027 Season 1",
    "Mostrar más series archivadas": "Show more archived series",
    "Cargando archivo estático...": "Loading static archive...",
    "No se pudo cargar el archivo estático.": "Could not load the static archive.",
    "Ninguna serie archivada coincide con la búsqueda.": "No archived series match your search.",
    "ARCHIVO HISTÓRICO · DATOS ESTÁTICOS": "HISTORICAL ARCHIVE · STATIC DATA",
    "Recursos pasados": "Past Resources",
    "Consulta temporadas cerradas, eventos especiales y referencias BoP sin afectar la temporada activa.": "Browse closed seasons, special events, and BoP references without affecting the active season.",
    "Calendario 2026 Season 4": "2026 Season 4 Schedule",
    "154 series · 12 semanas": "154 series · 12 weeks",
    "Archivo completo de todas las disciplinas de iRacing en 2026 Season 4 (Road, Formula, Oval y Dirt).": "Complete archive of all iRacing disciplines in 2026 Season 4 (Road, Formula, Oval & Dirt).",
    "Ver calendario 2026S4": "View 2026S4 schedule",
    "JSON estático ↗": "Static JSON ↗",
    "Resistencia · Especiales": "Endurance · Specials",
    "Calendario histórico de eventos especiales de resistencia y citas clave de la temporada 2026.": "Historical calendar of endurance special events and key dates from the 2026 season.",
    "Abrir Special Events 2026 →": "Open Special Events 2026 →",
    "Consenso comunidad": "Community consensus",
    "Referencia BoP y Setups Archivados": "BoP Reference & Archived Setups",
    "Consulta el snapshot estático de consenso BoP y los setups .sto de temporadas anteriores en el catálogo.": "Browse the static BoP consensus snapshot and archived .sto setups from previous seasons in the catalog.",
    "Catálogo de Setups →": "Setup Catalog →",
    "Archivo →": "Archive →",
    "Únete · Muntrume Motorsport": "Join · Muntrume Motorsport",
    "Calendario iRacing 2027 Season 1 · Muntrume Motorsport": "iRacing 2027 Season 1 Schedule · Muntrume Motorsport",
    "Copiar enlace directo": "Copy direct link",
    "Enlace copiado": "Link copied",
    "Ver JSON API": "View JSON API",
    "Abrir en Skins Studio": "Open in Skins Studio",
    "Descargar wallpaper": "Download wallpaper",
    "Inicio": "Home",
    "Todas": "All",
    "Ordenar": "Sort",
    "Popularidad": "Popularity",
    "Licencia (R → A)": "License (R → A)",
    "Licencia (A → R)": "License (A → R)",
    "Nombre (A–Z)": "Name (A–Z)",
    "Vaciar": "Clear",
    "Mostrar más series": "Show more series",
    "Mostrar todas": "Show all",
    "Guardar en favoritas": "Save to favorites",
    "★ Favoritas": "★ Favorites",
    "🛒 Planificador & Compras": "🛒 Planner & Store",
    "↺ Reset": "↺ Reset",
    "Ir al Garage →": "Go to Garage →",
    "Buscar serie, coche o circuito…": "Search series, car or track…",
    "Ninguna serie coincide con los filtros actuales.": "No series match the current filters.",
    "Iniciar sesión": "Sign in",
    "Cerrar sesión": "Sign out",
    "Política de Privacidad (RGPD)": "Privacy Policy (GDPR)",
    "Diagnóstico HUD:": "HUD Diagnostics:",
    "0 lecturas D1 · 60 Hz local": "0 D1 reads · 60 Hz local",
    "Iniciar sesión · Muntrume Motorsport": "Sign in · Muntrume Motorsport",
    "ZERO-TRUST · SESIÓN HASTA 30 DÍAS": "ZERO-TRUST · UP TO 30-DAY SESSION",
    "Un solo acceso para todo el equipo": "One sign-in for the entire team",
    "Passkeys FIDO2 y Authenticator sin contraseña": "Passwordless FIDO2 Passkeys & Authenticator",
    "MFA 100 % Open Source y verificación Step-Up": "100% Open Source MFA & Step-Up Verification",
    "Sesión persistente de 30 días": "30-day persistent session",
    "Documentación": "Documentation",
    "Centro de Soporte": "Support Center",
    "Sesión activa": "Active session",
    "Continuar →": "Continue →",
    "Usar otra cuenta": "Use another account",
    "Elige acceso instantáneo sin contraseña o tus credenciales de equipo.": "Choose instant passwordless access or your team credentials.",
    "Entrar con Passkey": "Sign in with Passkey",
    "1 toque": "1 tap",
    "o selecciona otro método": "or choose another method",
    "App Móvil": "Mobile App",
    "Contraseña": "Password",
    "Recordar cuenta (90 días)": "Remember account (90 days)",
    "Sin marcar, la sesión se cierra al cerrar el navegador (máx. 12 h).": "When unchecked, the session ends when you close the browser (max 12h).",
    "Correo de equipo": "Team email",
    "Código de 6 dígitos (o recuperación XXXX-XXXX)": "6-digit code (or recovery XXXX-XXXX)",
    "Entrar con Authenticator": "Sign in with Authenticator",
    "Acción": "Action",
    "Iniciar sesión desde la App Móvil (1 toque)": "Sign in from Mobile App (1 tap)",
    "Recuperar cuenta y crear nueva contraseña": "Recover account and create a new password",
    "Número de confirmación": "Confirmation number",
    "Enviar solicitud a mi App Móvil": "Send request to my Mobile App",
    "Código recibido en tu correo": "Code received by email",
    "Enviar código al correo": "Send email code",
    "Verificar código y entrar": "Verify code and sign in",
    "Canal Open Source configurado": "Configured Open Source channel",
    "Código OTP de 6 dígitos": "6-digit OTP code",
    "Enviar OTP al canal": "Send OTP to channel",
    "Validar OTP y entrar": "Verify OTP and sign in",
    "¿Primer acceso u olvidaste tu clave?": "First login or forgot password?",
    "Mostrar u ocultar contraseña": "Show or hide password",
    "Ver": "Show",
    "Ocultar": "Hide",
    "Restablecer o crear contraseña": "Reset or create password",
    "Cerrar": "Close",
    "Enviar": "Send",
    "Configuración de cuenta": "Account settings",
    "¿Necesitas ayuda? Soporte": "Need help? Support",
    "Solicitar acceso →": "Request access →",
    "Continuar en modo local (sin D1) →": "Continue in local mode (no D1) →",
    "Continuar en modo local (sin D1)": "Continue in local mode (no D1)",
    "Modo local activado (0 lecturas D1). Redirigiendo…": "Local mode enabled (0 D1 reads). Redirecting…",
    "El servidor remoto de cuentas está temporalmente saturado. Puedes seguir usando las herramientas locales y estáticas sin consumir D1.": "Remote account server is temporarily busy. You can continue using local & static tools without D1.",
    "El servicio remoto de cuentas está temporalmente limitado. Usa el acceso en modo local (sin D1) para entrar al instante.": "Remote account service is temporarily limited. Use local mode (no D1) to enter immediately.",
    "Servicio de autenticación remoto no disponible. Puedes continuar en modo local sin D1.": "Remote authentication service unavailable. You can continue in local mode without D1.",
    "Introduce tu correo y el código de 6 dígitos.": "Enter your email and 6-digit code.",
    "Verificando código Authenticator…": "Verifying Authenticator code…"
  };

  function translatePhraseEn(str) {
    if (!str) return null;
    var trimmed = String(str).trim();
    if (!trimmed) return null;
    if (Object.prototype.hasOwnProperty.call(EN_PHRASES, trimmed)) return EN_PHRASES[trimmed];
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
  window.muntruI18n = {
    get lang() { return lang; },
    langs: { es: "Español", en: "English", ca: "Català", fr: "Français" },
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
