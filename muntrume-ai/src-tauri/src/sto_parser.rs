//! Rust mirror of src/lib/sto/{zlibScanner,htmlText,stoParser,setupHash}.ts.
//!
//! The synonym table is shared verbatim with TypeScript (shared/sto-synonyms.json via include_str!),
//! and every normalisation step (markup stripping, label normalisation, unit conversion, fixed-point
//! encoding, key sorting) follows the same order, so both implementations emit the same canonical
//! string and therefore the same SHA-256 setupHash for the same input.

use flate2::{Decompress, FlushDecompress, Status};
use regex::{Captures, Regex};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::sync::OnceLock;

pub const CANONICAL_VERSION: &str = "mmt-setup-v1";
pub const PSI_TO_KPA: f64 = 6.894757293168;
pub const IN_TO_MM: f64 = 25.4;
pub const GAL_TO_L: f64 = 3.785411784;
pub const LBIN_TO_NMM: f64 = 0.1751268352;
pub const KGFMM_TO_NMM: f64 = 9.80665;
pub const FTLB_TO_NM: f64 = 1.3558179483;

const SYNONYMS_JSON: &str = include_str!("../../shared/sto-synonyms.json");
const MAX_UNKNOWN: usize = 100;
const MAX_TEXT_VALUE: usize = 64;
const MAX_BLOCKS: usize = 256;
const MAX_INFLATED_PER_BLOCK: usize = 8 * 1024 * 1024;
const MAX_TOTAL_INFLATED: usize = 32 * 1024 * 1024;
const MIN_PARTIAL_BYTES: usize = 32;

// ---------------------------------------------------------------- types

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum ParamValue {
    Num(f64),
    Text(String),
}

