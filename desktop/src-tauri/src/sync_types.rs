//! Tipos de setup que el usuario quiere descargar (selector de sincronización).
//! Misma correspondencia que el Worker (worker/setup-types.js), sacada de los nombres reales:
//!   q: _Q, _Q2, Qualy, WetQualy, _QW · r: _R, _S (VLN), Sprint, WetSprint
//!   safe: _SAFE / *Safe · wet: _W, Wet*, _QW · endurance: _END, Endur*
//! El filtro solo decide qué se descarga. Nunca borra ni marca como retirado.

use mmt_sync_core::RemoteSetup;

use crate::settings::Settings;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Tags {
    pub q: bool,
    pub r: bool,
    pub safe: bool,
    pub wet: bool,
    pub endurance: bool,
}

fn split_camel(seg: &str) -> Vec<String> {
    let mut out = Vec::new();
    let chars: Vec<char> = seg.chars().collect();
    let mut cur = String::new();
    for (i, c) in chars.iter().enumerate() {
        if i > 0 && c.is_ascii_uppercase() && (chars[i - 1].is_ascii_lowercase() || chars[i - 1].is_ascii_digit()) {
            out.push(cur.clone());
            cur.clear();
        }
        cur.push(*c);
    }
    if !cur.is_empty() {
        out.push(cur);
    }
    out
}

/// Etiquetas a partir del nombre de archivo y del tipo del manifiesto ("wet", "quali", "race", "other").
pub fn tags_of(filename: &str, kind: &str) -> Tags {
    let lower = filename.to_ascii_lowercase();
    let stem = if lower.ends_with(".sto") { &filename[..filename.len() - 4] } else { filename };
    let segs: Vec<&str> = stem.split('_').filter(|s| !s.is_empty()).collect();
    let mut up: Vec<String> = segs.iter().map(|s| s.to_ascii_uppercase()).collect();
    if let Some(last) = segs.last() {
        for w in split_camel(last) {
            let w = w.to_ascii_uppercase();
            if matches!(w.as_str(), "WET" | "QUALY" | "QUALI" | "SPRINT" | "ENDUR" | "SAFE") {
                up.push(w);
            }
        }
    }
    let has = |xs: &[&str]| xs.iter().any(|x| up.iter().any(|u| u == x));
    Tags {
        safe: has(&["SAFE"]),
        wet: kind.eq_ignore_ascii_case("wet") || has(&["W", "WET", "QW"]),
        endurance: has(&["END", "ENDUR"]),
        q: has(&["Q", "Q2", "QUALY", "QUALI", "QW"]),
        r: has(&["R", "S", "SPRINT"]),
    }
}

/// Tipos elegidos, en el formato del API (`types=q,r,safe`).
pub fn chosen_types(settings: &Settings) -> Vec<&'static str> {
    if settings.sync_scope != "qr" {
        return vec!["all"];
    }
    let mut out = vec!["q", "r"];
    if settings.sync_safe {
        out.push("safe");
    }
    if settings.sync_wet {
        out.push("wet");
    }
    if settings.sync_endurance {
        out.push("endurance");
    }
    out
}

pub fn types_query(settings: &Settings) -> String {
    chosen_types(settings).join(",")
}

/// ¿Se descarga este setup con la elección actual?
pub fn wanted(setup: &RemoteSetup, settings: &Settings) -> bool {
    wanted_tags(tags_of(&setup.filename, &setup.kind), settings)
}

pub fn wanted_tags(t: Tags, settings: &Settings) -> bool {
    if settings.sync_scope != "qr" {
        return true;
    }
    if t.safe && !settings.sync_safe {
        return false;
    }
    if t.wet && !settings.sync_wet {
        return false;
    }
    if t.endurance && !settings.sync_endurance {
        return false;
    }
    if t.q || t.r {
        return true;
    }
    if t.endurance {
        return settings.sync_endurance;
    }
    t.wet && settings.sync_wet
}

#[cfg(test)]
mod tests {
    use super::*;

    fn s(scope: &str, safe: bool, wet: bool, end: bool) -> Settings {
        Settings {
            sync_scope: scope.into(),
            sync_safe: safe,
            sync_wet: wet,
            sync_endurance: end,
            ..Settings::default()
        }
    }

    #[test]
    fn etiquetas_reales() {
        assert_eq!(tags_of("MMT_ARX06_INDY_Q.sto", "quali"), Tags { q: true, ..Default::default() });
        assert_eq!(tags_of("MMT_AMR_VLN_S.sto", "race"), Tags { r: true, ..Default::default() });
        assert_eq!(tags_of("MMT_C6R_DAY_Q.sto", "quali"), Tags { q: true, ..Default::default() });
        assert_eq!(tags_of("MMT_ARX06_LMS_Q_W_SAFE.sto", "wet"), Tags { q: true, wet: true, safe: true, ..Default::default() });
        let t = tags_of("MTM_26S4_W01_Indianapolis_WetEndurSafe.sto", "wet");
        assert!(t.wet && t.endurance && t.safe && !t.q && !t.r);
        let t = tags_of("MTM_26S4_W01_Indianapolis_SprintSafe.sto", "race");
        assert!(t.r && t.safe);
    }

