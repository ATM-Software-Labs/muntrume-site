/**
 * Self-contained minimalist landing & SVG favicon for https://bot.muntru.me (0 D1 reads, 0 external assets).
 * Prevents broken relative CSS/JS/favicon requests when served directly from the bot.muntru.me Worker.
 */

export const BOT_FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#07090b"/><rect x="3" y="3" width="58" height="58" rx="11" fill="none" stroke="#00e5a0" stroke-opacity=".35" stroke-width="2"/><path d="M16 44V20h6l10 14 10-14h6v24h-6V30l-10 13-10-13v14z" fill="#00e5a0"/></svg>`;

const SHARED_CHROME_CSS = `
  .mmt-hd { position: sticky; top: 0; z-index: 40; backdrop-filter: blur(12px); background: rgba(7,9,11,.88); border-bottom: 1px solid rgba(255,255,255,.09); }
  .mmt-hd-in { max-width: 1120px; margin: 0 auto; padding: 0 20px; display: flex; align-items: center; justify-content: space-between; min-height: 60px; gap: 16px; }
  .mmt-logo { display: inline-flex; align-items: center; gap: 10px; font-weight: 800; letter-spacing: .04em; text-transform: uppercase; text-decoration: none; color: #f4f7f6; font-size: .95rem; }
  .mmt-logo img { border-radius: 7px; display: block; }
  .mmt-nav { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .mmt-nav > a, .mmt-drop > summary {
    display: inline-flex; align-items: center; gap: 6px; height: 34px; padding: 0 11px; border-radius: 999px;
    font-size: 12px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: #9eb0aa;
    text-decoration: none; list-style: none; cursor: pointer;
    transition: color .16s cubic-bezier(.22,1,.36,1), background-color .16s cubic-bezier(.22,1,.36,1), transform .16s cubic-bezier(.22,1,.36,1);
  }
  .mmt-nav > a:hover, .mmt-drop > summary:hover { color: #f4f7f6; background: rgba(255,255,255,.06); }
  .mmt-nav > a:active, .mmt-drop > summary:active { transform: scale(.97); }
  .mmt-nav > a[aria-current="page"], .mmt-drop[open] > summary, .mmt-drop > summary.is-on { color: #00e5a0; background: rgba(0,229,160,.12); }
  .mmt-drop { position: relative; }
  .mmt-drop > summary::-webkit-details-marker { display: none; }
  .mmt-drop-panel {
    position: absolute; top: calc(100% + 8px); right: 0; min-width: 248px; padding: 8px; border-radius: 16px;
    background: #0d1216; border: 1px solid rgba(255,255,255,.12); box-shadow: 0 18px 40px rgba(0,0,0,.42);
    display: grid; gap: 4px; z-index: 90;
  }
  .mmt-drop-panel a {
    display: flex; flex-direction: column; gap: 2px; padding: 8px 10px; border-radius: 8px; text-decoration: none;
    transition: background-color .16s cubic-bezier(.22,1,.36,1);
  }
  .mmt-drop-panel a:hover { background: rgba(0,229,160,.1); }
  .mmt-drop-panel strong { font-size: 12px; color: #f4f7f6; letter-spacing: .04em; text-transform: uppercase; }
  .mmt-drop-panel span { font-size: 11px; color: #9eb0aa; }
  .mmt-panel-cta {
    padding: 7px 13px; border-radius: 8px; background: #00e5a0; color: #04130d !important;
    font-size: 12px; font-weight: 800; letter-spacing: .04em; text-transform: uppercase; text-decoration: none;
    transition: transform .16s cubic-bezier(.22,1,.36,1), filter .16s cubic-bezier(.22,1,.36,1);
  }
  .mmt-panel-cta:hover { transform: translateY(-1px); filter: brightness(1.06); }
  .mmt-panel-cta:active { transform: scale(.97); }
  .mmt-ft { border-top: 1px solid rgba(255,255,255,.09); background: #07090b; padding: 40px 0 48px; font-size: 13px; color: #9eb0aa; }
  .mmt-ft-in { max-width: 1120px; margin: 0 auto; padding: 0 20px; display: grid; gap: 26px; }
  .mmt-ft-top { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: 16px; border-bottom: 1px solid rgba(255,255,255,.08); padding-bottom: 18px; }
  .mmt-ft-brand { display: inline-flex; align-items: center; gap: 9px; font-weight: 800; color: #f4f7f6; text-decoration: none; letter-spacing: .04em; }
  .mmt-ft-disc { margin: 0; font-size: 12px; max-width: 72ch; color: #9eb0aa; }
  .mmt-ft-cols { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 18px; }
  .mmt-ft-col h4 { margin: 0 0 10px; font-size: 11px; text-transform: uppercase; letter-spacing: .08em; color: #f4f7f6; }
  .mmt-ft-col ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 7px; }
  .mmt-ft-col a { color: #9eb0aa; text-decoration: none; font-size: 12.5px; transition: color .15s cubic-bezier(.22,1,.36,1); }
  .mmt-ft-col a:hover { color: #00e5a0; }
  .mmt-ft-bot { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 10px; font-size: 12px; border-top: 1px solid rgba(255,255,255,.07); padding-top: 16px; font-variant-numeric: tabular-nums; }
  @media (max-width: 900px) { .mmt-ft-cols { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  @media (max-width: 640px) {
    .mmt-hd-in { padding: 8px 14px; flex-wrap: wrap; row-gap: 8px; }
    .mmt-nav { width: 100%; order: 3; overflow-x: auto; scrollbar-width: none; padding-bottom: 2px; }
    .mmt-nav::-webkit-scrollbar { display: none; }
    .mmt-drop-panel { left: 0; right: auto; max-width: calc(100vw - 28px); }
    .mmt-ft-cols { grid-template-columns: 1fr; }
  }
  @media (pointer: coarse) {
    .mmt-nav > a, .mmt-drop > summary, .mmt-panel-cta, .btn, .cnav-btn { min-height: 42px; }
  }
  @media (prefers-reduced-motion: reduce) {
    .mmt-nav > a, .mmt-drop > summary, .mmt-drop-panel a, .mmt-panel-cta, .mmt-ft-col a { transition: none !important; transform: none !important; }
  }
`;

