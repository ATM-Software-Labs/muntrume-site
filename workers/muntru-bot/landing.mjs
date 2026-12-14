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
          <a class="hide-sm" href="#capacidades">Capacidades</a>
          <a class="hide-sm" href="#comandos">Comandos</a>
          <a class="hide-sm" href="${site}/setups/">Setups</a>
          <a class="hide-sm" href="/panel">Panel</a>
          <a class="nav-cta" href="/panel">Comenzar</a>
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
              <a class="btn btn-primary" href="/panel" id="btnComenzar">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="5 3 19 12 5 21 5 3"/></svg>
                <span>Comenzar</span>
              </a>
              <a class="btn btn-ghost" href="${inviteUrl}" target="_blank" rel="noopener noreferrer">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14"/><path d="M5 12h14"/></svg>
                <span>Añadir al servidor</span>
              </a>
              <a class="btn btn-ghost" href="#capacidades">
                <span>Capacidades</span>
              </a>
            </div>
            <p class="meta">Permisos mínimos · 100 % no destructivo · 0 lecturas nuevas a Cloudflare D1</p>
            <div class="eco">
              <a href="/panel">Panel de gestión</a>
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

      <section class="section" id="capacidades">
        <div class="wrap">
          <p class="sec-kicker">Arquitectura en producción</p>
          <h2 class="sec-h2">Diseñado para iRacing, Garage 61 y cero ruido</h2>
          <div class="grid-3">
            <article class="card">
              <span class="card-ico" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg></span>
              <h3><code>#⏱️┃laps</code> público</h3>
              <p>Canal abierto permanentemente para Team Records de Garage 61, sin bloqueos privados y separado de <code>#📡┃live-timing</code>.</p>
            </article>
            <article class="card" style="border-color: rgba(225,37,27,.32);">
              <span class="card-ico" style="color:#ff6b63;border-color:rgba(225,37,27,.35);background:rgba(225,37,27,.1);" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg></span>
              <h3><code>#📊┃bop-laps</code> A–Z con logos</h3>
              <p>Tablas anónimas (sin nombres de piloto) con 14 emojis de marca, rojo <code>0xE1251B</code> en GT Sprint (GT3) y azul <code>0x0057B8</code> en IMSA (GTP, Dallara P217 y GT3).</p>
            </article>
            <article class="card" style="border-color: rgba(0,87,184,.36);">
              <span class="card-ico" style="color:#60a5fa;border-color:rgba(0,87,184,.38);background:rgba(0,87,184,.14);" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a10 10 0 1 0 10 10"/><path d="M12 12 19 5"/><circle cx="12" cy="12" r="2"/></svg></span>
              <h3>Radar agrupado + previews</h3>
              <p>Agrupa novedades menores sin spam en <code>#race-forum</code>, mantiene previews visibles (sin <code>SUPPRESS_EMBEDS</code>) y conecta YouTube, Reddit y X opcional.</p>
            </article>
          </div>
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

/**
 * Dedicated management panel (`GET /panel`) for Muntru Bot.
 * Read-only health/status works without credentials; write actions require user-entered Bearer/X-Bot-Secret
 * kept strictly in browser sessionStorage (0 secrets in HTML/JS/Git, 0 D1 reads).
 */
