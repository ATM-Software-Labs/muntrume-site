mod advisor;
mod api;
mod credentials;
mod diagnostics;
mod folders;
mod hardware;
mod history;
mod hotlaps;
mod ibt_parser;
mod iracing_monitor;
mod live;
// La captura IRSDK solo se alimenta desde live.rs en Windows; en Linux compila sin avisos.
#[cfg_attr(not(windows), allow(dead_code))]
mod live_capture;
mod privacy;
mod settings;
mod state;
mod sync_types;
mod syncer;

use std::fs;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};

use mmt_sync_core::{
    allowed_verify_url, canonical_link_url, load_index, sanitize_filename, save_index, validate_upload,
    MAX_STO_BYTES,
};

use api::{ApiError, Pilot};
use state::{AppState, PendingAuth, StagedFile, StagedMeta};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Snapshot {
    mock: bool,
    offline: bool,
    pilot: Option<Pilot>,
    settings: settings::Settings,
    library: Vec<syncer::LibraryItem>,
    last_sync_rfc3339: Option<String>,
    last_downloaded: u32,
    last_cars: Vec<String>,
    staged: Option<StagedMeta>,
    update_version: Option<String>,
    folder_exists: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AuthStartView {
    user_code: String,
    verify_url: String,
    interval: u64,
    expires_in: u64,
}

#[derive(Serialize)]
#[serde(tag = "status")]
enum PollView {
    #[serde(rename = "pending")]
    Pending,
    #[serde(rename = "ready")]
    Ready { pilot: Pilot },
    #[serde(rename = "expired")]
    Expired,
}

pub fn run() {
    if std::env::var_os("WEBVIEW2_USER_DATA_FOLDER").is_none() {
        let wv2_dir = std::env::temp_dir().join("mmt-sync-wv2");
        let _ = std::fs::create_dir_all(&wv2_dir);
        std::env::set_var("WEBVIEW2_USER_DATA_FOLDER", &wv2_dir);
    }
    let mock = std::env::var("MMT_MOCK").ok().as_deref() == Some("1");
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if !handle_cli_or_deep_link(app, &args) {
                show_main(app);
            }
        }))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--minimized"]),
        ))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(AppState::new(mock).expect("cliente HTTP"))
        .setup(|app| {
            install_tray(app.handle())?;
            register_mmtsync_protocol();
            let startup_args: Vec<String> = std::env::args().collect();
            let launched_by_deeplink = handle_cli_or_deep_link(app.handle(), &startup_args);
            let rebuild_only = startup_args.iter().any(|arg| arg == "--rebuild-iracing");
            if startup_args.iter().any(|arg| arg == "--minimized") || launched_by_deeplink || rebuild_only {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.hide();
                }
            }
            if rebuild_only {
                let handle = app.handle().clone();
                tauri::async_runtime::spawn(async move {
                    let _ = syncer::rebuild_from_iracing_files(&handle).await;
                    handle.exit(0);
                });
                return Ok(());
            }
            if let Ok(current) = settings::load() {
                let _ = apply_autostart(app.handle(), current.start_with_windows);
            }
            spawn_scheduler(app.handle().clone());
            spawn_companion_scheduler(app.handle().clone());
            spawn_update_check(app.handle().clone());
            live::spawn(app.handle().clone());
            spawn_iracing_monitor_watch(app.handle().clone());
            spawn_overlay_hotkeys(app.handle().clone());
            spawn_local_bridge(app.handle().clone());
            cleanup_stale_overlay_profiles(&overlay_profile_root());
            Ok(())
        })
        .on_window_event(|window, event| match event {
            WindowEvent::CloseRequested { api, .. } => {
                if window.label() == "main" {
                    api.prevent_close();
                    let _ = window.hide();
                    trim_working_set();
                }
            }
            WindowEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }) => {
                match stage_paths(window.app_handle(), paths) {
                    Ok(Some(meta)) => {
                        let _ = window.emit("mmt-staged", meta);
                    }
                    Ok(None) => {}
                    Err(message) => {
                        let _ = window.emit("mmt-notice", message);
                    }
                }
            }
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![
            snapshot,
            auth_start,
            auth_cancel,
            auth_poll,
            open_verify,
            logout,
            sync_now,
            save_settings,
            set_sync_choice,
            download_quota,
            pick_folder,
            detect_folder,
            detect_iracing_paths,
            read_career_mode_files,
            scan_iracing_skin_resources,
            pick_sto,
            clear_staged,
            upload_staged,
            check_for_update,
            install_update,
            inspect_config,
            check_iracing_status,
            detect_hardware,
            toggle_overlay,
            recenter_overlay,
            get_iracing_monitor_frame,
            set_overlay_edit,
            set_overlay_interactive,
            set_hide_off_track,
            set_main_telemetry,
            parse_ibt_telemetry,
            read_latest_ibt,
            get_telemetry_folder_info,
            pick_telemetry_folder,
            list_ibt_sessions,
            read_ibt_file,
            list_captured_sessions,
            read_captured_session,
            get_capture_status,
            get_ibt_storage_stats,
            cleanup_old_ibt_files,
            redact_session_info,
            get_race_history,
            rebuild_from_iracing_files,
            record_race_session,
            toggle_favorite_session,
            find_reference_hotlap,
            find_latest_replay_clip,
            pick_videos_folder,
            send_iracing_pit_fuel,
            send_iracing_pit_clear_tires,
            open_external,
            notify_overlay_ready,
            reset_overlay_positions,
            reset_overlay_window,
            open_overlay_editing,
            sync_overlay_widgets,
            set_light_perf,
            diagnostics::run_quick_diagnostics,
            diagnostics::read_sanitized_logs,
            diagnostics::get_pending_queue_count,
            quit
        ])
        .build(tauri::generate_context!())
        .expect("MMT Sync no pudo abrir la ventana")
        .run(|app_handle, event| {
            if let tauri::RunEvent::Exit = event {
                OVERLAY_OPENING.store(false, Ordering::Release);
                OVERLAY_EDITING.store(false, Ordering::Relaxed);
                OVERLAY_REVEALED.store(false, Ordering::Release);
                live::note_overlay_listening(false);
                if let Some(overlay) = app_handle.get_webview_window("overlay") {
                    let _ = overlay.destroy();
                }
                let pid_dir = overlay_profile_root().join(format!("webview-overlay-pid-{}", std::process::id()));
                let _ = std::fs::remove_dir_all(pid_dir);
            }
        });
}

