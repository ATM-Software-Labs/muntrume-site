//! Lector de `.ibt`. Solo lee la cabecera, las variables y las muestras documentadas.
//! No escribe en la memoria del simulador.

use crate::session::{Lap, Sample, Session};
use std::collections::HashMap;
use thiserror::Error;

const VAR_HEADER_SIZE: usize = 144;
const HEADER_SIZE: usize = 112;

#[derive(Debug, Error, PartialEq, Eq)]
pub enum IbtError {
    #[error("el archivo es demasiado corto para ser un .ibt")]
    Short,
    #[error("la cabecera del .ibt no es válida")]
    Header,
    #[error("la versión de la cabecera no es 2")]
    Version,
    #[error("el simulador no está conectado")]
    NotConnected,
    #[error("lectura a medias: el tick cambió durante la copia")]
    Torn,
    #[error("la tabla de variables es de otra sesión")]
    StaleVars,
    #[error("el .ibt no trae las variables de una vuelta")]
    Variables,
}

const HEADER_VERSION: i32 = 2;
const STATUS_CONNECTED: i32 = 1;
const VARBUF_STRIDE: usize = 16;
const VARBUF_OFFSET: usize = 48;

pub fn parse_ibt(bytes: &[u8]) -> Result<Session, IbtError> {
    if bytes.len() < HEADER_SIZE {
        return Err(IbtError::Short);
    }
    let session_len = i32_at(bytes, 16).max(0) as usize;
    let session_off = i32_at(bytes, 20).max(0) as usize;
    let num_vars = i32_at(bytes, 24);
    let var_off = i32_at(bytes, 28).max(0) as usize;
    let buf_len = i32_at(bytes, 36);
    let buf_off = i32_at(bytes, 48 + 4);
    if num_vars <= 0 || num_vars > 4096 || buf_len <= 0 || buf_len > 1_000_000 {
        return Err(IbtError::Header);
    }
    let var_bytes = num_vars as usize * VAR_HEADER_SIZE;
    if var_off.saturating_add(var_bytes) > bytes.len() || buf_off < 0 || buf_off as usize >= bytes.len() {
        return Err(IbtError::Header);
    }
    let _ = (session_off, session_len);
    let mut vars = Vec::with_capacity(num_vars as usize);
    for index in 0..num_vars as usize {
        let start = var_off + index * VAR_HEADER_SIZE;
        vars.push(Var {
            kind: i32_at(bytes, start),
            offset: i32_at(bytes, start + 4),
            count: i32_at(bytes, start + 8).max(1) as usize,
            name: c_string(&bytes[start + 16..start + 48]),
        });
    }
    let sample_idx = SampleVarIndices::resolve(&vars);
    if sample_idx.lap.is_none() || sample_idx.session_time.is_none() {
        return Err(IbtError::Variables);
    }
    let sample_len = buf_len as usize;
    let mut laps: Vec<Lap> = Vec::new();
    let mut cursor = buf_off as usize;
    while cursor + sample_len <= bytes.len() {
        let sample = read_sample_indexed(bytes, cursor, &vars, &sample_idx);
        cursor += sample_len;
        if sample.number <= 0 {
            continue;
        }
        if laps.last().map(|lap| lap.number) != Some(sample.number) {
            laps.push(Lap {
                number: sample.number,
                samples: Vec::new(),
            });
        }
        if let Some(last) = laps.last_mut() {
            last.samples.push(sample.sample);
        }
    }
    laps.retain(|lap| lap.samples.len() >= 2);
    if laps.is_empty() {
        return Err(IbtError::Variables);
    }
    Ok(Session {
        source: "ibt".into(),
        laps,
    })
}

#[derive(Clone, Default)]
struct SampleVarIndices {
    lap: Option<usize>,
    session_time: Option<usize>,
    lap_dist: Option<usize>,
    lap_dist_pct: Option<usize>,
    speed: Option<usize>,
    throttle: Option<usize>,
    brake: Option<usize>,
    gear: Option<usize>,
    steering: Option<usize>,
    clutch: Option<usize>,
    lap_delta: Option<usize>,
    lap_delta_ok: Option<usize>,
    brake_abs_active: Option<usize>,
    car_left_right: Option<usize>,
    lat: Option<usize>,
    lon: Option<usize>,
    vx: Option<usize>,
    vy: Option<usize>,
}