pub type SetupParams = BTreeMap<String, ParamValue>;

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CornerSetup {
    pub cold_pressure_kpa: Option<f64>,
    pub cold_pressure_psi: Option<f64>,
    pub camber_deg: Option<f64>,
    pub caster_deg: Option<f64>,
    pub toe_mm: Option<f64>,
    pub toe_deg: Option<f64>,
    pub ride_height_mm: Option<f64>,
    pub spring_perch_offset_mm: Option<f64>,
    pub spring_rate_nmm: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Tyres {
    pub fl: CornerSetup,
    pub fr: CornerSetup,
    pub rl: CornerSetup,
    pub rr: CornerSetup,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AeroSetup {
    pub front_ride_height_mm: Option<f64>,
    pub rear_ride_height_mm: Option<f64>,
    pub rake_mm: Option<f64>,
    pub rear_wing_deg: Option<f64>,
    pub front_wing_deg: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChassisSetup {
    pub front_arb: Option<ParamValue>,
    pub rear_arb: Option<ParamValue>,
    pub front_arb_blades: Option<ParamValue>,
    pub rear_arb_blades: Option<ParamValue>,
    pub front_heave_spring_nmm: Option<f64>,
    pub rear_heave_spring_nmm: Option<f64>,
    pub brake_bias_pct: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DrivetrainSetup {
    pub diff_preload_nm: Option<f64>,
    pub clutch_plates: Option<f64>,
    pub tc1: Option<f64>,
    pub tc2: Option<f64>,
    pub abs: Option<f64>,
    pub engine_map: Option<ParamValue>,
    pub fuel_l: Option<f64>,
    pub hybrid_deploy_mode: Option<ParamValue>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BlockReport {
    pub offset: usize,
    pub header: String,
    pub status: String,
    pub compressed_bytes: usize,
    pub inflated_bytes: usize,
    pub textual: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SetupMeta {
    pub car_class: String,
    pub car_name: Option<String>,
    pub track_name: Option<String>,
    pub source: String,
    pub blocks: Vec<BlockReport>,
    pub warnings: Vec<String>,
    pub unknown_params: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ParsedSetup {
    pub canonical_version: String,
    pub setup_hash: String,
    pub tyres: Tyres,
    pub aero: AeroSetup,
    pub chassis: ChassisSetup,
    pub drivetrain: DrivetrainSetup,
    pub params: SetupParams,
    pub meta: SetupMeta,
}

// ---------------------------------------------------------------- synonym table

#[derive(Deserialize)]
struct RawRule {
    field: String,
    scope: String,
    kind: String,
    patterns: Vec<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawSynonyms {
    #[allow(dead_code)]
    version: u32,
    corner_prefixes: Vec<(String, String)>,
    axle_prefixes: Vec<(String, String)>,
    rules: Vec<RawRule>,
}

struct Table {
    corner_prefixes: Vec<(String, String)>,
    axle_prefixes: Vec<(String, String)>,
    rules: Vec<RawRule>,
    global: HashMap<String, usize>,
    local: HashMap<String, usize>,
    allowed: HashSet<String>,
}

const CORNERS: [&str; 4] = ["fl", "fr", "rl", "rr"];
const AXLES: [&str; 2] = ["front", "rear"];

fn axle_of(corner: &str) -> &'static str {
    if corner == "fl" || corner == "fr" {
        "front"
    } else {
        "rear"
    }
}

fn table() -> &'static Table {
    static T: OnceLock<Table> = OnceLock::new();
    T.get_or_init(|| {
        let raw: RawSynonyms = serde_json::from_str(SYNONYMS_JSON).expect("shared/sto-synonyms.json is valid");
        let mut corner_prefixes = raw.corner_prefixes;
        corner_prefixes.sort_by(|a, b| b.0.len().cmp(&a.0.len())); // stable, like Array.prototype.sort
        let mut axle_prefixes = raw.axle_prefixes;
        axle_prefixes.sort_by(|a, b| b.0.len().cmp(&a.0.len()));
        let mut global = HashMap::new();
        let mut local = HashMap::new();
        let mut allowed = HashSet::new();
        for (idx, rule) in raw.rules.iter().enumerate() {
            let target = if rule.scope == "global" { &mut global } else { &mut local };
            for p in &rule.patterns {
                target.entry(p.clone()).or_insert(idx);
            }
            let fields: Vec<String> = if rule.kind == "toe" {
                vec!["toeMm".into(), "toeDeg".into()]
            } else {
                vec![rule.field.clone()]
            };
            for f in &fields {
                if rule.scope == "global" {
                    allowed.insert(format!("global.{f}"));
                }
                if rule.scope == "corner" || rule.scope == "cornerOrAxle" {
                    for c in CORNERS {
                        allowed.insert(format!("corner.{c}.{f}"));
                    }
                }
                if rule.scope == "axle" || rule.scope == "cornerOrAxle" {
                    for a in AXLES {
                        allowed.insert(format!("axle.{a}.{f}"));
                    }
                }
            }
        }
        Table { corner_prefixes, axle_prefixes, rules: raw.rules, global, local, allowed }
    })
}

// ---------------------------------------------------------------- regexes

struct Res {
    entity: Regex,
    comment: Regex,
    script: Regex,
    style: Regex,
    cdata: Regex,
    xml_param: Regex,
    br: Regex,
    block: Regex,
    cell: Regex,
    tag: Regex,
    non_alnum: Regex,
    ws: Regex,
    number: Regex,
    leading_number: Regex,
    car: Regex,
    track: Regex,
}

fn res() -> &'static Res {
    static R: OnceLock<Res> = OnceLock::new();
    R.get_or_init(|| Res {
        entity: Regex::new(r"&(#[xX][0-9a-fA-F]{1,6}|#[0-9]{1,7}|[a-zA-Z]{2,8});").unwrap(),
        comment: Regex::new(r"(?s)<!--.*?-->").unwrap(),
        script: Regex::new(r"(?is)<script\b[^>]*>.*?<\/script\s*>").unwrap(),
        style: Regex::new(r"(?is)<style\b[^>]*>.*?</style\s*>").unwrap(),
        cdata: Regex::new(r"(?s)<!\[CDATA\[(.*?)\]\]>").unwrap(),
        xml_param: Regex::new(r#"(?i)<[A-Za-z][A-Za-z0-9_:-]*\b[^>]*?\bname\s*=\s*"([^"]*)"[^>]*?\bvalue\s*=\s*"([^"]*)"[^>]*>"#).unwrap(),
        br: Regex::new(r"(?i)<br\s*/?>").unwrap(),
        block: Regex::new(r"(?i)</?(?:p|div|tr|h[1-6]|li|table|ul|ol|section)\b[^>]*>").unwrap(),
        cell: Regex::new(r"(?i)</t[dh]\s*>").unwrap(),
        tag: Regex::new(r"<[^>]*>").unwrap(),
        non_alnum: Regex::new(r"[^a-z0-9]+").unwrap(),
        ws: Regex::new(r"\s+").unwrap(),
        number: Regex::new(r"[-+]?[0-9]+(?:\.[0-9]+)?").unwrap(),
        leading_number: Regex::new(r"^[-+]?[0-9]+(?:\.[0-9]+)?").unwrap(),
        car: Regex::new(r"(?i)^(.+?)\s+setup\s*:\s*(.*)$").unwrap(),
        track: Regex::new(r"(?i)\btrack\s*:\s*(.+)$").unwrap(),
    })
}

// ---------------------------------------------------------------- markup

pub fn decode_entities(input: &str) -> String {
    res()
        .entity
        .replace_all(input, |caps: &Captures| {
            let whole = caps.get(0).map(|m| m.as_str()).unwrap_or("");
            let body = caps.get(1).map(|m| m.as_str()).unwrap_or("");
            if let Some(num) = body.strip_prefix('#') {
                let cp = if num.starts_with('x') || num.starts_with('X') {
                    u32::from_str_radix(&num[1..], 16).ok()
                } else {
                    num.parse::<u32>().ok()
                };
                return match cp.filter(|c| *c > 0).and_then(char::from_u32) {
                    Some(ch) => ch.to_string(),
                    None => whole.to_string(),
                };
            }
            match body.to_lowercase().as_str() {
                "lt" => "<".into(),
                "gt" => ">".into(),
                "quot" => "\"".into(),
                "apos" => "'".into(),
                "nbsp" => " ".into(),
                "deg" => "\u{00b0}".into(),
                "amp" => "&".into(),
                _ => whole.to_string(),
            }
        })
        .into_owned()
}

pub fn strip_markup(html: &str) -> String {
    let r = res();
    let s = r.comment.replace_all(html, "").into_owned();
    let s = r.script.replace_all(&s, "").into_owned();
    let s = r.style.replace_all(&s, "").into_owned();
    let s = r.cdata.replace_all(&s, |c: &Captures| c.get(1).map(|m| m.as_str().to_string()).unwrap_or_default()).into_owned();
    let s = r
        .xml_param
        .replace_all(&s, |c: &Captures| {
            format!("\n{}: {}\n", c.get(1).map(|m| m.as_str()).unwrap_or(""), c.get(2).map(|m| m.as_str()).unwrap_or(""))
        })
        .into_owned();
    let s = r.br.replace_all(&s, "\n").into_owned();
    let s = r.block.replace_all(&s, "\n").into_owned();
    let s = r.cell.replace_all(&s, "\t").into_owned();
    let s = r.tag.replace_all(&s, "").into_owned();
    decode_entities(&s)
}

pub fn normalize_label(label: &str) -> String {
    res().non_alnum.replace_all(&label.to_lowercase(), " ").trim().to_string()
}

pub fn normalize_text(text: &str) -> String {
    res().ws.replace_all(&text.to_lowercase(), " ").trim().to_string()
}

fn collapse_ws(text: &str) -> String {
    res().ws.replace_all(text, " ").trim().to_string()
}

// ---------------------------------------------------------------- values

const UNIT_TABLE: [(&str, &str); 22] = [
    ("kpa", "kpa"), ("psi", "psi"), ("bar", "bar"),
    ("n/mm", "n/mm"), ("lbs/in", "lb/in"), ("lb/in", "lb/in"), ("kgf/mm", "kgf/mm"),
    ("lb-ft", "ft-lb"), ("ft-lb", "ft-lb"), ("ft lb", "ft-lb"), ("lb ft", "ft-lb"),
    ("mm", "mm"), ("cm", "cm"), ("in", "in"), ("\"", "in"),
    ("deg", "deg"), ("\u{00b0}", "deg"), ("min", "min"),
    ("gal", "gal"), ("nm", "nm"), ("l", "l"), ("%", "%"),
];

fn detect_unit(rest: &str) -> &'static str {
    let r = normalize_text(rest);
    for (prefix, unit) in UNIT_TABLE {
        if r.starts_with(prefix) {
            return unit;
        }
    }
    ""
}

fn truncate_chars(s: &str, n: usize) -> String {
    s.chars().take(n).collect()
}

/// Returns (value, optional field override) in canonical units.
pub fn parse_value(kind: &str, raw: &str) -> Option<(ParamValue, Option<&'static str>)> {
    let text = normalize_text(raw);
    if text.is_empty() {
        return None;
    }
    let r = res();
    if kind == "mixed" {
        if let Some(m) = r.leading_number.find(&text) {
            return m.as_str().parse::<f64>().ok().map(|v| (ParamValue::Num(v), None));
        }
        return Some((ParamValue::Text(truncate_chars(&text, MAX_TEXT_VALUE)), None));
    }
    let m = r.number.find(&text);
    if kind == "count" {
        return match m {
            None => {
                if text.starts_with("off") {
                    Some((ParamValue::Num(0.0), None))
                } else {
                    None
                }
            }
            Some(m) => m.as_str().parse::<f64>().ok().map(|v| (ParamValue::Num(v), None)),
        };
    }
    let m = m?;
    let v: f64 = m.as_str().parse().ok()?;
    let unit = detect_unit(&text[m.end()..]);
    let num = |x: f64| Some((ParamValue::Num(x), None));
    match kind {
        "pressure" => match unit {
            "kpa" => num(v),
            "psi" => num(v * PSI_TO_KPA),
            "bar" => num(v * 100.0),
            _ => num(if v >= 60.0 { v } else { v * PSI_TO_KPA }),
        },
        "length" => match unit {
            "cm" => num(v * 10.0),
            "in" => num(v * IN_TO_MM),
            _ => num(v),
        },
        "angle" => match unit {
            "min" => num(v * (1.0 / 60.0)),
            _ => num(v),
        },
        "toe" => match unit {
            "deg" => Some((ParamValue::Num(v), Some("toeDeg"))),
            "min" => Some((ParamValue::Num(v * (1.0 / 60.0)), Some("toeDeg"))),
            "cm" => Some((ParamValue::Num(v * 10.0), Some("toeMm"))),
            "in" => Some((ParamValue::Num(v * IN_TO_MM), Some("toeMm"))),
            _ => Some((ParamValue::Num(v), Some("toeMm"))),
        },
        "spring" => match unit {
            "lb/in" => num(v * LBIN_TO_NMM),
            "kgf/mm" => num(v * KGFMM_TO_NMM),
            _ => num(v),
        },
        "fuel" => match unit {
            "gal" => num(v * GAL_TO_L),
            _ => num(v),
        },
        "torque" => match unit {
            "ft-lb" => num(v * FTLB_TO_NM),
            _ => num(v),
        },
        "percent" => num(v),
        _ => None,
    }
}

// ---------------------------------------------------------------- text parsing

#[derive(Clone, Copy, Default)]
struct Ctx {
    corner: Option<&'static str>,
    axle: Option<&'static str>,
}

struct Split<'a> {
    corner: Option<&'static str>,
    axle: Option<&'static str>,
    rest: &'a str,
}

fn intern_corner(c: &str) -> &'static str {
    match c {
        "fl" => "fl",
        "fr" => "fr",
        "rl" => "rl",
        _ => "rr",
    }
}

fn intern_axle(a: &str) -> &'static str {
    if a == "front" {
        "front"
    } else {
        "rear"
    }
}

fn split_prefix(label: &str) -> Split<'_> {
    let t = table();
    for (p, c) in &t.corner_prefixes {
        let c = intern_corner(c);
        if label == p {
            return Split { corner: Some(c), axle: Some(axle_of(c)), rest: "" };
        }
        if label.len() > p.len() && label.starts_with(p.as_str()) && label.as_bytes()[p.len()] == b' ' {
            return Split { corner: Some(c), axle: Some(axle_of(c)), rest: &label[p.len() + 1..] };
        }
    }
    for (p, a) in &t.axle_prefixes {
        let a = intern_axle(a);
        if label == p {
            return Split { corner: None, axle: Some(a), rest: "" };
        }
        if label.len() > p.len() && label.starts_with(p.as_str()) && label.as_bytes()[p.len()] == b' ' {
            return Split { corner: None, axle: Some(a), rest: &label[p.len() + 1..] };
        }
    }
    Split { corner: None, axle: None, rest: label }
}

fn header_ctx(label: &str) -> Ctx {
    let s = split_prefix(label);
    if s.corner.is_some() {
        return Ctx { corner: s.corner, axle: s.axle };
    }
    if s.axle.is_some() {
        return Ctx { corner: None, axle: s.axle };
    }
    Ctx::default()
}

fn resolve_key(scope: &str, field: &str, split: &Split, ctx: &Ctx) -> Option<String> {
    match scope {
        "global" => Some(format!("global.{field}")),
        "corner" => {
            let c = split.corner.or(if split.axle.is_some() { None } else { ctx.corner });
            c.map(|c| format!("corner.{c}.{field}"))
        }
        "axle" => {
            let a = split.axle.or(ctx.axle).or(ctx.corner.map(axle_of));
            a.map(|a| format!("axle.{a}.{field}"))
        }
        "cornerOrAxle" => {
            if let Some(c) = split.corner {
                return Some(format!("corner.{c}.{field}"));
            }
            if let Some(a) = split.axle {
                return Some(format!("axle.{a}.{field}"));
            }
            if let Some(c) = ctx.corner {
                return Some(format!("corner.{c}.{field}"));
            }
            ctx.axle.map(|a| format!("axle.{a}.{field}"))
        }
        _ => None,
    }
}

struct State {
    params: BTreeMap<String, ParamValue>,
    unknown: Vec<String>,
    car_name: Option<String>,
    track_name: Option<String>,
}

fn push_unknown(state: &mut State, label: &str) {
    if state.unknown.len() < MAX_UNKNOWN && !state.unknown.iter().any(|u| u == label) {
        state.unknown.push(label.to_string());
    }
}

fn process_text(markup: &str, state: &mut State) {
    let t = table();
    let r = res();
    let text = strip_markup(markup);
    let mut ctx = Ctx::default();
    for raw_line in text.split('\n') {
        let line = raw_line.trim();
        if line.is_empty() {
            continue;
        }
        if let Some(c) = r.car.captures(line) {
            if state.car_name.is_none() {
                if let Some(m) = c.get(1) {
                    state.car_name = Some(collapse_ws(m.as_str()));
                }
            }
            let tail = c.get(2).map(|m| m.as_str()).unwrap_or("");
            if let Some(tr) = r.track.captures(tail) {
                if state.track_name.is_none() {
                    if let Some(m) = tr.get(1) {
                        state.track_name = Some(collapse_ws(m.as_str()));
                    }
                }
            }
            continue;
        }
        if let Some(tr) = r.track.captures(line) {
            if line.to_lowercase().starts_with("track") {
                if state.track_name.is_none() {
                    if let Some(m) = tr.get(1) {
                        state.track_name = Some(collapse_ws(m.as_str()));
                    }
                }
                continue;
            }
        }

        let idx = line.find(':').or_else(|| line.find('\t'));
        let Some(idx) = idx else {
            let norm = normalize_label(line);
            let s = split_prefix(&norm);
            if (s.corner.is_some() || s.axle.is_some()) && s.rest.is_empty() {
                ctx = header_ctx(&norm);
            }
            continue;
        };
        let label = normalize_label(&line[..idx]);
        let value = collapse_ws(&line[idx + 1..]);
        if label.is_empty() {
            continue;
        }
        if value.is_empty() {
            ctx = header_ctx(&label);
            continue;
        }

        let split = split_prefix(&label);
        let (rule_idx, eff) = if let Some(i) = t.global.get(&label) {
            (Some(*i), Split { corner: None, axle: None, rest: &label })
        } else if !split.rest.is_empty() {
            (t.local.get(split.rest).copied(), split)
        } else {
            (None, split)
        };
        let Some(rule_idx) = rule_idx else {
            push_unknown(state, &label);
            continue;
        };
        let rule = &t.rules[rule_idx];
        let Some((val, field_override)) = parse_value(&rule.kind, &value) else {
            continue;
        };
        let field = field_override.map(|f| f.to_string()).unwrap_or_else(|| rule.field.clone());
        let Some(key) = resolve_key(&rule.scope, &field, &eff, &ctx) else {
            push_unknown(state, &label);
            continue;
        };
        state.params.entry(key).or_insert(val);
    }
}

pub fn detect_car_class(text: &str) -> &'static str {
    let t = text.to_lowercase();
    if ["gtp", "lmdh", "mgu-k", "mguk", "hybrid deploy", "deploy mode"].iter().any(|k| t.contains(k)) {
        return "GTP";
    }
    if t.contains("lmp2") {
        return "LMP2";
    }
    if t.contains("gt4") {
        return "GT4";
    }
    if t.contains("gt3") {
        return "GT3";
    }
    if ["formula", "front wing", "super formula", "dallara ir18", "sf23"].iter().any(|k| t.contains(k)) {
        return "Formula";
    }
    "unknown"
}