fn install_tray(app: &AppHandle) -> tauri::Result<()> {
    let menu = Menu::with_items(
        app,
        &[
            &MenuItem::with_id(app, "open", "Abrir MMT Sync", true, None::<&str>)?,
            &MenuItem::with_id(app, "cycle_hud_mode", "Modo HUD: Pista / Replay / Oculto", true, None::<&str>)?,
            &MenuItem::with_id(app, "sync", "Sincronizar Setups Ahora", true, None::<&str>)?,
            &MenuItem::with_id(app, "rebuild_iracing", "Recompilar desde archivos de iRacing", true, None::<&str>)?,
            &MenuItem::with_id(app, "check_updates", "Buscar Actualizaciones", true, None::<&str>)?,
            &MenuItem::with_id(app, "quit", "Salir", true, None::<&str>)?,
        ],
    )?;
    let icon = tauri::image::Image::from_bytes(include_bytes!("../icons/32x32.png"))?;
    TrayIconBuilder::with_id("mmt")
        .icon(icon)
        .menu(&menu)
        .tooltip("MMT Sync")
        .on_menu_event(|app, event| match event.id.as_ref() {
            "sync" => {
                let app = app.clone();
                tauri::async_runtime::spawn(async move {
                    if let Ok(report) = syncer::synchronize(&app).await {
                        if report.downloaded > 0 {
                            let _ = app.emit_to("overlay", "mmt-setup-updated", report.downloaded);
                        }
                    }
                    let _ = app.emit("mmt-refresh", ());
                });
            }
            "rebuild_iracing" => {
                let app = app.clone();
                tauri::async_runtime::spawn(async move {
                    let _ = syncer::rebuild_from_iracing_files(&app).await;
                });
            }
            "cycle_hud_mode" => {
                let _ = app.emit("mmt-tray-cycle-hud-mode", ());
            }
            "check_updates" => {
                show_main(app);
                let _ = app.emit("mmt-tray-check-updates", ());
            }
            "open" => show_main(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

fn show_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn spawn_scheduler(app: AppHandle) {
    std::thread::Builder::new()
        .name("mmt-scheduler".into())
        .spawn(move || {
            let mut last = Instant::now()
                .checked_sub(Duration::from_secs(24 * 60 * 60))
                .unwrap_or_else(Instant::now);
            loop {
                std::thread::sleep(Duration::from_secs(20));
                let Ok(current) = settings::load() else {
                    continue;
                };
                if !current.auto_sync {
                    continue;
                }
                let wait = Duration::from_secs(u64::from(current.interval_minutes.clamp(5, 720)) * 60);
                if last.elapsed() < wait {
                    continue;
                }
                if app.state::<AppState>().token().is_err() {
                    continue;
                }
                last = Instant::now();
                let handle = app.clone();
                tauri::async_runtime::spawn(async move {
                    if let Err(err) = syncer::synchronize(&handle).await {
                        if err.contains("Acceso restringido a pilotos autorizados de Muntrume Motorsport") {
                            if let Ok(mut cfg) = settings::load() {
                                cfg.auto_sync = false;
                                let _ = settings::save(&cfg);
                            }
                            let _ = handle.emit("mmt-notice", err);
                        }
                    }
                    let _ = handle.emit("mmt-refresh", ());
                });
            }
        })
        .ok();
}

fn spawn_companion_scheduler(app: AppHandle) {
    std::thread::Builder::new()
        .name("mmt-companion-sync".into())
        .spawn(move || {
            std::thread::sleep(Duration::from_secs(5));
            loop {
                if app.state::<AppState>().token().is_ok() {
                    syncer::spawn_companion_push(&app);
                }
                std::thread::sleep(Duration::from_secs(60));
            }
        })
        .ok();
}

fn spawn_update_check(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(3)).await;
        if live::current_status() == "on_track" {
            return;
        }
        use tauri_plugin_updater::UpdaterExt;
        let Ok(updater) = app.updater() else {
            return;
        };
        let Ok(Some(update)) = updater.check().await else {
            return;
        };
        let version = update.version.clone();
        let notes = update.body.clone().unwrap_or_default();
        if let Ok(mut slot) = app.state::<AppState>().update_version.lock() {
            *slot = Some(version.clone());
        }
        let _ = app.emit("mmt-update", version);
        if !notes.trim().is_empty() {
            let _ = app.emit("mmt-update-notes", notes);
        }
    });
}

fn apply_autostart(app: &AppHandle, enabled: bool) -> Result<(), String> {
    use tauri_plugin_autostart::ManagerExt;
    let auto = app.autolaunch();
    let result = if enabled { auto.enable() } else { auto.disable() };
    result.map_err(|err| err.to_string())
}

fn index_file() -> std::path::PathBuf {
    folders::app_data_dir().join("index.json")
}

#[tauri::command]
async fn snapshot(state: State<'_, AppState>) -> Result<Snapshot, String> {
    let current = settings::load()?;
    let path = index_file();
    let mut index = load_index(&path).map_err(|err| err.to_string())?;
    let (pilot, offline) = session_pilot(&state, &mut index).await;
    if pilot.is_some() {
        let _ = save_index(&path, &index);
    }
    let staged = state
        .staged
        .lock()
        .map_err(|_| "No se pudo leer el archivo elegido.".to_string())?
        .as_ref()
        .map(|file| StagedMeta {
            filename: file.filename.clone(),
            size: file.bytes.len() as u64,
        });
    let update_version = state
        .update_version
        .lock()
        .map_err(|_| "No se pudo leer la actualización.".to_string())?
        .clone();
    Ok(Snapshot {
        mock: state.api.mock,
        offline,
        pilot,
        folder_exists: Path::new(&current.setups_dir).is_dir(),
        settings: current,
        library: syncer::library_of(&index),
        last_sync_rfc3339: index.last_sync_rfc3339,
        last_downloaded: index.last_downloaded,
        last_cars: index.last_cars,
        staged,
        update_version,
    })
}

async fn session_pilot(state: &AppState, index: &mut mmt_sync_core::IndexFile) -> (Option<Pilot>, bool) {
    let Ok(token) = state.token() else {
        return (None, false);
    };
    match state.api.me(&token).await {
        Ok(pilot) => {
            index.pilot_slug = Some(pilot.slug.clone());
            index.pilot_name = Some(pilot.name.clone());
            (Some(pilot), false)
        }
        Err(ApiError::Unauthorized) => {
            let _ = state.clear_session();
            (None, false)
        }
        Err(_) => {
            let cached = match (&index.pilot_slug, &index.pilot_name) {
                (Some(slug), Some(name)) => Some(Pilot {
                    slug: slug.clone(),
                    name: name.clone(),
                }),
                _ => None,
            };
            (cached, true)
        }
    }
}

#[tauri::command]
async fn auth_start(state: State<'_, AppState>) -> Result<AuthStartView, String> {
    let started = state.api.start().await.map_err(|err| err.to_string())?;
    let verify_url = allowed_verify_url(&started.verify_url)
        .or_else(|| canonical_link_url(&started.user_code))
        .ok_or_else(|| "El API no devolvió una página de muntru.me.".to_string())?;
    let interval = started.interval.clamp(1, 30);
    *state.pending.lock().map_err(|_| "No se pudo iniciar la vinculación.".to_string())? = Some(PendingAuth {
        device_code: started.device_code,
        user_code: started.user_code.clone(),
        verify_url,
        interval: Duration::from_secs(interval),
        expires_at: Instant::now() + Duration::from_secs(started.expires_in.min(1800)),
        next_poll: Instant::now(),
        polls: 0,
    });
    let pending = state.pending.lock().map_err(|_| "No se pudo iniciar la vinculación.".to_string())?;
    let pending = pending.as_ref().expect("recién guardado");
    Ok(AuthStartView {
        user_code: pending.user_code.clone(),
        verify_url: pending.verify_url.clone(),
        interval,
        expires_in: started.expires_in.min(1800),
    })
}

#[tauri::command]
fn auth_cancel(state: State<'_, AppState>) -> Result<(), String> {
    *state.pending.lock().map_err(|_| "No se pudo cancelar.".to_string())? = None;
    Ok(())
}

#[tauri::command]
async fn auth_poll(state: State<'_, AppState>) -> Result<PollView, String> {
    let pending = state
        .pending
        .lock()
        .map_err(|_| "No se pudo consultar la vinculación.".to_string())?
        .as_ref()
        .map(|item| (item.device_code.clone(), item.expires_at, item.next_poll, item.polls, item.interval))
        .ok_or_else(|| "No hay una vinculación en curso.".to_string())?;
    let (device_code, expires_at, next_poll, polls, interval) = pending;
    if Instant::now() >= expires_at {
        *state.pending.lock().map_err(|_| "bloqueo".to_string())? = None;
        return Ok(PollView::Expired);
    }
    if polls > 0 && Instant::now() < next_poll {
        return Ok(PollView::Pending);
    }
    if state.api.mock && polls == 0 {
        let mut guard = state.pending.lock().map_err(|_| "bloqueo".to_string())?;
        if let Some(item) = guard.as_mut() {
            item.polls = 1;
            item.next_poll = Instant::now() + interval;
        }
        return Ok(PollView::Pending);
    }
    match state.api.poll(&device_code).await {
        Ok(ready) => {
            state.store_session(&ready.token)?;
            *state.pending.lock().map_err(|_| "bloqueo".to_string())? = None;
            Ok(PollView::Ready { pilot: ready.pilot })
        }
        Err(ApiError::Pending) => {
            let mut guard = state.pending.lock().map_err(|_| "bloqueo".to_string())?;
            if let Some(item) = guard.as_mut() {
                item.polls = item.polls.saturating_add(1);
                item.next_poll = Instant::now() + interval;
            }
            Ok(PollView::Pending)
        }
        Err(ApiError::Expired) => {
            *state.pending.lock().map_err(|_| "bloqueo".to_string())? = None;
            Ok(PollView::Expired)
        }
        Err(err) => Err(err.to_string()),
    }
}

#[tauri::command]
fn open_verify(state: State<'_, AppState>) -> Result<(), String> {
    let guard = state.pending.lock().map_err(|_| "No hay un código para abrir.".to_string())?;
    let pending = guard.as_ref().ok_or_else(|| "No hay un código para abrir.".to_string())?;
    let url = allowed_verify_url(&pending.verify_url)
        .or_else(|| canonical_link_url(&pending.user_code))
        .ok_or_else(|| "Solo abro páginas https://muntru.me.".to_string())?;
    drop(guard);
    open::that(url).map_err(|_| "No pude abrir el navegador.".to_string())
}

#[tauri::command]
async fn logout(state: State<'_, AppState>) -> Result<(), String> {
    if let Ok(token) = state.token() {
        let _ = state.api.logout(&token).await;
    }
    state.clear_session()?;
    *state.pending.lock().map_err(|_| "bloqueo".to_string())? = None;
    Ok(())
}

#[tauri::command]
async fn sync_now(app: AppHandle) -> Result<syncer::SyncReport, String> {
    let report = syncer::synchronize(&app).await?;
    if report.downloaded > 0 {
        let _ = app.emit_to("overlay", "mmt-setup-updated", report.downloaded);
    }
    let _ = app.emit("mmt-refresh", ());
    Ok(report)
}

#[tauri::command]
fn set_sync_choice(scope: String, safe: bool, wet: bool, endurance: bool) -> Result<settings::Settings, String> {
    settings::set_sync_choice(&scope, safe, wet, endurance)
}

#[tauri::command]
async fn download_quota(app: AppHandle) -> Result<api::DailyQuota, String> {
    let state = app.state::<AppState>();
    let token = state.token()?;
    state.api.quota(&token).await.map_err(|err| err.to_string())
}

#[tauri::command]
fn save_settings(app: AppHandle, patch: settings::SettingsPatch) -> Result<settings::Settings, String> {
    let saved = settings::update(patch)?;
    apply_autostart(&app, saved.start_with_windows)?;
    Ok(saved)
}

#[tauri::command]
async fn pick_folder() -> Result<Option<settings::Settings>, String> {
    let picked = tauri::async_runtime::spawn_blocking(|| {
        rfd::FileDialog::new()
            .set_title("Carpeta de setups de iRacing")
            .pick_folder()
    })
    .await
    .map_err(|err| err.to_string())?;
    let Some(path) = picked else {
        return Ok(None);
    };
    settings::set_setups_dir(&path, true).map(Some)
}

#[tauri::command]
fn detect_folder() -> Result<settings::Settings, String> {
    let dir = folders::detect_setups_dir()
        .ok_or_else(|| "No encuentro la carpeta Documentos. Elige la de iRacing a mano.".to_string())?;
    settings::set_setups_dir(&dir, false)
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct IracingPathsStatus {
    base_path: String,
    base_exists: bool,
    setups_path: String,
    setups_exists: bool,
    telemetry_path: String,
    telemetry_exists: bool,
}

#[tauri::command]
fn detect_iracing_paths() -> IracingPathsStatus {
    let setups = folders::detect_setups_dir();
    let telemetry = folders::detect_telemetry_dir();
    let base = setups
        .as_ref()
        .and_then(|p| p.parent().map(|d| d.to_path_buf()))
        .or_else(|| telemetry.as_ref().and_then(|p| p.parent().map(|d| d.to_path_buf())));

    IracingPathsStatus {
        base_path: base.as_ref().map(|p| p.display().to_string()).unwrap_or_default(),
        base_exists: base.as_ref().map(|p| p.exists()).unwrap_or(false),
        setups_path: setups.as_ref().map(|p| p.display().to_string()).unwrap_or_default(),
        setups_exists: setups.as_ref().map(|p| p.exists()).unwrap_or(false),
        telemetry_path: telemetry.as_ref().map(|p| p.display().to_string()).unwrap_or_default(),
        telemetry_exists: telemetry.as_ref().map(|p| p.exists()).unwrap_or(false),
    }
}

#[tauri::command]
fn scan_iracing_skin_resources(car_slug: Option<String>) -> Result<serde_json::Value, String> {
    Ok(folders::scan_iracing_skin_resources(car_slug.as_deref()))
}

#[tauri::command]
async fn pick_sto(state: State<'_, AppState>) -> Result<Option<StagedMeta>, String> {
    let picked = tauri::async_runtime::spawn_blocking(|| {
        rfd::FileDialog::new()
            .set_title("Elegir setup .sto")
            .add_filter("Setup iRacing", &["sto"])
            .pick_file()
    })
    .await
    .map_err(|err| err.to_string())?;
    let Some(path) = picked else {
        return Ok(None);
    };
    let (name, bytes) = read_sto(&path)?;
    stage_bytes(&state, &name, bytes).map(Some)
}

#[tauri::command]
fn clear_staged(state: State<'_, AppState>) -> Result<(), String> {
    *state.staged.lock().map_err(|_| "No se pudo quitar el archivo.".to_string())? = None;
    Ok(())
}

#[tauri::command]
async fn upload_staged(
    state: State<'_, AppState>,
    car_folder: String,
    track: String,
    kind: String,
    notes: String,
) -> Result<String, String> {
    let staged = state
        .staged
        .lock()
        .map_err(|_| "No se pudo leer el archivo.".to_string())?
        .as_ref()
        .map(|file| (file.filename.clone(), file.bytes.clone()))
        .ok_or_else(|| "Elige un archivo .sto.".to_string())?;
    let (filename, bytes) = staged;
    let kind = validate_upload(&filename, bytes.len() as u64, &car_folder, &track, &kind, &notes)
        .map_err(|err| err.to_string())?;
    let notes = mmt_sync_core::sanitize_setup_notes(&notes);
    let token = state.token()?;
    state
        .api
        .upload(
            &token,
            api::UploadRequest {
                filename,
                bytes,
                car_folder,
                track,
                kind: kind.to_string(),
                notes,
            },
        )
        .await
        .map_err(|err| err.to_string())?;
    *state.staged.lock().map_err(|_| "No se pudo cerrar el envío.".to_string())? = None;
    Ok("Enviado a revisión en la Sala de ingenieros".into())
}

#[tauri::command]
async fn check_for_update(app: AppHandle) -> Result<Option<String>, String> {
    use tauri_plugin_updater::UpdaterExt;
    let updater = app.updater().map_err(|err| err.to_string())?;
    let Some(update) = updater.check().await.map_err(|err| err.to_string())? else {
        return Ok(None);
    };
    let ver = update.version.clone();
    let _ = app.emit_to(
        "main",
        "mmt-update",
        serde_json::json!({ "version": ver, "notes": update.body.clone().unwrap_or_default() }),
    );
    Ok(Some(ver))
}

#[tauri::command]
async fn install_update(app: AppHandle) -> Result<(), String> {
    use tauri_plugin_updater::UpdaterExt;
    let updater = app.updater().map_err(|err| err.to_string())?;
    let Some(update) = updater.check().await.map_err(|err| err.to_string())? else {
        return Err("No hay una actualización publicada.".into());
    };
    let mut downloaded: usize = 0;
    let app_prog = app.clone();
    update
        .download_and_install(
            move |chunk, total| {
                downloaded = downloaded.saturating_add(chunk);
                if let Some(total_bytes) = total {
                    if total_bytes > 0 {
                        let pct = ((downloaded as f64 / total_bytes as f64) * 100.0).round() as u32;
                        let _ = app_prog.emit_to("main", "mmt-update-progress", pct.min(100));
                    }
                }
            },
            || {},
        )
        .await
        .map_err(|err| err.to_string())?;
    app.restart();
}

#[tauri::command]
fn inspect_config() -> Result<advisor::IracingAnalysis, String> {
    Ok(advisor::analyze())
}

#[tauri::command]
fn check_iracing_status() -> &'static str {
    live::current_status()
}

#[tauri::command]
fn detect_hardware() -> Result<hardware::HardwareReport, String> {
    Ok(hardware::detect())
}

#[cfg(windows)]
pub(crate) fn trim_working_set() {
    use windows_sys::Win32::System::ProcessStatus::K32EmptyWorkingSet;
    use windows_sys::Win32::System::Threading::GetCurrentProcess;
    unsafe {
        let _ = K32EmptyWorkingSet(GetCurrentProcess());
    }
}

#[cfg(not(windows))]
pub(crate) fn trim_working_set() {}

pub(crate) static OVERLAY_EDITING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
static OVERLAY_OPENING: AtomicBool = AtomicBool::new(false);
/// Visibilidad pedida por el usuario (F10 / botón); evita re-mostrar un overlay ya ocultado.
static OVERLAY_WANTED: AtomicBool = AtomicBool::new(false);
/// `None` until the main window reports the driver's enabled widgets.
static ENABLED_OVERLAY_WIDGETS: std::sync::Mutex<Option<Vec<String>>> = std::sync::Mutex::new(None);
static OVERLAY_PLACING: AtomicBool = AtomicBool::new(false);
static OVERLAY_REVEALED: AtomicBool = AtomicBool::new(false);

#[cfg_attr(not(windows), allow(dead_code))]
pub(crate) fn overlay_demand_allows_open() -> bool {
    let guard = ENABLED_OVERLAY_WIDGETS.lock().unwrap_or_else(|err| err.into_inner());
    match guard.as_ref() {
        Some(enabled) => !enabled.is_empty(),
        None => true,
    }
}
pub(crate) static HIDE_OFF_TRACK: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
pub(crate) static OVERLAY_AUTO_HIDDEN_OFF_TRACK: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
static LAST_EXT_CMD_MS: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

#[cfg(windows)]
fn register_mmtsync_protocol() {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let Ok(exe) = std::env::current_exe() else {
        return;
    };
    let exe_str = exe.to_string_lossy();
    let cmd_val = format!("\"{}\" \"%1\"", exe_str);
    std::thread::spawn(move || {
        let _ = std::process::Command::new("reg")
            .args(["add", "HKCU\\Software\\Classes\\mmtsync", "/ve", "/d", "URL:MMT Sync Protocol", "/f"])
            .creation_flags(CREATE_NO_WINDOW)
            .status();
        let _ = std::process::Command::new("reg")
            .args(["add", "HKCU\\Software\\Classes\\mmtsync", "/v", "URL Protocol", "/d", "", "/f"])
            .creation_flags(CREATE_NO_WINDOW)
            .status();
        let _ = std::process::Command::new("reg")
            .args([
                "add",
                "HKCU\\Software\\Classes\\mmtsync\\shell\\open\\command",
                "/ve",
                "/d",
                &cmd_val,
                "/f",
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .status();
    });
}

#[cfg(not(windows))]
fn register_mmtsync_protocol() {}

fn sanitize_deeplink_action(raw: &str) -> Option<&'static str> {
    let trimmed = raw.trim().trim_matches('"');
    let without_scheme = trimmed.strip_prefix("mmtsync://").unwrap_or(trimmed);
    let action = without_scheme
        .split(&['/', '?', '#', '&'][..])
        .find(|s| !s.is_empty())?;
    match action {
        "launch-overlay" => Some("launch-overlay"),
        "edit-hud" => Some("edit-hud"),
        "sync-week" => Some("sync-week"),
        "open-app" => Some("open-app"),
        _ => None,
    }
}

fn handle_external_command(app: &AppHandle, action: &str) -> bool {
    let Some(clean) = sanitize_deeplink_action(action) else {
        return false;
    };
    let now_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    let prev = LAST_EXT_CMD_MS.load(std::sync::atomic::Ordering::Relaxed);
    if now_ms.saturating_sub(prev) < 1500 {
        return true;
    }
    LAST_EXT_CMD_MS.store(now_ms, std::sync::atomic::Ordering::Relaxed);

    let app_clone = app.clone();
    match clean {
        "launch-overlay" => {
            tauri::async_runtime::spawn(async move {
                let _ = toggle_overlay(app_clone, true).await;
            });
        }
        "edit-hud" => {
            tauri::async_runtime::spawn(async move {
                if toggle_overlay(app_clone.clone(), true).await.is_ok() {
                    apply_overlay_edit_state(&app_clone, true);
                }
            });
        }
        "sync-week" => {
            tauri::async_runtime::spawn(async move {
                if let Ok(report) = syncer::synchronize(&app_clone).await {
                    if report.downloaded > 0 {
                        let _ = app_clone.emit_to("overlay", "mmt-setup-updated", report.downloaded);
                    }
                }
                let _ = app_clone.emit("mmt-refresh", ());
            });
        }
        "open-app" => {
            show_main(&app_clone);
        }
        _ => return false,
    }
    true
}

fn handle_cli_or_deep_link(app: &AppHandle, args: &[String]) -> bool {
    for arg in args {
        if arg.starts_with("mmtsync://") && handle_external_command(app, arg) {
            return true;
        }
    }
    false
}

fn spawn_local_bridge(app: AppHandle) {
    use std::io::{Read, Write};
    use std::net::TcpListener;
    std::thread::Builder::new()
        .name("mmt-local-bridge".into())
        .spawn(move || {
            let Ok(listener) = TcpListener::bind("127.0.0.1:38421") else {
                return;
            };
            for stream in listener.incoming().flatten() {
                let mut stream = stream;
                let _ = stream.set_read_timeout(Some(Duration::from_millis(400)));
                let _ = stream.set_write_timeout(Some(Duration::from_millis(400)));
                let mut buf = vec![0u8; 65536];
                let Ok(n) = stream.read(&mut buf) else {
                    continue;
                };
                if n == 0 {
                    continue;
                }
                let req = String::from_utf8_lossy(&buf[..n]);
                let first_line = req.lines().next().unwrap_or("");
                let origin = req
                    .lines()
                    .find_map(|l| {
                        let (k, v) = l.split_once(':')?;
                        if k.eq_ignore_ascii_case("origin") {
                            Some(v.trim())
                        } else {
                            None
                        }
                    })
                    .unwrap_or("https://muntru.me");
                let allowed_origin = if origin == "https://muntru.me"
                    || origin == "https://www.muntru.me"
                    || origin.starts_with("http://localhost:")
                    || origin.starts_with("http://127.0.0.1:")
                {
                    origin
                } else {
                    "https://muntru.me"
                };

                let cors_headers = format!(
                    "Access-Control-Allow-Origin: {allowed_origin}\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\nAccess-Control-Allow-Headers: Content-Type\r\nAccess-Control-Allow-Private-Network: true\r\nConnection: close\r\n"
                );

                if first_line.starts_with("OPTIONS ") {
                    let resp = format!("HTTP/1.1 204 No Content\r\n{cors_headers}\r\n");
                    let _ = stream.write_all(resp.as_bytes());
                    continue;
                }

                if first_line.starts_with("GET /ping") {
                    let ir_status = live::current_status();
                    let in_track = ir_status == "on_track";
                    let overlay_active = app
                        .get_webview_window("overlay")
                        .and_then(|w| w.is_visible().ok())
                        .unwrap_or(false);
                    let body = format!(
                        "{{\"status\":\"ready\",\"version\":\"{}\",\"inTrack\":{},\"iracingStatus\":\"{}\",\"overlayActive\":{}}}",
                        env!("CARGO_PKG_VERSION"),
                        in_track,
                        ir_status,
                        overlay_active
                    );
                    let resp = format!(
                        "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\n{cors_headers}\r\n{body}",
                        body.len()
                    );
                    let _ = stream.write_all(resp.as_bytes());
                    continue;
                }

                if first_line.starts_with("POST /command") {
                    let body_part = req.split("\r\n\r\n").nth(1).unwrap_or("");
                    let action = if body_part.contains("edit-hud") {
                        "edit-hud"
                    } else if body_part.contains("sync-week") {
                        "sync-week"
                    } else if body_part.contains("open-app") {
                        "open-app"
                    } else {
                        "launch-overlay"
                    };
                    let ok = handle_external_command(&app, action);
                    let resp_body = if ok {
                        match action {
                            "edit-hud" => "{\"ok\":true,\"message\":\"Modo edición de HUD activado en MMT Sync\"}",
                            "sync-week" => "{\"ok\":true,\"message\":\"Sincronización de setups iniciada en MMT Sync\"}",
                            "open-app" => "{\"ok\":true,\"message\":\"Ventana de MMT Sync abierta\"}",
                            _ => "{\"ok\":true,\"message\":\"Overlays activados en MMT Sync\"}",
                        }
                    } else {
                        "{\"ok\":false,\"message\":\"Comando ignorado\"}"
                    };
                    let resp = format!(
                        "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\n{cors_headers}\r\n{resp_body}",
                        resp_body.len()
                    );
                    let _ = stream.write_all(resp.as_bytes());
                    continue;
                }

                if first_line.starts_with("POST /stream-state") {
                    let body_part = req.split("\r\n\r\n").nth(1).unwrap_or("{}");
                    if let Ok(mut guard) = stream_state_store().lock() {
                        *guard = body_part.to_string();
                    }
                    let resp_body = "{\"ok\":true}";
                    let resp = format!(
                        "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\n{cors_headers}\r\n{resp_body}",
                        resp_body.len()
                    );
                    let _ = stream.write_all(resp.as_bytes());
                    continue;
                }

                if first_line.starts_with("GET /api/stream-state") {
                    let body = stream_state_store()
                        .lock()
                        .map(|g| g.clone())
                        .unwrap_or_else(|_| "{}".to_string());
                    let resp = format!(
                        "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nCache-Control: no-store\r\nContent-Length: {}\r\n{cors_headers}\r\n{body}",
                        body.len()
                    );
                    let _ = stream.write_all(resp.as_bytes());
                    continue;
                }

                if first_line.starts_with("GET /stream") {
                    let html = OBS_STREAM_CANVAS_HTML;
                    let resp = format!(
                        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nContent-Length: {}\r\n{cors_headers}\r\n{html}",
                        html.len()
                    );
                    let _ = stream.write_all(resp.as_bytes());
                    continue;
                }

                let not_found = format!("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n{cors_headers}\r\n");
                let _ = stream.write_all(not_found.as_bytes());
            }
        })
        .ok();
}

fn stream_state_store() -> &'static std::sync::Mutex<String> {
    static STORE: std::sync::OnceLock<std::sync::Mutex<String>> = std::sync::OnceLock::new();
    STORE.get_or_init(|| std::sync::Mutex::new("{}".to_string()))
}

const OBS_STREAM_CANVAS_HTML: &str = r#"<!doctype html>
<html lang="es"><head><meta charset="utf-8"><title>MMT Sync 2.0 · OBS Stream Canvas</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1920px;height:1080px;overflow:hidden;background:transparent;font-family:ui-monospace,Consolas,monospace;color:#f8fafc}
body.single-widget{width:auto;height:auto}
body.single-widget .pod{display:none!important}
body.single-widget .pod.is-solo{display:block!important;position:static!important;top:auto!important;left:auto!important;right:auto!important;bottom:auto!important;margin:4px}
body.single-widget #podFlat.is-solo{display:flex!important}
.pod{position:absolute;background:rgba(9,11,15,.88);border:1px solid rgba(255,255,255,.12);border-radius:12px;padding:10px 12px;backdrop-filter:blur(8px)}
.hdr{font-size:10px;text-transform:uppercase;letter-spacing:.1em;color:#10b981;font-weight:800;margin-bottom:6px;display:flex;justify-content:space-between;gap:8px}
.row{display:grid;grid-template-columns:22px 34px 1fr 56px 56px;gap:6px;align-items:center;font-size:11px;padding:2px 4px;border-radius:4px}
.row.me{background:rgba(16,185,129,.18);color:#6ee7b7;font-weight:800}
.bar{height:8px;border-radius:99px;background:rgba(255,255,255,.12);overflow:hidden}
.bar>i{display:block;height:100%}
.pill{padding:1px 5px;border-radius:4px;font-size:9px;font-weight:900}
#podStandings{top:20px;left:20px;width:360px}
#podFlat{top:20px;left:560px;width:800px;height:52px;display:flex;align-items:center}
#podFuel{top:20px;right:20px;width:270px}
#podWeather{top:148px;right:20px;width:270px}
#podLapTimes{top:276px;right:20px;width:270px}
#podRelative{bottom:20px;left:20px;width:360px}
#podInputs{bottom:20px;left:760px;width:400px}
#podTwitch{bottom:20px;right:20px;width:300px;display:none}
</style><style id="mmtCustomCss"></style></head><body>
<div id="podStandings" data-w="standings" class="pod"><div class="hdr"><span>Standings</span><span id="stTrack">MMT Sync 2.0</span></div><div id="stRows"></div></div>
<div id="podFlat" data-w="flatmap" class="pod"><canvas id="flatCv" width="776" height="34"></canvas></div>
<div id="podFuel" data-w="fuel" class="pod"><div class="hdr"><span>Fuel & Auto-Fuel</span><span id="flSession">LIVE</span></div><div id="flBody" style="font-size:12px;display:grid;gap:4px"></div></div>
<div id="podWeather" data-w="weather" class="pod"><div class="hdr"><span>Clima & Pista</span><span id="wxSof"></span></div><div id="wxBody" style="font-size:11px;display:grid;gap:4px"></div></div>
<div id="podLapTimes" data-w="laptimes" class="pod"><div class="hdr"><span>Lap Times</span><span id="ltAvg"></span></div><div id="ltBody" style="display:grid;gap:2px"></div></div>
<div id="podRelative" data-w="relative" class="pod"><div class="hdr"><span>Relative</span><span id="rlSoF"></span></div><div id="rlRows"></div></div>
<div id="podInputs" data-w="inputs" class="pod"><div class="hdr"><span>Inputs 60Hz</span><span id="inGear">N · 0 km/h</span></div>
  <div style="display:grid;gap:6px">
    <div class="bar"><i id="inThr" style="background:#10b981;width:0%"></i></div>
    <div class="bar"><i id="inBrk" style="background:#ef4444;width:0%"></i></div>
    <div style="display:flex;justify-content:space-between;font-size:10px;color:#94a3b8"><span id="inSteer">Volante: 0°</span><span id="inAbs"></span></div>
  </div>
</div>
<div id="podTwitch" data-w="twitch" class="pod"><div class="hdr"><span style="color:#a78bfa">Twitch Chat</span><span id="twChan">—</span></div><div id="twRows" style="font-family:Inter,system-ui,sans-serif;display:grid;gap:3px;font-size:11px"></div></div>
<script>
const qs=new URLSearchParams(location.search);
const soloWidget=(qs.get('widget')||'').toLowerCase();
if(soloWidget){
  document.body.classList.add('single-widget');
  const target=document.querySelector('[data-w="'+soloWidget+'"]');
  if(target)target.classList.add('is-solo');
}
let twWs=null,twChannel='',twMsgs=[];
function esc(s){return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function connectTwitch(ch){
  ch=(ch||'').trim().toLowerCase().replace(/^#/,'').replace(/[^a-z0-9_]/g,'');
  if(!ch||ch===twChannel)return;
  twChannel=ch;
  document.getElementById('twChan').textContent='#'+ch;
  if(!soloWidget)document.getElementById('podTwitch').style.display='block';
  try{if(twWs)twWs.close();}catch{}
  try{
    twWs=new WebSocket('wss://irc-ws.chat.twitch.tv:443');
    twWs.onopen=()=>{twWs.send('CAP REQ :twitch.tv/tags');twWs.send('PASS SCHMOOPIIE');twWs.send('NICK justinfan'+Math.floor(10000+Math.random()*89999));twWs.send('JOIN #'+ch);};
    twWs.onmessage=(ev)=>{
      for(const ln of String(ev.data||'').split('\r\n')){
        if(ln.startsWith('PING')){twWs.send('PONG :tmi.twitch.tv');continue;}
        if(!ln.includes(' PRIVMSG '))continue;
        const m=ln.match(/display-name=([^;]*)/),c=ln.match(/color=(#[0-9a-fA-F]{6})/),ti=ln.indexOf(' :');
        const txt=ti>0?ln.slice(ti+2).trim():'';
        if(!txt)continue;
        twMsgs.push({u:(m&&m[1])||'Viewer',c:(c&&c[1])||'#34d399',t:txt.slice(0,180)});
        if(twMsgs.length>8)twMsgs.shift();
        document.getElementById('twRows').innerHTML=twMsgs.map(x=>`<div><b style="color:${x.c}">${esc(x.u)}:</b> ${esc(x.t)}</div>`).join('');
      }
    };
  }catch{}
}
if(qs.get('channel'))connectTwitch(qs.get('channel'));
let lastCss='';
async function tick(){
  try{
    const r=await fetch('/api/stream-state',{cache:'no-store'});
    const d=await r.json();
    if(!d)return;
    if(typeof d.customCss==='string'&&d.customCss!==lastCss){lastCss=d.customCss;document.getElementById('mmtCustomCss').textContent=d.customCss;}
    if(d.twitchChannel&&!twChannel)connectTwitch(d.twitchChannel);
    if(!d.track)return;
    document.getElementById('stTrack').textContent=d.track;
    document.getElementById('flSession').textContent=d.sessionType||'LIVE';
    document.getElementById('stRows').innerHTML=(d.standings||[]).slice(0,10).map(x=>`<div class="row ${x.me?'me':''}"><span>${x.pos}</span><span>#${x.num}</span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(x.name)}</span><span style="text-align:right;color:#94a3b8">${esc(x.ir||'')}</span><span style="text-align:right">${esc(x.last||'')}</span></div>`).join('');
    document.getElementById('rlRows').innerHTML=(d.relative||[]).slice(0,7).map(x=>`<div class="row ${x.me?'me':''}"><span>${x.pos||''}</span><span>#${x.num}</span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(x.name)}</span><span style="text-align:right;color:#94a3b8">${esc(x.ir||'')}</span><span style="text-align:right;color:${x.ahead?'#f87171':'#34d399'}">${esc(x.gap||'')}</span></div>`).join('');
    const af=d.autoFuelTarget>0?`<div>Auto-Fuel: <span class="pill" style="background:#10b981;color:#090b0f">+${d.autoFuelTarget} L → iRacing</span></div>`:'';
    document.getElementById('flBody').innerHTML=`<div>Combustible: <b>${(d.fuelL||0).toFixed(2)} L</b></div><div>Vueltas rest.: <b>${(d.fuelLaps||0).toFixed(1)}</b></div><div>Consumo/vta: <b>${(d.fuelPerLap||0).toFixed(2)} L</b></div>${af}`;
    if(d.weather){
      document.getElementById('wxSof').textContent=d.sof>0?('SOF '+Math.round(d.sof)):'';
      document.getElementById('wxBody').innerHTML=`<div style="display:flex;justify-content:space-between"><span>Pista: <b style="color:#fbbf24">${Number(d.weather.trackTemp||0).toFixed(1)}°C</b></span><span>Aire: <b>${Number(d.weather.airTemp||0).toFixed(1)}°C</b></span></div><div style="display:flex;justify-content:space-between"><span>Viento: <b style="color:#38bdf8">${Math.round(d.weather.windKmh||0)} km/h</b></span><span>Lluvia: <b>${Math.round(d.weather.rainPct||0)}%</b></span></div>`;
    }
    if(Array.isArray(d.lapHistory)){
      document.getElementById('ltAvg').textContent=d.lapAvgStr?('AVG '+d.lapAvgStr):'';
      document.getElementById('ltBody').innerHTML=d.lapHistory.slice(0,6).map(l=>`<div style="display:grid;grid-template-columns:34px 1fr 58px;font-size:11px;${l.isBest?'color:#c084fc;font-weight:800':''}"><span>L${l.lap}</span><span>${esc(l.timeStr)}</span><span style="text-align:right;color:${l.isBest?'#c084fc':'#94a3b8'}">${l.isBest?'BEST':'+'+Number(l.deltaBestSec||0).toFixed(3)}</span></div>`).join('');
    }
    document.getElementById('inGear').textContent=`${d.gear>0?d.gear:d.gear===0?'N':'R'} · ${Math.round(d.speedKmh||0)} km/h`;
    document.getElementById('inThr').style.width=Math.round((d.throttle||0)*100)+'%';
    const brkBar=document.getElementById('inBrk');
    brkBar.style.width=Math.round((d.brake||0)*100)+'%';
    brkBar.style.background=d.absActive?'#facc15':'#ef4444';
    document.getElementById('inSteer').textContent='Volante: '+Math.round((d.steering||0)*57.2958)+'°';
    document.getElementById('inAbs').innerHTML=d.absActive?'<span class="pill" style="background:#facc15;color:#090b0f">ABS</span>':'';
    const cv=document.getElementById('flatCv'),ctx=cv.getContext('2d');
    ctx.clearRect(0,0,cv.width,cv.height);
    ctx.strokeStyle='rgba(148,163,184,.45)';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(14,17);ctx.lineTo(cv.width-14,17);ctx.stroke();
    (d.flatDots||[]).forEach(p=>{const x=14+p.pct*(cv.width-28);ctx.fillStyle=p.me?'#10b981':(p.color||'#38bdf8');ctx.beginPath();ctx.arc(x,17,p.me?7:5,0,Math.PI*2);ctx.fill();});
  }catch{}
}
setInterval(tick,120);tick();
</script></body></html>"#;

#[derive(serde::Serialize, serde::Deserialize, Clone, Copy)]
struct OverlayFrame {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

fn overlay_frame_path() -> std::path::PathBuf {
    folders::app_data_dir().join("overlay-frame.json")
}

fn save_overlay_frame(frame: &OverlayFrame) {
    let path = overlay_frame_path();
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string(frame) {
        let _ = std::fs::write(path, json);
    }
}

fn load_overlay_frame() -> Option<OverlayFrame> {
    let raw = std::fs::read_to_string(overlay_frame_path()).ok()?;
    serde_json::from_str::<OverlayFrame>(&raw).ok()
}

fn logical_monitor_frame(monitor: &tauri::Monitor) -> OverlayFrame {
    let scale = monitor.scale_factor().max(0.5);
    OverlayFrame {
        x: monitor.position().x as f64 / scale,
        y: monitor.position().y as f64 / scale,
        width: (monitor.size().width as f64 / scale).max(320.0),
        height: (monitor.size().height as f64 / scale).max(240.0),
    }
}

fn primary_overlay_frame(app: &AppHandle) -> OverlayFrame {
    app.primary_monitor()
        .ok()
        .flatten()
        .map(|monitor| logical_monitor_frame(&monitor))
        .unwrap_or(OverlayFrame { x: 0.0, y: 0.0, width: 1920.0, height: 1080.0 })
}

fn physical_monitor_rects(app: &AppHandle) -> Vec<iracing_monitor::MonitorRect> {
    let Ok(monitors) = app.available_monitors() else {
        return Vec::new();
    };
    monitors
        .into_iter()
        .map(|monitor| {
            let name = monitor
                .name()
                .cloned()
                .unwrap_or_else(|| {
                    format!(
                        "{}x{}@{},{}",
                        monitor.size().width,
                        monitor.size().height,
                        monitor.position().x,
                        monitor.position().y
                    )
                });
            iracing_monitor::MonitorRect {
                name,
                x: monitor.position().x as f64,
                y: monitor.position().y as f64,
                width: monitor.size().width as f64,
                height: monitor.size().height as f64,
            }
        })
        .collect()
}

fn logical_frame_for_physical(app: &AppHandle, physical: &iracing_monitor::MonitorRect) -> OverlayFrame {
    if let Ok(monitors) = app.available_monitors() {
        for monitor in monitors {
            let same_origin = (monitor.position().x as f64 - physical.x).abs() <= 8.0
                && (monitor.position().y as f64 - physical.y).abs() <= 8.0;
            let same_size = (monitor.size().width as f64 - physical.width).abs() <= 8.0
                && (monitor.size().height as f64 - physical.height).abs() <= 8.0;
            if same_origin || same_size && (monitor.position().x as f64 - physical.x).abs() <= 16.0 {
                return logical_monitor_frame(&monitor);
            }
        }
    }
    OverlayFrame {
        x: physical.x,
        y: physical.y,
        width: physical.width.max(320.0),
        height: physical.height.max(240.0),
    }
}

/// Monitor real de iRacing; si no hay ventana, preferencia guardada; primario solo como último recurso.
fn iracing_overlay_frame(app: &AppHandle) -> OverlayFrame {
    let monitors = physical_monitor_rects(app);
    let detected = iracing_monitor::detect_iracing_monitor(&monitors);
    if let Some((mon, _win, fullscreen)) = detected.as_ref() {
        iracing_monitor::persist_monitor(mon, *fullscreen);
        return logical_frame_for_physical(app, mon);
    }
    let saved = iracing_monitor::load_screen_pref();
    if let Some(mon) = iracing_monitor::resolve_overlay_monitor(&monitors, None, saved) {
        return logical_frame_for_physical(app, &mon);
    }
    if let Some(saved_frame) = load_overlay_frame() {
        if saved_frame.width >= 320.0 && saved_frame.height >= 240.0 {
            if let Some(full) = monitor_frame_at(app, saved_frame.x, saved_frame.y, saved_frame.width, saved_frame.height) {
                return full;
            }
        }
    }
    primary_overlay_frame(app)
}

fn spawn_iracing_monitor_watch(app: AppHandle) {
    std::thread::Builder::new()
        .name("mmt-iracing-monitor".into())
        .spawn(move || {
            let mut last: Option<iracing_monitor::MonitorRect> = None;
            let mut last_fullscreen: Option<bool> = None;
            loop {
                std::thread::sleep(Duration::from_millis(800));
                if !OVERLAY_WANTED.load(Ordering::Relaxed) {
                    continue;
                }
                let monitors = physical_monitor_rects(&app);
                let Some((mon, _win, fullscreen)) = iracing_monitor::detect_iracing_monitor(&monitors) else {
                    continue;
                };
                let changed = last
                    .as_ref()
                    .map(|prev| iracing_monitor::frames_differ(prev, &mon))
                    .unwrap_or(true)
                    || last_fullscreen != Some(fullscreen);
                if !changed {
                    continue;
                }
                last = Some(mon.clone());
                last_fullscreen = Some(fullscreen);
                iracing_monitor::persist_monitor(&mon, fullscreen);
                let frame = logical_frame_for_physical(&app, &mon);
                for window in overlay_windows(&app) {
                    place_overlay_window(&window, &frame);
                    let _ = window.emit("mmt-overlay-repaint", ());
                }
            }
        })
        .ok();
}

fn monitor_frame_at(app: &AppHandle, x: f64, y: f64, w: f64, h: f64) -> Option<OverlayFrame> {
    let monitors = app.available_monitors().ok()?;
    let cx = x + w / 2.0;
    let cy = y + h / 2.0;
    monitors.into_iter().find_map(|monitor| {
        let frame = logical_monitor_frame(&monitor);
        let inside = cx >= frame.x && cx < frame.x + frame.width && cy >= frame.y && cy < frame.y + frame.height;
        inside.then_some(frame)
    })
}

fn resolved_overlay_frame(app: &AppHandle) -> OverlayFrame {
    iracing_overlay_frame(app)
}

fn place_overlay_window(window: &tauri::WebviewWindow, frame: &OverlayFrame) {
    use tauri::{LogicalPosition, LogicalSize};
    if OVERLAY_PLACING.swap(true, Ordering::AcqRel) {
        return;
    }
    let _ = window.set_position(LogicalPosition::new(frame.x, frame.y));
    let _ = window.set_size(LogicalSize::new(frame.width, frame.height));
    save_overlay_frame(frame);
    OVERLAY_PLACING.store(false, Ordering::Release);
}

fn overlay_windows(app: &AppHandle) -> Vec<tauri::WebviewWindow> {
    app.webview_windows()
        .into_iter()
        .filter(|(label, _)| label == "overlay" || label.starts_with("overlay-"))
        .map(|(_, window)| window)
        .collect()
}

#[cfg(windows)]
fn prepare_overlay_surface(window: &tauri::WebviewWindow) {
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetWindowLongW, SetWindowLongW, SetWindowPos, GWL_EXSTYLE, GWL_STYLE, HWND_TOPMOST,
        SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, WS_BORDER, WS_CAPTION,
        WS_DLGFRAME, WS_EX_CLIENTEDGE, WS_EX_DLGMODALFRAME, WS_EX_STATICEDGE, WS_EX_TOOLWINDOW,
        WS_EX_WINDOWEDGE, WS_MAXIMIZEBOX, WS_MINIMIZEBOX, WS_POPUP, WS_SYSMENU, WS_THICKFRAME,
    };
    let Ok(hwnd) = window.hwnd() else {
        return;
    };
    let hwnd = hwnd.0 as windows_sys::Win32::Foundation::HWND;
    unsafe {
        // Eliminar cualquier estilo de barra de título o marco Win32 para que nunca aparezca
        // la barra blanca/gris clásica arriba en Windows 10/11 (y NO desactivar DWM NC rendering).
        let style = GetWindowLongW(hwnd, GWL_STYLE) as u32;
        let frame_bits = WS_CAPTION
            | WS_THICKFRAME
            | WS_BORDER
            | WS_DLGFRAME
            | WS_SYSMENU
            | WS_MINIMIZEBOX
            | WS_MAXIMIZEBOX;
        let clean_style = (style & !frame_bits) | WS_POPUP;
        if clean_style != style {
            SetWindowLongW(hwnd, GWL_STYLE, clean_style as i32);
        }

        let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
        let edge_bits = WS_EX_DLGMODALFRAME | WS_EX_WINDOWEDGE | WS_EX_CLIENTEDGE | WS_EX_STATICEDGE;
        let clean_ex = (ex_style & !edge_bits) | WS_EX_TOOLWINDOW;
        if clean_ex != ex_style {
            SetWindowLongW(hwnd, GWL_EXSTYLE, clean_ex as i32);
        }

        let transitions_off: i32 = 1;
        let _ = windows_sys::Win32::Graphics::Dwm::DwmSetWindowAttribute(
            hwnd,
            3,
            &transitions_off as *const i32 as *const _,
            4,
        );
        let do_not_round: u32 = 1;
        let _ = windows_sys::Win32::Graphics::Dwm::DwmSetWindowAttribute(
            hwnd,
            33,
            &do_not_round as *const u32 as *const _,
            4,
        );

        let _ = SetWindowPos(
            hwnd,
            HWND_TOPMOST,
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_FRAMECHANGED,
        );
    }
}

#[cfg(not(windows))]
fn prepare_overlay_surface(_window: &tauri::WebviewWindow) {}

fn watch_overlay_geometry(window: &tauri::WebviewWindow) {
    let watched = window.clone();
    window.on_window_event(move |event| {
        if !OVERLAY_REVEALED.load(Ordering::Relaxed) {
            return;
        }
        if !matches!(event, WindowEvent::Moved(_) | WindowEvent::Resized(_)) {
            return;
        }
        if OVERLAY_PLACING.load(Ordering::Relaxed) {
            let _ = watched.emit("mmt-overlay-repaint", ());
            return;
        }
        let app = watched.app_handle();
        let snap = match (watched.outer_position(), watched.inner_size(), watched.scale_factor()) {
            (Ok(pos), Ok(size), Ok(scale)) => {
                let scale = scale.max(0.5);
                let x = pos.x as f64 / scale;
                let y = pos.y as f64 / scale;
                let w = size.width as f64 / scale;
                let h = size.height as f64 / scale;
                match monitor_frame_at(app, x, y, w, h) {
                    Some(full) => {
                        let too_small = w < full.width * 0.5 || h < full.height * 0.5;
                        too_small.then_some(full)
                    }
                    None => Some(iracing_overlay_frame(app)),
                }
            }
            _ => None,
        };
        if let Some(frame) = snap {
            place_overlay_window(&watched, &frame);
        }
        let _ = watched.emit("mmt-overlay-repaint", ());
    });
}

fn apply_overlay_edit_state(app: &AppHandle, editing: bool) {
    OVERLAY_EDITING.store(editing, Ordering::Relaxed);
    for window in overlay_windows(app) {
        if !window.is_visible().unwrap_or(false) {
            continue;
        }
        let _ = window.set_always_on_top(true);
        if editing {
            let _ = window.set_focusable(true);
            let _ = window.set_ignore_cursor_events(false);
            let _ = window.set_focus();
        } else {
            let _ = window.set_ignore_cursor_events(true);
            let _ = window.set_focusable(false);
        }
        let _ = window.set_always_on_top(true);
        let _ = window.emit("mmt-overlay-edit", editing);
    }
    let _ = app.emit_to("main", "mmt-overlay-edit", editing);
}

#[cfg(windows)]
fn spawn_overlay_hotkeys(app: AppHandle) {
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
        GetAsyncKeyState, VK_CONTROL, VK_F10, VK_F9, VK_MENU, VK_SHIFT,
    };
    std::thread::spawn(move || {
        let mut prev_f9 = false;
        let mut prev_f10 = false;
        let mut prev_alt_e = false;
        let mut prev_alt_h = false;
        let mut prev_ctrl_shift_h = false;
        let mut prev_alt_r = false;
        loop {
            std::thread::sleep(std::time::Duration::from_millis(60));
            let f9_down = unsafe { (GetAsyncKeyState(VK_F9 as i32) as u16 & 0x8000) != 0 };
            let f10_down = unsafe { (GetAsyncKeyState(VK_F10 as i32) as u16 & 0x8000) != 0 };
            let alt_down = unsafe { (GetAsyncKeyState(VK_MENU as i32) as u16 & 0x8000) != 0 };
            let ctrl_down = unsafe { (GetAsyncKeyState(VK_CONTROL as i32) as u16 & 0x8000) != 0 };
            let shift_down = unsafe { (GetAsyncKeyState(VK_SHIFT as i32) as u16 & 0x8000) != 0 };
            let h_down = unsafe { (GetAsyncKeyState(b'H' as i32) as u16 & 0x8000) != 0 };
            let alt_e = alt_down && unsafe { (GetAsyncKeyState(b'E' as i32) as u16 & 0x8000) != 0 };
            let alt_h = alt_down && h_down;
            let ctrl_shift_h = ctrl_down && shift_down && h_down;
            let alt_r = alt_down && unsafe { (GetAsyncKeyState(b'R' as i32) as u16 & 0x8000) != 0 };

            if (f9_down && !prev_f9) || (alt_e && !prev_alt_e) {
                let app_clone = app.clone();
                tauri::async_runtime::spawn(async move {
                    if let Err(msg) = open_overlay_editing(app_clone.clone()).await {
                        let _ = app_clone.emit_to("main", "mmt-notice", msg);
                    }
                });
            }
            if (f10_down && !prev_f10) || (alt_h && !prev_alt_h) || (ctrl_shift_h && !prev_ctrl_shift_h) {
                let app_clone = app.clone();
                let show = !app
                    .get_webview_window("overlay")
                    .map(|w| w.is_visible().unwrap_or(false))
                    .unwrap_or(false);
                tauri::async_runtime::spawn(async move {
                    if let Err(msg) = toggle_overlay(app_clone.clone(), show).await {
                        let _ = app_clone.emit_to("main", "mmt-notice", msg);
                    }
                });
            }
            if alt_r && !prev_alt_r {
                let _ = app.emit_to("overlay", "mmt-reset-delta", ());
            }
            prev_f9 = f9_down;
            prev_f10 = f10_down;
            prev_alt_e = alt_e;
            prev_alt_h = alt_h;
            prev_ctrl_shift_h = ctrl_shift_h;
            prev_alt_r = alt_r;
        }
    });
}

#[cfg(not(windows))]
fn spawn_overlay_hotkeys(_app: AppHandle) {}

#[tauri::command]
async fn sync_overlay_widgets(app: AppHandle, enabled: Vec<String>, present: bool) -> Result<bool, String> {
    {
        let mut guard = ENABLED_OVERLAY_WIDGETS.lock().unwrap_or_else(|err| err.into_inner());
        *guard = Some(enabled.clone());
    }
    let _ = app.emit("mmt-overlay-widgets", &enabled);
    if enabled.is_empty() {
        if app.get_webview_window("overlay").is_some() {
            return set_overlay_visible(app, false).await;
        }
        return Ok(false);
    }
    if present {
        return set_overlay_visible(app, true).await;
    }
    Ok(app.get_webview_window("overlay").is_some())
}

#[tauri::command]
fn set_light_perf(app: AppHandle, enabled: bool) {
    let _ = app.emit("mmt-light-perf", enabled);
}

#[tauri::command]
async fn toggle_overlay(app: AppHandle, show: bool) -> Result<bool, String> {
    OVERLAY_AUTO_HIDDEN_OFF_TRACK.store(false, Ordering::Relaxed);
    if show {
        OVERLAY_EDITING.store(false, Ordering::Relaxed);
    }
    set_overlay_visible(app, show).await
}

#[tauri::command]
async fn open_overlay_editing(app: AppHandle) -> Result<(), String> {
    OVERLAY_AUTO_HIDDEN_OFF_TRACK.store(false, Ordering::Relaxed);
    // Un overlay oculto (reutilizado tras F10) cuenta como cerrado: F9 lo vuelve a mostrar en edición.
    let visible = app
        .get_webview_window("overlay")
        .map(|w| w.is_visible().unwrap_or(false))
        .unwrap_or(false);
    if !visible {
        OVERLAY_EDITING.store(true, Ordering::Relaxed);
        set_overlay_visible(app.clone(), true).await?;
        apply_overlay_edit_state(&app, true);
        return Ok(());
    }
    let next = !OVERLAY_EDITING.load(Ordering::Relaxed);
    apply_overlay_edit_state(&app, next);
    Ok(())
}

#[tauri::command]
fn set_hide_off_track(enabled: bool) {
    HIDE_OFF_TRACK.store(enabled, std::sync::atomic::Ordering::Relaxed);
    if !enabled {
        OVERLAY_AUTO_HIDDEN_OFF_TRACK.store(false, std::sync::atomic::Ordering::Relaxed);
    }
}

fn reveal_overlay(window: &tauri::WebviewWindow) {
    OVERLAY_REVEALED.store(true, Ordering::Release);
    let _ = window.unminimize();
    prepare_overlay_surface(window);
    let _ = window.set_always_on_top(true);
    let editing = OVERLAY_EDITING.load(Ordering::Relaxed);
    if editing {
        let _ = window.set_focusable(true);
        let _ = window.set_ignore_cursor_events(false);
        let _ = window.show();
        let _ = window.set_focus();
    } else {
        let _ = window.show();
        let _ = window.set_ignore_cursor_events(true);
        let _ = window.set_focusable(false);
    }
    let _ = window.set_always_on_top(true);
    let _ = window.emit("mmt-overlay-repaint", ());
}

fn overlay_profile_root() -> std::path::PathBuf {
    #[cfg(windows)]
    {
        if let Ok(local) = std::env::var("LOCALAPPDATA") {
            return std::path::PathBuf::from(local).join("MMT Sync");
        }
    }
    folders::app_data_dir()
}

#[derive(serde::Serialize)]
struct CareerLocalDriver {
    name: String,
    source: String,
    irating: Option<i32>,
}

#[derive(serde::Serialize)]
struct CareerFilesSnapshot {
    iracing_dir: String,
    found_files: Vec<String>,
    seasons: Vec<String>,
    drivers: Vec<CareerLocalDriver>,
    real_irating: Option<i32>,
}

fn career_iracing_docs_dir() -> std::path::PathBuf {
    if let Some(dir) = folders::detect_iracing_docs_dir() {
        return dir;
    }
    if let Some(setups) = folders::detect_setups_dir() {
        if let Some(parent) = setups.parent() {
            return parent.to_path_buf();
        }
    }
    #[cfg(windows)]
    {
        if let Ok(profile) = std::env::var("USERPROFILE") {
            return std::path::PathBuf::from(profile).join("Documents").join("iRacing");
        }
    }
    #[cfg(not(windows))]
    {
        if let Ok(home) = std::env::var("HOME") {
            let home = std::path::PathBuf::from(home);
            let documents = home.join("Documents").join("iRacing");
            let documentos = home.join("Documentos").join("iRacing");
            if documents.exists() {
                return documents;
            }
            if documentos.exists() {
                return documentos;
            }
            return documents;
        }
    }
    std::path::PathBuf::from("Documents").join("iRacing")
}

#[tauri::command]
fn read_career_mode_files() -> CareerFilesSnapshot {
    let base = career_iracing_docs_dir();
    let mut found_files = Vec::new();
    let mut seasons = Vec::new();
    let mut drivers = Vec::new();
    let mut seen_drivers = std::collections::HashSet::new();

    for sub in ["career", "aiseasons", "airosters", "profiles"] {
        let dir = base.join(sub);
        if let Ok(rd) = std::fs::read_dir(&dir) {
            for entry in rd.flatten() {
                let p = entry.path();
                if p.is_file() {
                    let fname = entry.file_name().to_string_lossy().to_string();
                    found_files.push(format!("{sub}{}{fname}", std::path::MAIN_SEPARATOR));
                    if (sub == "career" || sub == "aiseasons") && fname.to_ascii_lowercase().ends_with(".json") {
                        seasons.push(fname.trim_end_matches(".json").to_string());
                    }
                    if fname.to_ascii_lowercase().ends_with(".json") {
                        if let Ok(raw) = std::fs::read_to_string(&p) {
                            if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) {
                                if let Some(arr) = val.get("drivers").and_then(|d| d.as_array()) {
                                    for d in arr.iter().take(24) {
                                        if let Some(name) = d.get("driverName").or_else(|| d.get("name")).and_then(|v| v.as_str()) {
                                            if !name.trim().is_empty() && seen_drivers.insert(name.to_string()) {
                                                let ir = d.get("iRating").or_else(|| d.get("irating")).and_then(|v| v.as_i64()).map(|n| n as i32);
                                                drivers.push(CareerLocalDriver {
                                                    name: name.to_string(),
                                                    source: format!("{sub}{}{fname}", std::path::MAIN_SEPARATOR),
                                                    irating: ir,
                                                });
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    let mut real_irating: Option<i32> = None;
    let skill_ini = base.join("skilldata.ini");
    if skill_ini.is_file() {
        found_files.push("skilldata.ini".to_string());
        if let Ok(raw) = std::fs::read_to_string(&skill_ini) {
            for line in raw.lines() {
                let trimmed = line.trim();
                if let Some((k, v)) = trimmed.split_once('=') {
                    if k.trim().eq_ignore_ascii_case("irating") {
                        if let Ok(n) = v.trim().parse::<i32>() {
                            if n > 0 {
                                real_irating = Some(n);
                            }
                        }
                    }
                }
            }
        }
    }

    CareerFilesSnapshot {
        iracing_dir: base.to_string_lossy().to_string(),
        found_files,
        seasons,
        drivers,
        real_irating,
    }
}

fn cleanup_stale_overlay_profiles(root: &std::path::Path) {
    let Ok(rd) = std::fs::read_dir(root) else {
        return;
    };
    let current_pid_prefix = format!("webview-overlay-pid-{}", std::process::id());
    for entry in rd.flatten() {
        let name = entry.file_name();
        if let Some(s) = name.to_str() {
            let is_stale_fb = s.starts_with("webview-overlay-fb-");
            let is_other_pid = s.starts_with("webview-overlay-pid-") && s != current_pid_prefix;
            if is_stale_fb || is_other_pid {
                let _ = std::fs::remove_dir_all(entry.path());
            }
        }
    }
}

/// Argumentos de navegador de la ventana principal (tauri.conf.json). WebView2 solo permite un
/// entorno por carpeta de datos: toda ventana que comparta WEBVIEW2_USER_DATA_FOLDER debe pedirlo
/// con exactamente los mismos argumentos u obtiene HRESULT 0x8007139F (ERROR_INVALID_STATE).
fn main_browser_args(app: &AppHandle) -> Option<String> {
    app.config()
        .app
        .windows
        .iter()
        .find(|w| w.label == "main")
        .and_then(|w| w.additional_browser_args.clone())
}

fn build_overlay_window(
    app: &AppHandle,
    frame: &OverlayFrame,
    transparent: bool,
) -> tauri::Result<tauri::WebviewWindow> {
    let mut builder = tauri::WebviewWindowBuilder::new(
        app,
        "overlay",
        tauri::WebviewUrl::App("index.html".into()),
    )
    .title("MMT Sync")
    .position(frame.x, frame.y)
    .inner_size(frame.width, frame.height)
    .decorations(false)
    .shadow(false)
    .resizable(false)
    .skip_taskbar(true)
    .always_on_top(true)
    .visible(false)
    .focused(false)
    .focusable(OVERLAY_EDITING.load(Ordering::Relaxed))
    .initialization_script("window.__MMT_OVERLAY__=1;try{document.documentElement.classList.add('overlay-mode')}catch(e){}");
    // Mismo entorno WebView2 que la ventana principal: misma carpeta de datos (sin data_directory
    // propio) y mismos argumentos de navegador.
    if let Some(args) = main_browser_args(app) {
        builder = builder.additional_browser_args(&args);
    }
    if transparent {
        builder = builder
            .transparent(true)
            .background_color(tauri::webview::Color(0, 0, 0, 0));
    }
    builder.build()
}

/// Libera OVERLAY_OPENING al salir de la apertura por cualquier camino (Ok, Err o pánico).
struct OverlayOpeningGuard;

impl Drop for OverlayOpeningGuard {
    fn drop(&mut self) {
        OVERLAY_OPENING.store(false, Ordering::Release);
    }
}

/// Destruye la ventana "overlay" (si existe) y espera a que la etiqueta quede libre antes de
/// devolver, para no recrear la misma etiqueta mientras la anterior aún se está cerrando.
async fn destroy_overlay_and_wait(app: &AppHandle) -> bool {
    if let Some(window) = app.get_webview_window("overlay") {
        let _ = window.destroy();
    }
    for _ in 0..40 {
        if app.get_webview_window("overlay").is_none() {
            return true;
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
    app.get_webview_window("overlay").is_none()
}

fn overlay_error_message(raw: &str) -> String {
    let lower = raw.to_ascii_lowercase();
    if lower.contains("8007139f") || lower.contains("invalid state") || lower.contains("estado no v") {
        return "No se pudo abrir el overlay (WebView2 0x8007139F). Reinicia MMT Sync; si se repite, actualiza WebView2 Runtime desde Windows Update y vuelve a intentarlo.".into();
    }
    if lower.contains("webview2") || lower.contains("0x8007") || lower.contains("0x8000") {
        return format!("No se pudo abrir el overlay ({raw}). Reinicia MMT Sync y comprueba que WebView2 Runtime está actualizado.");
    }
    format!("No se pudo abrir el overlay: {raw}")
}

/// Si la página del overlay no llega a llamar a notify_overlay_ready (fallo de carga o de
/// render), la ventana quedaría creada pero invisible. Tras un margen se muestra igualmente
/// (si el usuario sigue queriéndola visible) para que el estado nunca quede colgado.
fn schedule_overlay_reveal_fallback(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(3500)).await;
        if !OVERLAY_WANTED.load(Ordering::Acquire) || OVERLAY_REVEALED.load(Ordering::Acquire) {
            return;
        }
        if let Some(window) = app.get_webview_window("overlay") {
            live::note_overlay_listening(true);
            reveal_overlay(&window);
            live::replay_overlay_cache(&app);
        }
    });
}

pub(crate) async fn set_overlay_visible(app: AppHandle, show: bool) -> Result<bool, String> {
    if show {
        OVERLAY_WANTED.store(true, Ordering::Release);
        if let Some(window) = app.get_webview_window("overlay") {
            live::note_overlay_listening(true);
            reveal_overlay(&window);
            let _ = window.emit("mmt-overlay-repaint", ());
            let _ = app.emit_to("main", "mmt-overlay-visibility", true);
            return Ok(true);
        }
        if OVERLAY_OPENING
            .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
            .is_err()
        {
            // Apertura ya en curso (doble clic, F10 + botón...): esperar su resultado en lugar
            // de lanzar una segunda creación con la misma etiqueta.
            for _ in 0..120 {
                tokio::time::sleep(Duration::from_millis(50)).await;
                if !OVERLAY_OPENING.load(Ordering::Acquire) {
                    break;
                }
            }
            if app.get_webview_window("overlay").is_some() {
                let _ = app.emit_to("main", "mmt-overlay-visibility", true);
                return Ok(true);
            }
            if OVERLAY_OPENING.load(Ordering::Acquire) {
                return Err("El overlay ya se está abriendo. Espera unos segundos.".into());
            }
            OVERLAY_WANTED.store(false, Ordering::Release);
            let _ = app.emit_to("main", "mmt-overlay-visibility", false);
            return Err("No se pudo abrir el overlay. Vuelve a intentarlo o reinicia MMT Sync.".into());
        }
        let _opening = OverlayOpeningGuard;
        // Una etiqueta "overlay" medio cerrada impediría crear la nueva: esperar a que se libere.
        if !destroy_overlay_and_wait(&app).await {
            OVERLAY_WANTED.store(false, Ordering::Release);
            let _ = app.emit_to("main", "mmt-overlay-visibility", false);
            return Err("El overlay anterior aún se está cerrando. Vuelve a intentarlo en unos segundos.".into());
        }
        OVERLAY_REVEALED.store(false, Ordering::Release);
        let frame = resolved_overlay_frame(&app);
        cleanup_stale_overlay_profiles(&overlay_profile_root());

        // Intento 1: overlay transparente sobre el mismo entorno WebView2 que la ventana principal.
        // Intento 2 (solo si falla algo distinto del entorno): misma configuración sin transparencia.
        let built = match build_overlay_window(&app, &frame, true) {
            Ok(win) => Ok(win),
            Err(first) => {
                let first_msg = first.to_string();
                if first_msg.to_ascii_lowercase().contains("8007139f") {
                    Err(first_msg)
                } else if destroy_overlay_and_wait(&app).await {
                    build_overlay_window(&app, &frame, false).map_err(|e| e.to_string())
                } else {
                    Err(first_msg)
                }
            }
        };
        let window = match built {
            Ok(window) => window,
            Err(msg) => {
                let _ = destroy_overlay_and_wait(&app).await;
                OVERLAY_WANTED.store(false, Ordering::Release);
                OVERLAY_EDITING.store(false, Ordering::Relaxed);
                live::note_overlay_listening(false);
                let _ = app.emit_to("main", "mmt-overlay-visibility", false);
                let _ = app.emit_to("main", "mmt-overlay-edit", false);
                return Err(overlay_error_message(&msg));
            }
        };
        prepare_overlay_surface(&window);
        watch_overlay_geometry(&window);
        save_overlay_frame(&frame);
        schedule_overlay_reveal_fallback(&app);
        let _ = app.emit_to("main", "mmt-overlay-visibility", true);
        Ok(true)
    } else {
        OVERLAY_WANTED.store(false, Ordering::Release);
        OVERLAY_EDITING.store(false, Ordering::Relaxed);
        OVERLAY_REVEALED.store(false, Ordering::Release);
        live::note_overlay_listening(false);
        if let Some(window) = app.get_webview_window("overlay") {
            // Ocultar y reutilizar la ventana: recrearla en cada F10 multiplicaba las
            // creaciones de WebView2 y las carreras de cierre/apertura con la misma etiqueta.
            let _ = window.set_ignore_cursor_events(true);
            let _ = window.set_focusable(false);
            let _ = window.hide();
        }
        trim_working_set();
        let _ = app.emit_to("main", "mmt-overlay-visibility", false);
        let _ = app.emit_to("main", "mmt-overlay-edit", false);
        Ok(false)
    }
}

/// A modal opened inside the HUD window: make it clickable even while the HUD is locked (click-through),
/// then restore the locked / editing state as soon as it closes. Never steals focus while driving otherwise.
#[tauri::command]
fn set_overlay_interactive(app: AppHandle, interactive: bool) {
    let editing = OVERLAY_EDITING.load(Ordering::Relaxed);
    for window in overlay_windows(&app) {
        if !window.is_visible().unwrap_or(false) {
            continue;
        }
        if interactive || editing {
            let _ = window.set_focusable(true);
            let _ = window.set_ignore_cursor_events(false);
            if interactive {
                let _ = window.set_focus();
            }
        } else {
            let _ = window.set_ignore_cursor_events(true);
            let _ = window.set_focusable(false);
        }
    }
}

#[tauri::command]
async fn set_overlay_edit(app: AppHandle, editing: bool) -> Result<(), String> {
    if overlay_windows(&app).is_empty() {
        return Err("Ventana de overlay no encontrada".into());
    }
    apply_overlay_edit_state(&app, editing);
    Ok(())
}

#[tauri::command]
fn set_main_telemetry(enabled: bool) {
    live::MAIN_TELEMETRY_ENABLED.store(enabled, Ordering::Relaxed);
}

#[tauri::command]
fn notify_overlay_ready(app: AppHandle) {
    live::replay_overlay_cache(&app);
    // Si el usuario ocultó el overlay mientras cargaba, no volver a mostrarlo.
    if !OVERLAY_WANTED.load(Ordering::Acquire) {
        return;
    }
    if let Some(window) = app.get_webview_window("overlay") {
        reveal_overlay(&window);
        if OVERLAY_EDITING.load(Ordering::Relaxed) {
            let _ = window.emit("mmt-overlay-edit", true);
            let _ = app.emit_to("main", "mmt-overlay-edit", true);
        }
    }
}

#[tauri::command]
fn reset_overlay_positions(app: AppHandle) {
    let frame = iracing_overlay_frame(&app);
    for window in overlay_windows(&app) {
        place_overlay_window(&window, &frame);
        let _ = window.emit("mmt-overlay-repaint", ());
        let _ = window.emit("mmt-reset-positions", ());
    }
}

#[tauri::command]
async fn reset_overlay_window(app: AppHandle, reopen: bool) -> Result<bool, String> {
    // No pisar una apertura en curso: esperar a que termine antes de destruir.
    for _ in 0..60 {
        if !OVERLAY_OPENING.load(Ordering::Acquire) {
            break;
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
    OVERLAY_WANTED.store(false, Ordering::Release);
    OVERLAY_EDITING.store(false, Ordering::Relaxed);
    OVERLAY_REVEALED.store(false, Ordering::Release);
    live::note_overlay_listening(false);
    let gone = destroy_overlay_and_wait(&app).await;
    let _ = app.emit_to("main", "mmt-overlay-visibility", false);
    let _ = app.emit_to("main", "mmt-overlay-edit", false);
    cleanup_stale_overlay_profiles(&overlay_profile_root());
    trim_working_set();
    if !gone {
        return Err("El overlay aún se está cerrando. Vuelve a intentarlo en unos segundos.".into());
    }
    if reopen {
        set_overlay_visible(app, true).await
    } else {
        Ok(false)
    }
}

#[tauri::command]
fn open_external(url: String) -> Result<(), String> {
    let allowed = allowed_public_url(&url).ok_or_else(|| "Ese enlace no se puede abrir desde la app.".to_string())?;
    open::that(allowed).map_err(|_| "No pude abrir el navegador.".to_string())
}

fn allowed_public_url(raw: &str) -> Option<String> {
    let url = raw.trim();
    let rest = url.strip_prefix("https://")?;
    if rest.contains('@') || rest.contains('\\') {
        return None;
    }
    let (host_port, path) = match rest.split_once('/') {
        Some((host, path)) => (host, format!("/{path}")),
        None => (rest, "/".to_string()),
    };
    let host = host_port.split(':').next().unwrap_or("").to_ascii_lowercase();
    if host != "muntru.me" && !host.ends_with(".muntru.me") {
        return None;
    }
    if path.contains("..") {
        return None;
    }
    Some(format!("https://{host}{path}"))
}

#[tauri::command]
fn get_iracing_monitor_frame(app: AppHandle) -> OverlayFrame {
    iracing_overlay_frame(&app)
}

#[tauri::command]
async fn recenter_overlay(app: AppHandle) -> Result<bool, String> {
    let frame = iracing_overlay_frame(&app);
    let mut found = false;
    for window in overlay_windows(&app) {
        place_overlay_window(&window, &frame);
        let editing = OVERLAY_EDITING.load(Ordering::Relaxed);
        let _ = window.set_ignore_cursor_events(!editing);
        let _ = window.emit("mmt-overlay-repaint", ());
        found = true;
    }
    Ok(found)
}

#[tauri::command]
async fn parse_ibt_telemetry(path: String) -> Result<Vec<ibt_parser::TelemetrySample>, String> {
    let pb = std::path::PathBuf::from(path);
    tauri::async_runtime::spawn_blocking(move || ibt_parser::parse_ibt_channels(&pb))
        .await
        .map_err(|e| format!("Error en tarea de telemetría: {e}"))?
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct IbtStorageStats {
    total_files: usize,
    total_bytes: u64,
    old_files_count: usize,
    old_bytes: u64,
    deleted_count: usize,
    freed_bytes: u64,
}

#[tauri::command]
async fn get_ibt_storage_stats(max_age_days: u32) -> Result<IbtStorageStats, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let Some(dir) = folders::detect_telemetry_dir() else {
            return Ok(IbtStorageStats { total_files: 0, total_bytes: 0, old_files_count: 0, old_bytes: 0, deleted_count: 0, freed_bytes: 0 });
        };
        let Ok(entries) = fs::read_dir(&dir) else {
            return Ok(IbtStorageStats { total_files: 0, total_bytes: 0, old_files_count: 0, old_bytes: 0, deleted_count: 0, freed_bytes: 0 });
        };
        let now = std::time::SystemTime::now();
        let cutoff = std::time::Duration::from_secs(u64::from(max_age_days.max(1)) * 24 * 3600);
        let mut total_files = 0usize;
        let mut total_bytes = 0u64;
        let mut old_files_count = 0usize;
        let mut old_bytes = 0u64;
        for entry in entries.flatten() {
            let p = entry.path();
            if p.extension().and_then(|e| e.to_str()).is_some_and(|e| e.eq_ignore_ascii_case("ibt")) {
                if let Ok(meta) = entry.metadata() {
                    let len = meta.len();
                    total_files += 1;
                    total_bytes += len;
                    if max_age_days > 0 {
                        if let Ok(modified) = meta.modified() {
                            if now.duration_since(modified).is_ok_and(|d| d > cutoff) {
                                old_files_count += 1;
                                old_bytes += len;
                            }
                        }
                    }
                }
            }
        }
        Ok(IbtStorageStats { total_files, total_bytes, old_files_count, old_bytes, deleted_count: 0, freed_bytes: 0 })
    })
    .await
    .map_err(|e| format!("Error leyendo espacio .ibt: {e}"))?
}

#[tauri::command]
async fn cleanup_old_ibt_files(max_age_days: u32) -> Result<IbtStorageStats, String> {
    if max_age_days == 0 {
        return get_ibt_storage_stats(0).await;
    }
    tauri::async_runtime::spawn_blocking(move || {
        let Some(dir) = folders::detect_telemetry_dir() else {
            return Ok(IbtStorageStats { total_files: 0, total_bytes: 0, old_files_count: 0, old_bytes: 0, deleted_count: 0, freed_bytes: 0 });
        };
        let Ok(entries) = fs::read_dir(&dir) else {
            return Ok(IbtStorageStats { total_files: 0, total_bytes: 0, old_files_count: 0, old_bytes: 0, deleted_count: 0, freed_bytes: 0 });
        };
        let now = std::time::SystemTime::now();
        let cutoff = std::time::Duration::from_secs(u64::from(max_age_days) * 24 * 3600);
        let mut total_files = 0usize;
        let mut total_bytes = 0u64;
        let mut deleted_count = 0usize;
        let mut freed_bytes = 0u64;
        for entry in entries.flatten() {
            let p = entry.path();
            if p.extension().and_then(|e| e.to_str()).is_some_and(|e| e.eq_ignore_ascii_case("ibt")) {
                if let Ok(meta) = entry.metadata() {
                    let len = meta.len();
                    let is_old = meta.modified().ok().and_then(|m| now.duration_since(m).ok()).is_some_and(|d| d > cutoff);
                    if is_old && fs::remove_file(&p).is_ok() {
                        deleted_count += 1;
                        freed_bytes += len;
                    } else {
                        total_files += 1;
                        total_bytes += len;
                    }
                }
            }
        }
        Ok(IbtStorageStats { total_files, total_bytes, old_files_count: 0, old_bytes: 0, deleted_count, freed_bytes })
    })
    .await
    .map_err(|e| format!("Error limpiando .ibt antiguos: {e}"))?
}

#[tauri::command]
async fn list_captured_sessions() -> Result<Vec<live_capture::CapturedSessionMeta>, String> {
    tauri::async_runtime::spawn_blocking(live_capture::list_captured_sessions)
        .await
        .map_err(|e| format!("Error listando sesiones capturadas: {e}"))
}

#[tauri::command]
async fn read_captured_session(path: String) -> Result<Option<ibt_parser::IbtSessionReport>, String> {
    tauri::async_runtime::spawn_blocking(move || live_capture::read_captured_session(&path))
        .await
        .map_err(|e| format!("Error leyendo sesión capturada: {e}"))
}

#[tauri::command]
fn get_capture_status() -> live_capture::CaptureStatusPayload {
    live_capture::get_status()
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct TelemetryFolderInfo {
    active_dir: String,
    exists: bool,
    ibt_count: usize,
    is_custom: bool,
}

#[tauri::command]
async fn get_telemetry_folder_info() -> TelemetryFolderInfo {
    tauri::async_runtime::spawn_blocking(|| {
        let custom = settings::load()
            .ok()
            .map(|s| s.telemetry_dir.trim().to_string())
            .unwrap_or_default();
        let active = folders::detect_telemetry_dir();
        let ibt_count = folders::collect_ibt_files().len();
        TelemetryFolderInfo {
            active_dir: active.as_ref().map(|p| p.display().to_string()).unwrap_or_default(),
            exists: active.as_ref().is_some_and(|p| p.is_dir()),
            ibt_count,
            is_custom: !custom.is_empty(),
        }
    })
    .await
    .unwrap_or(TelemetryFolderInfo {
        active_dir: String::new(),
        exists: false,
        ibt_count: 0,
        is_custom: false,
    })
}

#[tauri::command]
async fn pick_telemetry_folder() -> Result<Option<TelemetryFolderInfo>, String> {
    let picked = tauri::async_runtime::spawn_blocking(|| {
        let mut dlg = rfd::FileDialog::new().set_title("Carpeta de telemetría (.ibt) de iRacing");
        if let Some(cur) = folders::detect_telemetry_dir() {
            if cur.is_dir() {
                dlg = dlg.set_directory(cur);
            }
        }
        dlg.pick_folder()
    })
    .await
    .map_err(|err| err.to_string())?;
    let Some(dir) = picked else {
        return Ok(None);
    };
    settings::set_telemetry_dir(&dir, true)?;
    Ok(Some(get_telemetry_folder_info().await))
}

#[tauri::command]
async fn list_ibt_sessions() -> Result<Vec<ibt_parser::IbtSessionMeta>, String> {
    let task = tauri::async_runtime::spawn_blocking(|| {
        let files = folders::collect_ibt_files();
        let mut out = Vec::new();
        // Scan the 30 most recent .ibt files (header + YAML only)
        for (modified, p) in files.into_iter().take(30) {
            match ibt_parser::read_ibt_meta(&p) {
                Ok(meta) => out.push(meta),
                Err(_) => {
                    let modified_epoch_ms = modified
                        .duration_since(std::time::UNIX_EPOCH)
                        .map(|d| d.as_millis() as u64)
                        .unwrap_or(0);
                    let file_name = p
                        .file_name()
                        .and_then(|n| n.to_str())
                        .unwrap_or("session.ibt")
                        .to_string();
                    out.push(ibt_parser::IbtSessionMeta {
                        file_path: p.display().to_string(),
                        file_name: file_name.clone(),
                        modified_epoch_ms,
                        session_unique_id: String::new(),
                        sub_session_id: String::new(),
                        track_name: file_name.trim_end_matches(".ibt").to_string(),
                        track_config: String::new(),
                        car_path: String::new(),
                        car_screen_name: String::new(),
                        is_recent_48h: false,
                    });
                }
            }
        }
        Ok(out)
    });
    match tokio::time::timeout(std::time::Duration::from_millis(10_000), task).await {
        Ok(Ok(res)) => res,
        Ok(Err(e)) => Err(format!("Error listando sesiones .ibt: {e}")),
        Err(_) => Ok(Vec::new()),
    }
}

#[tauri::command]
async fn read_ibt_file(path: String) -> Result<Option<ibt_parser::IbtSessionReport>, String> {
    let pb = std::path::PathBuf::from(path);
    if !pb.is_file() {
        return Ok(None);
    }
    let task = tauri::async_runtime::spawn_blocking(move || ibt_parser::parse_ibt_report(&pb).map(Some));
    match tokio::time::timeout(std::time::Duration::from_millis(15_000), task).await {
        Ok(Ok(res)) => res,
        Ok(Err(e)) => Err(format!("Error leyendo .ibt: {e}")),
        Err(_) => Err("Tiempo de espera agotado al leer .ibt".into()),
    }
}

#[tauri::command]
async fn read_latest_ibt() -> Result<Option<ibt_parser::IbtSessionReport>, String> {
    let task = tauri::async_runtime::spawn_blocking(|| {
        let files = folders::collect_ibt_files();
        for (_, path) in files.into_iter().take(3) {
            if let Ok(report) = ibt_parser::parse_ibt_report(&path) {
                return Ok(Some(report));
            }
        }
        Ok(None)
    });
    match tokio::time::timeout(std::time::Duration::from_millis(15_000), task).await {
        Ok(Ok(res)) => res,
        Ok(Err(e)) => Err(format!("Error leyendo último .ibt: {e}")),
        Err(_) => Ok(None),
    }
}

#[tauri::command]
fn redact_session_info(raw_yaml: String) -> String {
    privacy::redact_session_yaml(&raw_yaml)
}

#[tauri::command]
async fn get_race_history() -> history::RaceHistoryResponse {
    let task = tauri::async_runtime::spawn_blocking(history::get_history);
    match tokio::time::timeout(std::time::Duration::from_millis(2000), task).await {
        Ok(Ok(res)) => res,
        _ => history::RaceHistoryResponse {
            sessions: Vec::new(),
            streaks: history::StreakSummary::default(),
        },
    }
}

#[tauri::command]
async fn rebuild_from_iracing_files(app: AppHandle) -> Result<serde_json::Value, String> {
    syncer::rebuild_from_iracing_files(&app).await
}

#[tauri::command]
fn record_race_session(entry: history::RaceSessionEntry) -> Result<history::RaceHistoryResponse, String> {
    history::record_entry(entry)
}

#[tauri::command]
fn toggle_favorite_session(sub_session_id: i64) -> Result<history::RaceHistoryResponse, String> {
    history::toggle_favorite(sub_session_id)
}

#[tauri::command]
async fn find_reference_hotlap(car: String, track: String, season: String) -> Result<hotlaps::HotlapRefResult, String> {
    hotlaps::find_reference_hotlap(car, track, season).await
}

#[tauri::command]
fn find_latest_replay_clip(dir: String) -> Option<hotlaps::ReplayClipInfo> {
    hotlaps::find_latest_replay_clip(&dir)
}

#[tauri::command]
async fn pick_videos_folder() -> Result<Option<settings::Settings>, String> {
    let picked = tauri::async_runtime::spawn_blocking(|| {
        rfd::FileDialog::new()
            .set_title("Carpeta de clips / repeticiones (ShadowPlay / OBS)")
            .pick_folder()
    })
    .await
    .map_err(|_| "No se pudo abrir el selector.".to_string())?;
    let Some(path) = picked else {
        return Ok(None);
    };
    let mut cfg = settings::load()?;
    cfg.videos_dir = path.to_string_lossy().into_owned();
    settings::save(&cfg)?;
    Ok(Some(cfg))
}

#[tauri::command]
fn quit(app: AppHandle) {
    app.exit(0);
}

fn stage_paths(app: &AppHandle, paths: &[std::path::PathBuf]) -> Result<Option<StagedMeta>, String> {
    let Some(path) = paths.iter().find(|path| {
        path.extension().and_then(|ext| ext.to_str()).is_some_and(|ext| ext.eq_ignore_ascii_case("sto"))
    }) else {
        return Err("Arrastra un archivo .sto de como máximo 1 MB.".into());
    };
    let (name, bytes) = read_sto(path)?;
    let state = app.state::<AppState>();
    stage_bytes(&state, &name, bytes).map(Some)
}

fn read_sto(path: &Path) -> Result<(String, Vec<u8>), String> {
    let name = path
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or_else(|| "El nombre del archivo no es válido.".to_string())?;
    sanitize_filename(name).map_err(|_| "El archivo tiene que ser .sto.".to_string())?;
    let meta = fs::symlink_metadata(path).map_err(|err| err.to_string())?;
    if meta.file_type().is_symlink() || !meta.is_file() {
        return Err("Elige un archivo .sto.".into());
    }
    if meta.len() == 0 || meta.len() > MAX_STO_BYTES {
        return Err("El archivo tiene que pesar como máximo 1 MB.".into());
    }
    let bytes = fs::read(path).map_err(|err| err.to_string())?;
    Ok((name.to_string(), bytes))
}

fn stage_bytes(state: &AppState, filename: &str, bytes: Vec<u8>) -> Result<StagedMeta, String> {
    let size = bytes.len() as u64;
    *state.staged.lock().map_err(|_| "No se pudo preparar el archivo.".to_string())? = Some(StagedFile {
        filename: filename.to_string(),
        bytes,
    });
    Ok(StagedMeta {
        filename: filename.to_string(),
        size,
    })
}

/// Envía `irsdk_BroadcastPitCommand(irsdk_PitCommand_Fuel, liters)` al simulador iRacing.
#[tauri::command]
fn send_iracing_pit_fuel(liters: i32) -> Result<(), String> {
    #[cfg(windows)]
    {
        use std::ffi::OsStr;
        use std::os::windows::ffi::OsStrExt;
        use windows_sys::Win32::UI::WindowsAndMessaging::{
            RegisterWindowMessageW, SendNotifyMessageW, HWND_BROADCAST,
        };
        let wide_name: Vec<u16> = OsStr::new("IRSDK_BROADCAST_MSG")
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();
        let msg_id = unsafe { RegisterWindowMessageW(wide_name.as_ptr()) };
        if msg_id == 0 {
            return Err("No se pudo registrar IRSDK_BROADCAST_MSG".into());
        }
        // MAKEWPARAM(irsdk_BroadcastPitCommand = 2, irsdk_PitCommand_Fuel = 2)
        let wparam: usize = (2usize & 0xFFFF) | ((2usize & 0xFFFF) << 16);
        let lparam: isize = liters.clamp(0, 200) as isize;
        let ok = unsafe { SendNotifyMessageW(HWND_BROADCAST, msg_id, wparam, lparam) };
        if ok == 0 {
            return Err("Error al enviar comando de combustible a iRacing".into());
        }
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = liters;
        Err("Los comandos de pit de iRacing solo están disponibles en Windows.".into())
    }
}

/// Envía `irsdk_BroadcastPitCommand(irsdk_PitCommand_ClearTires = 9)` al simulador iRacing (estilo Kapps Pit Helper).
#[tauri::command]
fn send_iracing_pit_clear_tires() -> Result<(), String> {
    #[cfg(windows)]
    {
        use std::ffi::OsStr;
        use std::os::windows::ffi::OsStrExt;
        use windows_sys::Win32::UI::WindowsAndMessaging::{
            RegisterWindowMessageW, SendNotifyMessageW, HWND_BROADCAST,
        };
        let wide_name: Vec<u16> = OsStr::new("IRSDK_BROADCAST_MSG")
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();
        let msg_id = unsafe { RegisterWindowMessageW(wide_name.as_ptr()) };
        if msg_id == 0 {
            return Err("No se pudo registrar IRSDK_BROADCAST_MSG".into());
        }
        // MAKEWPARAM(irsdk_BroadcastPitCommand = 2, irsdk_PitCommand_ClearTires = 9)
        let wparam: usize = (2usize & 0xFFFF) | ((9usize & 0xFFFF) << 16);
        let ok = unsafe { SendNotifyMessageW(HWND_BROADCAST, msg_id, wparam, 0) };
        if ok == 0 {
            return Err("Error al desmarcar neumáticos en iRacing".into());
        }
        Ok(())
    }
    #[cfg(not(windows))]
    {
        Err("Los comandos de pit de iRacing solo están disponibles en Windows.".into())
    }
}



