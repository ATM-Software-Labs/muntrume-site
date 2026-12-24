<p align="center">
  <strong>MMT Sync v0.9.0 · Muntrume Motorsport</strong><br/>
  Centro de mando nativo en Rust + Tauri v2 para Windows y Linux: sincronización SHA-256 no destructiva de setups <code>.sto</code>, estrategia local, Overlays 60 Hz y captura IRSDK en Windows.
</p>

<p align="center">
  <a href="https://eu.muntru.me/overlay/"><b>Nodo EU Pro (Overlay)</b></a> ·
  <a href="https://muntru.me/app/">muntru.me/app</a> ·
  <a href="https://eu.muntru.me/garage/">Setup Vault</a> ·
  <a href="https://eu.muntru.me/terms/">Términos</a> ·
  <a href="https://eu.muntru.me/privacy/">Privacidad RGPD</a> ·
  <a href="https://eu.muntru.me/legal/">Aviso Legal</a>
</p>

<p align="center">
  <img alt="Versión" src="https://img.shields.io/badge/versi%C3%B3n-0.9.0-10B981" />
  <img alt="Tauri" src="https://img.shields.io/badge/Tauri-2.0-24C8DB?logo=tauri&logoColor=white" />
  <img alt="Rust" src="https://img.shields.io/badge/Rust-1.77+-000000?logo=rust&logoColor=white" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white" />
  <img alt="Tailwind CSS" src="https://img.shields.io/badge/Tailwind-4-06B6D4?logo=tailwindcss&logoColor=white" />
</p>

## Tabla de Contenidos

