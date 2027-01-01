use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;
use std::sync::OnceLock;

use futures_util::stream::{self, StreamExt};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

use mmt_sync_core::{
    file_state, hash_bytes, install_allowed, load_index, locate_mmt_file, plan_sync_cars,
    prepare_mmt_destination, save_index, toast_message, Action, IndexFile, LocalSetup, PlaceError,
    SeriesWeek, MAX_STO_BYTES,
};

use crate::api::{ApiError, ManifestFetch};
use crate::state::AppState;
use crate::settings;
use crate::sync_types;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncReport {
    pub downloaded: u32,
    pub unchanged: u32,
    pub deleted: u32,
    pub kept_retired: u32,
    pub rejected: u32,
    pub not_modified: bool,
    pub cars: Vec<String>,
    pub errors: Vec<String>,
    pub message: String,
    pub at: String,
    /// Setups que no se descargan por el filtro de tipos (siguen en el manifiesto; no se borran).
    #[serde(default)]
    pub skipped_by_type: u32,
    /// Tipos elegidos enviados al API en las descargas.
    #[serde(default)]
    pub types: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryItem {
    pub id: String,
    pub car: String,
    pub car_folder: String,
    pub track: String,
    pub season: String,
    pub kind: String,
    pub filename: String,
    pub size: u64,
    pub updated_at: String,
    pub state: String,
}

pub fn library_of(index: &IndexFile) -> Vec<LibraryItem> {
    use std::collections::HashMap;
    let local_map: HashMap<&str, &str> = index
        .files
        .iter()
        .map(|file| (file.id.as_str(), file.sha256.as_str()))
        .collect();

    index
        .manifest
        .iter()
        .map(|setup| {
            let local_sha = local_map.get(setup.id.as_str()).copied();
            let state = file_state(&setup.sha256, local_sha);
            LibraryItem {
                id: setup.id.clone(),
                car: setup.car.clone(),
                car_folder: setup.car_folder.clone(),
                track: setup.track.clone(),
                season: setup.season.clone(),
                kind: setup.kind.clone(),
                filename: setup.filename.clone(),
                size: setup.size,
                updated_at: setup.updated_at.clone(),
                state: state.as_str().into(),
            }
        })
        .collect()
}

/// Libera el bloqueo de sincronización siempre: al terminar, con error, por timeout o si la tarea se cancela.
struct SyncGuard(AppHandle);

impl Drop for SyncGuard {
    fn drop(&mut self) {
        self.0
            .state::<AppState>()
            .syncing
            .store(false, std::sync::atomic::Ordering::SeqCst);
    }
}

/// Tiempo máximo de una sincronización completa; evita estados «sincronizando» colgados.
const SYNC_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(180);

pub async fn synchronize(app: &AppHandle) -> Result<SyncReport, String> {
    let state = app.state::<AppState>();
    if state
        .syncing
        .compare_exchange(false, true, std::sync::atomic::Ordering::SeqCst, std::sync::atomic::Ordering::SeqCst)
        .is_err()
    {
        // Ejecución única: si ya hay una en curso, no se lanza otra ni se muestra como error.
        let index_path = crate::folders::app_data_dir().join("index.json");
        let index = load_index(&index_path).ok();
        return Ok(SyncReport {
            downloaded: 0,
            unchanged: 0,
            deleted: 0,
            kept_retired: 0,
            rejected: 0,
            not_modified: true,
            cars: Vec::new(),
            errors: Vec::new(),
            message: "Ya hay una sincronización en curso.".into(),
            at: index.and_then(|i| i.last_sync_rfc3339).unwrap_or_default(),
            skipped_by_type: 0,
            types: String::new(),
        });
    }
    let _guard = SyncGuard(app.clone());
    match tokio::time::timeout(SYNC_TIMEOUT, run(app)).await {
        Ok(result) => result,
        Err(_) => Err("La sincronización tardó demasiado y se detuvo. Vuelve a intentarlo.".into()),
    }
}

async fn run(app: &AppHandle) -> Result<SyncReport, String> {
    let state = app.state::<AppState>();
    let settings = settings::load()?;
    let root = std::path::PathBuf::from(&settings.setups_dir);
    if !root.is_dir() {
        return Err("Elige la carpeta de setups de iRacing.".into());
    }
    let token = state.token()?;
    let index_path = crate::folders::app_data_dir().join("index.json");
    let mut index = load_index(&index_path).map_err(|err| err.to_string())?;
    rehash_local(&root, &mut index);

    let fetched = state.api.manifest(&token, index.etag.as_deref()).await.map_err(explain)?;
    let not_modified = matches!(fetched, ManifestFetch::NotModified);
    if let ManifestFetch::Fresh { manifest, etag } = fetched {
        index.generated_at = manifest.generated_at;
        index.manifest = manifest.setups;
        index.etag = etag;
    }

    let plan = plan_sync_cars(
        &index.manifest,
        &index.files,
        settings.delete_retired,
        &settings.disabled_cars,
    );
    let manifest_tracks: HashMap<String, String> = index
        .manifest
        .iter()
        .map(|setup| (setup.id.clone(), setup.track.clone()))
        .collect();
    let mut downloaded_cars = Vec::new();
    let mut downloaded = 0u32;
    let mut errors = Vec::new();
    let mut unchanged = 0u32;
    let mut deleted = 0u32;
    let mut kept_retired = 0u32;
    let mut pending_downloads = Vec::new();
    // Filtro por tipos: solo decide qué se descarga. El manifiesto es siempre el completo,
    // así que un setup excluido sigue en el manifiesto y nunca se trata como retirado ni se borra.
    let manifest_by_id: HashMap<String, &mmt_sync_core::RemoteSetup> =
        index.manifest.iter().map(|setup| (setup.id.clone(), setup)).collect();
    let types = sync_types::types_query(&settings);
    let mut skipped_by_type = 0u32;

    for action in &plan.actions {
        match action {
            Action::Unchanged { .. } => unchanged += 1,
            Action::KeepRetired { .. } => kept_retired += 1,
            Action::Skipped { .. } => kept_retired += 1,
            Action::Download(item) => {
                if let Some(setup) = manifest_by_id.get(&item.id) {
                    if !sync_types::wanted(setup, &settings) {
                        skipped_by_type += 1;
                        continue;
                    }
                }
                let track = manifest_tracks.get(&item.id).map(String::as_str).unwrap_or("");
                let filename = item.relative.rsplit('/').next().unwrap_or(item.relative.as_str());
                if item.relative.to_ascii_lowercase().contains("fixed") {
                    continue;
                }
                let car_pairs = season_pairs_for_car(&item.car);
                let weeks: Vec<SeriesWeek<'_>> = car_pairs
                    .iter()
                    .map(|(name, track_name)| SeriesWeek { name, track: track_name })
                    .collect();
                if let Err(reason) = install_allowed(track, filename, &weeks, None) {
                    if reason == "serie fixed" {
                        continue;
                    }
                    errors.push(format!("{}: {reason}", item.relative));
                    continue;
                }
                pending_downloads.push(item.clone());
            }
            Action::Delete(item) => match remove_one(&root, &item.relative) {
                Ok(()) => {
                    index.files.retain(|file| file.id != item.id);
                    deleted += 1;
                }
                Err(err) => errors.push(format!("{}: {err}", item.relative)),
            },
        }
    }

    let mut replaced_ids: HashSet<String> = HashSet::new();
    let mut replaced_paths: HashSet<String> = HashSet::new();
    let mut new_locals: Vec<LocalSetup> = Vec::new();

    let mut download_stream = stream::iter(pending_downloads)
        .map(|item| {
            let state = &state;
            let token = &token;
            let root = &root;
            let types = &types;
            async move {
                let res = fetch_one(state, token, root, &item, types).await;
                (item, res)
            }
        })
        .buffer_unordered(8);

    while let Some((item, result)) = download_stream.next().await {
        match result {
            Ok(local) => {
                replaced_ids.insert(local.id.clone());
                replaced_paths.insert(local.relative_path.clone());
                downloaded_cars.push(item.car);
                new_locals.push(local);
                downloaded += 1;
                if downloaded.is_multiple_of(50) {
                    index.files.retain(|file| !replaced_ids.contains(&file.id) && !replaced_paths.contains(&file.relative_path));
                    index.files.append(&mut new_locals);
                    replaced_ids.clear();
                    replaced_paths.clear();
                    let _ = save_index(&index_path, &index);
                }
            }
            Err(err) => {
                if err.contains("Acceso restringido a pilotos autorizados de Muntrume Motorsport") {
                    index.files.retain(|file| !replaced_ids.contains(&file.id) && !replaced_paths.contains(&file.relative_path));
                    index.files.extend(new_locals);
                    let _ = save_index(&index_path, &index);
                    return Err(err);
                }
                errors.push(format!("{}: {err}", item.relative));
            }
        }
    }
    if !new_locals.is_empty() {
        index.files.retain(|file| !replaced_ids.contains(&file.id) && !replaced_paths.contains(&file.relative_path));
        index.files.extend(new_locals);
    }
    for rejected in &plan.rejected {
        errors.push(format!("{}: {}", rejected.id, rejected.reason));
    }

    let at = chrono::Utc::now().to_rfc3339();
    index.last_sync_rfc3339 = Some(at.clone());
    index.last_downloaded = downloaded;
    index.last_cars = unique_cars(&downloaded_cars);
    save_index(&index_path, &index).map_err(|err| err.to_string())?;
    cleanup_legacy_empty_dirs(&root);

    let message = if let Some(first) = errors.first() {
        format!("Sincronización incompleta. {first}")
    } else if downloaded == 0 && deleted == 0 {
        if kept_retired > 0 {
            format!("Todo al día. {kept_retired} setups retirados siguen en el disco.")
        } else {
            "Todo al día.".into()
        }
    } else {
        toast_message(downloaded as usize, &downloaded_cars).unwrap_or_else(|| "Sincronización hecha.".into())
    };

    if downloaded > 0 {
        if let Some(body) = toast_message(downloaded as usize, &downloaded_cars) {
            use tauri_plugin_notification::NotificationExt;
            let _ = app.notification().builder().title("MMT Sync").body(body).show();
        }
    }

    let report = SyncReport {
        downloaded,
        unchanged,
        deleted,
        kept_retired,
        rejected: plan.rejected.len() as u32,
        not_modified,
        cars: unique_cars(&downloaded_cars),
        errors,
        message,
        at,
        skipped_by_type,
        types: types.clone(),
    };

    // Push telemetry, race history, streaks, and setup sync snapshot to D1 Cloud for mobile PWA companion
    auto_discover_cached_sessions();
    let companion_payload = build_companion_payload(Some(&index));
    if let Err(err) = state.api.push_companion(&token, &companion_payload).await {
        let _ = crate::diagnostics::enqueue_pending_op(
            "companion-sync",
            "push_companion",
            companion_payload,
        );
        crate::diagnostics::log_event(
            "warn",
            "sync",
            &format!("push_companion encolado localmente por error transitorio: {}", explain(err)),
        );
    } else {
        crate::diagnostics::remove_pending_op("companion-sync");
    }

    Ok(report)
}

/// Carpeta de copias: <carpeta de iRacing>/MMT Sync backups/<AAAAMMDD-HHMMSS>/<ruta relativa>.
/// Queda fuera de setups/, así iRacing no lista las copias en el garaje.
fn backup_root(root: &Path) -> std::path::PathBuf {
    static STAMP: OnceLock<String> = OnceLock::new();
    let stamp = STAMP.get_or_init(|| chrono::Local::now().format("%Y%m%d-%H%M%S").to_string());
    root.parent().unwrap_or(root).join("MMT Sync backups").join(stamp)
}

/// Copia un .sto existente antes de sobrescribirlo o retirarlo. Nunca borra nada.
/// Devuelve Ok(None) si no hay nada que copiar (no existe, no es .sto o no es un archivo normal).
fn backup_sto(root: &Path, path: &Path) -> Result<Option<std::path::PathBuf>, String> {
    let is_sto = path
        .extension()
        .map(|ext| ext.eq_ignore_ascii_case("sto"))
        .unwrap_or(false);
    if !is_sto {
        return Ok(None);
    }
    let meta = match fs::symlink_metadata(path) {
        Ok(meta) => meta,
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(err) => return Err(err.to_string()),
    };
    if !meta.is_file() {
        return Ok(None);
    }
    let relative = match path.strip_prefix(root) {
        Ok(rel) => rel.to_path_buf(),
        Err(_) => std::path::PathBuf::from(path.file_name().unwrap_or_default()),
    };
    let dest = backup_root(root).join(relative);
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent).map_err(|err| format!("no pude crear la copia de seguridad: {err}"))?;
    }
    fs::copy(path, &dest).map_err(|err| format!("no pude crear la copia de seguridad: {err}"))?;
    Ok(Some(dest))
}

