# Manifiesto Versionado de Setups (`setups-manifest.json`) y Sincronización Segura a iRacing

Especificación técnica y protocolo operativo para el control de integridad, compatibilidad (`carId` / `trackId` / `condition`) y despliegue sin pérdida de ediciones locales hacia `Documents/iRacing/setups/<carId>/`.

---

## 1. Arquitectura y Garantías Invariantes

1. **Inmutabilidad de origen:** Ningún script modifica, renombra ni elimina archivos `.sto` del repositorio (`public/setups/**`) ni altera `workers/muntru-bot/muntru-bot.wrangler.jsonc`.
2. **Cero lecturas D1 (`d1Reads: 0`):** Validación y sincronización 100 % locales y deterministas.
3. **Versionado SemVer + Digest global:**
   - `schemaVersion`: versión estructural del esquema (`2.0.0`).
   - `manifestVersion`: versión de publicación del paquete de setups (ej. `2027.1.0`).
   - `manifestSha256`: hash SHA-256 canónico agregado sobre todas las entradas ordenadas (detecta cualquier alteración del manifiesto).
4. **Integridad por archivo:** Cada entrada declara `sizeBytes` (límite de seguridad `<= 1 MiB`) y `sha256` (64 caracteres hexadecimales en minúsculas) verificados antes de escribir en destino.
5. **Protección estricta de ediciones locales:**
   - El estado de última sincronización se guarda en `Documents/iRacing/.mmt-setups-sync-state.json` (fuera de `setups/` para no ensuciar el selector de garaje de iRacing).
   - Los respaldos se guardan en `Documents/iRacing/MMT Sync backups/<YYYYMMDD-HHMMSS>/<carId>/` verificando el SHA-256 de la copia antes de tocar el destino.
   - Por defecto (`--dry-run` sin `--apply`, y `--on-conflict skip` incluso con `--apply`), **nunca se pisa un `.sto` editado en el garaje local**.

---

## 2. Reglas de Compatibilidad (`carId` / `trackId` / `condition`)

| Campo | Formato canónico | Ejemplo | Regla de validación |
| :--- | :--- | :--- | :--- |
| `carId` | Carpeta nativa de iRacing bajo `Documents/iRacing/setups/<carId>/` | `ferrari296gt3`, `porsche992rgt3`, `acuraarx06gtp` | Debe existir en `compatibility.cars`, sin `..` ni separadores de ruta (`/`, `\`). Acepta alias `carSlug` (`ferrari-296-gt3`) resolviéndolo al `carId` canónico. |
| `trackId` | Slug kebab-case canónico del circuito | `circuit-de-spa-francorchamps`, `watkins-glen-international` | Debe existir en `compatibility.tracks` y coincidir exactamente con el circuito del setup. |
| `condition` | `dry` \| `wet` \| `mixed` | `dry` | Un setup `dry` solo valida para `dry`; un setup `wet` valida para `wet` y `mixed`; un setup `mixed` valida para `mixed`, `wet` y `dry`. |

---

## 3. Comandos Operativos

```powershell
# 1. Regenerar setups-manifest.json (lectura pura sobre public/setups/2027-s1)
npm run setups:manifest:build

# 2. Verificar esquema, rutas y todos los checksums SHA-256 en disco
npm run setups:manifest:verify

# 3. Comprobar compatibilidad carId / trackId / condition antes de un stint
node scripts/setups-manifest.mjs --check-compat --car ferrari296gt3 --track circuit-de-spa-francorchamps --condition dry

# 4. Simulación segura (DRY-RUN, 0 escrituras en Documents/iRacing/setups)
node scripts/sync-setups-safe.mjs --car ferrari296gt3 --track circuit-de-spa-francorchamps --condition dry

# 5. Sincronización real protegiendo ediciones locales (omite conflictos con aviso)
node scripts/sync-setups-safe.mjs --car ferrari296gt3 --apply

# 6. Sincronización interactiva o conservando ambos archivos en caso de edición local
node scripts/sync-setups-safe.mjs --car ferrari296gt3 --apply --interactive
node scripts/sync-setups-safe.mjs --car ferrari296gt3 --apply --on-conflict keep-both
```

---

## 4. Checklist de Sincronización Segura (Pre-Stint / Endurance)

- [ ] **Paso 1 — Verificar integridad del repositorio:** Ejecutar `npm run setups:manifest:verify` y confirmar `"ok": true`, `"missingFiles": []` y `"checksumMismatches": []`.
- [ ] **Paso 2 — Validar compatibilidad del evento:** Ejecutar `--check-compat` con el `carId`, `trackId` y `condition` (`dry`/`wet`/`mixed`) previstos en el parte meteorológico oficial de la sesión.
- [ ] **Paso 3 — Cerrar garaje activo o guardar cambios propios:** Si tienes iRacing abierto con ajustes de stint sin guardar en el garaje, guárdalos primero con sufijo propio (ej. `_STINT1_ALBERTO.sto`) o deja que el guardián detecte el cambio local.
- [ ] **Paso 4 — Ejecutar `DRY-RUN` previo:** Lanzar `node scripts/sync-setups-safe.mjs --car <carId>` sin `--apply` y revisar las acciones (`would_install_new`, `up_to_date`, `conflict_skipped_local_edit`).
- [ ] **Paso 5 — Aplicar sincronización (`--apply`):**
  - Si aparece `[AVISO EDICIÓN LOCAL PROTEGIDA]`, decidir explícitamente:
    - Mantener tu setup intacto e instalar el oficial en paralelo: `--on-conflict keep-both` (crea `<setup>.mmt-<manifestVersion>.sto`).
    - Respaldar tu edición verificada por SHA-256 en `Documents/iRacing/MMT Sync backups/<timestamp>/<carId>/` y actualizar: `--on-conflict backup-overwrite`.
- [ ] **Paso 6 — Confirmación en garaje de iRacing:** Abrir `Garage > My Setups`, cargar el `.sto` sincronizado, verificar presiones en frío, combustible (`Fuel Level`), `Brake Bias` y `Notes` antes de pulsar `Grid`.