1. [Módulos Principales](#módulos-principales)
2. [Instalación Rápida (Windows 10 / 11 y Linux)](#instalación-rápida-windows-10--11-y-linux)
3. [Atajos y Modos del HUD](#atajos-y-modos-del-hud)
4. [Política de Protección de Setups (.sto)](#política-de-protección-de-setups-sto)
5. [Desarrollo](#desarrollo)
6. [Aviso Legal, Privacidad y Atribución de Marcas](#aviso-legal-privacidad-y-atribución-de-marcas)

---

## Módulos Principales

- **Centro de Mando & Vinculación Segura:** Vincula el ordenador con `muntru.me` mediante OAuth Device Flow. El token se almacena cifrado en el **Administrador de credenciales de Windows** (nunca en texto plano).
- **Sincronización Diferencial SHA-256:** Descarga únicamente los reglajes `.sto` nuevos o modificados en `Documents\iRacing\setups\<coche>\MMT\<temporada>\`, filtrando automáticamente las series Fixed.
- **Overlays Flotantes 60 Hz (`FILE_MAP_READ`):** Ventana única transparente `Always-On-Top` y `Click-Through` 100 % gratuita (MIT) con widgets modulares: Standings multiclase con 37 emblemas minimalistas de fabricantes (incluyendo FIA F4 y NASCAR), Relative, TrackMap con 22+ circuitos GPS reales, Pedales + FFB, Radar 360°, Calculadora de Combustible, Neumáticos, Delta y Spotter.
- **Sincronización en Vivo con MMT Companion (`/app/`):** Envía cada 60 s tu tiempo efectivo en pista, vueltas y sesión en vivo a tu perfil de iRacing en móvil/tablet PWA.

## Instalación rápida (Windows 10 / 11 y Linux)

```powershell
irm https://muntru.me/install.ps1 | iex
```

Linux (`.deb` / AppImage) y checksums: [docs/MMT_SYNC_LINUX.md](../docs/MMT_SYNC_LINUX.md).

También puedes descargar `.exe`, `.msi`, `.deb` o `.AppImage` desde [muntru.me/app/install/](https://muntru.me/app/install/) o [GitHub Releases](https://github.com/ATM-Software-Labs/muntrume-site/releases/latest).

## Soporte y Seguridad

- **Soporte técnico e incidencias:** `support@muntru.me` · [support.muntru.me](https://support.muntru.me/)
- **Reportar vulnerabilidad:** `security@muntru.me` · [Security Advisories](https://github.com/ATM-Software-Labs/muntrume-site/security/advisories/new)
- **Contacto general:** `info@muntru.me` · [muntru.me/contact/](https://muntru.me/contact/)
- **Puente Local (`127.0.0.1:38421`) y Protocolo `mmtsync://`:** Permite activar los overlays, desbloquear el modo edición (`F9`) o lanzar una sincronización directamente desde [muntru.me](https://muntru.me) o [muntru.me/app/](https://muntru.me/app/).
- **Analizador Local `.ibt` y Diagnóstico de Hardware:** Parseo de telemetría de iRacing en disco sin subir datos privados, calculadora de estrategia con envío `IRSDK_BROADCAST_MSG` de auto-repostaje e inspección sin parpadeos (`CREATE_NO_WINDOW`) de periféricos DirectInput y audio XAudio2.

El API es el mismo que usa la web: `https://muntrume.atrumin16.workers.dev`.

## Desarrollo

Hace falta Node 24 y Rust stable. En este árbol el frontend se puede abrir sin Windows:

```bash
cd desktop
npm ci
npm run dev
```

`npm run dev` entra en modo demostración si no está dentro de Tauri. No guarda un token en disco.

| Comando | Qué hace |
|---|---|
| `npm run check` | TypeScript estricto |
| `npm run build` | Frontend de producción |
| `cargo test --workspace` | Rutas, diff, `.ibt`, combustible |
| `cargo clippy --workspace --all-targets -- -D warnings` | Lint |
| `npm run tauri dev` | Ventana nativa |

`MMT_MOCK=1` hace que el proceso Rust no llame al API. El token de esa demostración se queda en memoria.

## Secretos y la primera release

La clave pública del actualizador ya está en `src-tauri/tauri.conf.json` (`plugins.updater.pubkey`, id `E4305AF980B6D593`). La privada no se commitea.

En el repositorio hacen falta los secretos `TAURI_SIGNING_PRIVATE_KEY` (el contenido de `mmt-sync.key`) y `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` (la contraseña de esa clave, o vacía si no tiene).

La primera release:

```bash
git tag desktop-v0.1.0
git push origin desktop-v0.1.0
```

El workflow publica el `.exe` de NSIS, el `.msi` y `latest.json`. No hay certificado de código: SmartScreen puede decir «editor desconocido».

## Límites

- Hay que probar la bandeja, el Credential Manager, el SDK y el instalador en un Windows con iRacing.
- Los overlays comparten una ventana para no multiplicar WebViews.
- Referencias, presencia y avisos de revisión esperan a los endpoints de `docs/backend-contract.md`.
- La comparación con VRS, setups de referencia y Grid and Go está en `docs/feature-parity.md`. La interfaz no dice que estemos a la par.

## Atajos y Modos del HUD

| Atajo / Control | Función |
|---|---|
| `F9` / `Editar Posición` | Habilita o bloquea el posicionamiento con guías magnéticas (`8px`) |
| `Alt + H` | Alterna visibilidad global de todos los overlays |
| `Click-Through` | Permite traspasar clics al simulador en modo Borderless |
| `P` / `R` | Cambia vista de escena **Pista** / **Replay** |
| `mmt-sync://overlay` | Abre el HUD nativo desde `eu.muntru.me/overlay/` |

## Política de Protección de Setups (`.sto`)

- `MMT Sync` opera en **modo 100 % no destructivo**: nunca borra ni sobrescribe archivos `.sto` existentes del piloto sin confirmación expresa.
- Los archivos `.sto` se verifican mediante SHA-256 en modo solo lectura de metadatos y se entregan «tal cual» (*as-is*) con fines orientativos.

## Volver atrás

Revertir el commit y borrar la release `desktop-v*` si se llegó a publicar. La web no embebe el instalador: quitar la tarjeta del Garage es el rollback de la página.

## Aviso Legal, Privacidad y Atribución de Marcas

- **No afiliación:** `MMT Sync` y Muntrume Motorsport son herramientas independientes de la comunidad de simracing, **sin afiliación, patrocinio ni respaldo oficial de iRacing.com Motorsport Simulations, Inc.** ni de fabricantes de automóviles. Todas las marcas pertenecen a sus respectivos propietarios.
- **Privacidad (RGPD/UE):** La telemetría IRSDK se procesa 100 % en local en el PC del usuario; nunca se venden datos personales.
- **Enlaces legales:** [Términos de Uso](https://eu.muntru.me/terms/) · [Privacidad RGPD](https://eu.muntru.me/privacy/) · [Aviso Legal](https://eu.muntru.me/legal/).