/// Escribe un archivo de forma atómica; si ya existe un .sto con contenido distinto, lo copia antes.
/// Si la copia falla, no sobrescribe.
fn write_with_backup(root: &Path, dest: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Ok(current) = fs::read(dest) {
        if current == bytes {
            return Ok(());
        }
        backup_sto(root, dest)?;
    }
    match mmt_sync_core::atomic_write(dest, bytes) {
        Ok(()) => Ok(()),
        Err(_) => crate::diagnostics::write_file_resilient(dest, bytes),
    }
}

fn mirror_to_garage61(root: &Path, relative: &str, bytes: &[u8]) {
    if !relative.to_ascii_lowercase().ends_with(".sto") {
        return;
    }
    let parts: Vec<&str> = relative.split('/').filter(|s| !s.is_empty()).collect();
    if parts.len() < 2 {
        return;
    }
    let car = parts[0];
    let mut g61_dest = root.join(car).join("Garage 61 - Muntrume Motorsport");
    for seg in &parts[1..] {
        g61_dest.push(seg);
    }
    if let Some(parent) = g61_dest.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let _ = write_with_backup(root, &g61_dest, bytes);
}

async fn fetch_one(
    state: &AppState,
    token: &str,
    root: &Path,
    item: &mmt_sync_core::Download,
    types: &str,
) -> Result<LocalSetup, String> {
    let dest = prepare_mmt_destination(root, &item.relative).map_err(|err| err.to_string())?;

    let mut local_bytes: Option<Vec<u8>> = None;
    if let Ok(b) = fs::read(&dest) {
        if b.len() as u64 == item.size && hash_bytes(&b) == item.sha256 {
            local_bytes = Some(b);
        }
    }
    if local_bytes.is_none() {
        let parts: Vec<&str> = item.relative.split('/').collect();
        if let (Some(&car), Some(&file)) = (parts.first(), parts.last()) {
            let legacy_path = root.join(car).join("MMT").join("26S4").join(file);
            if let Ok(b) = fs::read(&legacy_path) {
                if b.len() as u64 == item.size && hash_bytes(&b) == item.sha256 {
                    write_with_backup(root, &dest, &b)?;
                    // Copia antes de retirar el .sto antiguo: si falla la copia, se conserva.
                    if backup_sto(root, &legacy_path).is_ok() {
                        let _ = fs::remove_file(&legacy_path);
                    }
                    local_bytes = Some(b);
                }
            }
            if local_bytes.is_none() {
                let legacy_path2 = root.join(car).join("MMT").join(file);
                if let Ok(b) = fs::read(&legacy_path2) {
                    if b.len() as u64 == item.size && hash_bytes(&b) == item.sha256 {
                        write_with_backup(root, &dest, &b)?;
                        if backup_sto(root, &legacy_path2).is_ok() {
                            let _ = fs::remove_file(&legacy_path2);
                        }
                        local_bytes = Some(b);
                    }
                }
            }
        }
    }

    let bytes = match local_bytes {
        Some(b) => b,
        None => {
            let bytes = state.api.download_typed(token, &item.id, Some(types)).await.map_err(explain)?;
            if bytes.len() as u64 != item.size {
                return Err("el tamaño no coincide con el manifiesto".into());
            }
            if hash_bytes(&bytes) != item.sha256 {
                return Err("el sha256 no coincide con el manifiesto".into());
            }
            if bytes.len() as u64 > MAX_STO_BYTES {
                return Err("el archivo supera 1 MB".into());
            }
            write_with_backup(root, &dest, &bytes)?;
            let rel_lower = item.relative.to_ascii_lowercase();
            if rel_lower.ends_with(".blap") || rel_lower.ends_with(".olap") {
                if let Some(iracing_root) = root.parent() {
                    let lap_dir = iracing_root.join("lapfiles");
                    let file_name = item.relative.rsplit('/').next().unwrap_or("ghost.blap");
                    let lap_dest = lap_dir.join(file_name);
                    let _ = fs::create_dir_all(&lap_dir);
                    let _ = mmt_sync_core::atomic_write(&lap_dest, &bytes);
                }
            }
            bytes
        }
    };
    mirror_to_garage61(root, &item.relative, &bytes);

    Ok(LocalSetup {
        id: item.id.clone(),
        relative_path: item.relative.clone(),
        sha256: item.sha256.clone(),
        size: item.size,
    })
}

