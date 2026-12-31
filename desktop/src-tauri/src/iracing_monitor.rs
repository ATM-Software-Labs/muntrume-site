//! Detección del monitor real donde corre iRacing.
//! No modifica live.rs: envuelve la búsqueda de ventana/proceso y MonitorFromWindow.

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

use crate::folders;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MonitorRect {
    pub name: String,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct OverlayScreenPref {
    pub user: String,
    pub monitor_name: String,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub fullscreen: bool,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct WindowRect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[cfg_attr(not(windows), allow(dead_code))]
pub fn window_center(rect: WindowRect) -> (f64, f64) {
    (rect.x + rect.width / 2.0, rect.y + rect.height / 2.0)
}

#[cfg_attr(not(windows), allow(dead_code))]
pub fn monitor_containing_point(monitors: &[MonitorRect], x: f64, y: f64) -> Option<MonitorRect> {
    monitors.iter().find(|m| {
        x >= m.x && x < m.x + m.width && y >= m.y && y < m.y + m.height
    }).cloned()
}

#[cfg_attr(not(windows), allow(dead_code))]
pub fn monitor_containing_window(monitors: &[MonitorRect], rect: WindowRect) -> Option<MonitorRect> {
    let (cx, cy) = window_center(rect);
    if let Some(hit) = monitor_containing_point(monitors, cx, cy) {
        return Some(hit);
    }
    // Si el centro cae en un hueco, elegir el monitor con mayor solape.
    let mut best: Option<(f64, MonitorRect)> = None;
    for m in monitors {
        let overlap_w = (rect.x + rect.width).min(m.x + m.width) - rect.x.max(m.x);
        let overlap_h = (rect.y + rect.height).min(m.y + m.height) - rect.y.max(m.y);
        if overlap_w > 0.0 && overlap_h > 0.0 {
            let area = overlap_w * overlap_h;
            if best.as_ref().map(|(a, _)| area > *a).unwrap_or(true) {
                best = Some((area, m.clone()));
            }
        }
    }
    best.map(|(_, m)| m)
}

pub fn frames_differ(a: &MonitorRect, b: &MonitorRect) -> bool {
    (a.x - b.x).abs() > 8.0
        || (a.y - b.y).abs() > 8.0
        || (a.width - b.width).abs() > 8.0
        || (a.height - b.height).abs() > 8.0
        || a.name != b.name
}

fn current_user_key() -> String {
    std::env::var("USERNAME")
        .or_else(|_| std::env::var("USER"))
        .unwrap_or_else(|_| "default".into())
}

fn pref_path() -> PathBuf {
    folders::app_data_dir().join("overlay-screen.json")
}

pub fn save_screen_pref(pref: &OverlayScreenPref) {
    let path = pref_path();
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string_pretty(pref) {
        let _ = fs::write(path, json);
    }
}

pub fn load_screen_pref() -> Option<OverlayScreenPref> {
    let raw = fs::read_to_string(pref_path()).ok()?;
    let pref: OverlayScreenPref = serde_json::from_str(&raw).ok()?;
    if pref.user != current_user_key() {
        return None;
    }
    Some(pref)
}

pub fn persist_monitor(monitor: &MonitorRect, fullscreen: bool) {
    save_screen_pref(&OverlayScreenPref {
        user: current_user_key(),
        monitor_name: monitor.name.clone(),
        x: monitor.x,
        y: monitor.y,
        width: monitor.width,
        height: monitor.height,
        fullscreen,
    });
}

#[cfg_attr(not(windows), allow(dead_code))]
pub fn is_iracing_window_title(title: &str) -> bool {
    let t = title.to_ascii_lowercase();
    t.contains("iracing")
}

#[cfg_attr(not(windows), allow(dead_code))]
pub fn is_iracing_process_name(name: &str) -> bool {
    let n = name.to_ascii_lowercase();
    n.contains("iracingsim64dx11") || n == "iracingsim64dx11.exe"
}

/// Rectángulo lógico del monitor que contiene la ventana de iRacing.
/// En Linux/macOS devuelve None (no hay HWND); el llamador usa la preferencia guardada.
pub fn detect_iracing_monitor(monitors: &[MonitorRect]) -> Option<(MonitorRect, WindowRect, bool)> {
    #[cfg(windows)]
    {
        detect_iracing_monitor_windows(monitors)
    }
    #[cfg(not(windows))]
    {
        let _ = monitors;
        None
    }
}

#[cfg(windows)]
fn detect_iracing_monitor_windows(monitors: &[MonitorRect]) -> Option<(MonitorRect, WindowRect, bool)> {
    use windows_sys::Win32::Foundation::{BOOL, HWND, LPARAM, RECT, TRUE};
    use windows_sys::Win32::Graphics::Gdi::{
        GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindowRect, GetWindowTextW, GetWindowThreadProcessId, IsWindowVisible,
    };

    struct Search {
        hwnd: HWND,
    }

    unsafe extern "system" fn enum_cb(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let search = &mut *(lparam as *mut Search);
        if IsWindowVisible(hwnd) == 0 {
            return TRUE;
        }
        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, &mut pid);
        if pid == 0 {
            return TRUE;
        }
        let mut title_buf = [0u16; 512];
        let len = GetWindowTextW(hwnd, title_buf.as_mut_ptr(), title_buf.len() as i32);
        let title = if len > 0 {
            String::from_utf16_lossy(&title_buf[..len as usize])
        } else {
            String::new()
        };
        let process_name = process_name_for_pid(pid).unwrap_or_default();
        if is_iracing_process_name(&process_name) || is_iracing_window_title(&title) {
            if process_name.to_ascii_lowercase().contains("iracingsim")
                || title.to_ascii_lowercase().contains("iracing")
            {
                search.hwnd = hwnd;
                return 0;
            }
        }
        TRUE
    }

    let mut search = Search {
        hwnd: std::ptr::null_mut(),
    };
    unsafe {
        EnumWindows(Some(enum_cb), &mut search as *mut Search as LPARAM);
    }
    if search.hwnd.is_null() {
        return None;
    }

    let mut rect = RECT {
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
    };
    unsafe {
        if GetWindowRect(search.hwnd, &mut rect) == 0 {
            return None;
        }
    }
    let win = WindowRect {
        x: rect.left as f64,
        y: rect.top as f64,
        width: (rect.right - rect.left) as f64,
        height: (rect.bottom - rect.top) as f64,
    };
    if win.width < 200.0 || win.height < 200.0 {
        return None;
    }

    let hmon = unsafe { MonitorFromWindow(search.hwnd, MONITOR_DEFAULTTONEAREST) };
    if !hmon.is_null() {
        let mut info = MONITORINFO {
            cbSize: std::mem::size_of::<MONITORINFO>() as u32,
            rcMonitor: RECT {
                left: 0,
                top: 0,
                right: 0,
                bottom: 0,
            },
            rcWork: RECT {
                left: 0,
                top: 0,
                right: 0,
                bottom: 0,
            },
            dwFlags: 0,
        };
        let ok = unsafe { GetMonitorInfoW(hmon, &mut info) };
        if ok != 0 {
            let mon = MonitorRect {
                name: format!(
                    "{}x{}@{},{}",
                    info.rcMonitor.right - info.rcMonitor.left,
                    info.rcMonitor.bottom - info.rcMonitor.top,
                    info.rcMonitor.left,
                    info.rcMonitor.top
                ),
                x: info.rcMonitor.left as f64,
                y: info.rcMonitor.top as f64,
                width: (info.rcMonitor.right - info.rcMonitor.left) as f64,
                height: (info.rcMonitor.bottom - info.rcMonitor.top) as f64,
            };
            let fullscreen = (win.width - mon.width).abs() <= 4.0 && (win.height - mon.height).abs() <= 4.0;
            return Some((mon, win, fullscreen));
        }
    }

    let mon = monitor_containing_window(monitors, win)?;
    let fullscreen = (win.width - mon.width).abs() <= 4.0 && (win.height - mon.height).abs() <= 4.0;
    Some((mon, win, fullscreen))
}

#[cfg(windows)]
fn process_name_for_pid(pid: u32) -> Option<String> {
    use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
    };
    unsafe {
        let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snap == INVALID_HANDLE_VALUE {
            return None;
        }
        let mut entry: PROCESSENTRY32W = std::mem::zeroed();
        entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
        let mut found = None;
        if Process32FirstW(snap, &mut entry) != 0 {
            loop {
                if entry.th32ProcessID == pid {
                    let len = entry
                        .szExeFile
                        .iter()
                        .position(|&c| c == 0)
                        .unwrap_or(entry.szExeFile.len());
                    found = Some(String::from_utf16_lossy(&entry.szExeFile[..len]));
                    break;
                }
                if Process32NextW(snap, &mut entry) == 0 {
                    break;
                }
            }
        }
        CloseHandle(snap);
        found
    }
}

