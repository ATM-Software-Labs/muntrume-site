(function () {
  var API = "https://api.muntru.me";
  var params = new URLSearchParams(location.search);
  var code = params.get("code") || "";
  var codeEl = document.getElementById("vincularCode");
  var lead = document.getElementById("vincularLead");
  var status = document.getElementById("vincularStatus");
  var login = document.getElementById("vincularLogin");
  var approve = document.getElementById("vincularApprove");
  var generateBtn = document.getElementById("vincularGenerate");
  var manualBox = document.getElementById("vincularManualBox");
  var manualInput = document.getElementById("vincularManualInput");
  var manualApply = document.getElementById("vincularManualApply");
  var who = document.getElementById("vincularWho");
  var isLogged = false;

  function updateLoginLink() {
    if (!login) return;
    var next = location.pathname + (code ? "?code=" + encodeURIComponent(code) : "");
    login.href = "/login/?next=" + encodeURIComponent(next);
  }

  function ssoCookie() {
    try {
      var m = document.cookie.match(/(?:^|;\s*)mm_sso_tk=([^;]*)/);
      return m ? decodeURIComponent(m[1]) : "";
    } catch (e) { return ""; }
  }

  function token() {
    try {
      var value = localStorage.getItem("mrt_vault_token") || sessionStorage.getItem("mrt_vault_token") || ssoCookie() || "";
      if (!value || value === "guest_token" || value === "local_session") return "";
      return value;
    } catch (e) { return ""; }
  }

  function userName() {
    try {
      var raw = localStorage.getItem("mrt_vault_user") || sessionStorage.getItem("mrt_vault_user") || "";
      if (!raw) return "";
      var user = JSON.parse(raw);
      return user.name || user.email || "";
    } catch (e) { return ""; }
  }

  function showLogged(name) {
    isLogged = true;
    if (login) login.hidden = true;
    if (approve) approve.hidden = !/^[A-Za-z0-9-]{4,64}$/.test(code);
    if (who) {
      who.hidden = false;
      who.textContent = name ? "Sesión: " + name : "Sesión de piloto activa";
    }
  }

  function setCode(nextCode) {
    code = (nextCode || "").trim();
    if (codeEl) codeEl.textContent = code || "—";
    if (approve) approve.hidden = !(isLogged && /^[A-Za-z0-9-]{4,64}$/.test(code));
    updateLoginLink();
  }

  function generateCode() {
    if (generateBtn) generateBtn.disabled = true;
    if (status) status.textContent = "Generando código de vinculación…";
    fetch(API + "/api/desktop/auth/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}"
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) throw new Error((data && data.error) || "No se pudo generar el código.");
        return data;
      });
    }).then(function (data) {
      var userCode = (data && data.user_code) ? String(data.user_code) : "";
      if (!userCode) throw new Error("Respuesta sin código.");
      setCode(userCode);
      if (lead) lead.textContent = "Código generado. Autorízalo con tu sesión o introdúcelo en MMT Sync.";
      if (status) status.textContent = "Código listo.";
    }).catch(function (err) {
      if (status) status.textContent = (err && err.message ? err.message + " " : "") + "Abre MMT Sync en tu PC e introduce aquí el código que aparece en la app.";
    }).finally(function () {
      if (generateBtn) generateBtn.disabled = false;
    });
  }

  if (/^[A-Za-z0-9-]{4,64}$/.test(code)) {
    setCode(code);
  } else {
    setCode("");
    if (generateBtn) generateBtn.hidden = false;
    if (manualBox) manualBox.hidden = false;
    if (lead) lead.textContent = "Abre MMT Sync en tu PC, copia el código de vinculación y pégalo aquí abajo para autorizar este dispositivo.";
    if (status) status.textContent = "Esperando código de MMT Sync PC.";
  }

  var stored = token();
  if (stored) {
    showLogged(userName());
  }

  if (generateBtn) generateBtn.addEventListener("click", generateCode);

  if (manualApply && manualInput) {
    manualApply.addEventListener("click", function () {
      var val = manualInput.value.trim();
      if (!/^[A-Za-z0-9-]{4,64}$/.test(val)) {
        if (status) status.textContent = "Introduce un código válido (4-64 caracteres).";
        return;
      }
      setCode(val);
      if (status) status.textContent = isLogged ? "Código aplicado: " + val + ". Pulsa «Autorizar este dispositivo»." : "Código aplicado: " + val + ". Inicia sesión para autorizarlo.";
    });
  }

  if (approve) approve.addEventListener("click", function () {
    approve.disabled = true;
    var headers = { "Content-Type": "application/json" };
    var bearer = token();
    if (bearer) headers.Authorization = "Bearer " + bearer;
    var payload = JSON.stringify(bearer ? { user_code: code, token: bearer } : { user_code: code });
    fetch(API + "/api/desktop/auth/approve", {
      method: "POST",
      credentials: bearer ? "omit" : "include",
      headers: headers,
      body: payload
    }).then(function (res) {
      if (res.status === 401 || res.status === 403) {
        if (status) status.textContent = "La sesión no vale. Entra otra vez.";
        if (login) login.hidden = false;
        return;
      }
      if (!res.ok) {
        return res.json().catch(function () { return {}; }).then(function (err) {
          if (status) status.textContent = (err && err.error) || "No se pudo autorizar el dispositivo (código caducado o inválido).";
        });
      }
      if (lead) lead.textContent = "Dispositivo autorizado. Ya puedes volver a MMT Sync.";
      if (status) status.textContent = "✓ Vinculado correctamente.";
      approve.hidden = true;
    }).catch(function () {
      if (status) status.textContent = "Sin conexión con el API.";
    }).finally(function () { approve.disabled = false; });
  });
})();