fn remove_one(root: &Path, relative: &str) -> Result<(), String> {
    let dest = match locate_mmt_file(root, relative) {
        Ok(path) => path,
        Err(PlaceError::MissingRoot) => return Ok(()),
        Err(err) => return Err(err.to_string()),
    };
    let meta = match fs::symlink_metadata(&dest) {
        Ok(meta) => meta,
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(err) => return Err(err.to_string()),
    };
    if meta.file_type().is_symlink() || meta.is_file() {
        if meta.is_file() {
            // Copia antes de retirar: si no se puede copiar, no se borra.
            backup_sto(root, &dest)?;
        }
        fs::remove_file(&dest).map_err(|err| err.to_string())?;
        if let Some(parent) = dest.parent() {
            let _ = fs::remove_dir(parent);
            if let Some(grandparent) = parent.parent() {
                let _ = fs::remove_dir(grandparent);
            }
        }
        return Ok(());
    }
    Err("no borro nada que no sea un archivo dentro de MMT".into())
}

fn prune_empty_dirs_recursive(dir: &Path) -> bool {
    let Ok(entries) = fs::read_dir(dir) else {
        return false;
    };
    let mut has_remaining = false;
    for entry in entries.flatten() {
        let p = entry.path();
        if p.is_dir() {
            if !prune_empty_dirs_recursive(&p) {
                has_remaining = true;
            }
        } else {
            has_remaining = true;
        }
    }
    if !has_remaining {
        let _ = fs::remove_dir(dir);
        return true;
    }
    false
}