// ---------------------------------------------------------------- hash

/// sign * floor(|v| * 100 + 0.5), identical to toCenti() in setupHash.ts.
pub fn to_centi(v: f64) -> String {
    let n = (v.abs() * 100.0 + 0.5).floor() as i64;
    if n == 0 {
        return "0".into();
    }
    format!("{}{}", if v < 0.0 { "-" } else { "" }, n)
}

pub fn canonical_string(params: &SetupParams) -> String {
    let mut lines = vec![CANONICAL_VERSION.to_string()];
    for (k, v) in params {
        match v {
            ParamValue::Num(n) if n.is_finite() => lines.push(format!("{k}=n:{}", to_centi(*n))),
            ParamValue::Num(_) => {}
            ParamValue::Text(s) => lines.push(format!("{k}=s:{s}")),
        }
    }
    lines.join("\n")
}

pub fn compute_setup_hash(params: &SetupParams) -> (String, String) {
    let canonical = canonical_string(params);
    let digest = Sha256::digest(canonical.as_bytes());
    (hex::encode(digest), canonical)
}

pub fn sanitize_params(input: &SetupParams) -> SetupParams {
    let t = table();
    let mut out = SetupParams::new();
    for (k, v) in input {
        if !t.allowed.contains(k) {
            continue;
        }
        match v {
            ParamValue::Num(n) if n.is_finite() && n.abs() < 1e7 => {
                out.insert(k.clone(), ParamValue::Num(*n));
            }
            ParamValue::Text(s) => {
                let s = truncate_chars(&normalize_text(s), MAX_TEXT_VALUE);
                if !s.is_empty() {
                    out.insert(k.clone(), ParamValue::Text(s));
                }
            }
            _ => {}
        }
    }
    out
}

