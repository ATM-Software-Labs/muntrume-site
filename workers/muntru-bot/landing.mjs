/**
 * Self-contained minimalist landing & SVG favicon for https://bot.muntru.me (0 D1 reads, 0 external assets).
 * Prevents broken relative CSS/JS/favicon requests when served directly from the bot.muntru.me Worker.
 */

export const BOT_FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#07090b"/><rect x="3" y="3" width="58" height="58" rx="11" fill="none" stroke="#00e5a0" stroke-opacity=".35" stroke-width="2"/><path d="M16 44V20h6l10 14 10-14h6v24h-6V30l-10 13-10-13v14z" fill="#00e5a0"/></svg>`;

export function renderBotLandingHtml({
  appId = "1581452035994292278",
  origin = "https://muntru.me",
  botUrl = "https://bot.muntru.me",
  inviteUrl = "https://discord.com/oauth2/authorize?client_id=1581452035994292278&permissions=274878286912&scope=bot%20applications.commands",
} = {}) {
  const site = String(origin || "https://muntru.me").replace(/\/+$/, "");
  const bot = String(botUrl || "https://bot.muntru.me").replace(/\/+$/, "");
  const faviconDataUri = "data:image/svg+xml," + encodeURIComponent(BOT_FAVICON_SVG);

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Muntru Bot · Asistente de Discord para Simracing | Muntrume Motorsport</title>
  <meta name="description" content="Añade Muntru Bot (App ${appId}) a tu servidor de Discord: setups de la semana, radios reales, consultas en lenguaje natural, mensajes sin previews gigantes y 0 lecturas a D1." />
  <meta name="theme-color" content="#07090b" />
  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
  <link rel="alternate icon" type="image/svg+xml" href="${faviconDataUri}" />
  <link rel="canonical" href="${bot}/" />
  <style>
    :root {
      --bg: #07090b;
      --bg-2: #0d1216;
      --surface: #11181e;
      --line: rgba(255,255,255,.09);
      --ink: #f4f7f6;
      --muted: #9eb0aa;
      --accent: #00e5a0;
      --accent-ink: #04130d;
    }
    *, *::before, *::after { box-sizing: border-box; }
    html { scroll-behavior: smooth; }
    body {
      margin: 0;
      min-height: 100vh;
      background: var(--bg);
      color: var(--ink);
      font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      line-height: 1.55;
      overflow-x: hidden;
      -webkit-font-smoothing: antialiased;
    }
    a { color: inherit; }

    /* Subtle animated background objects (strictly behind content, never blocking clicks) */
    .bg-stage {
      position: fixed;
      inset: 0;
      pointer-events: none;
      z-index: 0;
      overflow: hidden;
    }
    .bg-grid {
      position: absolute;
      inset: 0;
      background-image:
        linear-gradient(to right, rgba(255,255,255,.03) 1px, transparent 1px),
        linear-gradient(to bottom, rgba(255,255,255,.03) 1px, transparent 1px);
      background-size: 56px 56px;
      mask-image: radial-gradient(ellipse 75% 55% at 50% 10%, #000 15%, transparent 80%);
    }
    .orb {
      position: absolute;
      border-radius: 999px;
      filter: blur(64px);
      opacity: .22;
      will-change: transform, opacity;
    }
    .orb-1 {
      width: 420px; height: 420px;
      top: -120px; left: -90px;
      background: radial-gradient(circle, #00e5a0 0%, transparent 70%);
      animation: floatA 16s ease-in-out infinite;
    }
    .orb-2 {
      width: 360px; height: 360px;
      top: 120px; right: -110px;
      background: radial-gradient(circle, #38bdf8 0%, transparent 70%);
      opacity: .14;
      animation: floatB 20s ease-in-out infinite;
    }
    .geo-ring {
      position: absolute;
      width: 260px; height: 260px;
      top: 72px; right: 10%;
      border-radius: 50%;
      border: 1px solid rgba(0,229,160,.14);
      animation: spinSlow 38s linear infinite;
    }
    .geo-ring::after {
      content: "";
      position: absolute;
      width: 8px; height: 8px;
      border-radius: 50%;
      background: #00e5a0;
      top: -4px; left: 50%;
      margin-left: -4px;
      box-shadow: 0 0 14px #00e5a0;
    }
    @keyframes floatA {
      0%, 100% { transform: translate3d(0,0,0) scale(1); }
      50% { transform: translate3d(34px,26px,0) scale(1.06); }
    }
    @keyframes floatB {
      0%, 100% { transform: translate3d(0,0,0) scale(1); }
      50% { transform: translate3d(-28px,32px,0) scale(1.05); }
    }
    @keyframes spinSlow {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }
    @keyframes rise {
      from { opacity: 0; transform: translateY(12px); }
      to { opacity: 1; transform: translateY(0); }
    }
    @keyframes pulseDot {
      0%, 100% { opacity: 1; transform: scale(1); }
      50% { opacity: .45; transform: scale(.85); }
    }

    .shell { position: relative; z-index: 1; }
    .wrap { max-width: 1120px; margin: 0 auto; padding: 0 22px; }

    /* Top bar */
    .topbar {
      border-bottom: 1px solid var(--line);
      background: rgba(7,9,11,.78);
      backdrop-filter: blur(10px);
      position: sticky;
      top: 0;
      z-index: 10;
    }
    .topbar-in {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      height: 62px;
    }
    .brand {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      font-weight: 800;
      letter-spacing: -.02em;
      text-decoration: none;
      font-size: .98rem;
    }
    .brand-mark {
      width: 28px; height: 28px;
      border-radius: 8px;
      background: rgba(0,229,160,.12);
      border: 1px solid rgba(0,229,160,.32);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: var(--accent);
    }
    .nav-links { display: flex; align-items: center; gap: 16px; font-size: .86rem; color: var(--muted); }
    .nav-links a { text-decoration: none; transition: color .15s ease; }
    .nav-links a:hover { color: var(--ink); }
    .nav-cta {
      padding: 7px 13px;
      border-radius: 8px;
      background: var(--accent);
      color: var(--accent-ink) !important;
      font-weight: 700;
    }

    /* Hero */
    .hero { padding: 68px 0 54px; border-bottom: 1px solid var(--line); }
    .hero-grid { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, .9fr); gap: 36px; align-items: center; }
    .rise { opacity: 0; animation: rise .5s cubic-bezier(.22,1,.36,1) forwards; animation-delay: var(--d, 0ms); }
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 6px 12px;
      border-radius: 999px;
      border: 1px solid rgba(0,229,160,.3);
      background: rgba(0,229,160,.08);
      color: #6ee7b7;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: .08em;
      text-transform: uppercase;
      margin-bottom: 18px;
    }
    .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--accent); animation: pulseDot 2.2s ease-in-out infinite; }
    h1 { font-size: clamp(2rem, 4.2vw, 3.2rem); line-height: 1.07; letter-spacing: -.03em; margin: 0 0 16px; }
    .lead { color: var(--muted); font-size: 1.02rem; margin: 0 0 26px; max-width: 56ch; }
    .actions { display: flex; flex-wrap: wrap; gap: 12px; margin-bottom: 16px; }
    .btn {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 12px 20px;
      border-radius: 10px;
      font-weight: 700;
      font-size: .94rem;
      text-decoration: none;
      transition: transform .16s ease, opacity .16s ease;
    }
    .btn:hover { transform: translateY(-2px); }
    .btn-primary { background: var(--accent); color: var(--accent-ink); }
    .btn-ghost { border: 1px solid rgba(255,255,255,.16); background: rgba(255,255,255,.03); color: var(--ink); }
    .meta { font-size: .82rem; color: var(--muted); margin: 0 0 14px; }
    .eco { display: flex; flex-wrap: wrap; gap: 10px 14px; font-size: .82rem; }
    .eco a { color: #a7f3d0; text-decoration: none; }
    .eco a:hover { text-decoration: underline; }

    /* Interactive preview card */
    .demo {
      border-radius: 16px;
      border: 1px solid var(--line);
      background: var(--bg-2);
      padding: 18px;
    }
    .demo-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 12px; }
    .demo-kicker { font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); font-weight: 700; }
    .vis-btn {
      border: 1px solid rgba(0,229,160,.32);
      background: rgba(0,229,160,.08);
      color: #6ee7b7;
      border-radius: 999px;
      padding: 4px 10px;
      font-size: 11px;
      font-weight: 700;
      cursor: pointer;
    }
    .msg { border-radius: 12px; background: var(--surface); border: 1px solid rgba(255,255,255,.07); padding: 15px; }
    .msg-top { display: flex; align-items: center; gap: 8px; margin-bottom: 9px; font-size: .84rem; }
    .bot-tag { font-size: 10px; font-weight: 800; padding: 2px 6px; border-radius: 4px; background: #5865f2; color: #fff; }
    .msg-meta { margin-left: auto; font-size: 11px; color: var(--muted); }
    .msg-cat { margin: 0 0 8px; font-size: .86rem; color: #dbe6e2; }
    .msg-quote {
      margin: 0 0 10px;
      padding: 8px 12px;
      border-left: 3px solid var(--accent);
      background: rgba(0,229,160,.06);
      border-radius: 0 8px 8px 0;
      font-size: .9rem;
    }
    .msg-btns { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
    .dc-btn {
      border: 0; border-radius: 6px; padding: 7px 12px;
      font-size: .79rem; font-weight: 700; cursor: pointer;
      transition: transform .15s ease, opacity .15s ease;
    }
    .dc-btn:hover { transform: translateY(-1px); opacity: .94; }
    .dc-p { background: #5865f2; color: #fff; }
    .dc-s { background: #2b323b; color: #eaf1ef; }

    /* Commands & features */
    .section { padding: 52px 0; border-bottom: 1px solid var(--line); }
    .sec-kicker { font-size: 11px; letter-spacing: .1em; text-transform: uppercase; color: var(--accent); font-weight: 700; margin: 0 0 8px; }
    .sec-h2 { font-size: clamp(1.35rem, 2.5vw, 1.9rem); letter-spacing: -.02em; margin: 0 0 22px; }
    .grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
    .card {
      border-radius: 14px;
      border: 1px solid var(--line);
      background: var(--bg-2);
      padding: 20px;
      transition: transform .18s ease, border-color .18s ease;
    }
    .card:hover { transform: translateY(-3px); border-color: rgba(0,229,160,.35); }
    .card-ico {
      width: 34px; height: 34px;
      border-radius: 9px;
      background: rgba(0,229,160,.1);
      border: 1px solid rgba(0,229,160,.25);
      color: var(--accent);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 12px;
    }
    .card h3 { margin: 0 0 6px; font-size: 1rem; font-weight: 700; }
    .card p { margin: 0; font-size: .87rem; color: var(--muted); }
    .card code {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: .84rem;
      color: #6ee7b7;
      background: rgba(0,229,160,.08);
      padding: 2px 6px;
      border-radius: 5px;
    }

    footer { padding: 34px 0 46px; font-size: .84rem; color: var(--muted); }
    .foot-in { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 14px; }
    .foot-links { display: flex; flex-wrap: wrap; gap: 14px; }
    .foot-links a { color: var(--muted); text-decoration: none; }
    .foot-links a:hover { color: var(--accent); }

    @media (max-width: 900px) {
      .hero-grid { grid-template-columns: 1fr; }
      .grid-3 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .nav-links .hide-sm { display: none; }
    }
    @media (max-width: 600px) {
      .grid-3 { grid-template-columns: 1fr; }
      .hero { padding: 46px 0 38px; }
    }
    @media (prefers-reduced-motion: reduce) {
      .orb, .geo-ring, .rise, .dot { animation: none !important; opacity: 1 !important; transform: none !important; }
      .btn, .card, .dc-btn { transition: none !important; }
      .btn:hover, .card:hover, .dc-btn:hover { transform: none !important; }
    }
  </style>
</head>
<body>
  <div class="bg-stage" aria-hidden="true">
    <div class="bg-grid"></div>
    <div class="orb orb-1"></div>
    <div class="orb orb-2"></div>
    <div class="geo-ring"></div>
  </div>

  <div class="shell">
    <header class="topbar">
      <div class="wrap topbar-in">
        <a class="brand" href="/">
          <span class="brand-mark" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V4l8 10 8-10v16"/></svg>
          </span>
          <span>Muntru Bot</span>
        </a>
        <nav class="nav-links" aria-label="Navegación">
          <a class="hide-sm" href="#comandos">Comandos</a>
          <a class="hide-sm" href="${site}/setups/">Setups</a>
          <a class="hide-sm" href="${site}/calendar/">Calendario</a>
          <a class="hide-sm" href="https://skins.muntru.me">Skins</a>
          <a class="nav-cta" href="${inviteUrl}" target="_blank" rel="noopener noreferrer">Invitar bot</a>
        </nav>
      </div>
    </header>

    <main>
      <section class="hero">
        <div class="wrap hero-grid">
          <div class="rise" style="--d:0ms">
            <div class="pill"><span class="dot" aria-hidden="true"></span><span>En línea · DM + Servidor · 0 lecturas D1</span></div>
            <h1>El ingeniero de pista en tu servidor de Discord.</h1>
            <p class="lead">
              Muntru Bot (App ${appId}) responde en español e inglés, entiende lenguaje natural sin exigir comandos, filtra tus setups de la semana y mantiene los canales limpios sin vistas previas gigantes.
            </p>
            <div class="actions">
              <a class="btn btn-primary" href="${inviteUrl}" target="_blank" rel="noopener noreferrer">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14"/><path d="M5 12h14"/></svg>
                <span>Añadir al servidor</span>
              </a>
              <a class="btn btn-ghost" href="#comandos">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>
                <span>Ver comandos</span>
              </a>
            </div>
            <p class="meta">Permisos mínimos · 100 % no destructivo · Nunca borra ni edita mensajes originales</p>
            <div class="eco">
              <a href="${site}">muntru.me</a>
              <a href="${site}/calendar/">/calendar</a>
              <a href="${site}/setups/">/setups</a>
              <a href="https://skins.muntru.me">skins.muntru.me</a>
              <a href="/health">/health</a>
            </div>
          </div>

          <aside class="demo rise" style="--d:90ms" aria-label="Vista previa interactiva de Muntru Bot">
            <div class="demo-head">
              <span class="demo-kicker">Vista previa · /consejo</span>
              <button type="button" class="vis-btn" id="visBtn">Solo para mí</button>
            </div>
            <div class="msg">
              <div class="msg-top">
                <strong>Muntru Bot</strong>
                <span class="bot-tag">APP</span>
                <span class="msg-meta" id="visMeta">Solo visible para ti</span>
              </div>
              <p class="msg-cat" id="clipCat"><strong>Alonso &amp; Estrategia</strong> · Fernando Alonso (24h Le Mans 2018)</p>
              <blockquote class="msg-quote" id="clipQuote">
                «En la noche no ganas por una vuelta heroica: ganas encadenando treinta vueltas limpias sin perder ritmo en tráfico.»
              </blockquote>
              <div class="msg-btns">
                <button type="button" class="dc-btn dc-p" id="nextBtn">Siguiente corte</button>
                <button type="button" class="dc-btn dc-s" id="ctxBtn">Contexto real</button>
              </div>
              <p id="clipCtx" hidden style="margin:10px 0 0;font-size:.82rem;color:#9eb0aa;"></p>
            </div>
          </aside>
        </div>
      </section>

      <section class="section" id="comandos">
        <div class="wrap">
          <p class="sec-kicker">Funciones y comandos</p>
          <h2 class="sec-h2">Todo el paddock desde un comando o un mensaje natural</h2>
          <div class="grid-3">
            <article class="card">
              <span class="card-ico" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg></span>
              <h3><code>/estado</code> · <code>/salud</code></h3>
              <p>Comprueba al instante la salud del bot, latencia del Gateway y estado de <code>bot.muntru.me</code> sin gastar cuota de D1.</p>
            </article>
            <article class="card">
              <span class="card-ico" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 3 14h9l-1 8 10-12h-9z"/></svg></span>
              <h3><code>/rapido</code> · <code>/ayuda</code></h3>
              <p>Accesos limpios entre <code>&lt;...&gt;</code> a setups, calendario, endurance, skins y guías del equipo sin tarjetas gigantes.</p>
            </article>
            <article class="card">
              <span class="card-ico" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg></span>
              <h3><code>/setups-semana</code></h3>
              <p>Detecta Semana 13 (Fixed) y filtra en 2027 S1 solo los circuitos road de las series activas de tu coche.</p>
            </article>
            <article class="card">
              <span class="card-ico" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9"/><circle cx="12" cy="12" r="2"/><path d="M19.1 4.9C23 8.8 23 15.1 19.1 19"/></svg></span>
              <h3><code>/consejo</code> · <code>/iracing</code></h3>
              <p>Radios reales de boxes (privado o en canal) y estado en vivo de servidores y novedades de iRacing.</p>
            </article>
            <article class="card">
              <span class="card-ico" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg></span>
              <h3>Lenguaje natural + IA</h3>
              <p>Escribe «háblame en inglés», «qué toca esta semana» o cualquier duda técnica conectada con Muntrume AI.</p>
            </article>
            <article class="card">
              <span class="card-ico" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg></span>
              <h3>AutoSort y archivo seguro</h3>
              <p>Clasifica mensajes fuera de canal reenviando una copia limpia al canal correcto sin borrar ni editar nunca el original.</p>
            </article>
          </div>
        </div>
      </section>
    </main>

    <footer>
      <div class="wrap foot-in">
        <span>Muntrume Motorsport · Muntru Bot (App ${appId})</span>
        <div class="foot-links">
          <a href="${site}">muntru.me</a>
          <a href="${site}/bot/terms/">Condiciones</a>
          <a href="${site}/bot/privacy/">Privacidad</a>
          <a href="/health">Estado JSON</a>
          <a href="${inviteUrl}" target="_blank" rel="noopener noreferrer">Invitar a Discord</a>
        </div>
      </div>
    </footer>
  </div>

  <script>
    (function () {
      var clips = [
        { cat: "Alonso & Estrategia · Fernando Alonso (24h Le Mans 2018)", q: "«En la noche no ganas por una vuelta heroica: ganas encadenando treinta vueltas limpias sin perder ritmo en tráfico.»", ctx: "En su cuádruple relevo nocturno de Le Mans 2018 recortó más de dos minutos gestionando tráfico GT sin arriesgar un toque." },
        { cat: "Resistencia & GT · Muro de Resistencia (24h Spa)", q: "«No se ganan 24 horas en la primera hora, pero se pierden en la primera curva. Lleva el coche entero al relevo nocturno.»", ctx: "Una reparación de 3 minutos en boxes borra más de 100 vueltas rodando 0,3 s más rápido." },
        { cat: "Simracing · Ritmo vs. Hotlap", q: "«Veinte vueltas en una ventana de 0,2 s ganan más carreras que una vuelta récord seguida de un off-track.»", ctx: "Rodar al 98 % con trazadas repetibles protege presiones, SR e iRating." }
      ];
      var i = 0, priv = true, show = false;
      var elCat = document.getElementById("clipCat"), elQ = document.getElementById("clipQuote"), elCtx = document.getElementById("clipCtx");
      var visBtn = document.getElementById("visBtn"), visMeta = document.getElementById("visMeta");
      function draw() {
        var c = clips[i];
        if (elCat) elCat.textContent = c.cat;
        if (elQ) elQ.textContent = c.q;
        if (elCtx) { elCtx.textContent = c.ctx; elCtx.hidden = !show; }
        if (visBtn) visBtn.textContent = priv ? "Solo para mí" : "Para todos";
        if (visMeta) visMeta.textContent = priv ? "Solo visible para ti" : "Visible en el canal";
      }
      document.getElementById("nextBtn").addEventListener("click", function () { i = (i + 1) % clips.length; show = false; draw(); });
      document.getElementById("ctxBtn").addEventListener("click", function () { show = !show; draw(); });
      visBtn.addEventListener("click", function () { priv = !priv; draw(); });
    })();
  </script>
</body>
</html>`;
}