fn cleanup_legacy_empty_dirs(root: &Path) {
    if let Ok(entries) = fs::read_dir(root) {
        for entry in entries.flatten() {
            let car_dir = entry.path();
            if !car_dir.is_dir() {
                continue;
            }
            for sub in ["MMT", "Garage 61 - Muntrume Motorsport"] {
                let candidate = car_dir.join(sub);
                if candidate.is_dir() {
                    let _ = prune_empty_dirs_recursive(&candidate);
                }
            }
            // Si la carpeta del coche quedó completamente vacía tras retirar setups, elimínala también.
            if let Ok(mut inner) = fs::read_dir(&car_dir) {
                if inner.next().is_none() {
                    let _ = fs::remove_dir(&car_dir);
                }
            }
        }
    }
}

fn rehash_local(root: &Path, index: &mut IndexFile) {
    for file in &mut index.files {
        let Ok(path) = locate_mmt_file(root, &file.relative_path) else {
            file.sha256.clear();
            continue;
        };
        let Ok(meta) = fs::symlink_metadata(&path) else {
            file.sha256.clear();
            continue;
        };
        if meta.file_type().is_symlink() || !meta.is_file() || meta.len() > MAX_STO_BYTES {
            file.sha256.clear();
            continue;
        }
        match fs::read(&path) {
            Ok(bytes) => {
                file.size = bytes.len() as u64;
                file.sha256 = hash_bytes(&bytes);
            }
            Err(_) => file.sha256.clear(),
        }
    }
}

fn unique_cars(cars: &[String]) -> Vec<String> {
    let mut out = Vec::new();
    for car in cars {
        let name = car.trim();
        if !name.is_empty() && !out.iter().any(|seen: &String| seen == name) {
            out.push(name.to_string());
        }
    }
    out
}

fn explain(err: ApiError) -> String {
    err.to_string()
}

#[derive(Deserialize)]
struct SeasonFile {
    #[serde(default)]
    series: Vec<SeasonSeries>,
}

#[derive(Deserialize)]
struct SeasonSeries {
    #[serde(default)]
    name: String,
    #[serde(default)]
    cars: Vec<String>,
    #[serde(default)]
    weeks: Vec<SeasonWeek>,
}

#[derive(Deserialize)]
struct SeasonWeek {
    #[serde(default)]
    track_name: String,
}

struct SeasonEntry {
    name: String,
    cars_norm: String,
    track: String,
}

fn norm_token(value: &str) -> String {
    value
        .bytes()
        .filter(u8::is_ascii_alphanumeric)
        .map(|b| b.to_ascii_lowercase() as char)
        .collect()
}

fn season_entries() -> &'static Vec<SeasonEntry> {
    static CACHE: OnceLock<Vec<SeasonEntry>> = OnceLock::new();
    CACHE.get_or_init(|| {
        let raw = include_str!("../../src/season_schedule_2026_s4.json");
        let doc: SeasonFile = serde_json::from_str(raw).unwrap_or(SeasonFile { series: Vec::new() });
        let mut entries = Vec::new();
        for series in doc.series {
            let cars_norm = norm_token(&series.cars.join(" "));
            for week in series.weeks {
                if !week.track_name.is_empty() {
                    entries.push(SeasonEntry {
                        name: series.name.clone(),
                        cars_norm: cars_norm.clone(),
                        track: week.track_name,
                    });
                }
            }
        }
        entries
    })
}

fn car_folder_aliases(car_norm: &str) -> &'static [&'static str] {
    match car_norm {
        "porsche992rgt3" => &["porsche911gt3r992", "gt3"],
        "porsche992cup" => &["porsche911gt3cup992", "porschecup"],
        "chevyvettez06rgt3" => &["chevroletcorvettez06gt3r", "corvettez06", "gt3"],
        "amvantageevogt3" => &["astonmartinvantagegt3evo", "astonmartin", "gt3"],
        "ferrari296gt3" => &["ferrari296gt3", "gt3"],
        "bmwm4gt3" => &["bmwm4gt3", "gt3"],
        "mercedesamgevogt3" | "mercedesamggt3" => &["mercedesamggt3", "gt3"],
        "lamborghinihuracangt3evo" | "lamborghinievogt3" => &["lamborghinihuracangt3", "gt3"],
        "mclaren720sgt3evo" | "mclaren720sgt3" => &["mclaren720sgt3", "gt3"],
        "audir8lmsevo2gt3" | "audir8gt3" => &["audir8lms", "gt3"],
        "fordmustanggt3" => &["fordmustanggt3", "gt3"],
        "acuransxevo22gt3" => &["acuransxgt3", "gt3"],
        "porsche963gtp" => &["porsche963gtp", "imsa"],
        "cadillacvseriesrgtp" => &["cadillacvseries", "imsa"],
        "bmwhybridv8" | "bmwmhybridv8" => &["bmwmhybridv8", "imsa"],
        "acuraarx06gtp" => &["acuraarx06", "imsa"],
        "ferrari499p" => &["ferrari499p", "imsa"],
        "dallarap217" => &["dallarap217", "lmp2"],
        "ligierjsp320" => &["ligierjsp320", "lmp3"],
        _ => &[],
    }
}

fn season_pairs_for_car(car_folder: &str) -> Vec<(&'static str, &'static str)> {
    let entries = season_entries();
    let car_norm = norm_token(car_folder);
    if !car_norm.is_empty() {
        let aliases = car_folder_aliases(&car_norm);
        let matched: Vec<(&'static str, &'static str)> = entries
            .iter()
            .filter(|e| {
                e.cars_norm.contains(&car_norm)
                    || aliases.iter().any(|alias| e.cars_norm.contains(alias))
            })
            .map(|e| (e.name.as_str(), e.track.as_str()))
            .collect();
        if !matched.is_empty() {
            return matched;
        }
    }
    entries
        .iter()
        .map(|e| (e.name.as_str(), e.track.as_str()))
        .collect()
}

fn system_time_to_rfc3339(st: std::time::SystemTime) -> String {
    let dt: chrono::DateTime<chrono::Utc> = st.into();
    dt.to_rfc3339()
}

fn epoch_ms_to_rfc3339(ms: u64) -> String {
    chrono::DateTime::from_timestamp_millis(ms as i64)
        .unwrap_or_else(chrono::Utc::now)
        .to_rfc3339()
}