// ---------------------------------------------------------------- build

fn js_round2(v: Option<f64>) -> Option<f64> {
    v.map(|x| (x * 100.0 + 0.5).floor() / 100.0)
}

pub struct MetaInput {
    pub car_class: String,
    pub car_name: Option<String>,
    pub track_name: Option<String>,
    pub source: String,
    pub blocks: Vec<BlockReport>,
    pub warnings: Vec<String>,
    pub unknown_params: Vec<String>,
}

pub fn build_parsed_setup(raw: &SetupParams, meta: MetaInput) -> ParsedSetup {
    let params = sanitize_params(raw);
    let num = |k: &str| -> Option<f64> {
        match params.get(k) {
            Some(ParamValue::Num(n)) => Some(*n),
            _ => None,
        }
    };
    let any = |k: &str| -> Option<ParamValue> { params.get(k).cloned() };
    let corner = |c: &str| -> CornerSetup {
        let a = axle_of(c);
        let kpa = num(&format!("corner.{c}.coldPressureKpa"));
        let ca = |f: &str| num(&format!("corner.{c}.{f}")).or_else(|| num(&format!("axle.{a}.{f}")));
        CornerSetup {
            cold_pressure_kpa: js_round2(kpa),
            cold_pressure_psi: js_round2(kpa.map(|k| k / PSI_TO_KPA)),
            camber_deg: js_round2(num(&format!("corner.{c}.camberDeg"))),
            caster_deg: js_round2(ca("casterDeg")),
            toe_mm: js_round2(ca("toeMm")),
            toe_deg: js_round2(ca("toeDeg")),
            ride_height_mm: js_round2(num(&format!("corner.{c}.rideHeightMm"))),
            spring_perch_offset_mm: js_round2(ca("springPerchOffsetMm")),
            spring_rate_nmm: js_round2(ca("springRateNmm")),
        }
    };
    let avg = |x: Option<f64>, y: Option<f64>| match (x, y) {
        (Some(a), Some(b)) => Some((a + b) / 2.0),
        (a, b) => a.or(b),
    };
    let front = num("axle.front.rideHeightMm").or_else(|| avg(num("corner.fl.rideHeightMm"), num("corner.fr.rideHeightMm")));
    let rear = num("axle.rear.rideHeightMm").or_else(|| avg(num("corner.rl.rideHeightMm"), num("corner.rr.rideHeightMm")));
    let (setup_hash, _) = compute_setup_hash(&params);
    ParsedSetup {
        canonical_version: CANONICAL_VERSION.into(),
        setup_hash,
        tyres: Tyres { fl: corner("fl"), fr: corner("fr"), rl: corner("rl"), rr: corner("rr") },
        aero: AeroSetup {
            front_ride_height_mm: js_round2(front),
            rear_ride_height_mm: js_round2(rear),
            rake_mm: match (front, rear) {
                (Some(f), Some(r)) => js_round2(Some(r - f)),
                _ => None,
            },
            rear_wing_deg: js_round2(num("global.rearWingDeg")),
            front_wing_deg: js_round2(num("global.frontWingDeg")),
        },
        chassis: ChassisSetup {
            front_arb: any("axle.front.arb"),
            rear_arb: any("axle.rear.arb"),
            front_arb_blades: any("axle.front.arbBlades"),
            rear_arb_blades: any("axle.rear.arbBlades"),
            front_heave_spring_nmm: js_round2(num("axle.front.heaveSpringNmm")),
            rear_heave_spring_nmm: js_round2(num("axle.rear.heaveSpringNmm")),
            brake_bias_pct: js_round2(num("global.brakeBiasPct")),
        },
        drivetrain: DrivetrainSetup {
            diff_preload_nm: js_round2(num("global.diffPreloadNm")),
            clutch_plates: num("global.clutchPlates"),
            tc1: num("global.tc1"),
            tc2: num("global.tc2"),
            abs: num("global.abs"),
            engine_map: any("global.engineMap"),
            fuel_l: js_round2(num("global.fuelL")),
            hybrid_deploy_mode: any("global.hybridDeployMode"),
        },
        params,
        meta: SetupMeta {
            car_class: meta.car_class,
            car_name: meta.car_name,
            track_name: meta.track_name,
            source: meta.source,
            blocks: meta.blocks,
            warnings: meta.warnings,
            unknown_params: meta.unknown_params,
        },
    }
}

