/**
 * Muntrume AI — Mini-Preview Copilot Widget (v4.0 — Calm Animated Pacing, Rich Formats, ai.muntru.me Handoff)
 */
const API = (typeof location !== "undefined" && location.hostname === "ai.muntru.me")
  ? "/api/ai"
  : "https://api.muntru.me/api/ai";
const STUDIO_URL = "https://ai.muntru.me/";
const HANDOFF_KEY = "muntrume_ai_handoff";

const TIERS = [
  { id: "open", label: "1.0 Open (Gratis)" },
  { id: "lite", label: "1.0 Lite" },
  { id: "pro", label: "1.0 Pro" },
  { id: "ultra_max", label: "1.0 Ultra Max" }
];
function getAuthToken() {
  try { return localStorage.getItem("mrt_vault_token") || localStorage.getItem("mm_token") || ""; }
  catch { return ""; }
}

const CSS = `
#mmChat{--bg:#0f1114;--hd:#0a0c0e;--sf:#171a1f;--bd:rgba(255,255,255,.1);--tx:#f3f5f8;--mu:#8b94a3;--ac:#10b981;--acTx:#04130d;position:fixed;z-index:60;right:max(.9rem,env(safe-area-inset-right));bottom:max(.9rem,env(safe-area-inset-bottom));width:min(404px,calc(100vw - 1.8rem));height:min(576px,calc(100dvh - 1.8rem));display:flex;flex-direction:column;background:var(--bg);color:var(--tx);border:1px solid var(--bd);border-radius:16px;box-shadow:0 20px 54px rgba(0,0,0,.44);overflow:hidden;font:13px/1.52 system-ui,-apple-system,sans-serif;transition:width .18s ease,height .18s ease}
#mmChat.is-wide{width:min(660px,calc(100vw - 2rem));height:min(740px,calc(100dvh - 2rem))}
html.light #mmChat,html[data-theme="light"] #mmChat{--bg:#ffffff;--hd:#ffffff;--sf:#f8fafc;--bd:rgba(15,23,42,.11);--tx:#0f172a;--mu:#64748b;--ac:#059669;--acTx:#fff}
#mmChat[hidden]{display:none}
#mmChat header{display:flex;align-items:center;gap:7px;padding:8px 11px;background:var(--hd);border-bottom:1px solid var(--bd)}
#mmChat .mm-mark{width:25px;height:25px;border-radius:7px;background:rgba(16,185,129,.14);color:var(--ac);display:grid;place-items:center;flex-shrink:0}
#mmChat .mm-ttl{min-width:0}
#mmChat .mm-ttl b{display:block;font-size:12.5px;line-height:1.15;color:var(--tx)}
#mmChat .mm-tier{border:0;background:transparent;color:var(--ac);font:600 10.5px/1.15 system-ui,sans-serif;padding:0;cursor:pointer}
#mmChat .mm-ic{margin-left:auto;display:flex;align-items:center;gap:2px}
#mmChat .mm-ib{width:28px;height:28px;border:0;border-radius:7px;background:transparent;color:var(--mu);display:grid;place-items:center;cursor:pointer}
#mmChat .mm-ib:hover{background:var(--sf);color:var(--tx)}
#mmChat .mm-qnav{display:flex;flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;gap:4px;padding:6px 10px;border-bottom:1px solid var(--bd);background:var(--hd)}
#mmChat .mm-qnav::-webkit-scrollbar{display:none}
#mmChat .mm-qnav a{display:inline-flex;align-items:center;white-space:nowrap;padding:3px 8px;border-radius:999px;border:1px solid var(--bd);background:var(--sf);color:var(--tx);font-size:10.5px;font-weight:700;text-decoration:none;transition:border-color .14s,color .14s}
#mmChat .mm-qnav a:hover{border-color:var(--ac);color:var(--ac)}
#mmChat .mm-log{flex:1;overflow-y:auto;padding:11px 12px;display:flex;flex-direction:column;gap:10px;overscroll-behavior:contain}
#mmChat .mm-m{max-width:94%;padding:8px 11px;border-radius:12px;word-break:break-word;animation:mmIn .16s ease}
@keyframes mmIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
#mmChat .mm-u{align-self:flex-end;background:var(--sf);border:1px solid var(--bd);border-top-right-radius:4px;color:var(--tx)}
#mmChat .mm-a{align-self:flex-start;background:transparent;padding:4px 2px;max-width:100%;color:var(--tx)}
#mmChat .mm-a p{margin:5px 0}
#mmChat .mm-a h1,#mmChat .mm-a h2,#mmChat .mm-a h3{margin:10px 0 4px;font-size:14px;font-weight:700;color:var(--tx)}
#mmChat .mm-a ul,#mmChat .mm-a ol{padding-left:18px;margin:5px 0}
#mmChat .mm-a blockquote{margin:6px 0;padding:6px 10px;border-left:2.5px solid var(--ac);background:var(--sf);border-radius:0 8px 8px 0;color:var(--mu)}
#mmChat .mm-a a{color:var(--ac);font-weight:600;text-decoration:underline;text-underline-offset:2px}
#mmChat .mm-a a:hover{opacity:.85}
#mmChat .mm-tbl-wrap{width:100%;overflow-x:auto;-webkit-overflow-scrolling:touch;margin:8px 0;border:1px solid var(--bd);border-radius:10px;background:var(--sf)}
#mmChat .mm-a table{width:100%;border-collapse:collapse;margin:0;font-size:11.5px;line-height:1.45;border:0;word-break:normal}
#mmChat .mm-a th,#mmChat .mm-a td{padding:6px 9px;border-bottom:1px solid var(--bd);text-align:left;vertical-align:top;word-break:normal;overflow-wrap:break-word}
#mmChat .mm-a th{background:color-mix(in srgb,var(--ac) 9%,var(--sf));color:var(--ac);font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:.03em;white-space:nowrap}
#mmChat .mm-a td:first-child{font-weight:600;white-space:nowrap}
#mmChat .mm-a tbody tr:last-child td{border-bottom:0}
#mmChat .mm-a td a{white-space:nowrap}
#mmChat .mm-a pre{margin:8px 0;padding:10px;border-radius:10px;background:#0c0e12;color:#e5e7eb;overflow-x:auto;font:400 12px/1.5 ui-monospace,monospace}
#mmChat .mm-a code{font-family:ui-monospace,monospace;font-size:12px;background:var(--sf);color:var(--ac);padding:1px 5px;border-radius:4px}
#mmChat .mm-a pre code{background:transparent;color:inherit;padding:0}
#mmChat .mm-a img,#mmChat .mm-u img{max-width:200px;max-height:120px;border-radius:8px;margin-bottom:6px;display:block;border:1px solid var(--bd)}
#mmChat .mm-caret{display:inline-block;width:2px;height:1.05em;margin-left:2px;vertical-align:-.15em;background:var(--ac);border-radius:2px;animation:mmCaret .85s infinite ease-in-out}
@keyframes mmCaret{0%,100%{opacity:1}50%{opacity:.15}}
#mmChat .mm-acts{display:flex;flex-wrap:wrap;gap:5px;margin-top:7px}
#mmChat .mm-acts button{border:1px solid var(--bd);background:var(--sf);color:var(--mu);border-radius:7px;padding:3px 8px;font-size:11px;font-weight:600;cursor:pointer}
#mmChat .mm-acts button:hover{border-color:var(--ac);color:var(--tx)}
#mmChat .mm-chips{display:flex;gap:6px;padding:6px 12px;overflow-x:auto;border-top:1px solid var(--bd);background:var(--hd)}
#mmChat .mm-chips button{white-space:nowrap;font-size:11.5px;padding:5px 10px;border-radius:999px;border:1px solid var(--bd);background:var(--sf);color:var(--mu);cursor:pointer}
#mmChat .mm-chips button:hover{border-color:var(--ac);color:var(--tx)}
#mmChat .mm-attbar{display:flex;align-items:center;gap:6px;padding:6px 12px 0;font-size:11.5px;color:var(--ac)}
#mmChat .mm-attbar[hidden]{display:none}
#mmChat .mm-attbar button{border:0;background:transparent;color:var(--mu);cursor:pointer;font-weight:700}
#mmChat form{display:flex;flex-direction:column;gap:6px;padding:8px 10px calc(8px + env(safe-area-inset-bottom));border-top:1px solid var(--bd);background:var(--hd)}
#mmChat .mm-inrow{display:flex;align-items:center;gap:6px;background:var(--sf);border:1px solid var(--bd);border-radius:12px;padding:4px 6px}
#mmChat .mm-inrow:focus-within{border-color:var(--ac)}
#mmChat input[type="text"]{flex:1;min-width:0;border:0;background:transparent;color:var(--tx);font-size:14px;padding:6px;outline:none}
#mmChat .mm-tool{border:0;background:transparent;color:var(--mu);width:28px;height:28px;border-radius:7px;display:grid;place-items:center;cursor:pointer}
#mmChat .mm-tool:hover{background:rgba(127,127,127,.14);color:var(--tx)}
#mmChat .mm-tool.is-on{color:var(--ac)}
#mmChat .mm-send{border:0;border-radius:9px;width:30px;height:30px;background:var(--ac);color:var(--acTx);cursor:pointer;display:grid;place-items:center}
#mmChat .mm-send:disabled{opacity:.45;cursor:not-allowed}
#mmChat .mm-dots{display:inline-flex;align-items:center;gap:5px;color:var(--mu);font-size:12px}
#mmChat .mm-dots i{width:5px;height:5px;border-radius:50%;background:var(--ac);animation:mmd .9s infinite ease-in-out}
#mmChat .mm-dots i:nth-child(2){animation-delay:.15s}#mmChat .mm-dots i:nth-child(3){animation-delay:.3s}
@keyframes mmd{0%,80%,100%{opacity:.25}40%{opacity:1}}
@media (max-width:640px){#mmChat,#mmChat.is-wide{inset:0;width:100%;height:100dvh;border-radius:0;border:0}}
`;

