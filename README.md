<p align="center">
  <img src="docs/banner.webp" alt="Muntrume Motorsport (MMT), equipo de iRacing de Sant Andreu, Barcelona" width="100%" />
</p>

<p align="center">
  <strong>Web oficial de Muntrume Motorsport (MMT), equipo de sim racing en iRacing de Sant Andreu, Barcelona.</strong><br/>
  <em>Official website of Muntrume Motorsport (MMT), an iRacing sim-racing team from Sant Andreu, Barcelona.</em>
</p>

<p align="center">
  <a href="https://muntru.me"><b>muntru.me</b></a> ·
  <a href="https://muntru.me/app/">MMT Sync</a> ·
  <a href="https://muntru.me/overlay/">HUD 60Hz</a> ·
  <a href="https://muntru.me/overlay/brands/">Logos SVG</a> ·
  <a href="https://muntru.me/garage/">Garage (.sto)</a> ·
  <a href="https://ai.muntru.me/">Muntrume AI</a> ·
  <a href="https://support.muntru.me/">Soporte</a> ·
  <a href="https://docs.muntru.me/">Docs</a>
</p>

<p align="center">
  <a href="https://github.com/ATM-Software-Labs/muntrume-site/actions/workflows/deploy.yml"><img alt="Deploy" src="https://github.com/ATM-Software-Labs/muntrume-site/actions/workflows/deploy.yml/badge.svg" /></a>
  <a href="https://github.com/ATM-Software-Labs/muntrume-site/actions/workflows/desktop-ci.yml"><img alt="Desktop CI" src="https://github.com/ATM-Software-Labs/muntrume-site/actions/workflows/desktop-ci.yml/badge.svg" /></a>
  <img alt="Astro" src="https://img.shields.io/badge/Astro-7-BC52EE?logo=astro&logoColor=white" />
  <img alt="Tauri" src="https://img.shields.io/badge/Tauri-2.0-24C8DB?logo=tauri&logoColor=white" />
  <img alt="Rust" src="https://img.shields.io/badge/Rust-Native%2060Hz-000000?logo=rust&logoColor=white" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white" />
  <img alt="Tailwind CSS" src="https://img.shields.io/badge/Tailwind-4-06B6D4?logo=tailwindcss&logoColor=white" />
  <a href="LICENSE"><img alt="Licencia" src="https://img.shields.io/badge/licencia-Uso%20Interno%20MMT-EF4444" /></a>
</p>