impl SampleVarIndices {
    fn resolve(vars: &[Var]) -> Self {
        let find_typed = |name: &str, kinds: &[i32]| -> Option<usize> {
            vars.iter().position(|v| v.name == name && kinds.contains(&v.kind))
        };
        let find_any = |name: &str| -> Option<usize> {
            vars.iter().position(|v| v.name == name)
        };
        let float_kinds = [4, 5];
        let int_kinds = [2];
        Self {
            lap: find_typed("Lap", &int_kinds),
            session_time: find_typed("SessionTime", &float_kinds),
            lap_dist: find_typed("LapDist", &float_kinds),
            lap_dist_pct: find_typed("LapDistPct", &float_kinds),
            speed: find_typed("Speed", &float_kinds),
            throttle: find_typed("Throttle", &float_kinds),
            brake: find_typed("Brake", &float_kinds),
            gear: find_typed("Gear", &int_kinds),
            steering: find_typed("SteeringWheelAngle", &float_kinds),
            clutch: find_any("Clutch"),
            lap_delta: find_any("LapDeltaToSessionBestLap"),
            lap_delta_ok: find_any("LapDeltaToSessionBestLap_OK"),
            brake_abs_active: find_any("BrakeABSactive"),
            car_left_right: find_any("CarLeftRight"),
            lat: find_any("Lat"),
            lon: find_any("Lon"),
            vx: find_any("VelocityX"),
            vy: find_any("VelocityY"),
        }
    }
}

/// Tabla de variables resuelta una vez por `sessionInfoUpdate`.
#[derive(Clone)]
pub struct VarTable {
    update: i32,
    vars: Vec<Var>,
    by_name: HashMap<String, usize>,
    sample_idx: SampleVarIndices,
}

impl VarTable {
    pub fn session_info_update(&self) -> i32 {
        self.update
    }

    #[inline]
    fn get(&self, name: &str) -> Option<&Var> {
        self.by_name.get(name).and_then(|&idx| self.vars.get(idx))
    }
}

/// `sessionInfoUpdate` de la cabecera. Cambia cuando hay que volver a resolver offsets.
pub fn session_info_update(bytes: &[u8]) -> Result<i32, IbtError> {
    validate_live_header(bytes)?;
    Ok(i32_at(bytes, 12))
}

/// Resuelve nombre y tipo a offset. Hay que repetirlo si `sessionInfoUpdate` cambia.
pub fn resolve_var_table(bytes: &[u8]) -> Result<VarTable, IbtError> {
    validate_live_header(bytes)?;
    let update = i32_at(bytes, 12);
    let vars = parse_vars(bytes)?;
    if i32_at(bytes, 12) != update {
        return Err(IbtError::Torn);
    }
    let mut by_name = HashMap::with_capacity(vars.len());
    for (idx, var) in vars.iter().enumerate() {
        by_name.entry(var.name.clone()).or_insert(idx);
    }
    let sample_idx = SampleVarIndices::resolve(&vars);
    Ok(VarTable { update, vars, by_name, sample_idx })
}

/// Lee la muestra más nueva: versión 2, bit conectado, copia del buffer y relectura del tick.
pub fn read_live_sample(bytes: &[u8]) -> Result<Sample, IbtError> {
    let table = resolve_var_table(bytes)?;
    read_live_sample_with(bytes, &table)
}

pub fn read_live_sample_with(bytes: &[u8], table: &VarTable) -> Result<Sample, IbtError> {
    validate_live_header(bytes)?;
    if i32_at(bytes, 12) != table.update {
        return Err(IbtError::StaleVars);
    }
    let mut copy = Vec::new();
    copy_latest_into(bytes, &mut copy)?;
    Ok(read_sample_indexed(&copy, 0, &table.vars, &table.sample_idx).sample)
}

/// Lee `(Sample, IrsdkFrame)` en una sola copia del tick reutilizando `scratch` (cero allocaciones de buffer en estado estable).
pub fn read_live_tick_with(
    bytes: &[u8],
    table: &VarTable,
    scratch: &mut Vec<u8>,
) -> Result<(Sample, IrsdkFrame), IbtError> {
    validate_live_header(bytes)?;
    if i32_at(bytes, 12) != table.update {
        return Err(IbtError::StaleVars);
    }
    copy_latest_into(bytes, scratch)?;
    let sample = read_sample_indexed(scratch, 0, &table.vars, &table.sample_idx).sample;
    let frame = build_irsdk_frame(scratch, table);
    Ok((sample, frame))
}