let root, log, input, sendBtn, chips, attBar, attLbl, fileInput, tierSelect, webBtn, launcher;
let messages = [];
let tier = getAuthToken() ? "pro" : "open";
let webOn = true;
let streaming = false;
let pendingAtt = null;
let ctrl = null;

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function shortUrlLabel(url) {
  try {
    const u = new URL(url);
    const p = u.pathname.replace(/\/+$/, "");
    const label = u.hostname.replace(/^www\./, "") + (p && p !== "/" ? p : "");
    return label.length > 34 ? label.slice(0, 31) + "…" : label;
  } catch {
    return url.replace(/^https?:\/\//, "").replace(/\/+$/, "");
  }
}

function inlineMd(s) {
  const stash = [];
  const hold = (html) => { const idx = stash.length; stash.push(html); return `@@MM_${idx}@@`; };
  let out = String(s ?? "");
  // 1. Inline code first so URLs inside backticks stay literal
  out = out.replace(/`([^`]+)`/g, (_, code) => hold(`<code>${esc(code)}</code>`));
  // 2. Markdown links [label](https://... or /internal)
  out = out.replace(/\[([^\]]+)\]\(((?:https?:\/\/|\/)[^\s)]+)\)/g, (_, label, href) => {
    const isExt = /^https?:\/\//i.test(href);
    const attrs = isExt ? ' target="_blank" rel="noopener noreferrer"' : "";
    return hold(`<a href="${esc(href)}"${attrs}>${esc(label)}</a>`);
  });
  // 3. Angle-bracket autolinks <https://...>
  out = out.replace(/<(https?:\/\/[^\s<>]+)>/g, (_, href) =>
    hold(`<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(shortUrlLabel(href))}</a>`)
  );
  // Escape remaining raw HTML
  out = esc(out);
  // Allow safe <br> inside cells
  out = out.replace(/&lt;br\s*\/?&gt;/gi, "<br>");
  // 4. Bare URLs
  out = out.replace(/(^|[\s(])(https?:\/\/[^\s<>"')]+)/g, (_, pre, raw) => {
    const clean = raw.replace(/[.,;:!?]+$/, "");
    const trail = raw.slice(clean.length);
    return `${pre}${hold(`<a href="${esc(clean)}" target="_blank" rel="noopener noreferrer">${esc(shortUrlLabel(clean))}</a>`)}${trail}`;
  });
  // 5. Bold & italic
  out = out
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^\w*])\*([^*\n]+?)\*(?!\*)/g, "$1<em>$2</em>");
  return out.replace(/@@MM_(\d+)@@/g, (_, i) => stash[Number(i)] || "");
}

function mdToHtml(md, showCaret = false) {
  const blocks = [];
  let t = String(md || "").replace(/\r\n/g, "\n");
  t = t.replace(/```[a-zA-Z0-9_-]*\n([\s\S]*?)```/g, (_, code) => {
    const idx = blocks.length;
    blocks.push(`<pre><code>${esc(code.trim())}</code></pre>`);
    return `\n@@CB_${idx}@@\n`;
  });
  const lines = t.split("\n");
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i].trim();
    if (!ln) continue;
    if (/^@@CB_\d+@@$/.test(ln)) { out.push(ln); continue; }
    if (ln.includes("|") && i + 1 < lines.length && /^\|?[\s:|-]+\|?$/.test(lines[i + 1].trim()) && lines[i + 1].includes("-")) {
      const cells = (r) => r.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const hdr = cells(ln).map((c) => `<th>${inlineMd(c)}</th>`).join("");
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes("|")) {
        rows.push(`<tr>${cells(lines[i].trim()).map((c) => `<td>${inlineMd(c)}</td>`).join("")}</tr>`);
        i++;
      }
      i--;
      out.push(`<div class="mm-tbl-wrap"><table><thead><tr>${hdr}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`);
      continue;
    }
    if (/^#{1,3}\s+/.test(ln)) { out.push(`<h3>${inlineMd(ln.replace(/^#{1,3}\s+/, ""))}</h3>`); continue; }
    if (/^>\s?/.test(ln)) { out.push(`<blockquote>${inlineMd(ln.replace(/^>\s?/, ""))}</blockquote>`); continue; }
    if (/^[-*]\s+/.test(ln)) {
      const items = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) { items.push(`<li>${inlineMd(lines[i].trim().replace(/^[-*]\s+/, ""))}</li>`); i++; }
      i--;
      out.push(`<ul>${items.join("")}</ul>`);
      continue;
    }
    if (/^\d+\.\s+/.test(ln)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) { items.push(`<li>${inlineMd(lines[i].trim().replace(/^\d+\.\s+/, ""))}</li>`); i++; }
      i--;
      out.push(`<ol>${items.join("")}</ol>`);
      continue;
    }
    out.push(`<p>${inlineMd(ln)}</p>`);
  }
  let html = out.join("").replace(/@@CB_(\d+)@@/g, (_, idx) => blocks[Number(idx)] || "");
  if (showCaret) {
    const caret = '<span class="mm-caret" aria-hidden="true"></span>';
    html = /<\/(p|li|h3|blockquote)>\s*$/i.test(html) ? html.replace(/(<\/(?:p|li|h3|blockquote)>)\s*$/i, `${caret}$1`) : html + caret;
  }
  return html;
}