    #[test]
    fn solo_q_y_r_y_extras() {
        let qr = s("qr", false, false, false);
        assert!(wanted_tags(tags_of("MMT_ARX06_INDY_Q.sto", "quali"), &qr));
        assert!(wanted_tags(tags_of("MMT_ARX06_INDY_R.sto", "race"), &qr));
        assert!(!wanted_tags(tags_of("MMT_ARX06_INDY_Q_SAFE.sto", "quali"), &qr));
        assert!(!wanted_tags(tags_of("MMT_ARX06_INDY_R_W.sto", "wet"), &qr));
        assert!(!wanted_tags(tags_of("MMT_ARX06_INDY_END.sto", "race"), &qr));
        assert!(wanted_tags(tags_of("MMT_ARX06_INDY_END.sto", "race"), &s("qr", false, false, true)));
        assert!(wanted_tags(tags_of("MMT_AMR_VLN_W.sto", "wet"), &s("qr", false, true, false)));
        assert!(!wanted_tags(tags_of("MMT_AMR_VLN_W.sto", "wet"), &qr));
        assert!(wanted_tags(tags_of("MMT_ARX06_INDY_END_W_SAFE.sto", "wet"), &s("all", false, false, false)));
        assert_eq!(types_query(&qr), "q,r");
        assert_eq!(types_query(&s("qr", true, false, true)), "q,r,safe,endurance");
        assert_eq!(types_query(&s("all", false, false, false)), "all");
    }

    fn remote(id: &str, file: &str, kind: &str, sha: &str) -> RemoteSetup {
        RemoteSetup {
            id: id.into(),
            car: "Acura ARX-06".into(),
            car_folder: "acuraarx06gtp".into(),
            track: "Indianapolis".into(),
            season: "26S4".into(),
            kind: kind.into(),
            filename: file.into(),
            sha256: sha.into(),
            size: 128,
            updated_at: "2026-12-16T10:00:00Z".into(),
            week: None,
            notes: None,
            guide: None,
        }
    }

    /// Con «solo Q y R» y borrar retirados activado, los setups ya descargados de otros tipos
    /// siguen en el manifiesto completo: no se borran, no se marcan retirados y no se vuelven a descargar.
    #[test]
    fn el_filtro_de_tipos_nunca_borra() {
        use mmt_sync_core::{plan_sync_cars, Action, LocalSetup};
        let sha = |b: u8| format!("{:02x}", b).repeat(32);
        let manifest = vec![
            remote("1", "MMT_ARX06_INDY_Q.sto", "quali", &sha(1)),
            remote("2", "MMT_ARX06_INDY_R.sto", "race", &sha(2)),
            remote("3", "MMT_ARX06_INDY_Q_SAFE.sto", "quali", &sha(3)),
            remote("4", "MMT_ARX06_INDY_END_W.sto", "wet", &sha(4)),
        ];
        // Todo estaba descargado cuando el usuario tenía «todos».
        let fresh = plan_sync_cars(&manifest, &[], true, &[]);
        let local: Vec<LocalSetup> = fresh
            .actions
            .iter()
            .filter_map(|a| match a {
                Action::Download(d) => Some(LocalSetup { id: d.id.clone(), relative_path: d.relative.clone(), sha256: d.sha256.clone(), size: 128 }),
                _ => None,
            })
            .collect();
        assert_eq!(local.len(), 4);
        let qr = s("qr", false, false, false);
        let plan = plan_sync_cars(&manifest, &local, true, &[]);
        let mut downloads = 0;
        for action in &plan.actions {
            match action {
                Action::Delete(_) => panic!("el filtro no debe borrar nada: {action:?}"),
                Action::Download(d) => {
                    downloads += 1;
                    let setup = manifest.iter().find(|m| m.id == d.id).unwrap();
                    assert!(wanted(setup, &qr));
                }
                _ => {}
            }
        }
        assert_eq!(downloads, 0, "lo que ya está por hash no se vuelve a descargar");
        assert!(!plan.actions.iter().any(|a| matches!(a, Action::KeepRetired { .. })));

        // Sin nada en disco: solo se descargan Q y R; los demás se omiten sin borrarse.
        let plan = plan_sync_cars(&manifest, &[], true, &[]);
        let wanted_downloads: Vec<String> = plan
            .actions
            .iter()
            .filter_map(|a| match a {
                Action::Download(d) => manifest.iter().find(|m| m.id == d.id).filter(|m| wanted(m, &qr)).map(|m| m.filename.clone()),
                Action::Delete(_) => panic!("nada que borrar"),
                _ => None,
            })
            .collect();
        assert_eq!(wanted_downloads, vec!["MMT_ARX06_INDY_Q.sto", "MMT_ARX06_INDY_R.sto"]);
    }
}
