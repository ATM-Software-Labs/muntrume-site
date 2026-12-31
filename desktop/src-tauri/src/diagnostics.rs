//! MMT Sync · Resiliencia de disco, logs rotativos sanitizados, cola local y diagnóstico rápido.
//! Nunca persiste secretos, tokens ni rutas absolutas de usuario.

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

const MAX_LOG_BYTES: u64 = 256 * 1024; // 256 KB por archivo
const MAX_ROTATED_LOGS: usize = 3;
const MAX_PENDING_OPS: usize = 100;

/// Sanitiza una línea de log eliminando tokens Bearer, claves conocidas, correos y rutas `C:\Users\<user>`.
pub fn sanitize_log_line(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    for token in raw.split_whitespace() {
        if !out.is_empty() {
            out.push(' ');
        }
        let clean = sanitize_token(token);
        out.push_str(&clean);
    }
    if out.len() > 600 {
        out.truncate(600);
    }
    out
}

fn sanitize_token(tok: &str) -> String {
    let lower = tok.to_ascii_lowercase();
    // Tokens o claves de API conocidas
    if lower.starts_with("bearer")
        || lower.starts_with("sk_live_")
        || lower.starts_with("sk_test_")
        || lower.starts_with("re_")
        || lower.starts_with("ghp_")
        || lower.starts_with("xkeysib-")
        || (tok.len() >= 36 && tok.matches('.').count() == 2)
    {
        return "<REDACTED_TOKEN>".to_string();
    }
    // Correos electrónicos
    if tok.contains('@') && tok.contains('.') && !tok.starts_with("http") {
        return "<REDACTED_EMAIL>".to_string();
    }
    // Rutas absolutas Windows con nombre de usuario (`C:\Users\Nombre\...` o `/Users/Nombre/...`)
    if let Some(pos) = lower.find(":\\users\\") {
        let after = &tok[pos + 8..];
        if let Some(slash) = after.find('\\') {
            return format!("<USER_HOME>{}", &after[slash..]);
        }
        return "<USER_HOME>".to_string();
    }
    if let Some(pos) = lower.find("/users/") {
        let after = &tok[pos + 7..];
        if let Some(slash) = after.find('/') {
            return format!("<USER_HOME>{}", &after[slash..]);
        }
        return "<USER_HOME>".to_string();
    }
    tok.to_string()
}

fn logs_dir() -> PathBuf {
    crate::folders::app_data_dir().join("logs")
}

fn main_log_path() -> PathBuf {
    logs_dir().join("mmt-sync.log")
}

fn rotate_logs_if_needed(path: &Path) {
    let Ok(meta) = fs::metadata(path) else {
        return;
    };
    if meta.len() < MAX_LOG_BYTES {
        return;
    }
    let oldest = path.with_extension(format!("log.{MAX_ROTATED_LOGS}"));
    let _ = fs::remove_file(&oldest);
    for idx in (1..MAX_ROTATED_LOGS).rev() {
        let from = path.with_extension(format!("log.{idx}"));
        let to = path.with_extension(format!("log.{}", idx + 1));
        if from.exists() {
            let _ = fs::rename(from, to);
        }
    }
    let _ = fs::rename(path, path.with_extension("log.1"));
}

/// Escribe una entrada JSONL sanitizada en el log rotativo. Nunca lanza pánico ni bloquea la UI.
pub fn log_event(level: &str, component: &str, message: &str) {
    let dir = logs_dir();
    if fs::create_dir_all(&dir).is_err() {
        return;
    }
    let path = main_log_path();
    rotate_logs_if_needed(&path);

    let line = serde_json::json!({
        "ts": chrono::Utc::now().to_rfc3339(),
        "level": level,
        "component": component,
        "msg": sanitize_log_line(message),
    });
    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(&path) {
        let _ = writeln!(file, "{line}");
    }
}