#[derive(Debug, Clone, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IrsdkFrame {
    pub session_time: f64,
    pub session_time_remain: f64,
    pub session_laps_remain_ex: i32,
    pub session_state: i32,
    pub session_flags: i32,
    pub session_num: i32,
    pub cam_car_idx: i32,
    pub player_car_idx: i32,
    pub is_replay_playing: bool,
    pub on_pit_road: bool,
    pub speed_kmh: f64,
    pub rpm: f64,
    pub gear: i32,
    pub throttle: f64,
    pub brake: f64,
    pub clutch: f64,
    pub steering: f64,
    pub fuel_level: f64,
    pub fuel_level_pct: f64,
    pub track_temp_c: f64,
    pub air_temp_c: f64,
    pub wind_kmh: f64,
    pub precipitation_pct: f64,
    pub track_wetness: i32,
    pub car_left_right: i32,
    pub is_on_track: bool,
    pub car_idx_lap_dist_pct: Vec<f64>,
    pub car_idx_position: Vec<i32>,
    pub car_idx_class_position: Vec<i32>,
    pub car_idx_f2_time: Vec<f64>,
    pub car_idx_est_time: Vec<f64>,
    pub car_idx_best_lap_time: Vec<f64>,
    pub car_idx_last_lap_time: Vec<f64>,
    pub car_idx_lap: Vec<i32>,
    pub car_idx_on_pit_road: Vec<bool>,
    pub car_idx_session_flags: Vec<i32>,
    pub car_idx_tire_compound: Vec<i32>,
    pub tire_temps_c: Vec<f64>,
    pub tire_wear_pct: Vec<f64>,
    pub brake_abs_active: bool,
    pub engine_warnings: i32,
    pub player_car_team_incident_count: i32,
    pub player_car_my_incident_count: i32,
    pub dc_brake_bias: f64,
    pub dc_traction_control: f64,
    pub dc_abs: f64,
    pub dc_fuel_mixture: f64,
    pub lat: f64,
    pub lon: f64,
    pub yaw: f64,
    pub velocity_x: f64,
    pub velocity_y: f64,
    /// iRacing `DisplayUnits`: 0 English, 1 Metric. `None` when the var is absent.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub display_units: Option<i32>,
}

pub fn decode_irsdk_text(raw: &[u8]) -> String {
    if raw.starts_with(&[0xEF, 0xBB, 0xBF]) {
        return String::from_utf8_lossy(&raw[3..]).into_owned();
    }
    let (decoded, _) = encoding_rs::WINDOWS_1252.decode_without_bom_handling(raw);
    decoded.into_owned()
}

pub fn read_session_info_yaml(bytes: &[u8]) -> Result<(i32, String), IbtError> {
    validate_live_header(bytes)?;
    let update = i32_at(bytes, 12);
    let session_len = i32_at(bytes, 16).max(0) as usize;
    let session_off = i32_at(bytes, 20).max(0) as usize;
    if session_len == 0 || session_off.saturating_add(session_len) > bytes.len() {
        return Err(IbtError::Header);
    }
    let slice = &bytes[session_off..session_off + session_len];
    let end = slice.iter().position(|&b| b == 0).unwrap_or(slice.len());
    let yaml = decode_irsdk_text(&slice[..end]);
    if i32_at(bytes, 12) != update {
        return Err(IbtError::Torn);
    }
    Ok((update, yaml))
}

pub fn read_live_irsdk_frame_with(bytes: &[u8], table: &VarTable) -> Result<IrsdkFrame, IbtError> {
    validate_live_header(bytes)?;
    if i32_at(bytes, 12) != table.update {
        return Err(IbtError::StaleVars);
    }
    let mut copy = Vec::new();
    copy_latest_into(bytes, &mut copy)?;
    Ok(build_irsdk_frame(&copy, table))
}