> **Aviso de propiedad intelectual:** Este repositorio es de **Muntrume Motorsport (MMT)**. Consulta [LICENSE](LICENSE), [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md), [/legal/](https://eu.muntru.me/legal/), [/terms/](https://eu.muntru.me/terms/) y [/privacy/](https://eu.muntru.me/privacy/).

## Tabla de Contenidos

1. [Capturas](#capturas)
2. [Arquitectura del Sistema](#arquitectura-del-sistema)
3. [Instalación y Uso Rápido](#instalación-y-uso-rápido)
4. [Atajos y Modos del HUD](#atajos-y-modos-del-hud)
5. [Política de Protección de Setups (.sto)](#política-de-protección-de-setups-sto)
6. [Ecosistema Muntrume Motorsport](#ecosistema-muntrume-motorsport)
7. [Despliegue y Comandos](#despliegue)
8. [Soporte, Contacto y Canales Oficiales](#soporte-contacto-y-canales-oficiales)
9. [Aviso Legal, Privacidad y Atribución de Marcas](#aviso-legal-privacidad-y-atribución-de-marcas)

---

## Arquitectura del Sistema

| Capa | Plataforma | Dominio | Función principal |
|---|---|---|---|
| **Web Estática Global** | GitHub Pages (Astro 7) | `muntru.me` | Portal principal, calendario **2027 Season 1**, `/bop/` multimarca (>3 marcas) y documentación |
| **Nodo Europeo Pro** | AWS Amplify (`eu-north-1`) | `eu.muntru.me` | Caché en borde (`customHttp.yml`), respaldo estático (`.omega/.amplify/static/`), `/overlay` y JSONs estáticos (`0` D1) |
| **Muntru Bot & Panel** | Cloudflare Workers + DO | `bot.muntru.me` | Slash commands, tablas BoP en Discord, radar agrupado, almacenamiento en DO JSON (`0` lecturas nuevas a D1) y `/panel` con Discord OAuth2 |
| **App Nativa Windows** | Tauri v2 + Rust (`desktop/`) | `MMT Sync` | Overlays transparentes 60 Hz (`FILE_MAP_READ`), sincronización SHA-256 no destructiva de `.sto` y auto-captura IRSDK |
| **Pipeline BoP Comunidad** | GitHub Actions (`0 */4 * * *`) | `/data/reddit-bop-2027s1.json` | Sincronización cada 4 h de análisis/consenso `r/iRacing` con caché local 4 h en navegador (`0` consumo D1) |

## Instalación y Uso Rápido

```bash
# Web (raíz)
npm ci
npm run dev        # Servidor local Astro
npm run build      # Genera _site/ + .omega/.amplify/static/

# App de escritorio MMT Sync (desktop/)
cd desktop
npm ci
npm run build      # TypeScript + Vite
npm run tauri dev  # Ventana nativa Windows
```

## Atajos y Modos del HUD

| Atajo / Modo | Acción |
|---|---|
| `F9` / `Editar Posición` | Activa o bloquea el arrastre magnético de widgets HUD |
| `Alt + H` | Muestra u oculta todos los overlays al instante |
| `P` / `R` | Alterna vista **Pista** / **Replay** en el simulador de escena |
| `mmt-sync://overlay` | Puente nativo desde `eu.muntru.me/overlay/` hacia la ventana transparente de `MMT Sync` |
| `Modo Rendimiento` | Desactiva blur y reduce refresco visual a 25 Hz manteniendo telemetría IRSDK a 60 Hz |

## Ahorro de Cuotas, Ventana Activa y Canales Discord

- **Cero lecturas nuevas a Cloudflare D1:** La web, `/bop/`, el calendario y `Muntru Bot` operan sobre JSON estático, respaldo en `.omega/.amplify/static/` y estado interno en Durable Objects.
- **Ventana activa (`09:00–23:00 Europe/Madrid`):** El automatismo del bot (radar agrupado y vigilancia de `#⏱️┃laps`) trabaja de `09:00` a `23:00` y entra en modo dormido de `23:00` a `09:00` para ahorrar cuota de Durable Objects; los *slash commands* (`/bop-laps` con autocompletado) y `bot.muntru.me/panel` responden bajo demanda en cualquier horario.
- **BoP multimarca (>3 fabricantes):** `muntru.me/bop/` y `/bop-laps` muestran únicamente categorías *road* multimarca (`GT3`, `GTP`, `GT4`, `TCR`), ordenadas alfabéticamente (`A–Z`) con logos, colores `#E1251B` (GT Sprint solo GT3) y `#0057B8` (IMSA), sin nombres de pilotos.
- **Visibilidad y orden de canales:**
  - `#⏱️┃laps`: público, recepción de Team Records de Garage 61.
  - `#📊┃bop-laps`: tablas BoP ordenadas `A–Z` (actualización máx. 1 vez/día solo ante récords nuevos).
  - `#📡┃live-timing`, `#🔧┃setups`, `#race-forum` (radar agrupado con *previews* activos) y `#🛠️┃bot-log` (interno).
  - Los canales de `AUTOMATED`, `RACES`, `SETUPS`, `RACE FORUM` y `COMMUNITY` nunca se privatizan automáticamente y `#general` se mantiene libre de avisos del bot.

## Política de Protección de Setups (`.sto`)

- **Modo 100 % no destructivo:** Ni los scripts de generación ni `MMT Sync` borran ni sobrescriben archivos `.sto` existentes en disco o en `Documents\iRacing\setups\`.
- **Integridad binaria:** Los `.sto` de iRacing se tratan únicamente en modo lectura/verificación SHA-256; nunca se parchean ni modifican sus bytes internos.
- **Setups provisionales 2027S1:** Se sirven como catálogo estático local (`status: "provisional-2027s1"`, 0 lecturas de Cloudflare D1).

---

## Capturas

Tomadas en [muntru.me](https://muntru.me).

| Inicio · oscuro | Inicio · claro |
|:-:|:-:|
| <img src="docs/screenshots/home-dark.webp" width="420" alt="Inicio de muntru.me en tema oscuro" /> | <img src="docs/screenshots/home-light.webp" width="420" alt="Inicio de muntru.me en tema claro" /> |

| Garage · oscuro | Garage · claro |
|:-:|:-:|
| <img src="docs/screenshots/garage-dark.webp" width="420" alt="Garage de setups en tema oscuro. La descarga pide cuenta de piloto." /> | <img src="docs/screenshots/garage-light.webp" width="420" alt="Garage de setups en tema claro. La descarga pide cuenta de piloto." /> |

## Ecosistema Muntrume Motorsport

- **Landing & Experiencia Visual:** Diseño estilo lanzamiento de hardware con pod de telemetría iRSDK en vivo a 60 FPS, Bento Grid interactivo, decodificador oficial de nomenclatura `.sto` (`MMT_COCHE_CIRCUITO_SESION_V#.sto`), motor de animaciones `motion.js` (`IntersectionObserver` con física spring + spotlight radial) y soporte completo para temas claro/oscuro y dispositivos móviles.
- **MMT Sync Desktop & Companion (`desktop/`, `/app/`):** Aplicación nativa para Windows en **Tauri v2 + Rust** (`< 15 MB RAM`, `0% GPU idle`, 100 % gratuita y MIT) que sincroniza por SHA-256 **45.057 setups `.sto`** en `Documents\iRacing\setups\`, analiza telemetría `.ibt` en local, sincroniza perfil iRacing y tiempo en pista con **MMT Companion** (móvil/tablet PWA) y renderiza **overlays transparentes a 60 Hz** (`FILE_MAP_READ`) con **22+ circuitos GPS reales** y **37 emblemas minimalistas** reutilizables en [muntru.me/overlay/brands/](https://muntru.me/overlay/brands/).
- **Garage & Setup Builder (`/garage/`, `/setup-builder/`):** Catálogo completo de archivos `.sto` por coche, circuito y temporada con diagnóstico interactivo de subviraje/sobreviraje.
- **Simulador Web de Overlays (`/overlay/`):** Previsualización interactiva en el navegador de los 9 widgets del HUD (Standings, Relative, Mapa Catmull-Rom, Pedales, Radar 360°, Fuel Calculator, Neumáticos, Delta y Spotter).
- **Muntrume AI (`/ai/` · [ai.muntru.me](https://ai.muntru.me/)):** Estudio de IA 100 % Open Source (MIT) con motores **Muntrume 1.0 Lite, Pro y Ultra Max**, comandos rápidos (`/setup`, `/strategy`, `/code`, `/slides`, `/doc`, `/mermaid`), visión por imagen, exportación de conversaciones `.md` y *Artifacts Studio* en pantalla dividida (HTML, SVG, Mermaid, Slides 16:9, CSV, Word `.doc` y PDF) con publicación permanente en `ai.muntru.me/a/<slug>`.
- **Calendario 2027 Season 1 & Store Planner (`/calendar/`):** Planificador de las 12 semanas oficiales de iRacing (solo *road*/*formula*, sin *fixed*, sin regionales y sin óvalos) con calculadora de Participation Credits y descuentos por volumen.
- **Pilotos, Noticias, Paddock y Wallpapers 4K (`/pilotos/`, `/noticias/`, `/paddock/`, `/wallpapers/`):** Plantilla oficial con telemetría de Garage 61, sala de prensa y packs de fondos 16:9 / 9:16 con sincronizador multi-monitor `0 ms`.

## Documentación Interna y Descubrimiento IA

| Recurso | Descripción |
|---|---|
| [docs/README.md](docs/README.md) | Índice central de la documentación técnica interna |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Arquitectura del ecosistema (`muntru.me`, `ai.muntru.me`, D1 y MMT Sync) |
| [docs/AI_STUDIO.md](docs/AI_STUDIO.md) | Referencia interna de Muntrume AI Studio, Markdown y Artifacts |
| [docs/SEO_AND_LLMS.md](docs/SEO_AND_LLMS.md) | Guía de SEO, JSON-LD y ficheros para IAs externas |
| [docs/EMAIL_OUTREACH.md](docs/EMAIL_OUTREACH.md) | Guía práctica de correo de contacto y difusión (texto plano, <75 palabras) |
| [docs.muntru.me](https://docs.muntru.me/) | Documentación pública oficial de Muntrume |
| [llms.txt](public/llms.txt) · [ai-knowledge.json](public/ai-knowledge.json) · [ai-openapi.json](public/ai-openapi.json) | Especificaciones legibles por buscadores, agentes RAG e IAs externas |

## Stack

| Capa | Tecnología |
|---|---|
| Web Frontend | Astro 7 · TypeScript · Tailwind CSS 4 · Canvas 60 FPS |
| Desktop App (`desktop/`) | Tauri v2 · Rust (`mmt-sync`, `mmt-sync-core`) · Windows iRSDK Shared Memory |
| Sitio estático | HTML estático en `_site/` con compresión Brotli/Gzip y CSP estricta |
| Hosting & API | **GitHub Pages** (`muntru.me`) + Cloudflare Workers API |
| CI / CD | GitHub Actions (`deploy.yml`, `desktop-ci.yml`, `desktop-release.yml`) |

## Estructura del Repositorio

```
src/pages/            landing, app, overlay, garage, setups, bop, ai, calendar, pilotos, paddock, wallpapers, noticias
src/components/       navegación, fichas de piloto, chatbot IA, calculadora de combustible y modales
src/layouts/          documento base, JSON-LD SEO, temas claro/oscuro y barra de progreso
src/lib/              catálogo del garage, pilotos, telemetría y utilidades
public/assets/        CSS (racing.css, mobile.css), motor de animaciones (motion.js), i18n y catálogo
workers/muntru-bot/   worker de Muntru Bot, Durable Object, radar, OAuth2 Discord y panel bot.muntru.me
desktop/              cliente nativo MMT Sync para Windows (Tauri v2 + Rust + TypeScript)
  ├── core/           crate Rust mmt-sync-core (hashing SHA-256, rutas seguras, parser .ibt, combustible)
  ├── src-tauri/      binario Rust Tauri v2 (iRSDK 60Hz, puente local 127.0.0.1:38421, bandeja, Credential Manager)
  └── src/            interfaz del Centro de Mando MMT, HUD Studio y analizador de sesiones
scripts/              generación de sitemap, sincronización de calendarios/setups y optimización del build
.omega/.amplify/      respaldo estático y configuración para despliegue en Amplify (0 lecturas nuevas a D1)
docs/                 documentación técnica, contratos de API y capturas
.github/workflows/    CI/CD de la web estática y compilación de instaladores Windows (.exe / .msi)
```

## Desarrollo local

El workflow de deploy usa **Node.js 24**.

```bash
git clone https://github.com/ATM-Software-Labs/muntrume-site.git && cd muntrume-site
npm ci
npm run dev
```

| Comando | Qué hace |
|---|---|
| `npm ci` | Instala las dependencias del lockfile |
| `npm run dev` | Servidor de desarrollo de Astro |
| `npm run check` | `astro check`: tipos y componentes |
| `npm run test:smoke` | Validación rápida de emojis, roster y límite `59/64` bindings |
| `npm run build` | CSS, sitio estático, sitemap, minificado y compresión. Salida en `_site/` |

En **Windows / PowerShell 5.1** (sin `&&`):

```powershell
npm ci; npm run check; npm run test:smoke
```

## Chequeo QA continuo (PowerShell 5.1 y 7+)

`scripts/qa-check.ps1` es de **solo lectura**: no modifica, no borra y no sobrescribe archivos (tampoco `.sto`). Comprueba que `studio-app.ts`, `live.rs` y `mmt-redesign.ts` no tengan diffs, que `muntru-bot.wrangler.jsonc` no pase de 64 bindings, la integridad de los packs de setups (`.zip` si existen; si no, `public/setups/`) y ejecuta `scripts/smoke-check.ps1`. La salida es solo `PASS` o `FAIL` y 3 pasos. El resumen de ala/combustible sale de `scripts/setup-fuel-aero-validate.mjs` (solo lectura, sin escribir informes). Si ese módulo no está, el resumen queda en `sin datos`.

Desde la raíz del repo, en Windows:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\qa-check.ps1
pwsh -NoProfile -File .\scripts\qa-check.ps1
npm run qa:check
```

Compatible con Windows PowerShell 5.1 y PowerShell 7+, con UTF-8 explícito y sin `??`, `&&`, `||` ni ternarios. El workflow `.github/workflows/qa-powershell.yml` repite el mismo chequeo en `windows-latest` (solo lectura, sin secretos).

## Despliegue

Cada push a `main` lanza [Deploy Static Site to GitHub Pages](.github/workflows/deploy.yml): `npm ci`, `npm run check`, `npm run build` y publicación de `_site/` en GitHub Pages. También se puede lanzar a mano (`workflow_dispatch`) y hay una republicación programada. El dominio `muntru.me` sale de `public/CNAME`.

Para volver atrás: `git revert <commit>` y push a `main`, que vuelve a desplegar. También se puede restaurar un despliegue anterior del entorno `github-pages`.

## Soporte, Contacto y Canales Oficiales

| Departamento | Correo oficial | Portal web |
|---|---|---|
| Soporte Técnico e Incidencias | `support@muntru.me` | [support.muntru.me](https://support.muntru.me/) |
| Información General y Consultas | `info@muntru.me` | [muntru.me/contact/](https://muntru.me/contact/) |
| Seguridad y Vulnerabilidades | `security@muntru.me` | [GitHub Security Advisories](https://github.com/ATM-Software-Labs/muntrume-site/security/advisories/new) |
| Departamento Legal y Privacidad (RGPD) | `legal@muntru.me` | [muntru.me/aviso-legal/](https://muntru.me/aviso-legal/) |
| Administración y Race Control | `admin@muntru.me` | [muntru.me/paddock/](https://muntru.me/paddock/) |

### Comunidad
- **Discord oficial:** [muntru.me/join](https://muntru.me/join/)
- **Garage 61:** [garage61.net/app/teams/muntrume-motorsport](https://garage61.net/app/teams/muntrume-motorsport)
- **Documentación:** [docs.muntru.me](https://docs.muntru.me/)
- **Centro de Ayuda y Tickets:** [support.muntru.me](https://support.muntru.me/)

## Contribuir

Las plantillas de issue y de pull request están en `.github/`. Antes del PR, ejecuta `npm run check` y `npm run build`. Si encuentras una vulnerabilidad, sigue [.github/SECURITY.md](.github/SECURITY.md) en lugar de abrir un issue público.

## Instalación de MMT Sync (Windows)

Puedes instalar MMT Sync de dos formas:

1. **Instalación rápida por PowerShell (recomendada):**
   Descarga la última release oficial desde GitHub y ejecuta el instalador sin bloqueos de SmartScreen:
   ```powershell
   irm https://muntru.me/install.ps1 | iex
   ```

2. **Descarga directa:**
   Descarga el instalador ejecutable `.exe` o paquete `.msi` desde [muntru.me/app/](https://muntru.me/app/) o desde [Releases](https://github.com/ATM-Software-Labs/muntrume-site/releases/latest).

## Aviso Legal, Privacidad y Atribución de Marcas

- **Independencia y marcas de terceros:** Muntrume Motorsport (`MMT`) y `MMT Sync` son herramientas independientes creadas por y para la comunidad de simracing. **No están afiliadas, patrocinadas ni respaldadas oficialmente por iRacing.com Motorsport Simulations, Inc.**, fabricantes de automóviles ni organizadores de campeonatos. Todas las marcas, nombres de coches, circuitos y logotipos pertenecen a sus respectivos propietarios y se emplean únicamente con fines identificativos y descriptivos.
- **Uso de setups `.sto` y análisis BoP:** Los setups y recomendaciones de comunidad se entregan «tal cual» (*as-is*) con fines orientativos y de entrenamiento, sin garantía de rendimiento ni responsabilidad por incidentes en pista.
- **Privacidad (RGPD/UE):** Tratamiento mínimo de datos, caché local en navegador (`localStorage`), telemetría IRSDK procesada 100 % en local en el PC del usuario y **cero venta de datos personales**.
- **Documentación legal completa:** [Aviso Legal (`/legal/`)](https://eu.muntru.me/legal/) · [Términos de Uso (`/terms/`)](https://eu.muntru.me/terms/) · [Política de Privacidad RGPD (`/privacy/`)](https://eu.muntru.me/privacy/) · [MIT](LICENSE) © 2026 Muntrume Motorsport.