function quickExport(kind, md) {
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Muntrume AI</title><style>body{font-family:system-ui,sans-serif;max-width:780px;margin:32px auto;padding:0 20px;color:#111;line-height:1.6}table{width:100%;border-collapse:collapse;margin:12px 0}th,td{border:1px solid #ddd;padding:6px 10px;text-align:left}pre{background:#f3f4f6;padding:12px;border-radius:8px;overflow:auto}</style></head><body><h1>Muntrume AI · Nota Técnica</h1>${mdToHtml(md)}</body></html>`;
  if (kind === "pdf") {
    const iframe = document.createElement("iframe");
    iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    document.body.appendChild(iframe);
    const d = iframe.contentWindow?.document;
    if (d) {
      d.open(); d.write(html); d.close();
      setTimeout(() => { try { iframe.contentWindow.focus(); iframe.contentWindow.print(); } catch {} setTimeout(() => iframe.remove(), 2000); }, 250);
    }
  } else {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + html], { type: "application/msword" }));
    a.download = "muntrume_ai_nota.doc";
    a.click();
  }
}

function compressImg(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onerror = rej;
    r.onload = () => {
      const img = new Image();
      img.onerror = rej;
      img.onload = () => {
        const k = Math.min(1, 1200 / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        res(c.toDataURL("image/jpeg", 0.82));
      };
      img.src = r.result;
    };
    r.readAsDataURL(file);
  });
}