fn build_irsdk_frame(copy: &[u8], table: &VarTable) -> IrsdkFrame {
    let val_f = |name: &str| -> f64 {
        table
            .get(name)
            .and_then(|v| read_number_at(copy, 0, v, 0))
            .unwrap_or(0.0)
    };
    let val_i = |name: &str| -> i32 { val_f(name).round() as i32 };
    let val_b = |name: &str| -> bool {
        table
            .get(name)
            .and_then(|v| read_bool_at(copy, 0, v, 0))
            .unwrap_or(false)
    };
    let val_i_opt = |name: &str| -> Option<i32> {
        table
            .get(name)
            .and_then(|v| read_number_at(copy, 0, v, 0))
            .map(|n| n.round() as i32)
    };
    let arr_f = |name: &str| -> Vec<f64> {
        let Some(v) = table.get(name) else {
            return vec![0.0; 64];
        };
        let n = v.count.min(64);
        let mut out = Vec::with_capacity(64);
        for i in 0..n {
            out.push(read_number_at(copy, 0, v, i).unwrap_or(0.0));
        }
        out.resize(64, 0.0);
        out
    };
    let arr_i = |name: &str| -> Vec<i32> {
        let Some(v) = table.get(name) else {
            return vec![0; 64];
        };
        let n = v.count.min(64);
        let mut out = Vec::with_capacity(64);
        for i in 0..n {
            out.push(read_number_at(copy, 0, v, i).unwrap_or(0.0).round() as i32);
        }
        out.resize(64, 0);
        out
    };
    let arr_b = |name: &str| -> Vec<bool> {
        let Some(v) = table.get(name) else {
            return vec![false; 64];
        };
        let n = v.count.min(64);
        let mut out = Vec::with_capacity(64);
        for i in 0..n {
            out.push(read_bool_at(copy, 0, v, i).unwrap_or(false));
        }
        out.resize(64, false);
        out
    };

    IrsdkFrame {
        session_time: val_f("SessionTime"),
        session_time_remain: val_f("SessionTimeRemain"),
        session_laps_remain_ex: val_i("SessionLapsRemainEx"),
        session_state: val_i("SessionState"),
        session_flags: val_i("SessionFlags"),
        session_num: val_i("SessionNum"),
        cam_car_idx: val_i("CamCarIdx"),
        player_car_idx: val_i("PlayerCarIdx"),
        is_replay_playing: val_b("IsReplayPlaying"),
        on_pit_road: val_b("OnPitRoad"),
        speed_kmh: val_f("Speed") * 3.6,
        rpm: val_f("RPM"),
        gear: val_i("Gear"),
        throttle: val_f("Throttle"),
        brake: val_f("Brake"),
        clutch: val_f("Clutch"),
        steering: val_f("SteeringWheelAngle"),
        fuel_level: val_f("FuelLevel"),
        fuel_level_pct: val_f("FuelLevelPct"),
        track_temp_c: {
            let t = val_f("TrackTempCrew");
            if t > 0.0 { t } else { val_f("TrackTemp") }
        },
        air_temp_c: val_f("AirTemp"),
        wind_kmh: val_f("WindVel") * 3.6,
        precipitation_pct: (val_f("Precipitation") * 100.0).clamp(0.0, 100.0),
        track_wetness: val_i("TrackWetness"),
        car_left_right: val_i("CarLeftRight"),
        is_on_track: val_b("IsOnTrack"),
        car_idx_lap_dist_pct: arr_f("CarIdxLapDistPct"),
        car_idx_position: arr_i("CarIdxPosition"),
        car_idx_class_position: arr_i("CarIdxClassPosition"),
        car_idx_f2_time: arr_f("CarIdxF2Time"),
        car_idx_est_time: arr_f("CarIdxEstTime"),
        car_idx_best_lap_time: arr_f("CarIdxBestLapTime"),
        car_idx_last_lap_time: arr_f("CarIdxLastLapTime"),
        car_idx_lap: arr_i("CarIdxLap"),
        car_idx_on_pit_road: arr_b("CarIdxOnPitRoad"),
        car_idx_session_flags: arr_i("CarIdxSessionFlags"),
        car_idx_tire_compound: if let Some(v) = table.get("CarIdxTireCompound") {
            let n = v.count.min(64);
            let mut out = Vec::with_capacity(64);
            for i in 0..n {
                out.push(read_number_at(copy, 0, v, i).map(|x| x.round() as i32).unwrap_or(-1));
            }
            out.resize(64, -1);
            out
        } else {
            vec![-1; 64]
        },
        tire_temps_c: vec![
            val_f("LFtempCL"), val_f("LFtempCM"), val_f("LFtempCR"),
            val_f("RFtempCL"), val_f("RFtempCM"), val_f("RFtempCR"),
            val_f("LRtempCL"), val_f("LRtempCM"), val_f("LRtempCR"),
            val_f("RRtempCL"), val_f("RRtempCM"), val_f("RRtempCR"),
        ],
        tire_wear_pct: vec![
            ((val_f("LFwearL") + val_f("LFwearM") + val_f("LFwearR")) / 3.0 * 100.0).clamp(0.0, 100.0),
            ((val_f("RFwearL") + val_f("RFwearM") + val_f("RFwearR")) / 3.0 * 100.0).clamp(0.0, 100.0),
            ((val_f("LRwearL") + val_f("LRwearM") + val_f("LRwearR")) / 3.0 * 100.0).clamp(0.0, 100.0),
            ((val_f("RRwearL") + val_f("RRwearM") + val_f("RRwearR")) / 3.0 * 100.0).clamp(0.0, 100.0),
        ],
        brake_abs_active: val_b("BrakeABSactive"),
        engine_warnings: val_i("EngineWarnings"),
        player_car_team_incident_count: val_i("PlayerCarTeamIncidentCount"),
        player_car_my_incident_count: val_i("PlayerCarMyIncidentCount"),
        dc_brake_bias: val_f("dcBrakeBias"),
        dc_traction_control: val_f("dcTractionControl"),
        dc_abs: val_f("dcABS"),
        dc_fuel_mixture: val_f("dcFuelMixture"),
        lat: val_f("Lat"),
        lon: val_f("Lon"),
        yaw: val_f("Yaw"),
        velocity_x: val_f("VelocityX"),
        velocity_y: val_f("VelocityY"),
        display_units: val_i_opt("DisplayUnits"),
    }
}

