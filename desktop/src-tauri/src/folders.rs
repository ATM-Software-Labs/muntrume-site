use std::path::PathBuf;

pub fn detect_setups_dir() -> Option<PathBuf> {
    #[cfg(windows)]
    {
        let mut candidates: Vec<PathBuf> = Vec::new();
        // Equivale a [Environment]::GetFolderPath("MyDocuments") vía Known Folder.
        if let Some(docs) = known_folders::get_known_folder_path(known_folders::KnownFolder::Documents) {
            candidates.push(docs.join("iRacing").join("setups"));
        }
        if let Ok(profile) = std::env::var("USERPROFILE") {
            let p = PathBuf::from(&profile);
            candidates.push(p.join("Documents").join("iRacing").join("setups"));
            candidates.push(p.join("Documentos").join("iRacing").join("setups"));
            candidates.push(p.join("OneDrive").join("Documents").join("iRacing").join("setups"));
            candidates.push(p.join("OneDrive").join("Documentos").join("iRacing").join("setups"));
        }
        if let Some(found) = candidates.iter().find(|p| p.exists()) {
            return Some(found.clone());
        }
        candidates.into_iter().next()
    }
    #[cfg(not(windows))]
    {
        let mut candidates: Vec<PathBuf> = Vec::new();
        if let Ok(home) = std::env::var("HOME") {
            let h = PathBuf::from(home);
            candidates.push(h.join("Documents").join("iRacing").join("setups"));
            candidates.push(h.join("Documentos").join("iRacing").join("setups"));
        }
        if let Some(found) = candidates.iter().find(|p| p.exists()) {
            return Some(found.clone());
        }
        candidates.into_iter().next()
    }
}

fn push_unique_path(list: &mut Vec<PathBuf>, p: PathBuf) {
    if !list.iter().any(|existing| existing == &p) {
        list.push(p);
    }
}

fn dir_has_ibt(dir: &std::path::Path) -> bool {
    let Ok(rd) = std::fs::read_dir(dir) else {
        return false;
    };
    for entry in rd.flatten() {
        let p = entry.path();
        if p.is_file()
            && p.extension()
                .and_then(|e| e.to_str())
                .is_some_and(|e| e.eq_ignore_ascii_case("ibt"))
        {
            return true;
        }
        if p.is_dir() {
            if let Ok(sub) = std::fs::read_dir(&p) {
                for se in sub.flatten() {
                    let sp = se.path();
                    if sp.is_file()
                        && sp.extension()
                            .and_then(|e| e.to_str())
                            .is_some_and(|e| e.eq_ignore_ascii_case("ibt"))
                    {
                        return true;
                    }
                }
            }
        }
    }
    false
}

/// Devuelve todas las carpetas candidatas de telemetría (.ibt) ordenadas por prioridad:
/// 1) carpeta manual en settings.telemetry_dir
/// 2) hermana `telemetry` de settings.setups_dir (si el usuario movió iRacing a otro disco/OneDrive)
/// 3) KnownFolder::Documents\iRacing\telemetry (respeta Documentos / OneDrive Known Folder Move)
/// 4) %OneDrive%, %OneDriveConsumer%, %OneDriveCommercial% (Documents y Documentos)
/// 5) %USERPROFILE%\Documents, Documentos, OneDrive\Documents, OneDrive\Documentos
pub fn detect_telemetry_candidates() -> Vec<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Ok(st) = crate::settings::load() {
        let custom = st.telemetry_dir.trim();
        if !custom.is_empty() {
            push_unique_path(&mut candidates, PathBuf::from(custom));
        }
        let setups = st.setups_dir.trim();
        if !setups.is_empty() {
            let sp = PathBuf::from(setups);
            if let Some(root) = sp.parent() {
                push_unique_path(&mut candidates, root.join("telemetry"));
            }
        }
    }
    #[cfg(windows)]
    {
        if let Some(docs) = known_folders::get_known_folder_path(known_folders::KnownFolder::Documents) {
            push_unique_path(&mut candidates, docs.join("iRacing").join("telemetry"));
        }
        for env_key in ["OneDrive", "OneDriveConsumer", "OneDriveCommercial"] {
            if let Ok(od) = std::env::var(env_key) {
                let base = PathBuf::from(od);
                push_unique_path(&mut candidates, base.join("Documents").join("iRacing").join("telemetry"));
                push_unique_path(&mut candidates, base.join("Documentos").join("iRacing").join("telemetry"));
            }
        }
        if let Ok(profile) = std::env::var("USERPROFILE") {
            let p = PathBuf::from(&profile);
            push_unique_path(&mut candidates, p.join("Documents").join("iRacing").join("telemetry"));
            push_unique_path(&mut candidates, p.join("Documentos").join("iRacing").join("telemetry"));
            push_unique_path(&mut candidates, p.join("OneDrive").join("Documents").join("iRacing").join("telemetry"));
            push_unique_path(&mut candidates, p.join("OneDrive").join("Documentos").join("iRacing").join("telemetry"));
        }
        if let Some(setups) = detect_setups_dir() {
            if let Some(root) = setups.parent() {
                push_unique_path(&mut candidates, root.join("telemetry"));
            }
        }
    }
    #[cfg(not(windows))]
    {
        if let Some(setups) = detect_setups_dir() {
            if let Some(root) = setups.parent() {
                push_unique_path(&mut candidates, root.join("telemetry"));
            }
        }
        if let Ok(home) = std::env::var("HOME") {
            let h = PathBuf::from(home);
            push_unique_path(&mut candidates, h.join("Documents").join("iRacing").join("telemetry"));
            push_unique_path(&mut candidates, h.join("Documentos").join("iRacing").join("telemetry"));
        }
    }
    candidates
}