/// Escanea automáticamente los archivos reales locales de iRacing:
/// - Sesiones capturadas en RAM (`%LOCALAPPDATA%\MMT Sync\sessions\`)
/// - Telemetría real `.ibt` (`Documents\iRacing\telemetry\`)
/// - Caché de vueltas `.blap` (`Documents\iRacing\lapfiles\`)
/// - Replays `.rpy` (`Documents\iRacing\replay\`)
///
/// Cero datos inventados: cualquier métrica no presente en el archivo se guarda como 0.
pub fn auto_discover_cached_sessions() {
    crate::history::prune_synthetic_entries();
    let existing = crate::history::load_entries();
    let mut known_keys: HashSet<String> = existing
        .iter()
        .map(|e| {
            if !e.ibt_path.is_empty() {
                format!("ibt::{}", e.ibt_path.to_lowercase())
            } else {
                format!("{}::{}::{}", e.circuito.to_lowercase(), e.coche.to_lowercase(), e.sub_session_id)
            }
        })
        .collect();

    // 1. Sesiones capturadas automáticamente en memoria compartida IRSDK (.json.gz)
    for meta in crate::live_capture::list_captured_sessions().into_iter().take(15) {
        if meta.best_lap_s <= 5.0 || meta.track_name.trim().is_empty() {
            continue;
        }
        let sub_id = (meta.captured_epoch_ms / 1000) as i64;
        let key = format!("{}::{}::{}", meta.track_name.to_lowercase(), meta.car_screen_name.to_lowercase(), sub_id);
        if known_keys.contains(&key) {
            continue;
        }
        known_keys.insert(key);
        let entry = crate::history::RaceSessionEntry {
            sub_session_id: sub_id,
            fecha: epoch_ms_to_rfc3339(meta.captured_epoch_ms),
            circuito: meta.track_name,
            coche: meta.car_screen_name,
            tipo_sesion: "Telemetría IRSDK".into(),
            pos_salida: None,
            pos_final: None,
            incidentes: None,
            delta_i_rating: None,
            mejor_vuelta: meta.best_lap_s as f64,
            vuelta_media: 0.0,
            consistencia_pct: None,
            vueltas_validas: meta.total_laps as i32,
            favorite: false,
            ibt_path: String::new(),
            laps_s: Vec::new(),
        };
        let _ = crate::history::record_entry(entry);
    }

    let docs_dir = crate::folders::detect_iracing_docs_dir().or_else(|| {
        crate::settings::load()
            .ok()
            .and_then(|cfg| std::path::PathBuf::from(&cfg.setups_dir).parent().map(|p| p.to_path_buf()))
    });

    if let Some(iracing_root) = docs_dir {
        // 2. Telemetría real .ibt en Documents\iRacing\telemetry\
        let tel_dir = iracing_root.join("telemetry");
        if let Ok(rd) = fs::read_dir(&tel_dir) {
            let mut ibts: Vec<(std::time::SystemTime, std::path::PathBuf)> = rd
                .flatten()
                .filter_map(|e| {
                    let p = e.path();
                    if p.extension().and_then(|s| s.to_str()).is_some_and(|s| s.eq_ignore_ascii_case("ibt")) {
                        let mtime = e.metadata().ok()?.modified().ok()?;
                        Some((mtime, p))
                    } else {
                        None
                    }
                })
                .collect();
            ibts.sort_by_key(|a| std::cmp::Reverse(a.0));
            for (mtime, path) in ibts.into_iter().take(12) {
                let path_str = path.to_string_lossy().to_string();
                let key = format!("ibt::{}", path_str.to_lowercase());
                if known_keys.contains(&key) {
                    continue;
                }
                if let Ok(rep) = crate::ibt_parser::parse_ibt_report(&path) {
                    if rep.track_name.trim().is_empty() {
                        continue;
                    }
                    known_keys.insert(key);
                    let sub_id = rep
                        .sub_session_id
                        .parse::<i64>()
                        .ok()
                        .filter(|&v| v > 0)
                        .unwrap_or((rep.modified_epoch_ms / 1000) as i64);
                    let laps_s: Vec<f64> = rep.laps.iter().map(|l| l.lap_time_s as f64).collect();
                    let entry = crate::history::RaceSessionEntry {
                        sub_session_id: sub_id,
                        fecha: if rep.modified_epoch_ms > 0 {
                            epoch_ms_to_rfc3339(rep.modified_epoch_ms)
                        } else {
                            system_time_to_rfc3339(mtime)
                        },
                        circuito: rep.track_name,
                        coche: rep.car_screen_name,
                        tipo_sesion: "Telemetría (.ibt)".into(),
                        pos_salida: None,
                        pos_final: None,
                        incidentes: None,
                        delta_i_rating: None,
                        mejor_vuelta: rep.best_lap_s as f64,
                        vuelta_media: rep.avg_lap_s as f64,
                        consistencia_pct: None,
                        vueltas_validas: rep.total_laps as i32,
                        favorite: false,
                        ibt_path: path_str,
                        laps_s,
                    };
                    let _ = crate::history::record_entry(entry);
                }
            }
        }

        // 3. Caché de vueltas de iRacing (Documents\iRacing\lapfiles\<track>\*.blap)
        let lapfiles_dir = iracing_root.join("lapfiles");
        if let Ok(tracks_rd) = fs::read_dir(&lapfiles_dir) {
            let mut blaps: Vec<(std::time::SystemTime, String, String)> = Vec::new();
            for trk_entry in tracks_rd.flatten().take(30) {
                let trk_path = trk_entry.path();
                if !trk_path.is_dir() {
                    continue;
                }
                let track_label = trk_path
                    .file_name()
                    .and_then(|s| s.to_str())
                    .unwrap_or("")
                    .replace('_', " ");
                if track_label.is_empty() {
                    continue;
                }
                if let Ok(files_rd) = fs::read_dir(&trk_path) {
                    for f_entry in files_rd.flatten().take(10) {
                        let fp = f_entry.path();
                        if fp.extension().and_then(|s| s.to_str()).is_some_and(|s| s.eq_ignore_ascii_case("blap")) {
                            if let Ok(mtime) = f_entry.metadata().and_then(|m| m.modified()) {
                                let stem = fp.file_stem().and_then(|s| s.to_str()).unwrap_or("");
                                let car_guess = stem.split('_').nth(1).unwrap_or(stem).replace('_', " ");
                                if !car_guess.is_empty() {
                                    blaps.push((mtime, track_label.clone(), car_guess));
                                }
                            }
                        }
                    }
                }
            }
            blaps.sort_by_key(|a| std::cmp::Reverse(a.0));
            for (mtime, track_label, car_guess) in blaps.into_iter().take(10) {
                let epoch_s = mtime
                    .duration_since(std::time::UNIX_EPOCH)
                    .map(|d| d.as_secs() as i64)
                    .unwrap_or(0);
                let key = format!("{}::{}::{}", track_label.to_lowercase(), car_guess.to_lowercase(), epoch_s);
                if known_keys.contains(&key) {
                    continue;
                }
                known_keys.insert(key);
                let entry = crate::history::RaceSessionEntry {
                    sub_session_id: epoch_s,
                    fecha: system_time_to_rfc3339(mtime),
                    circuito: track_label,
                    coche: car_guess,
                    tipo_sesion: "Vuelta local (.blap)".into(),
                    pos_salida: None,
                    pos_final: None,
                    incidentes: None,
                    delta_i_rating: None,
                    mejor_vuelta: 0.0,
                    vuelta_media: 0.0,
                    consistencia_pct: None,
                    vueltas_validas: 0,
                    favorite: false,
                    ibt_path: String::new(),
                    laps_s: Vec::new(),
                };
                let _ = crate::history::record_entry(entry);
            }
        }

        // 4. Replays locales (Documents\iRacing\replay\*.rpy)
        let replay_dir = iracing_root.join("replay");
        if let Ok(rd) = fs::read_dir(&replay_dir) {
            let mut replays: Vec<(std::time::SystemTime, String)> = rd
                .flatten()
                .filter_map(|e| {
                    let p = e.path();
                    if p.extension().and_then(|s| s.to_str()).is_some_and(|s| s.eq_ignore_ascii_case("rpy")) {
                        let mtime = e.metadata().ok()?.modified().ok()?;
                        let stem = p.file_stem()?.to_string_lossy().to_string();
                        Some((mtime, stem))
                    } else {
                        None
                    }
                })
                .collect();
            replays.sort_by_key(|a| std::cmp::Reverse(a.0));
            for (mtime, stem) in replays.into_iter().take(8) {
                let epoch_s = mtime
                    .duration_since(std::time::UNIX_EPOCH)
                    .map(|d| d.as_secs() as i64)
                    .unwrap_or(0);
                let label = stem.replace('_', " ");
                let key = format!("{}::replay::{}", label.to_lowercase(), epoch_s);
                if known_keys.contains(&key) {
                    continue;
                }
                known_keys.insert(key);
                let entry = crate::history::RaceSessionEntry {
                    sub_session_id: epoch_s,
                    fecha: system_time_to_rfc3339(mtime),
                    circuito: label,
                    coche: String::new(),
                    tipo_sesion: "Replay local (.rpy)".into(),
                    pos_salida: None,
                    pos_final: None,
                    incidentes: None,
                    delta_i_rating: None,
                    mejor_vuelta: 0.0,
                    vuelta_media: 0.0,
                    consistencia_pct: None,
                    vueltas_validas: 0,
                    favorite: false,
                    ibt_path: String::new(),
                    laps_s: Vec::new(),
                };
                let _ = crate::history::record_entry(entry);
            }
        }
    }
}