fn validate_live_header(bytes: &[u8]) -> Result<(), IbtError> {
    if bytes.len() < HEADER_SIZE {
        return Err(IbtError::Short);
    }
    if i32_at(bytes, 0) != HEADER_VERSION {
        return Err(IbtError::Version);
    }
    if i32_at(bytes, 4) & STATUS_CONNECTED == 0 {
        return Err(IbtError::NotConnected);
    }
    let num_buf = i32_at(bytes, 32);
    let buf_len = i32_at(bytes, 36);
    if !(1..=4).contains(&num_buf) || buf_len <= 0 || buf_len > 1_000_000 {
        return Err(IbtError::Header);
    }
    Ok(())
}

fn parse_vars(bytes: &[u8]) -> Result<Vec<Var>, IbtError> {
    let num_vars = i32_at(bytes, 24);
    let var_off = i32_at(bytes, 28);
    if num_vars <= 0 || num_vars > 4096 || var_off < 0 {
        return Err(IbtError::Header);
    }
    let var_off = var_off as usize;
    let mut vars = Vec::with_capacity(num_vars as usize);
    for index in 0..num_vars as usize {
        let start = var_off + index * VAR_HEADER_SIZE;
        if start + VAR_HEADER_SIZE > bytes.len() {
            return Err(IbtError::Header);
        }
        vars.push(Var {
            kind: i32_at(bytes, start),
            offset: i32_at(bytes, start + 4),
            count: i32_at(bytes, start + 8).max(1) as usize,
            name: c_string(&bytes[start + 16..start + 48]),
        });
    }
    Ok(vars)
}

struct BufPick {
    index: usize,
    tick: i32,
    offset: usize,
    len: usize,
}

fn newest_buffer(bytes: &[u8]) -> Result<BufPick, IbtError> {
    validate_live_header(bytes)?;
    let num_buf = i32_at(bytes, 32) as usize;
    let len = i32_at(bytes, 36) as usize;
    let mut best: Option<BufPick> = None;
    for index in 0..num_buf {
        let base = VARBUF_OFFSET + index * VARBUF_STRIDE;
        let tick = i32_at(bytes, base);
        let off = i32_at(bytes, base + 4);
        if off < 0 {
            continue;
        }
        let offset = off as usize;
        if offset.saturating_add(len) > bytes.len() {
            continue;
        }
        let newer = best.as_ref().map(|pick| tick >= pick.tick).unwrap_or(true);
        if newer {
            best = Some(BufPick { index, tick, offset, len });
        }
    }
    best.ok_or(IbtError::Header)
}

/// Copia el buffer en `out` (reutilizando capacidad) y descarta si el tick cambió durante la copia.
fn copy_if_stable_into(bytes: &[u8], pick: &BufPick, out: &mut Vec<u8>) -> Result<(), IbtError> {
    let end = pick.offset + pick.len;
    let src = bytes.get(pick.offset..end).ok_or(IbtError::Header)?;
    out.clear();
    out.extend_from_slice(src);
    let tick_now = i32_at(bytes, VARBUF_OFFSET + pick.index * VARBUF_STRIDE);
    if tick_now != pick.tick {
        return Err(IbtError::Torn);
    }
    Ok(())
}

