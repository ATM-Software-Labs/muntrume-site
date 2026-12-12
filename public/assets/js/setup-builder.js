/* Montador de setups. POST JSON con el mismo Bearer que el vault.
   El Worker (api.muntru.me) ya no responde «Ruta no encontrada»:
   sin sesión devuelve 401 {success:false, error}. 400, 429 y 5xx se muestran
   con el texto del servidor si viene en error/message. El cuerpo sigue
   mode, car, track, sessions y también circuit / setup_types. */
(function () {
  "use strict";
  var API = "https://api.muntru.me";
  var SESSIONS = [
    { id: "qualy", type: "Qualy" },
    { id: "race", type: "Race" },
    { id: "wet", type: "Wet" },
    { id: "endurance", type: "Endurance" }
  ];
  var last = null;
  var policy = null;
  var catalogCars = [];
  var catalogCircuits = [];

  var MESSAGES = {
    es: {
      blockedTitle: "Generación bloqueada: serie no Fixed",
      blockedOpen: "Esta serie es Open o no está marcada como Fixed. El generador de setups solo está habilitado para series Fixed confirmadas.",
      blockedRegional: "Esta serie regional no está marcada como Fixed en el calendario 2027 S1 (pendiente de revisión). La generación queda bloqueada hasta confirmarse como Fixed.",
      blockedRequired: "Selecciona una serie Fixed confirmada antes de generar un setup.",
      blockedCarMismatch: "El coche indicado no pertenece a la serie Fixed seleccionada.",
    },
    en: {
      blockedTitle: "Generation blocked: non-Fixed series",
      blockedOpen: "This series is Open or not marked as Fixed. Setup generation is only enabled for confirmed Fixed series.",
      blockedRegional: "This regional series is not marked as Fixed in the 2027 S1 schedule data (pending review). Generation is blocked until it is confirmed as Fixed.",
      blockedRequired: "Select a confirmed Fixed series before generating a setup.",
      blockedCarMismatch: "The selected car does not belong to the chosen confirmed Fixed series.",
    },
  };

  function $(id) { return document.getElementById(id); }
  function lang() {
    var l = (window.muntruI18n && window.muntruI18n.lang) || document.documentElement.lang || "es";
    return String(l).toLowerCase().indexOf("en") === 0 ? "en" : "es";
  }
  function tr(key) {
    var l = lang();
    if (window.muntruI18n && typeof window.muntruI18n.t === "function") {
      var val = window.muntruI18n.t("builder." + key);
      if (val && val !== "builder." + key) return val;
    }
    return (MESSAGES[l] && MESSAGES[l][key]) || MESSAGES.es[key] || "";
  }
  function normToken(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  }
  function loadPolicy() {
    if (policy) return policy;
    var el = $("fixedSeriesPolicy");
    if (!el) return null;
    try { policy = JSON.parse(el.textContent || "{}"); } catch (e) { policy = null; }
    return policy;
  }
  function findSeriesById(id) {
    var p = loadPolicy();
    if (!p || !id) return null;
    var all = [].concat(p.confirmedFixed || [], p.regionalNeedsReview || [], p.nonFixed || []);
    for (var i = 0; i < all.length; i++) {
      if (all[i].id === id) return all[i];
    }
    return null;
  }
  function carMatchesSeries(series, carSlug, carText) {
    if (!series) return false;
    var slugs = (series.carSlugs || []).map(function (c) { return String(c).toLowerCase(); });
    var names = (series.cars || []).map(normToken);
    if (carSlug) {
      var slugLow = String(carSlug).toLowerCase();
      if (slugs.indexOf(slugLow) >= 0) return true;
      var slugNorm = normToken(carSlug);
      if (names.some(function (n) { return n === slugNorm || n.indexOf(slugNorm) >= 0 || slugNorm.indexOf(n) >= 0; })) return true;
    }
    if (carText) {
      var q = normToken(carText);
      if (!q) return false;
      if (names.some(function (n) { return n === q || n.indexOf(q) >= 0 || q.indexOf(n) >= 0; })) return true;
      if (slugs.some(function (s) { var sn = normToken(s); return sn === q || sn.indexOf(q) >= 0 || q.indexOf(sn) >= 0; })) return true;
    }
    return false;
  }
  function setBlockedUI(show, reasonKey) {
    var box = $("builderFixedBlocked");
    var titleEl = $("builderFixedBlockedTitle");
    var msgEl = $("builderFixedBlockedMsg");
    var submitBtn = $("builderSubmit");
    if (titleEl) titleEl.textContent = tr("blockedTitle");
    if (msgEl && reasonKey) msgEl.textContent = tr(reasonKey);
    if (box) box.hidden = !show;
    if (submitBtn) submitBtn.disabled = !!show;
  }
  function repopulateCarsForSeries(series) {
    var sel = $("builderCar");
    if (!sel) return;
    var current = sel.value;
    while (sel.options.length > 1) sel.remove(1);
    var p = loadPolicy();
    var allowedSlugs = (series && series.confirmedFixed)
      ? (series.carSlugs || [])
      : ((p && p.allowedCarSlugs) || []);
    var filtered = catalogCars.filter(function (slug) {
      return !allowedSlugs.length || allowedSlugs.indexOf(slug) >= 0;
    });
    if (series && series.confirmedFixed && !filtered.length && Array.isArray(series.cars)) {
      series.cars.forEach(function (name) {
        var opt = document.createElement("option");
        opt.value = name;
        opt.textContent = name;
        sel.appendChild(opt);
      });
    } else {
      filtered.forEach(function (slug) {
        var opt = document.createElement("option");
        opt.value = slug;
        opt.textContent = slug;
        sel.appendChild(opt);
      });
    }
    if (current && Array.prototype.some.call(sel.options, function (o) { return o.value === current; })) {
      sel.value = current;
    } else {
      sel.value = "";
    }
  }
  function onSeriesChange() {
    var sel = $("builderSeries");
    var id = sel ? sel.value : "";
    var sr = findSeriesById(id);
    if (!sr) {
      setBlockedUI(false);
      repopulateCarsForSeries(null);
      return;
    }
    if (!sr.confirmedFixed) {
      var reasonKey = sr.needsReview ? "blockedRegional" : "blockedOpen";
      setBlockedUI(true, reasonKey);
      notice("warning", tr("blockedTitle"), tr(reasonKey));
      return;
    }
    setBlockedUI(false);
    repopulateCarsForSeries(sr);
  }
  function session() {
    var token = localStorage.getItem("mrt_vault_token") || sessionStorage.getItem("mrt_vault_token");
    var raw = localStorage.getItem("mrt_vault_user") || sessionStorage.getItem("mrt_vault_user");
    if (!token || !raw) return null;
    try {
      var user = JSON.parse(raw);
      if (!user || user.role === "guest") return null;
      return { token: token, user: user };
    } catch (e) { return null; }
  }
  function notice(severity, title, message) {
    if (window.muntruNotice) window.muntruNotice.show({ severity: severity, title: title, message: message || "", source: "builder" });
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function safeUrl(url) {
    var u = String(url || "");
    if (u.charAt(0) === "/" && u.charAt(1) !== "/") return u;
    if (/^https?:\/\//i.test(u)) return u;
    return "";
  }
  function markdown(src) {
    var text = esc(src || "").replace(/\r\n/g, "\n");
    var blocks = text.split(/\n{2,}/);
    return blocks.map(function (block) {
      var lines = block.split("\n");
      if (/^```/.test(lines[0])) {
        var code = lines.slice(1).join("\n").replace(/```$/, "");
        return "<pre><code>" + code + "</code></pre>";
      }
      if (lines.every(function (l) { return /^[-*] /.test(l); })) {
        return "<ul>" + lines.map(function (l) { return "<li>" + inline(l.replace(/^[-*] /, "")) + "</li>"; }).join("") + "</ul>";
      }
      if (/^### /.test(lines[0])) return "<h3>" + inline(lines[0].slice(4)) + "</h3>";
      if (/^## /.test(lines[0])) return "<h2>" + inline(lines[0].slice(3)) + "</h2>";
      return "<p>" + lines.map(inline).join("<br>") + "</p>";
    }).join("");
  }
  function inline(s) {
    return s
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, function (_, label, href) {
        var ok = safeUrl(href);
        return ok ? '<a href="' + esc(ok) + '">' + label + "</a>" : label;
      })
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>");
  }
  function reduced() { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; }
  function selectedSessions() {
    return Array.prototype.map.call(document.querySelectorAll("#builderSessions [aria-pressed='true']"), function (b) {
      return b.getAttribute("data-session");
    }).filter(Boolean);
  }
  function payload() {
    var seriesId = ($("builderSeries") && $("builderSeries").value) || "";
    var sr = findSeriesById(seriesId);
    var car = ($("builderCar") && $("builderCar").value) || "";
    var track = ($("builderTrack") && $("builderTrack").value) || "";
    var carText = ($("builderCarText") && $("builderCarText").value.trim()) || "";
    var trackText = ($("builderTrackText") && $("builderTrackText").value.trim()) || "";
    var sessions = selectedSessions();
    var types = SESSIONS.filter(function (s) { return sessions.indexOf(s.id) >= 0; }).map(function (s) { return s.type; });
    return {
      mode: "setup_builder",
      fixed_only: true,
      series_id: seriesId,
      series_name: sr ? sr.name : "",
      car: car,
      track: track || trackText,
      circuit: track || trackText,
      car_query: carText,
      track_query: trackText,
      sessions: sessions,
      setup_types: types,
      language: lang(),
      stream: true
    };
  }
  function fillSelect(sel, values, labels) {
    if (!sel || sel.options.length > 1) return;
    var current = sel.value;
    values.forEach(function (v) {
      var opt = document.createElement("option");
      opt.value = v;
      opt.textContent = (labels && labels[v]) || v;
      sel.appendChild(opt);
    });
    if (current) sel.value = current;
  }
  function syncGate() {
    var on = !!session();
    var gate = $("builderGate");
    var form = $("builderForm");
    if (gate) gate.hidden = on;
    if (form) form.hidden = false;
  }
  function mmtFilename(car, track, sessOrFile) {
    if (typeof window !== "undefined" && typeof window.formatOfficialMmtFilename === "function") {
      return window.formatOfficialMmtFilename(car, track, sessOrFile, sessOrFile);
    }
    var model = String(car || "MMT").replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 6) || "MMT";
    var circ = String(track || "TRACK").replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 12) || "TRACK";
    var s = String(sessOrFile || "R").toUpperCase();
    var code = s.indexOf("WET") >= 0 ? "W" : s.indexOf("END") >= 0 ? "END" : s.indexOf("QUAL") >= 0 ? "Q" : s.indexOf("SAFE") >= 0 ? "S" : "R";
    return "MMT_" + model + "_" + circ + "_" + code + ".sto";
  }
  function renderSources(sources) {
    var box = $("builderSources");
    if (!box) return;
    box.innerHTML = "";
    (sources || []).forEach(function (s) {
      var a = document.createElement("a");
      a.className = "g-chip";
      a.href = "/garage/#setup-" + encodeURIComponent(s.id == null ? "" : s.id);
      var officialName = mmtFilename(s.car, s.track || s.circuit, s.filename || s.session);
      a.textContent = officialName + " · ✓ PASS TECH";
      a.addEventListener("click", function (ev) {
        ev.preventDefault();
        if (window.switchGarageTab) window.switchGarageTab("setups");
        var search = $("searchInput");
        if (search && (s.track || s.circuit)) {
          search.value = s.track || s.circuit;
          if (window.onSearchInput) window.onSearchInput();
        }
        if (s.id != null && window.openSetupPreviewById) window.openSetupPreviewById(Number(s.id), "");
      });
      box.appendChild(a);
    });
  }
  function showAnswer(text, sources) {
    var out = $("builderAnswer");
    if (!out) return;
    var html = markdown(text);
    var reduce = reduced();
    out.innerHTML = "";
    out.hidden = false;
    if (reduce) { out.innerHTML = html; }
    else {
      var parts = html.split(/(?<=[.!?])\s+/);
      var i = 0;
      (function step() {
        out.innerHTML = parts.slice(0, i + 1).join(" ");
        i += 1;
        if (i < parts.length) setTimeout(step, 280);
      })();
    }
    renderSources(sources);
    var dl = $("builderDownload");
    if (dl) dl.hidden = !(sources && sources.length);
  }
  function plainError(data) {
    var err = data && (data.error || data.message || data.detail);
    if (Array.isArray(err)) {
      err = err.map(function (item) {
        if (typeof item === "string") return item;
        return (item && (item.message || item.msg)) || "";
      }).filter(Boolean).join(" ");
    }
    if (err && typeof err === "object") err = err.message || err.msg || "";
    err = String(err || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    return err.length > 240 ? err.slice(0, 240) : err;
  }
  function fail(status, data, download) {
    var msg = plainError(data);
    if (status === 401) {
      notice("error", "La sesión ha caducado", msg || "Vuelve a entrar.");
      if (window.openAuthModal) window.openAuthModal("login");
      return;
    }
    if (status === 429) {
      notice("warning", "Demasiadas peticiones", msg || "Espera un momento y vuelve a intentarlo.");
      return;
    }
    if (status >= 500) {
      notice("error", "El montador no responde", msg || "Prueba otra vez dentro de un momento.");
      return;
    }
    if (download) {
      notice("error", "No se pudo descargar", msg || "El servidor no adjuntó el archivo.");
      return;
    }
    if (status === 400) {
      notice("warning", "No se pudo montar el setup", msg || "Revisa coche, circuito y sesiones.");
      return;
    }
    notice("error", "No se pudo montar el setup", msg || "El servicio no ha devuelto un setup.");
  }
  function unwrap(data) {
    var extra = data && data.result && typeof data.result === "object" ? data.result : null;
    return extra ? Object.assign({}, data, extra) : (data || {});
  }
  function readAnswer(data) {
    data = unwrap(data);
    var text = data.markdown || data.answer || (typeof data.result === "string" ? data.result : "") || "";
    var sources = Array.isArray(data.sources) ? data.sources : [];
    last = { text: text, sources: sources, body: payload() };
    if (!sources.length) {
      notice("warning", "No hay un setup que coincida", "No se adjunta ningún archivo.");
      var dl = $("builderDownload");
      if (dl) dl.hidden = true;
    }
    showAnswer(String(text), sources);
  }
  async function readStream(res) {
    var reader = res.body.getReader();
    var decoder = new TextDecoder();
    var buf = "";
    var acc = "";
    var sources = [];
    var failed = false;
    var out = $("builderAnswer");
    if (out) { out.hidden = false; out.textContent = ""; }
    while (true) {
      var chunk = await reader.read();
      if (chunk.done) break;
      buf += decoder.decode(chunk.value, { stream: true });
      var lines = buf.split("\n");
      buf = lines.pop();
      lines.forEach(function (line) {
        var t = line.trim();
        if (t.indexOf("data:") !== 0) return;
        var raw = t.slice(5).trim();
        if (!raw || raw === "[DONE]") return;
        try {
          var json = JSON.parse(raw);
          if (json.error && !json.content && !json.markdown) { fail(res.status || 400, json); failed = true; return; }
          if (Array.isArray(json.sources)) sources = json.sources;
          if (typeof json.markdown === "string") acc = json.markdown;
          else if (typeof json.answer === "string" && !json.content) acc = json.answer;
          else acc += json.content || json.delta || "";
        } catch (e) { acc += raw; }
      });
      if (out && !failed) out.innerHTML = markdown(acc);
    }
    if (failed) return;
    last = { text: acc, sources: sources, body: payload() };
    renderSources(sources);
    var dl = $("builderDownload");
    if (dl) dl.hidden = !sources.length;
    if (!sources.length) notice("warning", "No hay un setup que coincida", "No se adjunta ningún archivo.");
  }
  async function build(ev) {
    ev.preventDefault();
    var body = payload();
    var sr = findSeriesById(body.series_id);
    if (!sr) {
      setBlockedUI(true, "blockedRequired");
      notice("warning", tr("blockedTitle"), tr("blockedRequired"));
      return;
    }
    if (!sr.confirmedFixed) {
      var reasonKey = sr.needsReview ? "blockedRegional" : "blockedOpen";
      setBlockedUI(true, reasonKey);
      notice("warning", tr("blockedTitle"), tr(reasonKey));
      return;
    }
    setBlockedUI(false);
    var auth = session();
    if (!auth) { notice("warning", "Hace falta la cuenta de piloto", "Entra para pedir un montaje."); if (window.openAuthModal) window.openAuthModal("login"); return; }
    if (!body.car && !body.car_query) { notice("warning", "Falta el coche", "Elige uno del catálogo o escríbelo."); return; }
    if (!carMatchesSeries(sr, body.car, body.car_query)) {
      setBlockedUI(true, "blockedCarMismatch");
      notice("warning", tr("blockedTitle"), tr("blockedCarMismatch"));
      return;
    }
    if (!body.track && !body.track_query) { notice("warning", "Falta el circuito", "Elige uno del catálogo o escríbelo."); return; }
    if (!body.sessions.length) { notice("warning", "Elige al menos una sesión", "Qualy, carrera, mojado o endurance."); return; }
    var btn = $("builderSubmit");
    if (btn) { btn.disabled = true; btn.setAttribute("aria-busy", "true"); }
    try {
      var res = await fetch(API + "/api/setups/ai/build", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + auth.token, "Accept": "text/event-stream, application/json" },
        body: JSON.stringify(body)
      });
      var type = res.headers.get("content-type") || "";
      if (type.indexOf("text/html") >= 0) { fail(res.status || 502, {}); return; }
      if (type.indexOf("text/event-stream") >= 0 && res.ok && res.body) {
        await readStream(res);
        return;
      }
      var data = {};
      if (type.indexOf("json") >= 0) data = await res.json().catch(function () { return {}; });
      else if (!res.ok) { fail(res.status || 502, {}); return; }
      else data = await res.json().catch(function () { return {}; });
      var bodyText = data.markdown || data.answer || (typeof data.result === "string" ? data.result : "");
      if (!res.ok || (data.success === false && !bodyText)) { fail(res.ok ? 400 : res.status, data); return; }
      readAnswer(data);
    } catch (e) {
      notice("error", "Sin conexión", "No se pudo contactar con el montador.");
    } finally {
      if (btn) { btn.disabled = false; btn.removeAttribute("aria-busy"); }
    }
  }
  function filename(res, sources) {
    var one = sources && sources.length === 1;
    var car = (last && last.body && (last.body.car || last.body.car_query)) || (sources && sources[0] && sources[0].car) || "F296";
    var track = (last && last.body && (last.body.track || last.body.track_query)) || (sources && sources[0] && (sources[0].track || sources[0].circuit)) || "SPA";
    var sess = (sources && sources[0] && (sources[0].filename || sources[0].session)) || (last && last.body && last.body.sessions && last.body.sessions[0]) || "R";
    if (one) return mmtFilename(car, track, sess);
    var baseSto = mmtFilename(car, track, "END").replace(/_[A-Z0-9_]+\.sto$/i, "");
    return baseSto + "_PACK.zip";
  }
  async function download() {
    var auth = session();
    if (!auth || !last || !last.sources || !last.sources.length) return;
    var ids = last.sources.map(function (s) { return s.id; }).filter(function (id) { return id != null; });
    var btn = $("builderDownload");
    if (btn) { btn.disabled = true; btn.setAttribute("aria-busy", "true"); }
    try {
      var res = await fetch(API + "/api/setups/ai/download", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + auth.token },
        body: JSON.stringify({ ids: ids, sources: last.sources, car: last.body.car, track: last.body.track, circuit: last.body.circuit, sessions: last.body.sessions })
      });
      var type = res.headers.get("content-type") || "";
      if (type.indexOf("json") >= 0 || !res.ok) {
        var data = type.indexOf("json") >= 0 ? await res.json().catch(function () { return {}; }) : {};
        fail(res.ok ? 400 : res.status, data, true);
        return;
      }
      var blob = await res.blob();
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = filename(res, last.sources);
      document.body.appendChild(a);
      a.click();
      a.remove();
      notice("success", "Descarga lista", a.download);
    } catch (e) {
      notice("error", "Sin conexión", "No se pudo descargar el archivo.");
    } finally {
      if (btn) { btn.disabled = false; btn.removeAttribute("aria-busy"); }
    }
  }
  function loadLists() {
    fetch("/assets/data/catalog_index.json").then(function (r) { return r.ok ? r.json() : null; }).then(function (idx) {
      if (!idx) return;
      catalogCars = Array.isArray(idx.cars) ? idx.cars : [];
      catalogCircuits = Array.isArray(idx.circuits) ? idx.circuits : [];
      var sr = findSeriesById(($("builderSeries") && $("builderSeries").value) || "");
      repopulateCarsForSeries(sr);
      fillSelect($("builderTrack"), catalogCircuits);
    }).catch(function () {});
  }
  function init() {
    var form = $("builderForm");
    if (!form) return;
    loadPolicy();
    var seriesSel = $("builderSeries");
    if (seriesSel) seriesSel.addEventListener("change", onSeriesChange);
    form.addEventListener("submit", build);
    var dl = $("builderDownload");
    if (dl) dl.addEventListener("click", download);
    document.querySelectorAll("#builderSessions button").forEach(function (b) {
      b.addEventListener("click", function () {
        var on = b.getAttribute("aria-pressed") === "true";
        b.setAttribute("aria-pressed", on ? "false" : "true");
      });
    });
    loadLists();
    syncGate();
    document.addEventListener("muntrume-auth-change", syncGate);
    document.addEventListener("muntrume-lang-change", onSeriesChange);
  }
  window.muntruBuilderSync = syncGate;
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