fn parse_fueldata_ini(path: &std::path::Path) -> Vec<serde_json::Value> {
    let Ok(raw) = std::fs::read_to_string(path) else {
        return Vec::new();
    };
    let mut entries = Vec::new();
    let mut current_car = String::new();
    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with(';') || trimmed.starts_with('#') {
            continue;
        }
        if trimmed.starts_with('[') && trimmed.ends_with(']') {
            current_car = trimmed[1..trimmed.len() - 1].trim().to_string();
            continue;
        }
        if current_car.is_empty() {
            continue;
        }
        if let Some((track, vals_str)) = trimmed.split_once('=') {
            let track_name = track.trim().to_string();
            let mut parts = vals_str.split(',').map(|s| s.trim());
            let _count = parts.next();
            let valid_samples: Vec<f64> = parts
                .filter_map(|s| s.parse::<f64>().ok())
                .filter(|&v| v > 0.0)
                .collect();
            if !valid_samples.is_empty() {
                let avg = valid_samples.iter().sum::<f64>() / (valid_samples.len() as f64);
                entries.push(serde_json::json!({
                    "car": current_car,
                    "track": track_name,
                    "samples": valid_samples.len(),
                    "avg_fuel_l": (avg * 100.0).round() / 100.0,
                }));
            }
        }
    }
    entries
}

fn read_telemetry_status_json(local_dir: &std::path::Path) -> Option<serde_json::Value> {
    let p = local_dir.join("internal").join("telemetry_status.json");
    let raw = std::fs::read_to_string(p).ok()?;
    serde_json::from_str(&raw).ok()
}

fn list_recent_telemetry_files(docs_dir: &std::path::Path, limit: usize) -> Vec<String> {
    let tel_dir = docs_dir.join("telemetry");
    let Ok(rd) = std::fs::read_dir(tel_dir) else {
        return Vec::new();
    };
    let mut files: Vec<(std::time::SystemTime, String)> = rd
        .filter_map(|e| e.ok())
        .filter_map(|e| {
            let path = e.path();
            if path.extension().and_then(|s| s.to_str()).map(|s| s.eq_ignore_ascii_case("ibt")).unwrap_or(false) {
                let mtime = e.metadata().ok()?.modified().ok()?;
                let name = path.file_name()?.to_string_lossy().to_string();
                Some((mtime, name))
            } else {
                None
            }
        })
        .collect();
    files.sort_by_key(|a| std::cmp::Reverse(a.0));
    files.into_iter().take(limit).map(|(_, name)| name).collect()
}