fn copy_latest_into(bytes: &[u8], out: &mut Vec<u8>) -> Result<(), IbtError> {
    for _ in 0..4 {
        let pick = newest_buffer(bytes)?;
        if copy_if_stable_into(bytes, &pick, out).is_ok() {
            return Ok(());
        }
    }
    Err(IbtError::Torn)
}

#[derive(Clone)]
struct Var {
    kind: i32,
    offset: i32,
    count: usize,
    name: String,
}

struct ReadSample {
    number: i32,
    sample: Sample,
}

fn read_sample_indexed(
    bytes: &[u8],
    base: usize,
    vars: &[Var],
    idx: &SampleVarIndices,
) -> ReadSample {
    let req = |slot: Option<usize>| -> f64 {
        slot.and_then(|i| vars.get(i))
            .and_then(|var| read_number(bytes, base, var))
            .unwrap_or(0.0)
    };
    let opt = |slot: Option<usize>| -> Option<f64> {
        let var = vars.get(slot?)?;
        read_number(bytes, base, var)
    };
    let number = req(idx.lap).round() as i32;
    let dist = if idx.lap_dist.is_some() {
        req(idx.lap_dist)
    } else {
        req(idx.lap_dist_pct)
    };
    ReadSample {
        number,
        sample: Sample {
            t: req(idx.session_time),
            dist,
            speed: req(idx.speed),
            throttle: req(idx.throttle),
            brake: req(idx.brake),
            gear: req(idx.gear).round() as i32,
            steering: req(idx.steering),
            clutch: opt(idx.clutch),
            lap_delta: opt(idx.lap_delta),
            lap_delta_ok: opt(idx.lap_delta_ok).map(|v| v != 0.0),
            brake_abs_active: opt(idx.brake_abs_active).map(|v| v != 0.0),
            car_left_right: opt(idx.car_left_right).map(|v| v.round() as i32),
            lat: opt(idx.lat),
            lon: opt(idx.lon),
            vx: opt(idx.vx),
            vy: opt(idx.vy),
        },
    }
}

fn read_number(bytes: &[u8], base: usize, var: &Var) -> Option<f64> {
    read_number_at(bytes, base, var, 0)
}

fn read_number_at(bytes: &[u8], base: usize, var: &Var, index: usize) -> Option<f64> {
    if var.offset < 0 {
        return None;
    }
    let stride = match var.kind {
        0 | 1 => 1,
        2..=4 => 4,
        5 => 8,
        _ => return None,
    };
    let at = base + var.offset as usize + index * stride;
    match var.kind {
        1 => Some(if *bytes.get(at)? != 0 { 1.0 } else { 0.0 }),
        2 | 3 => Some(i32_at(bytes, at) as f64),
        4 => Some(f32::from_le_bytes(bytes.get(at..at + 4)?.try_into().ok()?) as f64),
        5 => Some(f64::from_le_bytes(bytes.get(at..at + 8)?.try_into().ok()?)),
        _ => None,
    }
}

fn read_bool_at(bytes: &[u8], base: usize, var: &Var, index: usize) -> Option<bool> {
    if var.offset < 0 {
        return None;
    }
    let stride = match var.kind {
        0 | 1 => 1,
        2 | 3 => 4,
        _ => return None,
    };
    let at = base + var.offset as usize + index * stride;
    match var.kind {
        0 | 1 => Some(*bytes.get(at)? != 0),
        2 | 3 => Some(i32_at(bytes, at) != 0),
        _ => None,
    }
}

fn i32_at(bytes: &[u8], offset: usize) -> i32 {
    let Some(chunk) = bytes.get(offset..offset + 4) else {
        return 0;
    };
    i32::from_le_bytes(chunk.try_into().unwrap_or([0; 4]))
}

fn c_string(bytes: &[u8]) -> String {
    let end = bytes.iter().position(|byte| *byte == 0).unwrap_or(bytes.len());
    decode_irsdk_text(&bytes[..end])
}

#[cfg(test)]
mod tests {
    use super::*;

    fn put_i32(buf: &mut [u8], offset: usize, value: i32) {
        buf[offset..offset + 4].copy_from_slice(&value.to_le_bytes());
    }

    fn put_f32(buf: &mut [u8], offset: usize, value: f32) {
        buf[offset..offset + 4].copy_from_slice(&value.to_le_bytes());
    }

