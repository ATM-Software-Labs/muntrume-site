//! Cross-language parity: the fixture and expected hash are produced by the TypeScript parser
//! (npm run fixture). The Rust parser must emit the same canonical string and setupHash.

use mmt_sync_sto::sto_parser::{canonical_string, parse_sto};
use std::path::PathBuf;

fn fixtures() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..").join("tests").join("fixtures")
}

#[test]
fn rust_hash_matches_typescript_hash() {
    let buf = std::fs::read(fixtures().join("simulated.sto")).expect("fixture");
    let expected: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(fixtures().join("expected.json")).expect("expected.json")).unwrap();
    let parsed = parse_sto(&buf);
    assert_eq!(canonical_string(&parsed.params), expected["canonical"].as_str().unwrap());
    assert_eq!(parsed.setup_hash, expected["setupHash"].as_str().unwrap());
    assert_eq!(parsed.params.len() as u64, expected["paramCount"].as_u64().unwrap());
    assert_eq!(parsed.meta.car_class, "GT3");
}

#[test]
fn pre_parsed_payload_round_trips_params() {
    let buf = std::fs::read(fixtures().join("simulated.sto")).expect("fixture");
    let parsed = parse_sto(&buf);
    let payload = mmt_sync_sto::to_pre_parsed_payload(&parsed);
    let params = payload["setup"]["params"].as_object().unwrap();
    assert_eq!(params.len(), parsed.params.len());
}
