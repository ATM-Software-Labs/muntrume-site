//! Tauri v2 commands. Register with:
//! tauri::Builder::default().invoke_handler(tauri::generate_handler![
//!     mmt_sync_sto::commands::parse_sto_file,
//!     mmt_sync_sto::commands::parse_sto_bytes
//! ])
//! Read-only: the .sto file is only read, never modified or deleted.

use crate::sto_parser::{parse_sto, to_pre_parsed_payload, ParsedSetup};

const MAX_STO_BYTES: u64 = 2 * 1024 * 1024;

#[tauri::command]
pub async fn parse_sto_file(path: String) -> Result<ParsedSetup, String> {
    let meta = std::fs::metadata(&path).map_err(|e| format!("cannot stat file: {e}"))?;
    if meta.len() > MAX_STO_BYTES {
        return Err("file too large".into());
    }
    let bytes = std::fs::read(&path).map_err(|e| format!("cannot read file: {e}"))?;
    Ok(parse_sto(&bytes))
}

#[tauri::command]
pub async fn parse_sto_bytes(bytes: Vec<u8>) -> Result<serde_json::Value, String> {
    if bytes.len() as u64 > MAX_STO_BYTES {
        return Err("file too large".into());
    }
    let parsed = parse_sto(&bytes);
    Ok(to_pre_parsed_payload(&parsed))
}