    fn var_header(kind: i32, offset: i32, name: &str) -> [u8; VAR_HEADER_SIZE] {
        let mut header = [0u8; VAR_HEADER_SIZE];
        header[0..4].copy_from_slice(&kind.to_le_bytes());
        header[4..8].copy_from_slice(&offset.to_le_bytes());
        header[8..12].copy_from_slice(&1i32.to_le_bytes());
        header[16..16 + name.len()].copy_from_slice(name.as_bytes());
        header
    }

    #[test]
    fn reads_laps_from_a_documented_header() {
        let names = [
            ("SessionTime", 4, 0),
            ("Speed", 4, 4),
            ("Throttle", 4, 8),
            ("Brake", 4, 12),
            ("Gear", 2, 16),
            ("SteeringWheelAngle", 4, 20),
            ("Lap", 2, 24),
            ("LapDist", 4, 28),
            ("Lat", 4, 32),
            ("Lon", 4, 36),
        ];
        let buf_len = 40i32;
        let var_off = HEADER_SIZE;
        let buf_off = var_off + names.len() * VAR_HEADER_SIZE;
        let samples = 4;
        let mut bytes = vec![0u8; buf_off + samples * buf_len as usize];
        put_i32(&mut bytes, 0, 2);
        put_i32(&mut bytes, 8, 60);
        put_i32(&mut bytes, 24, names.len() as i32);
        put_i32(&mut bytes, 28, var_off as i32);
        put_i32(&mut bytes, 32, 1);
        put_i32(&mut bytes, 36, buf_len);
        put_i32(&mut bytes, 52, buf_off as i32);
        for (index, (name, kind, offset)) in names.iter().enumerate() {
            let start = var_off + index * VAR_HEADER_SIZE;
            bytes[start..start + VAR_HEADER_SIZE].copy_from_slice(&var_header(*kind, *offset, name));
        }
        for sample in 0..samples {
            let at = buf_off + sample * buf_len as usize;
            let lap = if sample < 2 { 1 } else { 2 };
            put_f32(&mut bytes, at, sample as f32);
            put_f32(&mut bytes, at + 4, 40.0 + sample as f32);
            put_f32(&mut bytes, at + 8, 0.9);
            put_f32(&mut bytes, at + 12, 0.1);
            put_i32(&mut bytes, at + 16, 3);
            put_f32(&mut bytes, at + 20, 0.2);
            put_i32(&mut bytes, at + 24, lap);
            put_f32(&mut bytes, at + 28, (sample % 2) as f32 * 10.0);
            put_f32(&mut bytes, at + 32, 41.0);
            put_f32(&mut bytes, at + 36, 2.0);
        }
        let session = parse_ibt(&bytes).unwrap();
        assert_eq!(session.source, "ibt");
        assert_eq!(session.laps.len(), 2);
        assert_eq!(session.laps[0].number, 1);
        assert!((session.laps[0].samples[1].speed - 41.0).abs() < 1e-4);
        assert_eq!(session.laps[1].samples[0].gear, 3);
        assert_eq!(session.laps[0].samples[0].lat, Some(41.0));
    }

    #[test]
    fn rejects_a_file_without_the_header() {
        assert_eq!(parse_ibt(b"not a telemetry file"), Err(IbtError::Short));
    }

    fn live_image(speed_old: f32, tick_old: i32, speed_new: f32, tick_new: i32) -> Vec<u8> {
        let names = [
            ("SessionTime", 4, 0),
            ("Speed", 4, 4),
            ("Throttle", 4, 8),
            ("Brake", 4, 12),
            ("Gear", 2, 16),
            ("SteeringWheelAngle", 4, 20),
            ("Lap", 2, 24),
            ("LapDist", 4, 28),
        ];
        let buf_len = 32i32;
        let var_off = HEADER_SIZE;
        let buf0 = var_off + names.len() * VAR_HEADER_SIZE;
        let buf1 = buf0 + buf_len as usize;
        let mut bytes = vec![0u8; buf1 + buf_len as usize];
        put_i32(&mut bytes, 0, 2);
        put_i32(&mut bytes, 4, 1);
        put_i32(&mut bytes, 8, 60);
        put_i32(&mut bytes, 12, 7);
        put_i32(&mut bytes, 24, names.len() as i32);
        put_i32(&mut bytes, 28, var_off as i32);
        put_i32(&mut bytes, 32, 2);
        put_i32(&mut bytes, 36, buf_len);
        put_i32(&mut bytes, 48, tick_old);
        put_i32(&mut bytes, 52, buf0 as i32);
        put_i32(&mut bytes, 64, tick_new);
        put_i32(&mut bytes, 68, buf1 as i32);
        for (index, (name, kind, offset)) in names.iter().enumerate() {
            let start = var_off + index * VAR_HEADER_SIZE;
            bytes[start..start + VAR_HEADER_SIZE].copy_from_slice(&var_header(*kind, *offset, name));
        }
        put_f32(&mut bytes, buf0 + 4, speed_old);
        put_i32(&mut bytes, buf0 + 16, 2);
        put_i32(&mut bytes, buf0 + 24, 1);
        put_f32(&mut bytes, buf1 + 4, speed_new);
        put_i32(&mut bytes, buf1 + 16, 4);
        put_i32(&mut bytes, buf1 + 24, 3);
        bytes
    }