export function renderBotPanelHtml({
  appId = "1581452035994292278",
  origin = "https://muntru.me",
  botUrl = "https://bot.muntru.me",
} = {}) {
  const site = String(origin || "https://muntru.me").replace(/\/+$/, "");
  const bot = String(botUrl || "https://bot.muntru.me").replace(/\/+$/, "");
  const faviconDataUri = "data:image/svg+xml," + encodeURIComponent(BOT_FAVICON_SVG);

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Panel de gestión · Muntru Bot</title>
  <meta name="theme-color" content="#07090b" />
  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
  <link rel="alternate icon" type="image/svg+xml" href="${faviconDataUri}" />
  <style>
    :root { --bg:#07090b; --bg2:#0d1216; --surface:#11181e; --line:rgba(255,255,255,.1); --ink:#f4f7f6; --muted:#9eb0aa; --accent:#00e5a0; --accent-ink:#04130d; --red:#E1251B; --blue:#0057B8; }
    *,*::before,*::after { box-sizing:border-box; }
    body { margin:0; min-height:100vh; background:var(--bg); color:var(--ink); font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; line-height:1.5; }
    .wrap { max-width:1080px; margin:0 auto; padding:0 20px; }
    header { border-bottom:1px solid var(--line); background:rgba(7,9,11,.85); backdrop-filter:blur(10px); position:sticky; top:0; z-index:10; }
    .top { display:flex; align-items:center; justify-content:space-between; height:60px; gap:12px; }
    .brand { display:inline-flex; align-items:center; gap:9px; font-weight:800; text-decoration:none; color:var(--ink); }
    .back { color:var(--muted); text-decoration:none; font-size:.88rem; }
    .back:hover { color:var(--accent); }
    main { padding:34px 0 56px; }
    h1 { margin:0 0 6px; font-size:clamp(1.5rem,3vw,2.1rem); letter-spacing:-.02em; }
    .sub { color:var(--muted); margin:0 0 24px; font-size:.94rem; }
    .auth-bar { display:flex; flex-wrap:wrap; gap:10px; align-items:center; padding:16px; border-radius:14px; border:1px solid var(--line); background:var(--bg2); margin-bottom:22px; }
    .auth-bar input { flex:1; min-width:220px; padding:10px 12px; border-radius:9px; border:1px solid var(--line); background:var(--surface); color:var(--ink); font-size:.9rem; }
    .btn { border:0; border-radius:9px; padding:10px 15px; font-weight:700; font-size:.86rem; cursor:pointer; background:var(--accent); color:var(--accent-ink); }
    .btn.sec { background:var(--surface); color:var(--ink); border:1px solid var(--line); }
    .btn.blue { background:var(--blue); color:#fff; }
    .btn.red { background:var(--red); color:#fff; }
    .grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:14px; margin-bottom:22px; }
    .card { border-radius:14px; border:1px solid var(--line); background:var(--bg2); padding:18px; display:flex; flex-direction:column; gap:10px; }
    .card h2 { margin:0; font-size:1rem; }
    .card p { margin:0; font-size:.85rem; color:var(--muted); flex:1; }
    .row { display:flex; flex-wrap:wrap; gap:8px; }
    .out { border-radius:14px; border:1px solid var(--line); background:#0a0e12; padding:16px; font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:.8rem; color:#bfe8d8; white-space:pre-wrap; word-break:break-word; max-height:360px; overflow:auto; }
    @media (max-width:860px) { .grid { grid-template-columns:repeat(2,minmax(0,1fr)); } }
    @media (max-width:560px) { .grid { grid-template-columns:1fr; } }
  </style>
</head>
<body>
  <header>
    <div class="wrap top">
      <a class="brand" href="/">Muntru Bot · Panel</a>
      <nav class="row">
        <a class="back" href="/">← Portada</a>
        <a class="back" href="${site}/bop/">BoP Web</a>
        <a class="back" href="${site}/setups/">Setups</a>
      </nav>
    </div>
  </header>
  <main class="wrap">
    <h1>Panel de gestión · Muntru Bot</h1>
    <p class="sub">Estado en vivo, sincronización de <code>#📊┃bop-laps</code>, radar multi-fuente y permisos progresivos (App ${appId} · 0 D1).</p>

    <section class="auth-bar" aria-label="Autenticación de acciones de escritura">
      <input id="tok" type="password" autocomplete="off" placeholder="X-Bot-Secret o Bearer para acciones de escritura (solo en tu sesión)" />
      <button type="button" class="btn sec" id="saveTok">Guardar en sesión</button>
      <button type="button" class="btn" id="btnHealth">Comprobar /health</button>
      <button type="button" class="btn sec" id="btnStatus">Estado Gateway</button>
    </section>

    <section class="grid" aria-label="Controles del bot">
      <article class="card">
        <h2>BoP Laps (A–Z)</h2>
        <p>Actualiza <code>#📊┃bop-laps</code> leyendo <code>#⏱️┃laps</code> (GT Sprint <code>0xE1251B</code> e IMSA <code>0x0057B8</code>, sin pilotos).</p>
        <div class="row">
          <button type="button" class="btn sec" data-post="/bop-laps" data-body='{"dryRun":true,"force":true}'>Simular</button>
          <button type="button" class="btn blue" data-post="/bop-laps" data-body='{"dryRun":false,"force":true}'>Sincronizar ahora</button>
        </div>
      </article>
      <article class="card">
        <h2>Radar &amp; Race Forum</h2>
        <p>Agrupa novedades de iRacing, YouTube, Reddit y X (opt-in) en un lote con previews visibles.</p>
        <div class="row">
          <button type="button" class="btn sec" data-post="/radar" data-body='{"dryRun":true,"force":true}'>Simular</button>
          <button type="button" class="btn red" data-post="/radar" data-body='{"dryRun":false,"force":true}'>Publicar lote</button>
        </div>
      </article>
      <article class="card">
        <h2>Gateway &amp; Canales</h2>
        <p>Despierta el Durable Object o reaplica los permisos progresivos (<code>#⏱️┃laps</code> público, <code>#📡┃live-timing</code> iRacing).</p>
        <div class="row">
          <button type="button" class="btn sec" id="btnWake">Wake DO</button>
          <button type="button" class="btn sec" data-post="/progressive-access" data-body='{"dryRun":false}'>Permisos 5 roles</button>
        </div>
      </article>
    </section>

    <pre class="out" id="out">Cargando estado de ${bot}/health ...</pre>
  </main>
  <script>
    (function () {
      var tokEl = document.getElementById("tok");
      var outEl = document.getElementById("out");
      try { var saved = sessionStorage.getItem("muntru_bot_secret"); if (saved) tokEl.value = saved; } catch (e) {}
      function show(label, data) {
        outEl.textContent = "[" + label + "]\\n" + (typeof data === "string" ? data : JSON.stringify(data, null, 2));
      }
      async function call(method, path, body) {
        var headers = { "Accept": "application/json" };
        var t = (tokEl.value || "").trim();
        if (t) headers["Authorization"] = "Bearer " + t;
        if (body !== undefined) headers["Content-Type"] = "application/json";
        show(method + " " + path, "Ejecutando...");
        try {
          var res = await fetch(path, { method: method, headers: headers, body: body });
          var txt = await res.text();
          try { show(method + " " + path + " (" + res.status + ")", JSON.parse(txt)); }
          catch (e) { show(method + " " + path + " (" + res.status + ")", txt); }
        } catch (err) {
          show("ERROR " + path, String(err && err.message || err));
        }
      }
      document.getElementById("saveTok").addEventListener("click", function () {
        try { sessionStorage.setItem("muntru_bot_secret", (tokEl.value || "").trim()); } catch (e) {}
        show("Sesión", "Token guardado temporalmente en sessionStorage.");
      });
      document.getElementById("btnHealth").addEventListener("click", function () { call("GET", "/health"); });
      document.getElementById("btnStatus").addEventListener("click", function () { call("GET", "/status"); });
      document.getElementById("btnWake").addEventListener("click", function () { call("GET", "/wake"); });
      document.querySelectorAll("[data-post]").forEach(function (btn) {
        btn.addEventListener("click", function () { call("POST", btn.getAttribute("data-post"), btn.getAttribute("data-body")); });
      });
      call("GET", "/health");
    })();
  </script>
</body>
</html>`;
}
