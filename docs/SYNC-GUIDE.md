# MMT Sync & Setups · Guía Técnica de Empaquetado y Verificación

Todos los scripts de soporte son compatibles con **Windows PowerShell 5.1 y PowerShell 7+** (UTF-8 explícito, sin `??`, `&&`, `||` ni ternarios).

## 1. Resolución de carpeta Documentos (ES / EN / OneDrive)

Los scripts resuelven siempre la ruta real de Documentos mediante:
1. `[Environment]::GetFolderPath("MyDocuments")` + `\iRacing\setups`
2. Fallback a `%USERPROFILE%\Documents\iRacing\setups`
3. Fallback a `%USERPROFILE%\Documentos\iRacing\setups`
4. Fallback a `%USERPROFILE%\OneDrive\Documents\iRacing\setups`

## 2. Convención y validación de packs `.zip` antes de publicar

Convención recomendada de nombre:
`MMT_<CAT>_<TRACK>_<SEASON>.zip` (ejemplo: `MMT_GT3_MONZA_2027S1.zip`).

Validación obligatoria previa a publicación (solo lectura):
```powershell
& "C:\Users\Alberto\muntrume-site\scripts\validate-setup-zip.ps1" -ZipPath "C:\ruta\MMT_GT3_MONZA_2027S1.zip"
```
Comprueba:
- Cero carpetas vacías, cero rutas absolutas ni `..`, cero temporales (`Thumbs.db`, `.DS_Store`, `__MACOSX/`, `*.tmp`).
- Cero extensiones prohibidas (`.exe`, `.bat`, `.reg`, `.tga`, `.psd`, `.dds`, `.dll`).
- Al menos un `.sto` válido (> 0 bytes) y resumen real de coches/circuitos.

## 3. Instalación en vista previa (`-DryRun`) y análisis local

- **Vista previa sin sobrescribir:**
  ```powershell
  & "C:\Users\Alberto\muntrume-site\scripts\verify-iracing-setups.ps1" -ZipPath "C:\ruta\pack.zip" -DryRun
  ```
- **Inventario CLI de solo lectura (exporta JSON sanitizado sin rutas locales ni usuarios):**
  ```powershell
  & "C:\Users\Alberto\muntrume-site\scripts\analyze-setups.ps1"
  ```
  Genera `public/data/setup-inventory-summary.json` agrupado por coche, circuito, temporada y semana, con detección SHA-256 de duplicados, carpetas vacías y aviso de coches GT3/GT4 sin setup para la semana activa.

## 4. Verificación end-to-end del ecosistema

```powershell
& "C:\Users\Alberto\muntrume-site\scripts\e2e-check.ps1"
& "C:\Users\Alberto\muntrume-site\scripts\smoke-check.ps1"
```