pub fn parse_setup_texts(texts: &[String], source: &str, blocks: Vec<BlockReport>, mut warnings: Vec<String>) -> ParsedSetup {
    let mut state = State { params: BTreeMap::new(), unknown: Vec::new(), car_name: None, track_name: None };
    for t in texts {
        process_text(t, &mut state);
    }
    if state.params.is_empty() {
        warnings.push("NO_PARAMETERS_RECOGNISED".into());
    }
    let class = detect_car_class(&texts.join("\n")).to_string();
    build_parsed_setup(
        &state.params,
        MetaInput {
            car_class: class,
            car_name: state.car_name,
            track_name: state.track_name,
            source: source.into(),
            blocks,
            warnings,
            unknown_params: state.unknown,
        },
    )
}

// ---------------------------------------------------------------- zlib scanner

pub fn is_zlib_header(cmf: u8, flg: u8) -> bool {
    cmf == 0x78 && matches!(flg, 0x01 | 0x5e | 0x9c | 0xda) && (cmf as u32 * 256 + flg as u32) % 31 == 0 && flg & 0x20 == 0
}

/// Same heuristic as isTextual() in zlibScanner.ts.
pub fn is_textual(data: &[u8]) -> bool {
    if data.is_empty() {
        return false;
    }
    let n = data.len();
    let mut good = 0usize;
    let mut i = 0usize;
    while i < n {
        let b = data[i];
        if (0x20..=0x7e).contains(&b) || b == 0x09 || b == 0x0a || b == 0x0d {
            good += 1;
            i += 1;
            continue;
        }
        let need = match b {
            0xc2..=0xdf => 1,
            0xe0..=0xef => 2,
            0xf0..=0xf4 => 3,
            _ => 0,
        };
        let mut ok = need > 0 && i + need < n;
        if ok {
            for k in 1..=need {
                let c = data[i + k];
                if !(0x80..=0xbf).contains(&c) {
                    ok = false;
                    break;
                }
            }
        }
        if ok {
            good += need + 1;
            i += need + 1;
        } else {
            i += 1;
        }
    }
    (good as f64) / (n as f64) >= 0.85
}