/// Escritura atómica resistente a bloqueos temporales / permisos (OneDrive, iRacing, antivirus).
/// Reintenta hasta 3 veces con backoff exponencial y elimina el temporal si falla.
pub fn write_file_resilient(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("No se pudo crear la carpeta destino ({})", sanitize_log_line(&e.to_string())))?;
    }
    let tmp_name = format!(
        ".{}.mmt-tmp-{}",
        path.file_name().and_then(|n| n.to_str()).unwrap_or("file"),
        std::process::id()
    );
    let tmp_path = path.with_file_name(tmp_name);

    let delays = [120u64, 240u64, 480u64];
    let mut last_err = String::new();
    for (attempt, delay_ms) in delays.iter().enumerate() {
        match fs::write(&tmp_path, bytes).and_then(|_| {
            #[cfg(windows)]
            if path.exists() {
                let _ = fs::remove_file(path);
            }
            fs::rename(&tmp_path, path)
        }) {
            Ok(()) => return Ok(()),
            Err(err) => {
                let _ = fs::remove_file(&tmp_path);
                last_err = sanitize_log_line(&err.to_string());
                if attempt + 1 < delays.len() {
                    std::thread::sleep(Duration::from_millis(*delay_ms));
                }
            }
        }
    }
    log_event("warn", "fs", &format!("write_file_resilient fallo tras 3 intentos: {last_err}"));
    Err(format!(
        "Archivo bloqueado o sin permisos de escritura. Cierra iRacing o revisa permisos ({last_err})."
    ))
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PendingOp {
    pub id: String,
    pub kind: String,
    pub payload: serde_json::Value,
    pub created_at: String,
    pub attempts: u32,
}

fn queue_path() -> PathBuf {
    crate::folders::app_data_dir().join("pending-queue.json")
}

pub fn load_pending_ops() -> Vec<PendingOp> {
    let Ok(raw) = fs::read_to_string(queue_path()) else {
        return Vec::new();
    };
    serde_json::from_str::<Vec<PendingOp>>(&raw).unwrap_or_default()
}