pub fn detect_telemetry_dir() -> Option<PathBuf> {
    let candidates = detect_telemetry_candidates();
    // Priorizar cualquier carpeta existente que realmente contenga archivos .ibt
    if let Some(with_ibt) = candidates.iter().find(|p| p.is_dir() && dir_has_ibt(p)) {
        return Some(with_ibt.clone());
    }
    // Si ninguna tiene .ibt aún, devolver la primera que exista
    if let Some(existing) = candidates.iter().find(|p| p.is_dir()) {
        return Some(existing.clone());
    }
    candidates.into_iter().next()
}

/// Recoge archivos .ibt de todas las carpetas candidatas existentes (y 1 nivel de subcarpetas),
/// deduplicados por ruta en minúsculas y ordenados por fecha de modificación descendente.
pub fn collect_ibt_files() -> Vec<(std::time::SystemTime, PathBuf)> {
    let mut seen = std::collections::HashSet::<String>::new();
    let mut files: Vec<(std::time::SystemTime, PathBuf)> = Vec::new();
    for dir in detect_telemetry_candidates() {
        if !dir.is_dir() {
            continue;
        }
        let Ok(entries) = std::fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_file()
                && p.extension()
                    .and_then(|e| e.to_str())
                    .is_some_and(|e| e.eq_ignore_ascii_case("ibt"))
            {
                let key = p.to_string_lossy().to_lowercase();
                if seen.insert(key) {
                    let modified = entry
                        .metadata()
                        .and_then(|m| m.modified())
                        .unwrap_or(std::time::UNIX_EPOCH);
                    files.push((modified, p));
                }
            } else if p.is_dir() {
                if let Ok(sub) = std::fs::read_dir(&p) {
                    for se in sub.flatten() {
                        let sp = se.path();
                        if sp.is_file()
                            && sp.extension()
                                .and_then(|e| e.to_str())
                                .is_some_and(|e| e.eq_ignore_ascii_case("ibt"))
                        {
                            let key = sp.to_string_lossy().to_lowercase();
                            if seen.insert(key) {
                                let modified = se
                                    .metadata()
                                    .and_then(|m| m.modified())
                                    .unwrap_or(std::time::UNIX_EPOCH);
                                files.push((modified, sp));
                            }
                        }
                    }
                }
            }
        }
    }
    files.sort_by_key(|entry| std::cmp::Reverse(entry.0));
    files
}

pub fn detect_iracing_docs_dir() -> Option<PathBuf> {
    if let Some(tel) = detect_telemetry_dir() {
        if let Some(parent) = tel.parent() {
            if parent.exists() {
                return Some(parent.to_path_buf());
            }
        }
    }
    if let Some(setups) = detect_setups_dir() {
        if let Some(parent) = setups.parent() {
            if parent.exists() {
                return Some(parent.to_path_buf());
            }
        }
    }
    #[cfg(windows)]
    {
        if let Some(docs) = known_folders::get_known_folder_path(known_folders::KnownFolder::Documents) {
            let c = docs.join("iRacing");
            if c.exists() {
                return Some(c);
            }
        }
    }
    None
}