async function attachFile(file) {
  if (!file) return;
  if (file.type.startsWith("image/")) {
    pendingAtt = { kind: "image", name: file.name || "captura.jpg", dataUrl: await compressImg(file) };
  } else {
    pendingAtt = { kind: "text", name: file.name, text: (await file.text().catch(() => "")).slice(0, 6000) };
  }
  attLbl.textContent = `${pendingAtt.kind === "image" ? "Imagen" : "Archivo"}: ${pendingAtt.name}`;
  attBar.hidden = false;
  input.focus();
}

function renderLog() {
  log.innerHTML = "";
  if (!messages.length) {
    const b1 = document.createElement("div");
    b1.className = "mm-m mm-a";
    b1.style.cssText = "background:var(--sf);border:1px solid var(--bd);padding:9px 14px;border-radius:16px;border-top-left-radius:5px;width:fit-content;";
    b1.innerHTML = "Hola 👋";
    const b2 = document.createElement("div");
    b2.className = "mm-m mm-a";
    b2.style.cssText = "background:var(--sf);border:1px solid var(--bd);padding:10px 14px;border-radius:16px;border-top-left-radius:5px;max-width:88%;";
    b2.innerHTML = "¿En qué puedo ayudarte hoy? Pregúntame sobre <strong>setups iRacing</strong>, <strong>estrategia de carrera</strong>, <strong>MMT Sync</strong> o pega una captura con <code>Ctrl+V</code>.";
    const quick = document.createElement("div");
    quick.className = "mm-acts";
    quick.style.cssText = "margin-top:4px;gap:6px;";
    [
      { label: "Setups GT3 esta semana", prompt: "¿Qué setups GT3 recomiendas para esta semana de 2027 Season 1?" },
      { label: "Instalar MMT Sync", prompt: "¿Cómo instalo y vinculo MMT Sync para sincronizar setups y overlays 60 FPS?" },
      { label: "Special Events 2027", prompt: "¿Cuáles son los próximos iRacing Special Events de 2027?" },
    ].forEach((q) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = q.label;
      btn.style.cssText = "padding:6px 11px;border-radius:999px;font-size:12px;";
      btn.addEventListener("click", () => send(q.prompt));
      quick.appendChild(btn);
    });
    log.appendChild(b1);
    log.appendChild(b2);
    log.appendChild(quick);
    return;
  }
  messages.forEach((m, idx) => {
    const d = document.createElement("div");
    d.className = "mm-m " + (m.role === "user" ? "mm-u" : "mm-a");
    d.dataset.mmIdx = String(idx);
    if (m.role === "user") {
      d.innerHTML = (m.image ? `<img src="${esc(m.image)}" alt="Adjunto">` : "") + esc(m.content).replace(/\n/g, "<br>");
    } else {
      d.innerHTML = m.pending
        ? `<div class="mm-dots"><i></i><i></i><i></i> <span>Muntrume ${esc(tier.replace("_", " "))} preparando respuesta…</span></div>`
        : `${mdToHtml(m.content, Boolean(m.typing))}${m.typing ? "" : `<div class="mm-acts"><button type="button" data-c="${idx}">Copiar</button><button type="button" data-d="${idx}">DOC</button><button type="button" data-p="${idx}">PDF</button><button type="button" data-f="${idx}">Abrir Studio</button></div>`}`;
    }
    log.appendChild(d);
  });
  log.scrollTop = log.scrollHeight;
}

