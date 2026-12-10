#!/usr/bin/env node
/**
 * Generates crisp 1200x630 OpenGraph / Twitter Card PNG images in public/og/
 * with dark telemetry/engineering aesthetic (zero text over photos, zero filler).
 */

import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const OUT_DIR = path.join(process.cwd(), "public", "og");
fs.mkdirSync(OUT_DIR, { recursive: true });

const CARDS = [
  {
    file: "default.png",
    kicker: "MUNTRUME MOTORSPORT · MMT SYNC",
    title: "Ingeniería & Telemetría",
    title2: "para iRacing",
    subtitle: "Setup Vault (.sto) · Overlays 60 Hz · Calendario 2027 Season 1 · Nodo EU Pro",
    pills: ["60 Hz IRSDK", "100% No Destructivo", "AWS eu-north-1"],
    footer: "muntru.me  ·  eu.muntru.me",
  },
  {
    file: "calendar-2027s1.png",
    kicker: "IRACING · 2027 SEASON 1 · INICIO 15 DIC 2026",
    title: "Calendario Oficial",
    title2: "Road & Formula",
    subtitle: "69 series oficiales · 12 semanas · Paul Ricard W3 · Consenso BoP r/iRacing",
    pills: ["Sports Car & Formula", "0 Óvalos", "BoP r/iRacing"],
    footer: "eu.muntru.me/calendar  ·  muntru.me/calendar",
  },
  {
    file: "setups.png",
    kicker: "2027 SEASON 1 · CATÁLOGO ESTÁTICO (.STO)",
    title: "Setups Provisionales",
    title2: "GT3 & IMSA (W01–W12)",
    subtitle: "2.403 bases provisionales listas por circuito y semana · Protección total .sto",
    pills: ["GT3 & IMSA", "Modo No Destructivo", "0 Consumo D1"],
    footer: "eu.muntru.me/setups  ·  muntru.me/setups",
  },
  {
    file: "overlay.png",
    kicker: "MMT SYNC · RENDERIZADOR NATIVO 60 HZ",
    title: "Overlays Reales",
    title2: "Sin Suscripciones",
    subtitle: "Standings · Relative · Track Map · Radar 3-Wide · Fuel & Pit Strategy · Pedales",
    pills: ["IRSDK 60 Hz", "Borderless Ready", "Puente mmt-sync://"],
    footer: "eu.muntru.me/overlay  ·  muntru.me/overlay",
  },
  {
    file: "garage.png",
    kicker: "MUNTRUME MOTORSPORT · DORSAL #16",
    title: "Setup Vault",
    title2: "& Garage Oficial",
    subtitle: "Catálogo completo .sto · Comparador profundo lado a lado en Nodo EU Pro",
    pills: ["Comparador EU Pro", "SHA-256 Sync", "Skins Studio"],
    footer: "eu.muntru.me/garage  ·  muntru.me/garage",
  },
];

function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function buildSvg(c) {
  const pillEls = c.pills
    .map((label, idx) => {
      const x = 84 + idx * 242;
      return `
        <rect x="${x}" y="438" width="224" height="40" rx="20" fill="rgba(16,185,129,0.12)" stroke="rgba(16,185,129,0.42)" stroke-width="1.5"/>
        <text x="${x + 112}" y="464" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="700" fill="#34d399">${esc(label)}</text>
      `;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#070a10"/>
        <stop offset="100%" stop-color="#0e1624"/>
      </linearGradient>
      <radialGradient id="glow" cx="85%" cy="22%" r="55%">
        <stop offset="0%" stop-color="rgba(16,185,129,0.22)"/>
        <stop offset="100%" stop-color="rgba(16,185,129,0)"/>
      </radialGradient>
      <pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse">
        <path d="M 48 0 L 0 0 0 48" fill="none" stroke="rgba(148,163,184,0.07)" stroke-width="1"/>
      </pattern>
    </defs>

    <rect width="1200" height="630" fill="url(#bg)"/>
    <rect width="1200" height="630" fill="url(#grid)"/>
    <rect width="1200" height="630" fill="url(#glow)"/>

    <!-- Top emerald telemetry bar -->
    <rect x="0" y="0" width="1200" height="6" fill="#10b981"/>

    <!-- Subtle decorative telemetry curves (right side) -->
    <path d="M 760 520 C 830 430, 880 340, 950 360 C 1015 380, 1060 220, 1140 185" fill="none" stroke="rgba(16,185,129,0.38)" stroke-width="4" stroke-linecap="round"/>
    <path d="M 760 545 C 845 480, 900 410, 965 425 C 1030 440, 1075 300, 1140 265" fill="none" stroke="rgba(56,189,248,0.24)" stroke-width="2.5" stroke-linecap="round"/>
    <circle cx="1140" cy="185" r="7" fill="#10b981"/>
    <circle cx="1140" cy="185" r="16" fill="rgba(16,185,129,0.2)"/>

    <!-- Main frame border -->
    <rect x="36" y="36" width="1128" height="558" rx="22" fill="rgba(11,16,26,0.55)" stroke="rgba(148,163,184,0.18)" stroke-width="1.5"/>

    <!-- Kicker pill -->
    <rect x="84" y="86" width="540" height="36" rx="18" fill="rgba(16,185,129,0.14)" stroke="rgba(16,185,129,0.38)" stroke-width="1.2"/>
    <circle cx="106" cy="104" r="5" fill="#10b981"/>
    <text x="122" y="110" font-family="Consolas, monospace" font-size="15" font-weight="700" letter-spacing="1.5" fill="#34d399">${esc(c.kicker)}</text>

    <!-- Title -->
    <text x="84" y="218" font-family="Segoe UI, Arial, sans-serif" font-size="70" font-weight="800" fill="#f8fafc">${esc(c.title)}</text>
    <text x="84" y="298" font-family="Segoe UI, Arial, sans-serif" font-size="70" font-weight="800" fill="#10b981">${esc(c.title2)}</text>

    <!-- Subtitle -->
    <text x="84" y="368" font-family="Segoe UI, Arial, sans-serif" font-size="24" font-weight="500" fill="#cbd5e1">${esc(c.subtitle)}</text>

    <!-- Feature pills -->
    ${pillEls}

    <!-- Bottom bar -->
    <line x1="84" y1="518" x2="1116" y2="518" stroke="rgba(148,163,184,0.18)" stroke-width="1.2"/>
    <text x="84" y="558" font-family="Consolas, monospace" font-size="18" font-weight="700" fill="#94a3b8">${esc(c.footer)}</text>
    <text x="1116" y="558" text-anchor="end" font-family="Consolas, monospace" font-size="16" font-weight="700" fill="#64748b">MMT · BARCELONA · #16</text>
  </svg>`;
}

for (const card of CARDS) {
  const svg = Buffer.from(buildSvg(card));
  const outPath = path.join(OUT_DIR, card.file);
  await sharp(svg).png({ compressionLevel: 9 }).toFile(outPath);
  const stat = fs.statSync(outPath);
  console.log(`[og] Generated ${card.file} (${(stat.size / 1024).toFixed(1)} KB · 1200x630)`);
}