pub fn detect_iracing_local_dir() -> Option<PathBuf> {
    #[cfg(windows)]
    {
        if let Some(local) = known_folders::get_known_folder_path(known_folders::KnownFolder::LocalAppData) {
            let c = local.join("iRacing");
            if c.exists() {
                return Some(c);
            }
        }
        if let Ok(local) = std::env::var("LOCALAPPDATA") {
            let c = PathBuf::from(local).join("iRacing");
            if c.exists() {
                return Some(c);
            }
        }
    }
    None
}

pub fn app_data_dir() -> PathBuf {
    #[cfg(windows)]
    {
        if let Some(roaming) =
            known_folders::get_known_folder_path(known_folders::KnownFolder::RoamingAppData)
        {
            return roaming.join("MMT Sync");
        }
        if let Ok(appdata) = std::env::var("APPDATA") {
            return PathBuf::from(appdata).join("MMT Sync");
        }
    }
    if let Ok(appdata) = std::env::var("APPDATA") {
        return PathBuf::from(appdata).join("MMT Sync");
    }
    if let Ok(xdg) = std::env::var("XDG_CONFIG_HOME") {
        return PathBuf::from(xdg).join("MMT Sync");
    }
    if let Ok(home) = std::env::var("HOME") {
        return PathBuf::from(home).join(".config").join("MMT Sync");
    }
    PathBuf::from("MMT Sync")
}

pub fn detect_paint_dir() -> Option<PathBuf> {
    detect_iracing_docs_dir().map(|d| d.join("paint")).filter(|p| p.exists())
}

pub fn detect_skin_resource_dirs() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    if let Some(docs) = detect_iracing_docs_dir() {
        for sub in ["paint", "templates", "decals"] {
            let p = docs.join(sub);
            if p.exists() && !dirs.contains(&p) {
                dirs.push(p);
            }
        }
        if let Some(parent) = docs.parent() {
            for extra in ["iRacing-Skins-Plantillas", "iRacing Templates"] {
                let p = parent.join(extra);
                if p.exists() && !dirs.contains(&p) {
                    dirs.push(p);
                }
            }
        }
    }
    #[cfg(windows)]
    {
        for pf in ["C:\\Program Files (x86)\\iRacing\\cars", "C:\\Program Files\\iRacing\\cars"] {
            let p = PathBuf::from(pf);
            if p.exists() && !dirs.contains(&p) {
                dirs.push(p);
            }
        }
    }
    dirs
}

fn is_excluded_sponsor_filename(name: &str) -> bool {
    let low = name.to_lowercase();
    low.contains("redbull")
        || low.contains("red_bull")
        || low.contains("red-bull")
        || low.contains("solana")
        || low.contains("dniracework")
        || low.contains("dni_racework")
        || low.contains("logitech")
}

fn is_skin_asset_ext(ext: &str) -> bool {
    matches!(
        ext.to_lowercase().as_str(),
        "tga" | "mip" | "png" | "svg" | "webp" | "psd"
    )
}