pub fn resolve_overlay_monitor(
    monitors: &[MonitorRect],
    detected: Option<MonitorRect>,
    saved: Option<OverlayScreenPref>,
) -> Option<MonitorRect> {
    if let Some(live) = detected {
        return Some(live);
    }
    if let Some(pref) = saved {
        if let Some(hit) = monitors.iter().find(|m| {
            m.name == pref.monitor_name
                || ((m.x - pref.x).abs() <= 8.0 && (m.y - pref.y).abs() <= 8.0)
        }) {
            return Some(hit.clone());
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mon(name: &str, x: f64, y: f64, w: f64, h: f64) -> MonitorRect {
        MonitorRect {
            name: name.into(),
            x,
            y,
            width: w,
            height: h,
        }
    }

    #[test]
    fn picks_monitor_containing_window_center_not_primary() {
        let monitors = vec![
            mon("primary", 0.0, 0.0, 1920.0, 1080.0),
            mon("left", -1920.0, 0.0, 1920.0, 1080.0),
        ];
        let win = WindowRect {
            x: -1800.0,
            y: 40.0,
            width: 1600.0,
            height: 900.0,
        };
        let hit = monitor_containing_window(&monitors, win).expect("monitor");
        assert_eq!(hit.name, "left");
    }

    #[test]
    fn falls_back_to_overlap_when_center_is_in_gap() {
        let monitors = vec![
            mon("a", 0.0, 0.0, 1000.0, 1000.0),
            mon("b", 1200.0, 0.0, 1000.0, 1000.0),
        ];
        let win = WindowRect {
            x: 950.0,
            y: 100.0,
            width: 500.0,
            height: 400.0,
        };
        let hit = monitor_containing_window(&monitors, win).expect("overlap");
        assert_eq!(hit.name, "b");
    }

    #[test]
    fn prefers_live_iracing_monitor_over_saved_primary() {
        let monitors = vec![
            mon("primary", 0.0, 0.0, 1920.0, 1080.0),
            mon("sim", 1920.0, 0.0, 2560.0, 1440.0),
        ];
        let saved = OverlayScreenPref {
            user: "tester".into(),
            monitor_name: "primary".into(),
            x: 0.0,
            y: 0.0,
            width: 1920.0,
            height: 1080.0,
            fullscreen: true,
        };
        let live = mon("sim", 1920.0, 0.0, 2560.0, 1440.0);
        let resolved = resolve_overlay_monitor(&monitors, Some(live.clone()), Some(saved)).unwrap();
        assert_eq!(resolved.name, "sim");
        assert!(frames_differ(&resolved, &monitors[0]));
    }

    #[test]
    fn detects_iracing_process_and_title() {
        assert!(is_iracing_process_name("iRacingSim64DX11.exe"));
        assert!(is_iracing_window_title("iRacing.com Simulator"));
        assert!(!is_iracing_process_name("chrome.exe"));
    }
}