function renderSharedHeader({ site = "https://muntru.me", isPanel = false } = {}) {
  return `
  <header class="mmt-hd">
    <div class="mmt-hd-in">
      <a class="mmt-logo" href="${site}/" aria-label="Muntrume Motorsport">
        <img src="${site}/assets/img/logo-64.webp" alt="" width="28" height="28" />
        <span>Muntrume</span>
      </a>
      <nav class="mmt-nav" aria-label="Secciones">
        <a href="${site}/">Home</a>
        <a href="${site}/pilotos/">Pilotos</a>
        <a href="${site}/paddock/">Paddock</a>
        <details class="mmt-drop">
          <summary class="is-on">Herramientas ▾</summary>
          <div class="mmt-drop-panel" role="menu" aria-label="Herramientas MMT">
            <a href="/" role="menuitem"><strong>Muntru Bot</strong><span>bot.muntru.me · Discord + OAuth2</span></a>
            <a href="/panel" role="menuitem"><strong>Panel Muntru Bot</strong><span>Radar, BoP Laps y Roles HEX</span></a>
            <a href="${site}/garage/" role="menuitem"><strong>Garage</strong><span>Setup Vault (.sto) 2027 S1</span></a>
            <a href="${site}/bop/" role="menuitem"><strong>BoP &amp; Laps</strong><span>GT3, GTP, GT4 y TCR A–Z</span></a>
            <a href="${site}/app/" role="menuitem"><strong>MMT Sync</strong><span>App desktop + Overlays 60 Hz</span></a>
            <a href="${site}/endurance/" role="menuitem"><strong>Endurance Planner</strong><span>Stints, pilotos y estrategia</span></a>
            <a href="https://ai.muntru.me/" role="menuitem"><strong>Muntrume AI</strong><span>Copiloto de telemetría</span></a>
          </div>
        </details>
      </nav>
      <a class="mmt-panel-cta" href="${isPanel ? "/" : "/panel"}">${isPanel ? "Portada Bot" : "Panel"}</a>
    </div>
  </header>`;
}