function openInFullStudio() {
  const cleanMsgs = messages.filter((m) => !m.pending).map(({ role, content, modelBrand }) => ({ role, content, modelBrand }));
  try {
    if (cleanMsgs.length) {
      localStorage.setItem(HANDOFF_KEY, JSON.stringify({ tier, messages: cleanMsgs }));
    }
  } catch {}
  let target = STUDIO_URL;
  try {
    if (cleanMsgs.length) {
      const payload = JSON.stringify({ tier, messages: cleanMsgs.slice(-6) });
      if (payload.length < 3200) {
        const b64 = btoa(unescape(encodeURIComponent(payload))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
        target = `${STUDIO_URL}#handoff=${b64}`;
      }
    }
  } catch {}
  window.location.href = target;
}

async function send(raw) {
  const txt = String(raw || "").trim();
  if ((!txt && !pendingAtt) || streaming) return;
  const att = pendingAtt;
  pendingAtt = null;
  attBar.hidden = true;
  input.value = "";
  chips.hidden = true;

  messages.push({ role: "user", content: txt || "Analiza esta imagen.", image: att?.kind === "image" ? att.dataUrl : undefined });
  const bot = { role: "assistant", content: "", pending: true, typing: true, modelBrand: `Muntrume ${TIERS.find((x) => x.id === tier)?.label || "1.0 Pro"}` };
  messages.push(bot);
  renderLog();

  streaming = true; sendBtn.disabled = true;
  ctrl = new AbortController();

  let targetText = "";
  let shownText = "";
  let netDone = false;
  let rafId = null;
  let lastTs = 0;
  let lastPaint = 0;
  let carry = 0;
  let resolveReveal;
  const revealDone = new Promise((r) => { resolveReveal = r; });

  const paintLive = (withCaret) => {
    const node = log.querySelector(`[data-mm-idx="${messages.length - 1}"]`);
    if (node) {
      node.innerHTML = mdToHtml(shownText, withCaret);
      if (log.scrollHeight - log.scrollTop - log.clientHeight < 120) log.scrollTop = log.scrollHeight;
    }
  };

  const tick = (ts) => {
    rafId = null;
    const dt = lastTs ? Math.min(80, Math.max(8, ts - lastTs)) : 16;
    lastTs = ts;
    if (shownText.length < targetText.length) {
      const backlog = targetText.length - shownText.length;
      const cps = backlog > 1200 ? 90 : 44;
      carry += (cps * dt) / 1000;
      const take = Math.floor(carry);
      if (take > 0) {
        carry -= take;
        shownText = targetText.slice(0, Math.min(targetText.length, shownText.length + take));
        bot.content = shownText;
        bot.pending = false;
        if (ts - lastPaint >= 45 || shownText.length >= targetText.length) {
          lastPaint = ts;
          paintLive(true);
        }
      }
    }
    if (netDone && shownText.length >= targetText.length) {
      resolveReveal();
      return;
    }
    rafId = requestAnimationFrame(tick);
  };

  const kick = () => { if (!rafId) { lastTs = performance.now(); rafId = requestAnimationFrame(tick); } };

  try {
    const tok = getAuthToken();
    const effectiveTier = tok ? tier : "open";
    const reqPayload = (useTier) => ({
      prompt: txt || "Analiza esta captura de pantalla.",
      tier: useTier,
      mode: "team",
      web_search: useTier === "open" ? false : webOn,
      chat_history: messages.slice(0, -2).slice(-6).map((m) => ({ role: m.role, content: m.content })),
      stream: true,
      image: useTier !== "open" && att?.kind === "image" ? att.dataUrl : undefined,
      attachment_name: att?.kind === "text" ? att.name : undefined,
      attachment_text: att?.kind === "text" ? att.text : undefined
    });
    const reqHeaders = { "Content-Type": "application/json" };
    if (tok) reqHeaders["Authorization"] = `Bearer ${tok}`;
    let res = await fetch(API, {
      method: "POST",
      headers: reqHeaders,
      signal: ctrl.signal,
      body: JSON.stringify(reqPayload(effectiveTier))
    });
    if ((res.status === 401 || res.status === 403) && effectiveTier !== "open") {
      tier = "open";
      if (tierSelect) tierSelect.value = "open";
      res = await fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: ctrl.signal,
        body: JSON.stringify(reqPayload("open"))
      });
    }
    if (!res.ok) {
      const errJ = await res.json().catch(() => ({}));
      throw new Error(errJ.error || "No pude conectar ahora mismo.");
    }
    const cType = (res.headers.get("content-type") || "").toLowerCase();
    if (cType.includes("event-stream") && res.body) {
      const reader = res.body.getReader(), dec = new TextDecoder();
      let buf = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n"); buf = lines.pop() || "";
        for (const ln of lines) {
          const l = ln.trim(); if (!l.startsWith("data:")) continue;
          const d = l.slice(5).trim(); if (d === "[DONE]") break;
          try {
            const j = JSON.parse(d);
            const delta = j.content || j.token || j.delta || j.choices?.[0]?.delta?.content || "";
            if (delta) { targetText += delta; kick(); }
          } catch {}
        }
      }
      netDone = true;
      kick();
      await revealDone;
    } else {
      const j = await res.json().catch(() => ({}));
      targetText = j.markdown || j.answer || j.result || "Sin respuesta.";
      netDone = true;
      kick();
      await revealDone;
    }
  } catch {
    if (rafId) cancelAnimationFrame(rafId);
    bot.pending = false;
    bot.content = bot.content || "No pude conectar ahora mismo. Prueba a abrir Muntrume AI Studio (ai.muntru.me) o reintenta.";
  } finally {
    bot.pending = false;
    bot.typing = false;
    streaming = false; sendBtn.disabled = false;
    renderLog();
    input.focus();
  }
}