    #[test]
    fn live_sample_uses_the_newest_tick_not_the_older_buffer() {
        let bytes = live_image(10.0, 1, 50.0, 9);
        let sample = read_live_sample(&bytes).unwrap();
        assert!((sample.speed - 50.0).abs() < 1e-4);
        assert_eq!(sample.gear, 4);
    }

    #[test]
    fn torn_copy_is_discarded_when_the_tick_moves() {
        let mut bytes = live_image(10.0, 1, 50.0, 9);
        let pick = newest_buffer(&bytes).unwrap();
        assert_eq!(pick.tick, 9);
        assert_eq!(pick.index, 1);
        put_i32(&mut bytes, 64, 10);
        let mut scratch = Vec::new();
        assert_eq!(copy_if_stable_into(&bytes, &pick, &mut scratch), Err(IbtError::Torn));
        let again = newest_buffer(&bytes).unwrap();
        copy_if_stable_into(&bytes, &again, &mut scratch).unwrap();
        assert_eq!(scratch.len(), 32);
    }

    #[test]
    fn live_tick_reuses_scratch_buffer_and_reads_frame() {
        let bytes = live_image(10.0, 1, 50.0, 9);
        let table = resolve_var_table(&bytes).unwrap();
        let mut scratch = Vec::with_capacity(64);
        let ptr_before = scratch.as_ptr();
        let (sample, frame) = read_live_tick_with(&bytes, &table, &mut scratch).unwrap();
        assert!((sample.speed - 50.0).abs() < 1e-4);
        assert!((frame.speed_kmh - 180.0).abs() < 1e-3);
        assert_eq!(frame.gear, 4);
        let (_sample2, frame2) = read_live_tick_with(&bytes, &table, &mut scratch).unwrap();
        assert_eq!(frame, frame2);
        assert_eq!(scratch.as_ptr(), ptr_before);
    }

    #[test]
    fn live_header_requires_version_2_and_the_connected_bit() {
        let mut bytes = live_image(10.0, 1, 50.0, 9);
        put_i32(&mut bytes, 0, 1);
        assert_eq!(read_live_sample(&bytes), Err(IbtError::Version));
        put_i32(&mut bytes, 0, 2);
        put_i32(&mut bytes, 4, 0);
        assert_eq!(read_live_sample(&bytes), Err(IbtError::NotConnected));
    }

    #[test]
    fn speed_lookup_requires_a_float_not_just_the_name() {
        let mut bytes = live_image(10.0, 1, 50.0, 9);
        let var_off = HEADER_SIZE;
        bytes[var_off + VAR_HEADER_SIZE..var_off + 2 * VAR_HEADER_SIZE]
            .copy_from_slice(&var_header(2, 4, "Speed"));
        let sample = read_live_sample(&bytes).unwrap();
        assert_eq!(sample.speed, 0.0);
    }

    #[test]
    fn a_new_session_info_update_invalidates_the_cached_table() {
        let bytes = live_image(10.0, 1, 50.0, 9);
        let table = resolve_var_table(&bytes).unwrap();
        assert_eq!(table.session_info_update(), 7);
        let mut moved = bytes.clone();
        put_i32(&mut moved, 12, 8);
        assert_eq!(read_live_sample_with(&moved, &table), Err(IbtError::StaleVars));
        let fresh = resolve_var_table(&moved).unwrap();
        assert_eq!(fresh.session_info_update(), 8);
        assert!((read_live_sample_with(&moved, &fresh).unwrap().speed - 50.0).abs() < 1e-4);
    }
}