fn serialize_session_for_companion(e: &crate::history::RaceSessionEntry) -> serde_json::Value {
    let pos_salida = e.pos_salida.filter(|&v| v > 0);
    let pos_final = e.pos_final.filter(|&v| v > 0);
    let is_local_file = e.tipo_sesion.contains(".ibt")
        || e.tipo_sesion.contains(".blap")
        || e.tipo_sesion.contains(".rpy")
        || e.tipo_sesion.contains("IRSDK");
    let ir_delta = if is_local_file { None } else { e.delta_i_rating };
    let incidentes = if is_local_file { None } else { e.incidentes };
    let consistencia = e.consistencia_pct.filter(|&v| v > 0.0);
    serde_json::json!({
        "sub_session_id": e.sub_session_id,
        "fecha": e.fecha,
        "circuito": e.circuito,
        "coche": e.coche,
        "tipo_sesion": e.tipo_sesion,
        "pos_salida": pos_salida,
        "pos_final": pos_final,
        "incidentes": incidentes,
        "irating_delta": ir_delta,
        "delta_i_rating": ir_delta,
        "mejor_vuelta": if e.mejor_vuelta > 0.0 { serde_json::json!(e.mejor_vuelta) } else { serde_json::Value::Null },
        "vuelta_media": if e.vuelta_media > 0.0 { serde_json::json!(e.vuelta_media) } else { serde_json::Value::Null },
        "consistencia_pct": consistencia,
        "vueltas_validas": if e.vueltas_validas > 0 { serde_json::json!(e.vueltas_validas) } else { serde_json::Value::Null },
        "ibt_path": e.ibt_path,
    })
}

fn read_latest_telemetry_for_companion(docs_dir: Option<&std::path::PathBuf>) -> Option<serde_json::Value> {
    if let Some(captured) = crate::live_capture::list_captured_sessions()
        .first()
        .and_then(|meta| crate::live_capture::read_captured_session(&meta.file_path))
    {
        let step = (captured.best_lap_samples.len() / 90).max(1);
        let sampled: Vec<serde_json::Value> = captured
            .best_lap_samples
            .iter()
            .step_by(step)
            .map(|p| {
                serde_json::json!({
                    "dist_m": p.dist_m.round() as i32,
                    "speed_kmh": p.speed_kmh.round() as i32,
                    "throttle": (p.throttle * 100.0).round() / 100.0,
                    "brake": (p.brake * 100.0).round() / 100.0,
                })
            })
            .collect();
        let laps: Vec<serde_json::Value> = captured
            .laps
            .iter()
            .take(15)
            .map(|l| {
                serde_json::json!({
                    "lap_num": l.lap_num,
                    "lap_time_s": l.lap_time_s,
                    "delta_s": l.delta_s,
                })
            })
            .collect();
        return Some(serde_json::json!({
            "track_name": captured.track_name,
            "car_screen_name": captured.car_screen_name,
            "best_lap_s": captured.best_lap_s,
            "laps": laps,
            "best_lap_samples": sampled,
        }));
    }

    let tel_dir = docs_dir.map(|d| d.join("telemetry"))?;
    let newest = fs::read_dir(&tel_dir)
        .ok()?
        .flatten()
        .filter_map(|e| {
            let p = e.path();
            if p.extension().and_then(|s| s.to_str()).is_some_and(|s| s.eq_ignore_ascii_case("ibt")) {
                let mtime = e.metadata().ok()?.modified().ok()?;
                Some((mtime, p))
            } else {
                None
            }
        })
        .max_by_key(|(t, _)| *t)
        .map(|(_, p)| p)?;

    let rep = crate::ibt_parser::parse_ibt_report(&newest).ok()?;
    let step = (rep.best_lap_samples.len() / 90).max(1);
    let sampled: Vec<serde_json::Value> = rep
        .best_lap_samples
        .iter()
        .step_by(step)
        .map(|p| {
            serde_json::json!({
                "dist_m": p.dist_m.round() as i32,
                "speed_kmh": p.speed_kmh.round() as i32,
                "throttle": (p.throttle * 100.0).round() / 100.0,
                "brake": (p.brake * 100.0).round() / 100.0,
            })
        })
        .collect();
    let laps: Vec<serde_json::Value> = rep
        .laps
        .iter()
        .take(15)
        .map(|l| {
            serde_json::json!({
                "lap_num": l.lap_num,
                "lap_time_s": l.lap_time_s,
                "delta_s": l.delta_s,
            })
        })
        .collect();
    Some(serde_json::json!({
        "track_name": rep.track_name,
        "car_screen_name": rep.car_screen_name,
        "best_lap_s": rep.best_lap_s,
        "laps": laps,
        "best_lap_samples": sampled,
    }))
}

fn build_companion_payload(index: Option<&IndexFile>) -> serde_json::Value {
    let hist = crate::history::get_history();
    let mut sorted_sessions = hist.sessions.clone();
    sorted_sessions.sort_by(|a, b| b.fecha.cmp(&a.fecha));
    let recent_sessions: Vec<serde_json::Value> = sorted_sessions
        .iter()
        .take(20)
        .map(serialize_session_for_companion)
        .collect();
    let last_race = recent_sessions.first().cloned();
    let docs_dir = crate::folders::detect_iracing_docs_dir();
    let local_dir = crate::folders::detect_iracing_local_dir();
    let latest_tel = read_latest_telemetry_for_companion(docs_dir.as_ref());
    let fuel_entries = docs_dir
        .as_ref()
        .map(|d| parse_fueldata_ini(&d.join("fueldata.ini")))
        .unwrap_or_default();
    let telemetry_status = local_dir.as_ref().and_then(|l| read_telemetry_status_json(l));
    let recent_ibt_files = docs_dir
        .as_ref()
        .map(|d| list_recent_telemetry_files(d, 5))
        .unwrap_or_default();
    let skin_resources = crate::folders::scan_iracing_skin_resources(None);
    let iracing_local_files = serde_json::json!({
        "docs_dir_exists": docs_dir.is_some(),
        "telemetry_exists": docs_dir.as_ref().map(|d| d.join("telemetry").exists()).unwrap_or(false),
        "fueldata_ini_exists": docs_dir.as_ref().map(|d| d.join("fueldata.ini").exists()).unwrap_or(false),
        "lapfiles_exists": docs_dir.as_ref().map(|d| d.join("lapfiles").exists()).unwrap_or(false),
        "replay_exists": docs_dir.as_ref().map(|d| d.join("replay").exists()).unwrap_or(false),
        "paint_exists": skin_resources.get("paint_exists").and_then(|v| v.as_bool()).unwrap_or(false),
        "paint_cars_count": skin_resources.get("cars_detected_count").and_then(|v| v.as_u64()).unwrap_or(0),
        "skin_resource_dirs": skin_resources.get("resource_dirs").cloned().unwrap_or_else(|| serde_json::json!([])),
        "local_appdata_exists": local_dir.is_some(),
        "recent_ibt_files": recent_ibt_files,
        "telemetry_status": telemetry_status,
        "fueldata_entries_count": fuel_entries.len(),
        "fueldata_sample": fuel_entries.into_iter().take(12).collect::<Vec<_>>(),
    });
    serde_json::json!({
        "sync_status": {
            "last_sync_at": chrono::Utc::now().to_rfc3339(),
            "synced_setups_count": index.map(|i| i.files.len()).unwrap_or(0),
            "downloaded_last_run": index.map(|i| i.last_downloaded).unwrap_or(0),
            "cars_synced": index.map(|i| i.last_cars.clone()).unwrap_or_default(),
            "irsdk_status": crate::live::current_status(),
            "iracing_local_files": iracing_local_files,
        },
        "recent_sessions": recent_sessions,
        "last_race": last_race,
        "streaks": hist.streaks,
        "latest_telemetry": latest_tel,
    })
}