enum Inflate {
    Ok(Vec<u8>, usize),
    Truncated(Vec<u8>),
    Corrupt(Vec<u8>, usize, String),
}

/// Streaming inflate: on a data error the bytes decoded so far are kept (partial recovery).
fn inflate_at(input: &[u8], max_out: usize) -> Inflate {
    let mut d = Decompress::new(true);
    let mut out: Vec<u8> = Vec::with_capacity(input.len().saturating_mul(4).min(max_out).max(64));
    loop {
        if out.len() >= max_out {
            return Inflate::Corrupt(out, d.total_in() as usize, "output limit".into());
        }
        let in_pos = d.total_in() as usize;
        let out_before = d.total_out();
        let room = (max_out - out.len()).min(64 * 1024);
        out.reserve(room);
        match d.decompress_vec(&input[in_pos..], &mut out, FlushDecompress::None) {
            Ok(Status::StreamEnd) => return Inflate::Ok(out, d.total_in() as usize),
            Ok(_) => {
                if d.total_in() as usize == in_pos && d.total_out() == out_before {
                    return Inflate::Truncated(out);
                }
            }
            Err(e) => return Inflate::Corrupt(out, d.total_in() as usize, e.to_string()),
        }
    }
}

pub struct ScannedBlock {
    pub offset: usize,
    pub header: String,
    pub status: &'static str,
    pub compressed_bytes: usize,
    pub data: Vec<u8>,
    pub textual: bool,
}

