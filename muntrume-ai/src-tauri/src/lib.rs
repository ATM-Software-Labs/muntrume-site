//! MMT Sync .sto parser crate. Drop sto_parser.rs into the Tauri app (src-tauri/src) or depend on this crate.

pub mod sto_parser;

#[cfg(feature = "tauri")]
pub mod commands;

pub use sto_parser::{compute_setup_hash, parse_setup_texts, parse_sto, to_pre_parsed_payload, ParamValue, ParsedSetup};
