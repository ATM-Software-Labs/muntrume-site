//! Deterministic race strategy engine.
//! Mirrors `desktop/src/strategy-engine.mjs`: fuel margins, draft-loss reserve,
//! signed surplus, and tire-change hysteresis.

fn clamp(n: f64, min: f64, max: f64) -> f64 {
    n.max(min).min(max)
}

fn finite_or(v: Option<f64>, fallback: f64) -> f64 {
    match v {
        Some(n) if n.is_finite() => n,
        _ => fallback,
    }
}

fn round_to(n: f64, decimals: i32) -> f64 {
    let f = 10f64.powi(decimals);
    (n * f).round() / f
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Compound {
    Dry,
    Inter,
    Wet,
}

impl Compound {
    pub fn parse(raw: &str) -> Self {
        match raw {
            "inter" => Self::Inter,
            "wet" => Self::Wet,
            _ => Self::Dry,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Dry => "dry",
            Self::Inter => "inter",
            Self::Wet => "wet",
        }
    }
}

#[derive(Debug, Clone)]
pub struct TireStrategyInput {
    pub current_compound: Compound,
    pub track_wetness: Option<f64>,
    pub precip_trend: f64,
    pub laps_remaining: f64,
    pub pit_loss_sec: f64,
    pub dry_vs_wet_pace_delta_sec: Option<f64>,
    pub pending_confirm_laps: u32,
    pub confirm_laps_required: u32,
}

impl Default for TireStrategyInput {
    fn default() -> Self {
        Self {
            current_compound: Compound::Dry,
            track_wetness: None,
            precip_trend: 0.0,
            laps_remaining: 0.0,
            pit_loss_sec: 28.0,
            dry_vs_wet_pace_delta_sec: None,
            pending_confirm_laps: 0,
            confirm_laps_required: 2,
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct TireStrategyResult {
    pub status: &'static str,
    pub note: String,
    pub current_compound: Compound,
    pub recommended_compound: Compound,
    pub pit_now: bool,
    pub hysteresis_state: &'static str,
    pub projected_gain_sec: f64,
}

pub fn evaluate_tire_strategy(input: &TireStrategyInput) -> TireStrategyResult {
    let current = input.current_compound;
    let Some(track_wetness) = input.track_wetness.filter(|n| n.is_finite()) else {
        return TireStrategyResult {
            status: "missing_rain",
            note: "sin datos de lluvia".into(),
            current_compound: current,
            recommended_compound: current,
            pit_now: false,
            hysteresis_state: "unknown",
            projected_gain_sec: 0.0,
        };
    };

    let precip_trend = finite_or(Some(input.precip_trend), 0.0);
    let laps_remaining = finite_or(Some(input.laps_remaining), 0.0).max(0.0);
    let pit_loss_sec = finite_or(Some(input.pit_loss_sec), 28.0).max(0.0);
    let pending = input.pending_confirm_laps;
    let confirm_required = input.confirm_laps_required.max(1);

    let mut target = current;
    if track_wetness >= 4.0 || (track_wetness >= 3.0 && precip_trend > 0.25) {
        target = Compound::Wet;
    } else if track_wetness >= 2.0 {
        target = Compound::Inter;
    } else if track_wetness <= 1.0 && precip_trend <= 0.05 {
        target = Compound::Dry;
    }

    if target == current {
        return TireStrategyResult {
            status: "ready",
            note: format!("mantener {}", current.as_str()),
            current_compound: current,
            recommended_compound: current,
            pit_now: false,
            hysteresis_state: "stable",
            projected_gain_sec: 0.0,
        };
    }

    let per_lap_advantage = if let Some(delta) = input.dry_vs_wet_pace_delta_sec.filter(|n| n.is_finite()) {
        if target == Compound::Dry {
            -delta
        } else {
            delta
        }
    } else if target == Compound::Wet && track_wetness >= 4.0 {
        4.5
    } else if target == Compound::Dry && track_wetness <= 1.0 {
        2.2
    } else {
        1.5
    };

    let projected_gain_sec = round_to(per_lap_advantage * laps_remaining - pit_loss_sec, 2);
    let clear_margin = projected_gain_sec > pit_loss_sec * 0.15;
    let confirmed = pending >= confirm_required;
    let pit_now = laps_remaining >= 2.0 && (confirmed || clear_margin) && projected_gain_sec > 0.0;

    TireStrategyResult {
        status: "ready",
        note: if pit_now {
            format!("box para {} (ganancia +{:.1}s)", target.as_str(), projected_gain_sec)
        } else {
            format!(
                "vigilar cambio a {} ({}/{}v)",
                target.as_str(),
                pending,
                confirm_required
            )
        },
        current_compound: current,
        recommended_compound: target,
        pit_now,
        hysteresis_state: if pit_now { "confirmed" } else { "pending_confirmation" },
        projected_gain_sec,
    }
}

#[derive(Debug, Clone)]
pub struct FuelStrategyInput {
    pub current_fuel_liters: f64,
    pub burn_per_lap: f64,
    pub laps_remaining: f64,
    pub tank_capacity_liters: f64,
    pub extra_lap: bool,
    pub tight_mode: bool,
    pub safety_margin_l: Option<f64>,
    pub base_no_draft_burn_per_lap: Option<f64>,
    pub draft_loss_reserve_laps: f64,
}

impl Default for FuelStrategyInput {
    fn default() -> Self {
        Self {
            current_fuel_liters: 0.0,
            burn_per_lap: 0.0,
            laps_remaining: 0.0,
            tank_capacity_liters: 60.0,
            extra_lap: false,
            tight_mode: false,
            safety_margin_l: None,
            base_no_draft_burn_per_lap: None,
            draft_loss_reserve_laps: 1.0,
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct FuelStrategyResult {
    pub status: &'static str,
    pub note: String,
    pub target_laps_remaining: f64,
    pub safety_margin_l: f64,
    pub draft_loss_reserve_l: f64,
    pub fuel_needed_liters: f64,
    pub fuel_delta_liters: f64,
    pub fuel_badge: String,
    pub pit_stops_required: u32,
    pub save_per_lap: f64,
    pub lift_and_coast_pct: f64,
    pub recommend_short_fill: bool,
}

pub fn evaluate_fuel_strategy(input: &FuelStrategyInput) -> FuelStrategyResult {
    let current_fuel = finite_or(Some(input.current_fuel_liters), 0.0).max(0.0);
    let burn = finite_or(Some(input.burn_per_lap), 0.0).max(0.0);
    let laps_remaining = finite_or(Some(input.laps_remaining), 0.0).max(0.0);
    let tank = finite_or(Some(input.tank_capacity_liters), 60.0).max(1.0);
    let extra_lap = if input.extra_lap { 1.0 } else { 0.0 };
    let default_safety = if input.tight_mode { 0.2 } else { 0.4 };
    let safety_margin_l = input
        .safety_margin_l
        .filter(|n| n.is_finite())
        .unwrap_or(default_safety)
        .max(0.0);
    let draft_loss_reserve_laps = finite_or(Some(input.draft_loss_reserve_laps), 1.0).max(0.0);

    if burn <= 0.0 || laps_remaining <= 0.0 {
        return FuelStrategyResult {
            status: "incomplete",
            note: "stint incompleto".into(),
            target_laps_remaining: round_to(laps_remaining, 2),
            safety_margin_l: round_to(safety_margin_l, 2),
            draft_loss_reserve_l: 0.0,
            fuel_needed_liters: 0.0,
            fuel_delta_liters: 0.0,
            fuel_badge: "--".into(),
            pit_stops_required: 0,
            save_per_lap: 0.0,
            lift_and_coast_pct: 0.0,
            recommend_short_fill: false,
        };
    }

    let target_laps = laps_remaining + extra_lap;
    let draft_gap = match input.base_no_draft_burn_per_lap.filter(|n| n.is_finite()) {
        Some(base) if base > burn + 0.01 => base - burn,
        _ => 0.0,
    };
    let draft_loss_reserve_l = if draft_gap > 0.0 {
        round_to(draft_gap * target_laps.min(draft_loss_reserve_laps), 2)
    } else {
        0.0
    };

    let fuel_needed = burn * target_laps + safety_margin_l + draft_loss_reserve_l;
    let fuel_delta = fuel_needed - current_fuel;
    let deficit = fuel_delta.max(0.0);
    let pit_stops_required = if deficit > 0.05 {
        (deficit / tank).ceil() as u32
    } else {
        0
    };

    let save_per_lap_raw = if deficit > 0.0 && target_laps > 0.0 {
        deficit / target_laps
    } else {
        0.0
    };
    let lift_pct_raw = if burn > 0.0 {
        (save_per_lap_raw / burn) * 100.0
    } else {
        0.0
    };
    let can_save_to_finish = deficit > 0.0 && lift_pct_raw <= 12.0;

    let fuel_badge = if fuel_delta <= -1.0 {
        "PUSH".into()
    } else if fuel_delta <= 0.0 {
        format!("{:.1}L OK", fuel_delta)
    } else {
        format!("+{:.1}L", fuel_delta)
    };

    let note = if fuel_delta <= 0.0 {
        if draft_loss_reserve_l > 0.0 {
            format!("superávit {fuel_badge} (res. rebufo +{draft_loss_reserve_l:.2}L)")
        } else {
            format!("superávit {fuel_badge}")
        }
    } else if can_save_to_finish {
        format!("ahorrar {save_per_lap_raw:.2} L/v ({lift_pct_raw:.1}% L&C)")
    } else {
        format!("{pit_stops_required} parada(s) · faltan {deficit:.2} L")
    };

    FuelStrategyResult {
        status: "ready",
        note,
        target_laps_remaining: round_to(target_laps, 2),
        safety_margin_l: round_to(safety_margin_l, 2),
        draft_loss_reserve_l,
        fuel_needed_liters: round_to(fuel_needed, 2),
        fuel_delta_liters: round_to(fuel_delta, 2),
        fuel_badge,
        pit_stops_required,
        save_per_lap: round_to(save_per_lap_raw, 3),
        lift_and_coast_pct: round_to(clamp(lift_pct_raw, 0.0, 100.0), 1),
        recommend_short_fill: deficit > 0.0 && deficit < tank * 0.45 && !can_save_to_finish,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fuel_defaults_to_plus_0_4l_and_tight_plus_0_2l() {
        let base = evaluate_fuel_strategy(&FuelStrategyInput {
            current_fuel_liters: 30.0,
            burn_per_lap: 3.0,
            laps_remaining: 10.0,
            ..FuelStrategyInput::default()
        });
        assert_eq!(base.safety_margin_l, 0.4);
        assert_eq!(base.fuel_needed_liters, 30.4);
        assert_eq!(base.fuel_delta_liters, 0.4);
        assert_eq!(base.fuel_badge, "+0.4L");

        let tight = evaluate_fuel_strategy(&FuelStrategyInput {
            current_fuel_liters: 30.8,
            burn_per_lap: 3.0,
            laps_remaining: 10.0,
            tight_mode: true,
            ..FuelStrategyInput::default()
        });
        assert_eq!(tight.safety_margin_l, 0.2);
        assert_eq!(tight.fuel_needed_liters, 30.2);
        assert_eq!(tight.fuel_delta_liters, -0.6);
        assert_eq!(tight.fuel_badge, "-0.6L OK");
    }

    #[test]
    fn draft_loss_reserve_and_push_badge_on_real_surplus() {
        let draft = evaluate_fuel_strategy(&FuelStrategyInput {
            current_fuel_liters: 31.0,
            burn_per_lap: 2.8,
            base_no_draft_burn_per_lap: Some(3.1),
            draft_loss_reserve_laps: 2.0,
            laps_remaining: 10.0,
            ..FuelStrategyInput::default()
        });
        assert_eq!(draft.draft_loss_reserve_l, 0.6);
        assert_eq!(draft.fuel_needed_liters, 29.0);
        assert_eq!(draft.fuel_delta_liters, -2.0);
        assert_eq!(draft.fuel_badge, "PUSH");
    }

    #[test]
    fn tire_hysteresis_waits_for_confirm_laps_without_clear_margin() {
        let pending = evaluate_tire_strategy(&TireStrategyInput {
            current_compound: Compound::Dry,
            track_wetness: Some(3.0),
            precip_trend: 0.3,
            laps_remaining: 5.0,
            pit_loss_sec: 30.0,
            dry_vs_wet_pace_delta_sec: Some(5.0),
            pending_confirm_laps: 1,
            confirm_laps_required: 2,
        });
        assert_eq!(pending.recommended_compound, Compound::Wet);
        assert!(!pending.pit_now);
        assert_eq!(pending.hysteresis_state, "pending_confirmation");

        let confirmed = evaluate_tire_strategy(&TireStrategyInput {
            current_compound: Compound::Dry,
            track_wetness: Some(4.0),
            laps_remaining: 15.0,
            pit_loss_sec: 28.0,
            dry_vs_wet_pace_delta_sec: Some(4.0),
            pending_confirm_laps: 2,
            confirm_laps_required: 2,
            ..TireStrategyInput::default()
        });
        assert!(confirmed.pit_now);
        assert_eq!(confirmed.hysteresis_state, "confirmed");
    }
}