pub struct ScanResult {
    pub blocks: Vec<ScannedBlock>,
    pub failed: Vec<BlockReport>,
    pub truncated_by_limits: bool,
}

pub fn scan_zlib_blocks(buf: &[u8]) -> ScanResult {
    let mut res = ScanResult { blocks: Vec::new(), failed: Vec::new(), truncated_by_limits: false };
    let mut total = 0usize;
    let mut i = 0usize;
    while i + 1 < buf.len() {
        let (cmf, flg) = (buf[i], buf[i + 1]);
        if !is_zlib_header(cmf, flg) {
            i += 1;
            continue;
        }
        if res.blocks.len() >= MAX_BLOCKS || total >= MAX_TOTAL_INFLATED {
            res.truncated_by_limits = true;
            break;
        }
        let header = format!("{cmf:02X} {flg:02X}");
        let max_out = MAX_INFLATED_PER_BLOCK.min(MAX_TOTAL_INFLATED - total).max(1);
        let slice = &buf[i..];
        match inflate_at(slice, max_out) {
            Inflate::Ok(data, consumed) => {
                total += data.len();
                let textual = is_textual(&data);
                res.blocks.push(ScannedBlock { offset: i, header, status: "ok", compressed_bytes: consumed, data, textual });
                i += consumed.max(2);
            }
            Inflate::Truncated(data) if data.len() >= MIN_PARTIAL_BYTES && is_textual(&data) => {
                total += data.len();
                res.blocks.push(ScannedBlock { offset: i, header, status: "partial", compressed_bytes: slice.len(), data, textual: true });
                i += slice.len();
            }
            Inflate::Corrupt(data, consumed, _) if data.len() >= MIN_PARTIAL_BYTES && is_textual(&data) => {
                total += data.len();
                res.blocks.push(ScannedBlock { offset: i, header, status: "partial", compressed_bytes: consumed, data, textual: true });
                i += consumed.max(2);
            }
            other => {
                let error = match other {
                    Inflate::Corrupt(_, _, e) => e,
                    _ => "truncated stream".into(),
                };
                res.failed.push(BlockReport {
                    offset: i,
                    header,
                    status: "failed".into(),
                    compressed_bytes: 0,
                    inflated_bytes: 0,
                    textual: false,
                    error: Some(error.chars().take(160).collect()),
                });
                i += 1;
            }
        }
    }
    res
}

/// Full pipeline for a raw .sto buffer. Never panics on malformed input.
pub fn parse_sto(buf: &[u8]) -> ParsedSetup {
    let scan = scan_zlib_blocks(buf);
    let mut blocks: Vec<BlockReport> = scan
        .blocks
        .iter()
        .map(|b| BlockReport {
            offset: b.offset,
            header: b.header.clone(),
            status: b.status.into(),
            compressed_bytes: b.compressed_bytes,
            inflated_bytes: b.data.len(),
            textual: b.textual,
            error: None,
        })
        .collect();
    blocks.extend(scan.failed.iter().cloned());
    blocks.sort_by_key(|b| b.offset);

    let mut warnings = Vec::new();
    if scan.truncated_by_limits {
        warnings.push("SCAN_LIMIT_REACHED".to_string());
    }
    if scan.blocks.iter().any(|b| b.status == "partial") {
        warnings.push("PARTIAL_BLOCK_RECOVERED".to_string());
    }
    let mut texts: Vec<String> = scan.blocks.iter().filter(|b| b.textual).map(|b| String::from_utf8_lossy(&b.data).into_owned()).collect();
    let mut source = "sto";
    if texts.is_empty() && is_textual(buf) {
        texts = vec![String::from_utf8_lossy(buf).into_owned()];
        source = "text";
        warnings.push("NO_ZLIB_BLOCKS_PLAIN_TEXT_FALLBACK".to_string());
    } else if texts.is_empty() {
        warnings.push("NO_TEXT_BLOCKS_FOUND".to_string());
    }
    parse_setup_texts(&texts, source, blocks, warnings)
}

/// JSON body for POST /api/muntrume-ai/analyze (application/json). The server recomputes the hash.
pub fn to_pre_parsed_payload(setup: &ParsedSetup) -> serde_json::Value {
    serde_json::json!({
        "setup": {
            "params": setup.params,
            "carName": setup.meta.car_name,
            "trackName": setup.meta.track_name,
        }
    })
}