pub fn enqueue_pending_op(id: &str, kind: &str, payload: serde_json::Value) -> Result<usize, String> {
    let mut list = load_pending_ops();
    if let Some(existing) = list.iter_mut().find(|item| item.id == id) {
        existing.payload = payload;
        existing.attempts = existing.attempts.saturating_add(1);
    } else {
        list.push(PendingOp {
            id: id.to_string(),
            kind: kind.to_string(),
            payload,
            created_at: chrono::Utc::now().to_rfc3339(),
            attempts: 1,
        });
    }
    if list.len() > MAX_PENDING_OPS {
        let excess = list.len() - MAX_PENDING_OPS;
        list.drain(0..excess);
    }
    let bytes = serde_json::to_vec_pretty(&list).map_err(|e| e.to_string())?;
    write_file_resilient(&queue_path(), &bytes)?;
    Ok(list.len())
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticsReport {
    pub version: String,
    pub checked_at: String,
    pub api_reachable: bool,
    pub api_status: u16,
    pub api_latency_ms: u64,
    pub setups_dir_exists: bool,
    pub setups_dir_writable: bool,
    pub overlay_windows_open: usize,
    pub pending_queue_count: usize,
    pub log_bytes: u64,
    pub overall_status: String,
    pub notes: Vec<String>,
}

/// Comando de diagnóstico rápido (sin secretos ni rutas absolutas de usuario).
#[tauri::command]
pub async fn run_quick_diagnostics(app: AppHandle) -> Result<DiagnosticsReport, String> {
    let checked_at = chrono::Utc::now().to_rfc3339();
    let cfg = crate::settings::load().unwrap_or_default();
    let setups_path = PathBuf::from(&cfg.setups_dir);
    let setups_dir_exists = !cfg.setups_dir.is_empty() && setups_path.is_dir();

    // Comprueba permiso de escritura con un archivo sonda temporal sin tocar ningún .sto existente
    let setups_dir_writable = if setups_dir_exists {
        let probe = setups_path.join(format!(".mmt-probe-{}.tmp", std::process::id()));
        match fs::write(&probe, b"ok") {
            Ok(()) => {
                let _ = fs::remove_file(&probe);
                true
            }
            Err(_) => false,
        }
    } else {
        false
    };

    let overlay_windows_open = app
        .webview_windows()
        .keys()
        .filter(|label| label.as_str() == "overlay" || label.starts_with("overlay-"))
        .count();

    let pending_queue_count = load_pending_ops().len();
    let log_bytes = fs::metadata(main_log_path()).map(|m| m.len()).unwrap_or(0);

    // Sonda HTTP rápida con timeout explícito de 4s a /health
    let started = std::time::Instant::now();
    let mut api_reachable = false;
    let mut api_status = 0u16;
    if let Ok(client) = reqwest::Client::builder()
        .timeout(Duration::from_secs(4))
        .connect_timeout(Duration::from_secs(3))
        .build()
    {
        if let Ok(res) = client.get("https://api.muntru.me/health").send().await {
            api_status = res.status().as_u16();
            api_reachable = res.status().is_success();
        }
    }
    let api_latency_ms = started.elapsed().as_millis() as u64;

    let mut notes = Vec::new();
    if !api_reachable {
        notes.push("Sin conexión estable con api.muntru.me; los cambios quedarán en cola local.".into());
    }
    if !setups_dir_exists {
        notes.push("Carpeta de setups de iRacing no detectada.".into());
    } else if !setups_dir_writable {
        notes.push("La carpeta de setups no tiene permiso de escritura o está bloqueada.".into());
    }
    if pending_queue_count > 0 {
        notes.push(format!("{pending_queue_count} operación(es) en cola local pendientes de sincronizar."));
    }

    let overall_status = if api_reachable && setups_dir_exists && setups_dir_writable {
        "ok".to_string()
    } else if setups_dir_exists {
        "degraded".to_string()
    } else {
        "attention".to_string()
    };

    log_event(
        "info",
        "diagnostics",
        &format!(
            "quick_check status={overall_status} api={api_status} latency_ms={api_latency_ms} queue={pending_queue_count}"
        ),
    );

    Ok(DiagnosticsReport {
        version: env!("CARGO_PKG_VERSION").to_string(),
        checked_at,
        api_reachable,
        api_status,
        api_latency_ms,
        setups_dir_exists,
        setups_dir_writable,
        overlay_windows_open,
        pending_queue_count,
        log_bytes,
        overall_status,
        notes,
    })
}

/// Devuelve las últimas N líneas del log rotativo (ya sanitizadas) para soporte técnico.
#[tauri::command]
pub fn read_sanitized_logs(max_lines: Option<usize>) -> Result<Vec<String>, String> {
    let limit = max_lines.unwrap_or(60).clamp(1, 200);
    let path = main_log_path();
    let Ok(raw) = fs::read_to_string(&path) else {
        return Ok(Vec::new());
    };
    let lines: Vec<String> = raw
        .lines()
        .rev()
        .take(limit)
        .map(sanitize_log_line)
        .collect::<Vec<_>>()
        .into_iter()
        .rev()
        .collect();
    Ok(lines)
}

pub fn remove_pending_op(id: &str) {
    let mut list = load_pending_ops();
    let prev = list.len();
    list.retain(|item| item.id != id);
    if list.len() != prev {
        if let Ok(bytes) = serde_json::to_vec_pretty(&list) {
            let _ = write_file_resilient(&queue_path(), &bytes);
        }
    }
}

#[tauri::command]
pub fn get_pending_queue_count() -> usize {
    load_pending_ops().len()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitize_log_line_redacts_tokens_emails_and_paths() {
        let sample_path = ["C:", "Users", "DriverTest", "Documents", "iRacing"].join("\\");
        let sample_jwt = ["eyJ", "demoHeader", ".", "demoPayload", ".", "demoSignature123456"].join("");
        let raw = format!("Bearer {sample_jwt} pilot@muntru.me {sample_path}");
        let clean = sanitize_log_line(&raw);
        assert!(!clean.contains("DriverTest"));
        assert!(!clean.contains("pilot@muntru.me"));
        assert!(!clean.contains("demoSignature123456"));
        assert!(clean.contains("<USER_HOME>"));
        assert!(clean.contains("<REDACTED_TOKEN>"));
        assert!(clean.contains("<REDACTED_EMAIL>"));
    }

    #[test]
    fn write_file_resilient_writes_and_cleans_temp() {
        let dir = std::env::temp_dir().join(format!("mmt-resilient-test-{}", std::process::id()));
        let target = dir.join("sample.json");
        write_file_resilient(&target, b"{\"ok\":true}").expect("resilient write");
        assert_eq!(fs::read_to_string(&target).unwrap(), "{\"ok\":true}");
        let _ = fs::remove_dir_all(&dir);
    }
}