pub fn scan_iracing_skin_resources(car_slug: Option<&str>) -> serde_json::Value {
    let paint_dir = detect_paint_dir();
    let resource_dirs = detect_skin_resource_dirs();
    let mut cars_detected: Vec<serde_json::Value> = Vec::new();
    let mut active_car_files: Vec<serde_json::Value> = Vec::new();

    let norm_slug = car_slug
        .unwrap_or("")
        .trim()
        .to_lowercase()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .collect::<String>();

    if let Some(ref pdir) = paint_dir {
        if let Ok(entries) = std::fs::read_dir(pdir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if !path.is_dir() {
                    continue;
                }
                let folder_name = entry.file_name().to_string_lossy().to_string();
                let folder_norm: String = folder_name
                    .to_lowercase()
                    .chars()
                    .filter(|c| c.is_ascii_alphanumeric())
                    .collect();
                let mut asset_count = 0usize;
                if let Ok(files) = std::fs::read_dir(&path) {
                    for f in files.flatten() {
                        let fp = f.path();
                        if !fp.is_file() {
                            continue;
                        }
                        let fname = f.file_name().to_string_lossy().to_string();
                        if is_excluded_sponsor_filename(&fname) {
                            continue;
                        }
                        let ext = fp.extension().and_then(|e| e.to_str()).unwrap_or("");
                        if is_skin_asset_ext(ext) {
                            asset_count += 1;
                            if !norm_slug.is_empty()
                                && (folder_norm == norm_slug
                                    || folder_norm.contains(&norm_slug)
                                    || norm_slug.contains(&folder_norm))
                            {
                                active_car_files.push(serde_json::json!({
                                    "source": "paint",
                                    "car_folder": folder_name,
                                    "name": fname,
                                    "ext": ext.to_lowercase(),
                                    "path": fp.display().to_string(),
                                }));
                            }
                        }
                    }
                }
                cars_detected.push(serde_json::json!({
                    "car_folder": folder_name,
                    "assets_count": asset_count,
                }));
            }
        }
    }

    // Also scan templates/decals/iRacing-Skins-Plantillas for matching car or IMSA/series resources
    for dir in &resource_dirs {
        if paint_dir.as_ref().is_some_and(|p| p == dir) {
            continue;
        }
        if let Ok(entries) = std::fs::read_dir(dir) {
            for entry in entries.flatten() {
                let fp = entry.path();
                let fname = entry.file_name().to_string_lossy().to_string();
                if is_excluded_sponsor_filename(&fname) {
                    continue;
                }
                let fname_norm: String = fname
                    .to_lowercase()
                    .chars()
                    .filter(|c| c.is_ascii_alphanumeric())
                    .collect();
                if fp.is_file() {
                    let ext = fp.extension().and_then(|e| e.to_str()).unwrap_or("");
                    if is_skin_asset_ext(ext)
                        && (norm_slug.is_empty()
                            || fname_norm.contains(&norm_slug)
                            || fname_norm.contains("imsa"))
                    {
                        active_car_files.push(serde_json::json!({
                            "source": dir.file_name().and_then(|n| n.to_str()).unwrap_or("templates"),
                            "name": fname,
                            "ext": ext.to_lowercase(),
                            "path": fp.display().to_string(),
                        }));
                    }
                } else if fp.is_dir()
                    && !norm_slug.is_empty()
                    && (fname_norm == norm_slug || fname_norm.contains(&norm_slug))
                {
                    if let Ok(sub) = std::fs::read_dir(&fp) {
                        for sf in sub.flatten() {
                            let sfp = sf.path();
                            if !sfp.is_file() {
                                continue;
                            }
                            let sfname = sf.file_name().to_string_lossy().to_string();
                            if is_excluded_sponsor_filename(&sfname) {
                                continue;
                            }
                            let ext = sfp.extension().and_then(|e| e.to_str()).unwrap_or("");
                            if is_skin_asset_ext(ext) {
                                active_car_files.push(serde_json::json!({
                                    "source": dir.file_name().and_then(|n| n.to_str()).unwrap_or("templates"),
                                    "car_folder": fname,
                                    "name": sfname,
                                    "ext": ext.to_lowercase(),
                                    "path": sfp.display().to_string(),
                                }));
                            }
                        }
                    }
                }
            }
        }
    }

    cars_detected.sort_by(|a, b| {
        let sa = a.get("car_folder").and_then(|v| v.as_str()).unwrap_or("");
        let sb = b.get("car_folder").and_then(|v| v.as_str()).unwrap_or("");
        sa.cmp(sb)
    });

    serde_json::json!({
        "paint_dir": paint_dir.as_ref().map(|p| p.display().to_string()).unwrap_or_default(),
        "paint_exists": paint_dir.is_some(),
        "resource_dirs": resource_dirs.iter().map(|p| p.display().to_string()).collect::<Vec<_>>(),
        "cars_detected_count": cars_detected.len(),
        "cars_detected": cars_detected.into_iter().take(60).collect::<Vec<_>>(),
        "active_car_slug": car_slug.unwrap_or(""),
        "active_car_files": active_car_files.into_iter().take(40).collect::<Vec<_>>(),
    })
}