function build() {
  const st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
  root = document.createElement("section");
  root.id = "mmChat"; root.setAttribute("role", "dialog"); root.setAttribute("aria-label", "Muntrume AI Copilot"); root.hidden = true;

  root.innerHTML = `
    <header>
      <div class="mm-mark" aria-hidden="true"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg></div>
      <div class="mm-ttl">
        <b data-i18n="ai.widget.title">Muntrume AI</b>
        <select id="mmTierSel" class="mm-tier" aria-label="Modelo Muntrume" data-i18n-aria="ai.widget.model">
          ${TIERS.map((t) => `<option value="${t.id}" ${t.id === tier ? "selected" : ""}>Muntrume ${t.label}</option>`).join("")}
        </select>
      </div>
      <div class="mm-ic">
        <button type="button" id="mmWideBtn" class="mm-ib" title="Ampliar vista previa" data-i18n-title="ai.widget.wide"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg></button>
        <button type="button" id="mmFullBtn" class="mm-ib" title="Abrir en ai.muntru.me" data-i18n-title="ai.widget.full"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg></button>
        <button type="button" id="mmResetBtn" class="mm-ib" title="Nueva conversación" data-i18n-title="ai.widget.reset"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg></button>
        <button type="button" id="mmCloseBtn" class="mm-ib" title="Cerrar" data-i18n-title="ai.widget.close"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>
      </div>
    </header>
    <nav class="mm-qnav" aria-label="Accesos rápidos Muntrume" data-i18n-aria="ai.widget.quick">
      <a href="https://support.muntru.me/" target="_blank" rel="noopener noreferrer" data-i18n="ai.widget.support">Soporte</a>
      <a href="https://support.muntru.me/requests/new" target="_blank" rel="noopener noreferrer" data-i18n="ai.widget.ticket">Abrir ticket</a>
      <a href="https://docs.muntru.me/" target="_blank" rel="noopener noreferrer" data-i18n="ft.docs">Docs</a>
      <a href="https://muntru.me/garage/">Garage</a>
      <a href="https://muntru.me/app/">MMT Sync</a>
      <a href="https://muntru.me/contact/" data-i18n="ft.l.contact">Contacto</a>
    </nav>
    <div id="mmLog" class="mm-log" role="log" aria-live="polite"></div>
    <div id="mmChips" class="mm-chips">
      <button type="button" data-chip="Dame ajustes rápidos en tabla para reducir subviraje en GT3." data-i18n="ai.widget.chip.setup">Setup GT3</button>
      <button type="button" data-chip="Calcula combustible para 45 min GT3 (2.9 L/vuelta, 2:17)." data-i18n="ai.widget.chip.strategy">Estrategia</button>
      <button type="button" data-chip="¿Cómo funciona Smart Auto-Fuel Pro en MMT Sync?" data-i18n="ai.widget.chip.fuel">Auto-Fuel Pro</button>
      <button type="button" data-chip="¿Cómo abro un ticket de soporte o recupero mi cuenta con Muntrume Guard?" data-i18n="ai.widget.support">Soporte</button>
      <button type="button" data-chip="¿Qué guías hay en docs.muntru.me y qué incluye el calendario 2027?" data-i18n="ai.widget.chip.docs">Docs y Calendario</button>
    </div>
    <div id="mmAttBar" class="mm-attbar" hidden><span id="mmAttLbl"></span><button type="button" id="mmAttClear">×</button></div>
    <form id="mmForm" autocomplete="off">
      <input type="file" id="mmFile" hidden accept="image/png,image/jpeg,image/webp,.txt,.md,.csv,.json,.js,.ts,.py,.sto" />
      <div class="mm-inrow">
        <button type="button" id="mmPlusBtn" class="mm-tool" title="Adjuntar archivo o imagen (o Ctrl+V)" data-i18n-title="ai.widget.attach"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg></button>
        <button type="button" id="mmWebBtn" class="mm-tool is-on" title="Búsqueda web en vivo" data-i18n-title="ai.widget.web"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg></button>
        <input type="text" id="mmInput" placeholder="Pregunta o pega una captura (Ctrl+V)…" maxlength="2000" data-i18n-placeholder="ai.widget.placeholder" />
        <button type="submit" id="mmSend" class="mm-send" aria-label="Enviar" data-i18n-aria="ai.send"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg></button>
      </div>
    </form>
  `;
  document.body.appendChild(root);
  try { if (window.muntruI18n && typeof window.muntruI18n.refresh === "function") window.muntruI18n.refresh(root); } catch (e) {}

  log = root.querySelector("#mmLog");
  input = root.querySelector("#mmInput");
  sendBtn = root.querySelector("#mmSend");
  chips = root.querySelector("#mmChips");
  attBar = root.querySelector("#mmAttBar");
  attLbl = root.querySelector("#mmAttLbl");
  fileInput = root.querySelector("#mmFile");
  tierSelect = root.querySelector("#mmTierSel");
  webBtn = root.querySelector("#mmWebBtn");

  tierSelect.addEventListener("change", () => { tier = tierSelect.value; });
  root.querySelector("#mmWideBtn").addEventListener("click", () => { root.classList.toggle("is-wide"); });
  root.querySelector("#mmFullBtn").addEventListener("click", openInFullStudio);
  root.querySelector("#mmResetBtn").addEventListener("click", () => { if (ctrl) ctrl.abort(); messages = []; chips.hidden = false; renderLog(); input.focus(); });
  root.querySelector("#mmCloseBtn").addEventListener("click", close);
  root.querySelector("#mmPlusBtn").addEventListener("click", () => fileInput.click());
  root.querySelector("#mmAttClear").addEventListener("click", () => { pendingAtt = null; attBar.hidden = true; });
  fileInput.addEventListener("change", (e) => { if (e.target.files?.[0]) attachFile(e.target.files[0]); e.target.value = ""; });
  webBtn.addEventListener("click", () => { webOn = !webOn; webBtn.classList.toggle("is-on", webOn); });
  root.querySelector("#mmForm").addEventListener("submit", (e) => { e.preventDefault(); send(input.value); });

  chips.addEventListener("click", (e) => {
    const b = e.target.closest("[data-chip]");
    if (b) send(b.dataset.chip);
  });

  log.addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;
    if (btn.dataset.c != null) { navigator.clipboard.writeText(messages[Number(btn.dataset.c)]?.content || ""); btn.textContent = "Copiado"; setTimeout(() => { btn.textContent = "Copiar"; }, 1200); }
    else if (btn.dataset.d != null) quickExport("doc", messages[Number(btn.dataset.d)]?.content || "");
    else if (btn.dataset.p != null) quickExport("pdf", messages[Number(btn.dataset.p)]?.content || "");
    else if (btn.dataset.f != null) openInFullStudio();
  });

  root.addEventListener("paste", (e) => {
    for (const item of e.clipboardData?.items || []) {
      if (item.type?.startsWith("image/")) { attachFile(item.getAsFile()); break; }
    }
  });

  renderLog();
}

function onKey(e) { if (e.key === "Escape" && root && !root.hidden) { e.preventDefault(); close(); } }

export function open(btn) {
  launcher = btn;
  if (!root) build();
  root.hidden = false;
  btn.setAttribute("aria-expanded", "true");
  btn.parentElement.hidden = true;
  document.addEventListener("keydown", onKey);
  requestAnimationFrame(() => input.focus());
}

function close() {
  document.removeEventListener("keydown", onKey);
  root.hidden = true;
  if (launcher) {
    launcher.parentElement.hidden = false;
    launcher.setAttribute("aria-expanded", "false");
    launcher.focus();
  }
}