// ---------------------------------------------------------------- tests

#[cfg(test)]
mod tests {
    use super::*;
    use flate2::write::ZlibEncoder;
    use flate2::Compression;
    use std::io::Write;

    fn z(text: &str, level: u32) -> Vec<u8> {
        let mut e = ZlibEncoder::new(Vec::new(), Compression::new(level));
        e.write_all(text.as_bytes()).unwrap();
        e.finish().unwrap()
    }

    fn lcg(n: usize, seed: u32) -> Vec<u8> {
        let mut s = seed;
        (0..n)
            .map(|_| {
                s = s.wrapping_mul(1664525).wrapping_add(1013904223);
                (s >> 24) as u8
            })
            .collect()
    }

    const BLOCK1: &str = "<H2>Ferrari 296 GT3 setup: driver_a.sto<br>track: Spa</H2>\n<U>LEFT FRONT:</U><br>Starting pressure: <B>23.0 psi</B><br>Camber: <B>-3.9 deg</B><br>Ride height: <B>52.0 mm</B><br><U>RIGHT REAR:</U><br>Ride height: <B>2.5 in</B><br>";
    const BLOCK2: &str = "<U>REAR:</U><br>ARB blades: <B>P3</B><br>Fuel level: <B>25 gal</B><br>Rear wing angle: <B>6.5 deg</B><br>ABS setting: <B>Off</B><br>";

    fn simulated(prefix_seed: u32, name: &str) -> Vec<u8> {
        let mut buf = lcg(500, prefix_seed);
        buf.extend(z(&BLOCK1.replace("driver_a.sto", name), 9));
        buf.extend(lcg(50, 3));
        buf.extend(z(BLOCK2, 1));
        let mut bad = z(&("CORRUPTED ".to_string() + &"lorem ipsum ".repeat(50)), 6);
        let mid = bad.len() / 2;
        for b in bad.iter_mut().skip(mid).take(6) {
            *b ^= 0x55;
        }
        buf.extend(bad);
        buf
    }

    #[test]
    fn headers() {
        assert!(is_zlib_header(0x78, 0x9c));
        assert!(is_zlib_header(0x78, 0xda));
        assert!(is_zlib_header(0x78, 0x01));
        assert!(!is_zlib_header(0x78, 0x9d));
    }

    #[test]
    fn parses_simulated_buffer_with_garbage_and_corruption() {
        let s = parse_sto(&simulated(11, "driver_a.sto"));
        assert_eq!(s.meta.car_class, "GT3");
        assert_eq!(s.meta.car_name.as_deref(), Some("Ferrari 296 GT3"));
        assert_eq!(s.meta.track_name.as_deref(), Some("Spa"));
        assert_eq!(s.tyres.fl.cold_pressure_psi, Some(23.0));
        assert_eq!(s.tyres.fl.camber_deg, Some(-3.9));
        assert_eq!(s.tyres.rr.ride_height_mm, Some(63.5));
        assert_eq!(s.chassis.rear_arb_blades, Some(ParamValue::Text("p3".into())));
        assert_eq!(s.drivetrain.fuel_l, Some(94.64));
        assert_eq!(s.drivetrain.abs, Some(0.0));
        assert_eq!(s.aero.rear_wing_deg, Some(6.5));
        assert_eq!(s.aero.rake_mm, Some(11.5));
        let ok_text = s.meta.blocks.iter().filter(|b| b.status == "ok" && b.textual).count();
        assert_eq!(ok_text, 2);
    }

    #[test]
    fn hash_ignores_metadata_and_garbage() {
        let a = parse_sto(&simulated(11, "driver_a.sto"));
        let b = parse_sto(&simulated(77, "someone_else_2027.sto"));
        assert_eq!(a.setup_hash, b.setup_hash);
        let c = parse_setup_texts(&[BLOCK1.replace("-3.9", "-3.8"), BLOCK2.to_string()], "text", vec![], vec![]);
        assert_ne!(a.setup_hash, c.setup_hash);
    }

    #[test]
    fn never_panics_on_bad_input() {
        let _ = parse_sto(&[]);
        let _ = parse_sto(&lcg(100_000, 5));
        let full = z(BLOCK1, 6);
        let _ = parse_sto(&full[..full.len() / 2]);
        let _ = parse_sto(&[0x78, 0x9c]);
    }

    #[test]
    fn unit_conversion() {
        let v = |k: &str, s: &str| match parse_value(k, s) {
            Some((ParamValue::Num(n), _)) => n,
            _ => f64::NAN,
        };
        assert!((v("pressure", "23.5 psi") - 23.5 * PSI_TO_KPA).abs() < 1e-12);
        assert!((v("length", "2 in") - 50.8).abs() < 1e-12);
        assert!((v("fuel", "10 gal") - 37.85411784).abs() < 1e-9);
        assert_eq!(parse_value("toe", "-0.1 deg").map(|x| x.1), Some(Some("toeDeg")));
        assert_eq!(to_centi(-0.125), "-13");
        assert_eq!(to_centi(-0.001), "0");
    }
}