function renderSharedFooter({ site = "https://muntru.me", inviteUrl = "#" } = {}) {
  const year = Math.max(2027, new Date().getFullYear());
  return `
  <footer class="mmt-ft">
    <div class="mmt-ft-in">
      <div class="mmt-ft-top">
        <a class="mmt-ft-brand" href="${site}/">
          <img src="${site}/assets/img/logo-64.webp" width="24" height="24" alt="" style="border-radius:6px" />
          <span>MUNTRUME MOTORSPORT</span>
        </a>
        <p class="mmt-ft-disc">Muntrume Motorsport (MMT), Muntru Bot y MMT Sync son herramientas independientes de la comunidad de simracing. Sin afiliación oficial con iRacing.com ni fabricantes.</p>
      </div>
      <div class="mmt-ft-cols">
        <div class="mmt-ft-col">
          <h4>Empezar y Guías</h4>
          <ul>
            <li><a href="${site}/join/">Nuevos Pilotos (Únete)</a></li>
            <li><a href="${site}/discord/">Canales de Discord</a></li>
            <li><a href="/">Muntru Bot (bot.muntru.me)</a></li>
            <li><a href="/panel">Panel de gestión</a></li>
            <li><a href="${site}/docs/">Megaguía del Piloto</a></li>
            <li><a href="${site}/recursos/">Directorio guiado →</a></li>
          </ul>
        </div>
        <div class="mmt-ft-col">
          <h4>Setups y Competición</h4>
          <ul>
            <li><a href="${site}/garage/">Setup Vault (.sto)</a></li>
            <li><a href="${site}/setups/">Setups 2027 S1</a></li>
            <li><a href="${site}/calendar/">Calendario 2027 S1</a></li>
            <li><a href="${site}/endurance/">Endurance Planner</a></li>
            <li><a href="${site}/bop/">BoP Multimarca A–Z</a></li>
          </ul>
        </div>
        <div class="mmt-ft-col">
          <h4>Apps y Overlays 60 Hz</h4>
          <ul>
            <li><a href="${site}/app/">MMT Sync (Desktop)</a></li>
            <li><a href="${site}/overlay/">Overlays 60 Hz</a></li>
            <li><a href="https://ai.muntru.me/">Muntrume AI</a></li>
            <li><a href="/health">Estado JSON (/health)</a></li>
            <li><a href="${inviteUrl}" target="_blank" rel="noopener noreferrer">Invitar Bot a Discord</a></li>
          </ul>
        </div>
        <div class="mmt-ft-col">
          <h4>Escudería y Paddock</h4>
          <ul>
            <li><a href="${site}/pilotos/">Plantilla de Pilotos</a></li>
            <li><a href="${site}/paddock/">Paddock</a></li>
            <li><a href="${site}/albums/">Álbumes en Pista</a></li>
            <li><a href="${site}/wallpapers/">Wallpapers 4K</a></li>
            <li><a href="https://support.muntru.me/">Centro de Ayuda</a></li>
            <li><a href="${site}/contact/">Contacto</a></li>
          </ul>
        </div>
        <div class="mmt-ft-col">
          <h4>Cuenta y Legal</h4>
          <ul>
            <li><a href="${site}/login/">Acceso piloto</a></li>
            <li><a href="${site}/legal/">Aviso Legal y Marcas</a></li>
            <li><a href="${site}/terms/">Términos de Uso</a></li>
            <li><a href="${site}/privacy/">Privacidad (RGPD)</a></li>
            <li><a href="${site}/bot/terms/">Términos Muntru Bot</a></li>
            <li><a href="${site}/bot/privacy/">Privacidad Muntru Bot</a></li>
          </ul>
        </div>
      </div>
      <div class="mmt-ft-bot">
        <span>© ${year} Muntrume Motorsport · muntru.me · bot.muntru.me</span>
        <span>0 lecturas nuevas a Cloudflare D1 · OAuth2 Discord</span>
      </div>
    </div>
  </footer>`;
}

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
  <meta name="description" content="Muntru Bot (App ${appId}): tablas BoP A–Z de 2027 Season 1 con logos de marca, #laps público, radar agrupado con previews y 0 lecturas nuevas a Cloudflare D1." />
  <meta name="robots" content="index, follow" />
  <meta name="theme-color" content="#07090b" />
  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
  <link rel="alternate icon" type="image/svg+xml" href="${faviconDataUri}" />
  <link rel="canonical" href="${bot}/" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="Muntrume Motorsport" />
  <meta property="og:locale" content="es_ES" />
  <meta property="og:title" content="Muntru Bot · Ingeniero de pista en Discord" />
  <meta property="og:description" content="Tablas BoP A–Z con logos (GT Sprint e IMSA), #laps público, radar multi-fuente agrupado y panel protegido con Discord OAuth2." />
  <meta property="og:url" content="${bot}/" />
  <meta name="twitter:card" content="summary" />
  <meta name="twitter:title" content="Muntru Bot · Asistente de Discord para Simracing" />
  <meta name="twitter:description" content="BoP A–Z 2027 S1, Garage 61 #laps público, radar agrupado sin spam y 0 lecturas a D1." />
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
    .nav-links a { text-decoration: none; transition: color .15s cubic-bezier(.22,1,.36,1); }
    .nav-links a:hover { color: var(--ink); }
    .nav-cta {
      padding: 7px 13px;
      border-radius: 8px;
      background: var(--accent);
      color: var(--accent-ink) !important;
      font-weight: 700;
      transition: transform .16s cubic-bezier(.22,1,.36,1), filter .16s cubic-bezier(.22,1,.36,1);
    }
    .nav-cta:hover { transform: translateY(-1px); filter: brightness(1.06); }
    .nav-cta:active { transform: scale(.97); }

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
      font-variant-numeric: tabular-nums;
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
      border-radius: 8px;
      font-weight: 700;
      font-size: .94rem;
      font-variant-numeric: tabular-nums;
      text-decoration: none;
      transition: transform .18s cubic-bezier(.34,1.56,.64,1), opacity .16s cubic-bezier(.22,1,.36,1), border-color .16s cubic-bezier(.22,1,.36,1);
    }
    .btn:hover { transform: translateY(-2px); }
    .btn:active { transform: scale(.97); }
    .btn-primary { background: var(--accent); color: var(--accent-ink); }
    .btn-ghost { border: 1px solid rgba(255,255,255,.16); background: rgba(255,255,255,.03); color: var(--ink); }
    .meta { font-size: .82rem; color: var(--muted); font-variant-numeric: tabular-nums; margin: 0 0 14px; }
    .eco { display: flex; flex-wrap: wrap; gap: 10px 14px; font-size: .82rem; }
    .eco a { color: #a7f3d0; text-decoration: none; transition: color .15s cubic-bezier(.22,1,.36,1); }
    .eco a:hover { text-decoration: underline; }
    .vis-btn {
      transition: transform .16s cubic-bezier(.34,1.56,.64,1), background-color .16s cubic-bezier(.22,1,.36,1);
    }
    .vis-btn:active { transform: scale(.96); }
    .msg-meta { font-variant-numeric: tabular-nums; }
    :is(a, button, summary, [tabindex]):focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

    /* Interactive preview card */
    .demo {
      border-radius: 20px;
      border: 1px solid var(--line);
      background: var(--bg-2);
      padding: 10px;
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
    .msg { border-radius: 10px; background: var(--surface); border: 1px solid rgba(255,255,255,.07); padding: 12px; }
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
      transition: transform .15s cubic-bezier(.22,1,.36,1), opacity .15s cubic-bezier(.22,1,.36,1);
    }
    .dc-btn:hover { transform: translateY(-1px); opacity: .94; }
    .dc-btn:active { transform: scale(.97); }
    .dc-p { background: #5865f2; color: #fff; }
    .dc-s { background: #2b323b; color: #eaf1ef; }

    /* Commands & features */
    .section { padding: 52px 0; border-bottom: 1px solid var(--line); }
    .sec-kicker { font-size: 11px; letter-spacing: .1em; text-transform: uppercase; color: var(--accent); font-weight: 700; margin: 0 0 8px; }
    .sec-h2 { font-size: clamp(1.35rem, 2.5vw, 1.9rem); letter-spacing: -.02em; margin: 0 0 22px; }
    .grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
    .card {
      border-radius: 18px;
      border: 1px solid var(--line);
      background: var(--bg-2);
      padding: 18px;
      transition: transform .18s cubic-bezier(.22,1,.36,1), border-color .18s cubic-bezier(.22,1,.36,1);
    }
    .card:hover { transform: translateY(-3px); border-color: rgba(0,229,160,.35); }
    .card-ico {
      width: 34px; height: 34px;
      border-radius: 8px;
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
      .btn, .card, .dc-btn, .nav-cta, .vis-btn { transition: none !important; }
      .btn:hover, .card:hover, .dc-btn:hover, .nav-cta:hover, .vis-btn:active { transform: none !important; }
    }
    ${SHARED_CHROME_CSS}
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
    ${renderSharedHeader({ site, isPanel: false })}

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

    ${renderSharedFooter({ site, inviteUrl })}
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
  <meta name="robots" content="noindex, nofollow" />
  <meta name="theme-color" content="#07090b" />
  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
  <link rel="alternate icon" type="image/svg+xml" href="${faviconDataUri}" />
  <style>
    :root { --bg:#09090B; --bg2:#0F0F12; --surface:#141417; --elevated:#1C1C20; --line:rgba(255,255,255,.08); --line2:rgba(255,255,255,.14); --ink:#F4F4F5; --muted:#9095A2; --accent:#00e5a0; --accent-ink:#04130d; --red:#E1251B; --blue:#2563EB; --dc:#5865F2; }
    *,*::before,*::after { box-sizing:border-box; }
    body { margin:0; min-height:100vh; background:var(--bg); color:var(--ink); font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; line-height:1.5; }
    .wrap { max-width:1160px; margin:0 auto; padding:0 20px; }
    main { padding:24px 0 56px; }
    :is(a, button, input, select, summary, [tabindex]):focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
    .console-bar {
      display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px;
      padding:12px 16px; border-radius:16px; border:1px solid var(--line); background:var(--bg2); margin-bottom:16px;
    }
    .guild-pick { display:inline-flex; align-items:center; gap:10px; flex-wrap:wrap; }
    .guild-label { font-size:11px; text-transform:uppercase; letter-spacing:.08em; color:var(--muted); font-weight:700; }
    .guild-select {
      padding:7px 12px; border-radius:8px; border:1px solid var(--line2); background:var(--elevated); color:var(--ink);
      font-size:.85rem; font-weight:700; font-variant-numeric:tabular-nums; cursor:pointer;
    }
    .chips { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
    .chip {
      display:inline-flex; align-items:center; gap:6px; padding:4px 10px; border-radius:999px;
      font-size:11.5px; font-weight:700; font-variant-numeric:tabular-nums;
      border:1px solid var(--line); background:var(--surface); color:var(--muted);
    }
    .chip[data-ok="1"] { border-color:rgba(0,229,160,.36); color:#6ee7b7; background:rgba(0,229,160,.08); }
    .auth-card {
      display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:14px;
      padding:18px; border-radius:16px; border:1px solid var(--line); background:var(--surface); margin-bottom:18px;
    }
    .user-chip { display:inline-flex; align-items:center; gap:10px; font-weight:700; font-size:.92rem; }
    .user-chip img { width:30px; height:30px; border-radius:50%; border:1px solid rgba(0,229,160,.4); }
    .console-shell { display:grid; grid-template-columns:220px minmax(0,1fr); gap:16px; align-items:start; }
    .console-nav {
      display:grid; gap:4px; padding:10px; border-radius:16px; border:1px solid var(--line); background:var(--bg2);
      position:sticky; top:76px;
    }
    .cnav-btn {
      display:flex; align-items:center; gap:9px; width:100%; padding:9px 11px; border:0; border-radius:8px;
      background:transparent; color:var(--muted); font-size:.84rem; font-weight:600; text-align:left; cursor:pointer;
      transition:background-color .15s cubic-bezier(.22,1,.36,1), color .15s cubic-bezier(.22,1,.36,1), transform .15s cubic-bezier(.22,1,.36,1);
    }
    .cnav-btn:hover { background:rgba(255,255,255,.05); color:var(--ink); }
    .cnav-btn:active { transform:scale(.98); }
    .cnav-btn.is-on { background:rgba(0,229,160,.12); color:#6ee7b7; font-weight:700; }
    .console-main { display:grid; gap:14px; min-width:0; }
    .kpi-row { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:10px; }
    .kpi { padding:12px 14px; border-radius:10px; border:1px solid var(--line); background:var(--surface); }
    .kpi-k { font-size:11px; text-transform:uppercase; letter-spacing:.06em; color:var(--muted); font-weight:700; }
    .kpi-v { font-size:1.05rem; font-weight:800; margin-top:3px; font-variant-numeric:tabular-nums; color:var(--ink); }
    .panel-card {
      border-radius:16px; border:1px solid var(--line); background:var(--surface); padding:18px;
      display:grid; gap:12px; transition:border-color .18s cubic-bezier(.22,1,.36,1);
    }
    .panel-card:hover { border-color:var(--line2); }
    .panel-card h2 { display:flex; align-items:center; gap:8px; margin:0; font-size:1rem; font-weight:700; }
    .panel-card p { margin:0; font-size:.84rem; color:var(--muted); }
    .fld-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; }
    .fld { display:flex; flex-direction:column; gap:5px; font-size:.79rem; color:var(--muted); }
    .fld input[type="text"], .fld input[type="number"] {
      padding:8px 10px; border-radius:6px; border:1px solid var(--line2); background:var(--elevated);
      color:var(--ink); font-size:.84rem; font-variant-numeric:tabular-nums;
    }
    .chk { display:inline-flex; align-items:center; gap:7px; font-size:.84rem; color:var(--ink); cursor:pointer; }
    .row { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
    .btn {
      display:inline-flex; align-items:center; gap:7px; border:0; border-radius:6px; padding:9px 14px;
      font-weight:700; font-size:.84rem; font-variant-numeric:tabular-nums; cursor:pointer; text-decoration:none;
      background:var(--accent); color:var(--accent-ink);
      transition:transform .16s cubic-bezier(.22,1,.36,1), filter .16s cubic-bezier(.22,1,.36,1);
    }
    .btn:hover { transform:translateY(-1px); filter:brightness(1.06); }
    .btn:active { transform:scale(.97); }
    .btn:disabled, .btn[aria-busy="true"] { opacity:.58; cursor:wait; transform:none; filter:none; }
    .btn.dc { background:var(--dc); color:#fff; }
    .btn.sec { background:var(--elevated); color:var(--ink); border:1px solid var(--line2); }
    .btn.blue { background:var(--blue); color:#fff; }
    .btn.red { background:var(--red); color:#fff; }
    .console-raw { border-radius:16px; border:1px solid var(--line); background:var(--bg2); overflow:hidden; margin-top:14px; }
    .console-raw summary {
      padding:11px 16px; font-size:.82rem; font-weight:700; color:var(--muted); cursor:pointer;
      user-select:none; display:flex; align-items:center; justify-content:space-between; list-style:none;
    }
    .console-raw summary::-webkit-details-marker { display:none; }
    .out {
      margin:0; border-top:1px solid var(--line); background:#08090B; padding:14px 16px;
      font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-variant-numeric:tabular-nums; font-size:.78rem;
      color:#bfe8d8; white-space:pre-wrap; word-break:break-word; max-height:340px; overflow:auto;
    }
    .out[data-state="err"] { color:#fecaca; }
    [hidden] { display:none !important; }
    .guild-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(min(100%,340px),1fr)); gap:10px; margin-bottom:16px; }
    .guild-card {
      display:grid; gap:8px; padding:6px; border-radius:16px; border:1px solid var(--line); background:var(--bg2);
      color:inherit; text-align:left; cursor:pointer; font:inherit;
      transition:border-color .18s cubic-bezier(.22,1,.36,1), transform .18s cubic-bezier(.22,1,.36,1);
    }
    .guild-card:hover { border-color:var(--line2); }
    .guild-card:active { transform:scale(.99); }
    .guild-card[aria-pressed="true"] { border-color:rgba(0,229,160,.5); box-shadow:0 0 0 1px rgba(0,229,160,.18) inset; }
    .guild-card__head { display:flex; align-items:center; justify-content:space-between; gap:8px; padding:8px 10px 2px; }
    .guild-card__name { font-weight:800; font-size:.92rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .guild-card__id { font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:.72rem; color:var(--muted); font-variant-numeric:tabular-nums; }
    .guild-card__stats { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:6px; }
    .guild-stat { padding:8px 10px; border-radius:10px; background:var(--surface); border:1px solid var(--line); }
    .guild-stat b { display:block; font-size:.95rem; font-variant-numeric:tabular-nums; }
    .guild-stat span { font-size:10px; text-transform:uppercase; letter-spacing:.04em; white-space:nowrap; color:var(--muted); font-weight:700; }
    .guild-heading { display:flex; flex-wrap:wrap; align-items:baseline; gap:8px; margin:0 0 2px; font-size:.78rem; text-transform:uppercase; letter-spacing:.08em; color:var(--muted); font-weight:700; }
    .guild-heading strong { color:var(--ink); font-size:.95rem; text-transform:none; letter-spacing:0; }
    .chip.lock { border-color:rgba(37,99,235,.5); color:#bfdbfe; background:rgba(37,99,235,.12); }
    @media (max-width:860px) {
      .console-shell { grid-template-columns:1fr; }
      .console-nav { position:static; grid-template-columns:repeat(auto-fit,minmax(130px,1fr)); }
      .kpi-row { grid-template-columns:repeat(2,minmax(0,1fr)); }
      .fld-grid { grid-template-columns:1fr; }
    }
    @media (max-width:520px) {
      .guild-pick, .guild-select { width:100%; max-width:100%; }
      .kpi-row { grid-template-columns:1fr; }
    }
    @media (prefers-reduced-motion: reduce) {
      .btn, .panel-card, .cnav-btn, .guild-card { transition:none !important; transform:none !important; }
    }
    ${SHARED_CHROME_CSS}
  </style>
</head>
<body>
  ${renderSharedHeader({ site, isPanel: true })}
  <main class="wrap">
    <h1 style="margin:0 0 12px;font-size:clamp(1.25rem,2.4vw,1.65rem);letter-spacing:-.02em;">Panel de administración</h1>
    <div class="console-bar">
      <div class="guild-pick">
        <span class="guild-label">Servidor (Guild)</span>
        <select id="guildSelect" class="guild-select" aria-label="Seleccionar servidor">
          <option value="1188239582865661992">1188239582865661992 · Muntrume Motorsport</option>
        </select>
      </div>
      <div class="chips">
        <span class="chip" id="sessionPill" data-ok="0">Comprobando sesión…</span>
        <span class="chip" data-ok="1">0 D1 Reads</span>
        <span class="chip" id="windowChip">09:00–23:00 Madrid</span>
        <span class="chip" id="revChip">App ${appId}</span>
      </div>
    </div>

    <section class="auth-card" id="loginCard">
      <div>
        <strong id="authTitle">Inicia sesión con Discord para administrar la consola</strong>
        <p style="margin:4px 0 0;font-size:.84rem;color:var(--muted)" id="authDesc">Solo cuentas autorizadas (Owner / Staff) pueden consultar estado interno o ejecutar acciones en el servidor.</p>
      </div>
      <div class="row">
        <a class="btn dc" href="/auth/discord" id="btnLogin">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/></svg>
          <span>Iniciar sesión con Discord</span>
        </a>
      </div>
    </section>

    <section class="auth-card" id="userCard" hidden>
      <div class="user-chip">
        <img id="uAvatar" src="/favicon.svg" alt="" />
        <span id="uName">Administrador</span>
      </div>
      <div class="row">
        <button type="button" class="btn sec" id="btnReload">Actualizar estado</button>
        <a class="btn sec" href="/auth/logout" id="btnLogout">Cerrar sesión</a>
      </div>
    </section>

    <div id="controlsWrap" hidden>
      <section aria-label="Servidores">
        <div class="guild-heading">Servidores</div>
        <div class="guild-grid" id="guildCards" role="group" aria-label="Elegir servidor"></div>
      </section>
      <div class="console-shell">
        <nav class="console-nav" aria-label="Secciones del panel">
          <button type="button" class="cnav-btn is-on" data-sec="overview">Resumen</button>
          <button type="button" class="cnav-btn" data-sec="radar">Radar multi-fuente</button>
          <button type="button" class="cnav-btn" data-sec="bop">BoP Laps (A–Z)</button>
          <button type="button" class="cnav-btn" data-sec="roles">Roles y Canales</button>
          <button type="button" class="cnav-btn" data-sec="raw">JSON Raw</button>
        </nav>

        <div class="console-main">
          <p class="guild-heading">Servidor activo <strong id="guildActiveName">Muntrume Motorsport</strong> <span class="guild-card__id" id="guildActiveId">1188239582865661992</span></p>
          <section data-panel-sec="overview">
            <div class="kpi-row">
              <div class="kpi"><div class="kpi-k">Guild activo</div><div class="kpi-v" id="kpiGuild">1188239582865661992</div></div>
              <div class="kpi"><div class="kpi-k">Ventana DO</div><div class="kpi-v" id="kpiWindow">09:00–23:00</div></div>
              <div class="kpi"><div class="kpi-k">Lecturas D1</div><div class="kpi-v">0</div></div>
              <div class="kpi"><div class="kpi-k">Vueltas BoP</div><div class="kpi-v" id="kpiLaps">0</div></div>
            </div>
            <article class="panel-card" style="margin-top:12px">
              <h2>Personalidad, frecuencia e idioma (0 D1)</h2>
              <p>Ajusta cómo participa Muntru Bot en los canales permitidos (<code>#general</code> permanece bloqueado siempre).</p>
              <div class="fld-grid">
                <label class="fld">Tono / personalidad
                  <select id="personaTone">
                    <option value="box">Box (colega cercano)</option>
                    <option value="ingeniero">Ingeniero (técnico/setups)</option>
                    <option value="coach">Coach (motivación/mentalidad)</option>
                    <option value="brief">Brief (ultra corto)</option>
                  </select>
                </label>
                <label class="fld">Frecuencia en canales
                  <select id="personaFreq">
                    <option value="mentions">Solo menciones y DMs</option>
                    <option value="normal" selected>Normal (dudas y conversación útil)</option>
                    <option value="active">Activa (debates y resultados)</option>
                  </select>
                </label>
                <label class="fld">Idioma
                  <select id="personaLang">
                    <option value="auto" selected>Auto (ES / EN / CA)</option>
                    <option value="es">Español</option>
                    <option value="en">English</option>
                    <option value="ca">Català</option>
                  </select>
                </label>
              </div>
              <div class="row">
                <button type="button" class="btn" id="btnSavePersona">Guardar personalidad</button>
              </div>
            </article>
            <article class="panel-card" style="margin-top:12px">
              <h2>Acciones rápidas del Gateway</h2>
              <p>Despierta el Durable Object o re-registra los comandos slash en el servidor seleccionado.</p>
              <div class="row">
                <button type="button" class="btn sec" data-api="/api/panel/wake" data-body='{}'>Wake DO</button>
                <button type="button" class="btn sec" data-api="/api/panel/register-commands" data-body='{}'>Re-registrar slash</button>
              </div>
            </article>
          </section>

          <section class="panel-card" data-panel-sec="radar" hidden>
            <h2>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#60a5fa" stroke-width="2" aria-hidden="true"><path d="M12 2a10 10 0 1 0 10 10"/><path d="M12 12 19 5"/><circle cx="12" cy="12" r="2"/></svg>
              <span>Radar multi-fuente</span>
            </h2>
            <p>Agrupa novedades de iRacing oficial, YouTube y Reddit en lotes limpios con previews activos (X.com desactivado por defecto).</p>
            <div class="row">
              <label class="chk"><input type="checkbox" id="ytOn" checked /> YouTube activo</label>
              <label class="chk"><input type="checkbox" id="rdOn" checked /> Reddit activo</label>
              <label class="chk"><input type="checkbox" id="xOn" /> X.com activo (opt-in)</label>
            </div>
            <div class="fld-grid">
              <label class="fld">Canales YouTube (UC..., coma)<input type="text" id="ytCh" placeholder="UC..." /></label>
              <label class="fld">Subreddits<input type="text" id="rdSubs" value="iRacing" /></label>
              <label class="fld">Handles X<input type="text" id="xHandles" placeholder="iRacing, ..." /></label>
              <label class="fld">Mín. lote novedades menores<input type="number" id="minBatch" min="1" max="10" value="2" /></label>
            </div>
            <div class="row">
              <button type="button" class="btn" id="btnSaveRadar">Guardar radar</button>
              <button type="button" class="btn sec" data-api="/api/panel/radar-run" data-body='{"dryRun":true}'>Simular</button>
              <button type="button" class="btn red" data-api="/api/panel/radar-run" data-body='{"dryRun":false}'>Publicar lote</button>
            </div>
          </section>

          <section class="panel-card" data-panel-sec="bop" hidden>
            <h2>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#E1251B" stroke-width="2" aria-hidden="true"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>
              <span>BoP Laps (2027 S1 A–Z)</span>
            </h2>
            <p>Lee <code>#⏱️┃laps</code> y actualiza <code>#📊┃bop-laps</code> únicamente en categorías multimarca (>3 fabricantes), ordenadas A–Z con logos, colores <code>0xE1251B</code> (GT Sprint) y <code>0x0057B8</code> (IMSA), sin nombres de piloto.</p>
            <div class="row">
              <button type="button" class="btn sec" data-api="/api/panel/bop-sync" data-body='{"dryRun":true}'>Simular BoP</button>
              <button type="button" class="btn blue" data-api="/api/panel/bop-sync" data-body='{"dryRun":false}'>Sincronizar BoP</button>
            </div>
          </section>

          <section class="panel-card" data-panel-sec="roles" hidden>
            <h2>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#00e5a0" stroke-width="2" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
              <span>Roles HEX y Canales</span>
            </h2>
            <p>Mantiene públicos <code>AUTOMATED</code>, <code>RACES</code>, <code>SETUPS</code>, <code>RACE FORUM</code> y <code>COMMUNITY</code>. La paleta HEX preserva intacto el azul oscuro de <code>Team Admin</code>.</p>
            <div class="chips" id="protectedChips"><span class="chip lock" title="preserve: true">Team Admin · protegido</span></div>
            <p>Los roles protegidos (<code>preserve: true</code>) no se pueden borrar, renombrar ni recolorear desde el panel.</p>
            <div class="row">
              <button type="button" class="btn sec" data-api="/api/panel/channels-repair" data-body='{"dryRun":false}'>Reparar permisos</button>
              <button type="button" class="btn sec" data-api="/api/panel/roles-colors" data-body='{"dryRun":true}'>Simular colores</button>
              <button type="button" class="btn blue" data-api="/api/panel/roles-colors" data-body='{"dryRun":false}'>Aplicar colores HEX</button>
            </div>
          </section>

          <section class="panel-card" data-panel-sec="overview">
            <h2>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#38bdf8" stroke-width="2" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>
              <span>Correo @muntru.me · Carreras &amp; iR · Liveries · Opt-out</span>
            </h2>
            <div class="kpi-grid" style="margin-top:8px;">
              <div class="kpi"><span class="k">Correo bot</span><strong id="kpiBotEmail" class="v" style="font-variant-numeric:tabular-nums;">bot@muntru.me</strong></div>
              <div class="kpi"><span class="k">Carreras / Δ iR</span><strong id="kpiRacesIr" class="v" style="font-variant-numeric:tabular-nums;">0 · +0 iR</strong></div>
              <div class="kpi"><span class="k">Liveries (#designs)</span><strong id="kpiLiveries" class="v" style="font-variant-numeric:tabular-nums;">0</strong></div>
              <div class="kpi"><span class="k">Opt-out anti-spam</span><strong id="kpiOptOut" class="v" style="font-variant-numeric:tabular-nums;">0</strong></div>
            </div>
          </section>
        </div>
      </div>
    </div>

    <details class="console-raw" id="rawDetails">
      <summary>
        <span>Registro JSON Raw (respuesta de API · 0 D1)</span>
        <span id="rawBadge">Listo</span>
      </summary>
      <pre class="out" id="out" role="status" aria-live="polite" aria-busy="true">Comprobando sesión en ${bot}/api/panel/session ...</pre>
    </details>
  </main>
  ${renderSharedFooter({ site, inviteUrl: "https://discord.com/oauth2/authorize?client_id=" + appId + "&permissions=274878286912&scope=bot%20applications.commands" })}
  <script>
    (function () {
      var outEl = document.getElementById("out");
      var rawDetails = document.getElementById("rawDetails");
      var rawBadge = document.getElementById("rawBadge");
      var guildSelect = document.getElementById("guildSelect");
      var loginCard = document.getElementById("loginCard");
      var userCard = document.getElementById("userCard");
      var controlsWrap = document.getElementById("controlsWrap");
      var lastState = null;
      function esc(v) {
        return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
          return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
        });
      }
      function guildList() {
        return (lastState && Array.isArray(lastState.guilds) && lastState.guilds.length)
          ? lastState.guilds
          : [{ id: "1188239582865661992", name: "Muntrume Motorsport" }];
      }
      function findGuild(id) {
        var list = guildList();
        for (var i = 0; i < list.length; i++) if (String(list[i].id) === String(id)) return list[i];
        return list[0];
      }
      // Pinta tarjetas y KPIs por servidor con el estado ya cargado (sin peticiones nuevas, 0 D1).
      function renderGuilds() {
        var wrap = document.getElementById("guildCards");
        var sel = currentGuildId();
        if (wrap) {
          wrap.innerHTML = guildList().map(function (g) {
            var on = String(g.id) === String(sel);
            return '<button type="button" class="guild-card" data-guild="' + esc(g.id) + '" aria-pressed="' + (on ? "true" : "false") + '">'
              + '<span class="guild-card__head"><span class="guild-card__name">' + esc(g.name || "Servidor") + '</span><span class="guild-card__id">' + esc(g.id) + '</span></span>'
              + '<span class="guild-card__stats">'
              + '<span class="guild-stat"><b>' + esc(g.bopLaps != null ? g.bopLaps : "—") + '</b><span>Vueltas BoP</span></span>'
              + '<span class="guild-stat"><b>' + esc(g.dedicatedChannels != null ? g.dedicatedChannels : "—") + '</b><span>Canales</span></span>'
              + '<span class="guild-stat"><b>' + esc((g.protectedRoles || []).length) + '</b><span>Protegidos</span></span>'
              + '</span></button>';
          }).join("");
        }
        var g = findGuild(sel);
        var n = document.getElementById("guildActiveName");
        var i = document.getElementById("guildActiveId");
        if (n) n.textContent = g.name || "Servidor";
        if (i) i.textContent = String(g.id);
        var kg = document.getElementById("kpiGuild");
        if (kg) kg.textContent = g.name || String(g.id);
        var kl = document.getElementById("kpiLaps");
        if (kl && g.bopLaps != null) kl.textContent = String(g.bopLaps);
        var pc = document.getElementById("protectedChips");
        if (pc && Array.isArray(g.protectedRoles) && g.protectedRoles.length) {
          pc.innerHTML = g.protectedRoles.map(function (r) {
            return '<span class="chip lock" title="preserve: true">' + esc(r.name) + ' · protegido</span>';
          }).join("");
        }
      }
      function selectGuild(id) {
        if (guildSelect) guildSelect.value = String(id);
        try { localStorage.setItem("muntru_panel_guild", currentGuildId()); } catch (e) {}
        renderGuilds();
      }
      document.getElementById("guildCards").addEventListener("click", function (e) {
        var b = e.target.closest("[data-guild]");
        if (b) selectGuild(b.getAttribute("data-guild"));
      });
      function currentGuildId() {
        return (guildSelect && guildSelect.value) || "1188239582865661992";
      }
      function setBusy(busy, btn) {
        outEl.setAttribute("aria-busy", busy ? "true" : "false");
        if (rawBadge) rawBadge.textContent = busy ? "Ejecutando…" : "Listo";
        if (btn) {
          btn.disabled = Boolean(busy);
          btn.setAttribute("aria-busy", busy ? "true" : "false");
        }
      }
      function show(label, data, ok) {
        var text = (data === undefined || data === null || data === "") ? "Sin datos disponibles." : (typeof data === "string" ? data : JSON.stringify(data, null, 2));
        outEl.textContent = "[" + label + "]\\n" + text;
        if (ok === true) outEl.dataset.state = "ok";
        else if (ok === false) outEl.dataset.state = "err";
        else delete outEl.dataset.state;
        if (rawBadge) rawBadge.textContent = ok === false ? "Error" : label;
      }
      function selectSection(sec) {
        if (sec === "raw") {
          if (rawDetails) rawDetails.open = true;
          rawDetails && rawDetails.scrollIntoView({ behavior: "smooth", block: "nearest" });
          return;
        }
        document.querySelectorAll(".cnav-btn").forEach(function (b) {
          b.classList.toggle("is-on", b.getAttribute("data-sec") === sec);
        });
        document.querySelectorAll("[data-panel-sec]").forEach(function (el) {
          el.hidden = el.getAttribute("data-panel-sec") !== sec;
        });
      }
      document.querySelectorAll(".cnav-btn").forEach(function (b) {
        b.addEventListener("click", function () { selectSection(b.getAttribute("data-sec")); });
      });
      if (guildSelect) {
        try {
          var savedG = localStorage.getItem("muntru_panel_guild");
          if (savedG) guildSelect.value = savedG;
        } catch (e) {}
        guildSelect.addEventListener("change", function () { selectGuild(currentGuildId()); });
      }
      async function apiCall(method, path, bodyObj) {
        try {
          var opts = { method: method, credentials: "same-origin", headers: { "Accept": "application/json" } };
          if (bodyObj !== undefined) {
            opts.headers["Content-Type"] = "application/json";
            opts.body = JSON.stringify(bodyObj);
          }
          var res = await fetch(path, opts);
          var txt = await res.text();
          var data = txt;
          try { data = JSON.parse(txt); } catch (e) {}
          return { ok: res.ok, status: res.status, data: data };
        } catch (err) {
          return { ok: false, status: 0, data: { error: (err && err.message) || "Error de red" } };
        }
      }
      async function loadState(btn) {
        setBusy(true, btn);
        try {
          var r = await apiCall("GET", "/api/panel/state");
          show("GET /api/panel/state (" + r.status + ")", r.data, r.ok);
          if (r.ok && r.data) {
            lastState = r.data;
            if (Array.isArray(r.data.guilds) && r.data.guilds.length && guildSelect) {
              var prev = currentGuildId();
              guildSelect.innerHTML = r.data.guilds.map(function (g) {
                return '<option value="' + esc(g.id) + '">' + esc(g.name) + ' · ' + esc(g.id) + '</option>';
              }).join("");
              guildSelect.value = prev;
              if (!guildSelect.value) guildSelect.value = String(r.data.guilds[0].id);
            }
            var kw = document.getElementById("kpiWindow");
            var wc = document.getElementById("windowChip");
            if (r.data.activeWindow) {
              var wTxt = (r.data.activeWindow.localTime || "09:00–23:00") + " (" + (r.data.activeWindow.mode || "active") + ")";
              if (kw) kw.textContent = wTxt;
              if (wc) { wc.textContent = "Ventana " + wTxt; wc.dataset.ok = r.data.activeWindow.isActive ? "1" : "0"; }
            }
            var kl = document.getElementById("kpiLaps");
            if (kl && r.data.bopSummary) kl.textContent = String(r.data.bopSummary.parsedLapsCount || 0);
            var ke = document.getElementById("kpiBotEmail");
            if (ke && r.data.botEmail) ke.textContent = (r.data.botEmail.address || "bot@muntru.me") + (r.data.botEmail.providerConfigured ? " · activo" : " · sin clave");
            var kr = document.getElementById("kpiRacesIr");
            if (kr && r.data.raceSummaries) {
              var tr = Number(r.data.raceSummaries.totalRaces || 0);
              var nir = Number((r.data.raceSummaries.overall && r.data.raceSummaries.overall.netIrDelta) || 0);
              kr.textContent = tr + " · " + (nir >= 0 ? "+" : "") + nir + " iR";
            }
            var kliv = document.getElementById("kpiLiveries");
            if (kliv && r.data.liveriesCount != null) kliv.textContent = String(r.data.liveriesCount);
            var ko = document.getElementById("kpiOptOut");
            if (ko && r.data.optedOutCount != null) ko.textContent = String(r.data.optedOutCount);
            renderGuilds();
            if (r.data.botPersona) {
              var bp = r.data.botPersona;
              var elT = document.getElementById("personaTone"); if (elT && bp.tone) elT.value = bp.tone;
              var elF = document.getElementById("personaFreq"); if (elF && bp.frequency) elF.value = bp.frequency;
              var elL = document.getElementById("personaLang"); if (elL && bp.language) elL.value = bp.language;
            }
            if (r.data.radarConfig) {
              var rc = r.data.radarConfig;
              document.getElementById("ytOn").checked = Boolean(rc.youtube && rc.youtube.enabled);
              document.getElementById("ytCh").value = (rc.youtube && rc.youtube.channelIds || []).join(", ");
              document.getElementById("rdOn").checked = Boolean(rc.reddit && rc.reddit.enabled);
              document.getElementById("rdSubs").value = (rc.reddit && rc.reddit.subreddits || []).join(", ");
              document.getElementById("xOn").checked = Boolean(rc.x && rc.x.enabled);
              document.getElementById("xHandles").value = (rc.x && rc.x.handles || []).join(", ");
              document.getElementById("minBatch").value = String(rc.minBatch || 2);
            }
          }
        } finally {
          setBusy(false, btn);
        }
      }
      async function init() {
        setBusy(true);
        try {
          var s = await apiCall("GET", "/api/panel/session");
          var pill = document.getElementById("sessionPill");
          if (s.ok && s.data && s.data.authenticated) {
            var u = s.data.user || {};
            if (pill) { pill.dataset.ok = "1"; pill.textContent = "Sesión OAuth2 · " + (u.globalName || u.username || "Admin"); }
            loginCard.hidden = true;
            userCard.hidden = false;
            controlsWrap.hidden = false;
            document.getElementById("uName").textContent = u.globalName || u.username || "Administrador";
            if (u.avatarUrl) document.getElementById("uAvatar").src = u.avatarUrl;
            await loadState();
          } else {
            if (pill) { pill.dataset.ok = "0"; pill.textContent = "Sesión requerida · Callback ${bot}/auth/discord/callback"; }
            loginCard.hidden = false;
            userCard.hidden = true;
            controlsWrap.hidden = true;
            show("Sesión requerida (" + s.status + ")", s.data, false);
          }
        } finally {
          setBusy(false);
        }
      }
      document.getElementById("btnReload").addEventListener("click", function () {
        loadState(this);
      });
      document.getElementById("btnSavePersona").addEventListener("click", async function () {
        var btn = this;
        setBusy(true, btn);
        try {
          var payload = {
            guildId: currentGuildId(),
            tone: document.getElementById("personaTone").value,
            frequency: document.getElementById("personaFreq").value,
            language: document.getElementById("personaLang").value
          };
          var r = await apiCall("POST", "/api/panel/bot-persona", payload);
          show("POST /api/panel/bot-persona (" + r.status + ")", r.data, r.ok);
        } finally {
          setBusy(false, btn);
        }
      });
      document.getElementById("btnSaveRadar").addEventListener("click", async function () {
        var btn = this;
        setBusy(true, btn);
        try {
          var payload = {
            guildId: currentGuildId(),
            minBatch: Number(document.getElementById("minBatch").value || 2),
            youtube: { enabled: document.getElementById("ytOn").checked, channelIds: document.getElementById("ytCh").value },
            reddit: { enabled: document.getElementById("rdOn").checked, subreddits: document.getElementById("rdSubs").value },
            x: { enabled: document.getElementById("xOn").checked, handles: document.getElementById("xHandles").value }
          };
          var r = await apiCall("POST", "/api/panel/radar-config", payload);
          show("POST /api/panel/radar-config (" + r.status + ")", r.data, r.ok);
        } finally {
          setBusy(false, btn);
        }
      });
      document.querySelectorAll("[data-api]").forEach(function (btn) {
        btn.addEventListener("click", async function () {
          var path = btn.getAttribute("data-api");
          var body = JSON.parse(btn.getAttribute("data-body") || "{}");
          body.guildId = currentGuildId();
          setBusy(true, btn);
          show("POST " + path, "Ejecutando...");
          try {
            var r = await apiCall("POST", path, body);
            show("POST " + path + " (" + r.status + ")", r.data, r.ok);
          } finally {
            setBusy(false, btn);
          }
        });
      });
      init();
    })();
  </script>
</body>
</html>`;
}