pub async fn rebuild_from_iracing_files(app: &AppHandle) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(auto_discover_cached_sessions)
        .await
        .map_err(|e| format!("Error escaneando archivos locales de iRacing: {e}"))?;
    let index_path = crate::folders::app_data_dir().join("index.json");
    let index = load_index(&index_path).ok();
    let payload = build_companion_payload(index.as_ref());
    let sessions_count = payload
        .get("recent_sessions")
        .and_then(|v| v.as_array())
        .map(|a| a.len())
        .unwrap_or(0);
    let has_telemetry = payload.get("latest_telemetry").is_some_and(|v| !v.is_null());

    let state = app.state::<AppState>();
    let mut pushed = false;
    if let Ok(token) = state.token() {
        if state.api.push_companion(&token, &payload).await.is_ok() {
            pushed = true;
        }
    }
    let _ = app.emit("mmt-refresh", ());
    Ok(serde_json::json!({
        "sessions_count": sessions_count,
        "has_telemetry": has_telemetry,
        "pushed": pushed,
        "rebuilt_at": chrono::Utc::now().to_rfc3339(),
    }))
}

pub async fn run_background_companion_cycle(app: &AppHandle) {
    let state = app.state::<AppState>();
    let Ok(token) = state.token() else {
        return;
    };

    let mut consume_ids: Vec<String> = Vec::new();
    let mut remote_missing_sessions = false;
    let mut companion_warning: Option<String> = None;
    match state.api.get_companion_state(&token).await {
        Ok(remote) => {
            if let Some(q) = remote.get("remote_queue").and_then(|v| v.as_array()) {
                for item in q {
                    let is_queued = item.get("status").and_then(|v| v.as_str()) == Some("queued");
                    let is_rebuild = item.get("action").and_then(|v| v.as_str()) == Some("rebuild_iracing");
                    if is_queued && is_rebuild {
                        if let Some(id) = item.get("id").and_then(|v| v.as_str()) {
                            consume_ids.push(id.to_string());
                        }
                    }
                }
            }
            let remote_sessions_len = remote
                .get("recent_sessions")
                .and_then(|v| v.as_array())
                .map(|a| a.len())
                .unwrap_or(0);
            if remote_sessions_len == 0 {
                remote_missing_sessions = true;
            }
        }
        Err(err) => {
            let msg = format!("{err:?}");
            if msg.contains("Cloudflare") || msg.contains("HTML") {
                companion_warning = Some("Cloudflare WAF/Under Attack bloqueó la lectura de companion/state".into());
                eprintln!("[mmt-companion] {}", companion_warning.as_deref().unwrap_or(""));
            }
        }
    }

    let _ = tauri::async_runtime::spawn_blocking(auto_discover_cached_sessions).await;
    let index_path = crate::folders::app_data_dir().join("index.json");
    let index = load_index(&index_path).ok();
    let mut payload = build_companion_payload(index.as_ref());
    if let Some(warn) = companion_warning {
        if let Some(sync_obj) = payload.get_mut("sync_status").and_then(|v| v.as_object_mut()) {
            sync_obj.insert("companion_warning".into(), serde_json::json!(warn));
        }
    }
    if !consume_ids.is_empty() {
        if let Some(obj) = payload.as_object_mut() {
            obj.insert("consume_queue_ids".into(), serde_json::json!(consume_ids));
        }
    }
    if remote_missing_sessions || !consume_ids.is_empty() || payload.get("recent_sessions").is_some() {
        if let Err(err) = state.api.push_companion(&token, &payload).await {
            crate::diagnostics::log_event(
                "warn",
                "companion",
                &format!("push_companion omitido: {}", explain(err)),
            );
        }
    }
    // Solo refresca la interfaz si el estado remoto pedía algo; evita repintados cada minuto.
    if remote_missing_sessions || !consume_ids.is_empty() {
        let _ = app.emit("mmt-refresh", ());
    }
}

pub fn spawn_companion_push(app: &AppHandle) {
    let app_clone = app.clone();
    tauri::async_runtime::spawn(async move {
        run_background_companion_cycle(&app_clone).await;
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cleanup_legacy_empty_dirs_removes_empty_trees_and_keeps_sto_files() {
        let root = std::env::temp_dir().join(format!("mmt-sync-empty-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let empty_tree = root.join("ferrari296gt3").join("MMT").join("27S1").join("W01");
        let empty_g61 = root.join("ferrari296gt3").join("Garage 61 - Muntrume Motorsport");
        let active_dir = root.join("fordmustanggt3").join("MMT").join("27S1");
        fs::create_dir_all(&empty_tree).unwrap();
        fs::create_dir_all(&empty_g61).unwrap();
        fs::create_dir_all(&active_dir).unwrap();
        fs::write(active_dir.join("MMT_MUST_MON_R.sto"), b"sto").unwrap();

        cleanup_legacy_empty_dirs(&root);

        assert!(!root.join("ferrari296gt3").exists(), "empty car folder should be pruned");
        assert!(active_dir.join("MMT_MUST_MON_R.sto").is_file(), "active .sto file must remain");
        let _ = fs::remove_dir_all(&root);
    }
}
