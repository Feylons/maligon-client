use crate::models::AppStateData;
use anyhow::Result;
use std::fs;
use std::path::{Path, PathBuf};

pub fn get_app_data_dir() -> PathBuf {
    let base = std::env::var("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|_| std::env::current_dir().unwrap_or_else(|_| PathBuf::from(".")));
    let dir = base.join("MaligonVPN");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn get_bin_dir() -> PathBuf {
    let dir = get_app_data_dir().join("bin");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn get_state_path() -> PathBuf {
    get_app_data_dir().join("state.json")
}

pub fn get_active_config_path() -> PathBuf {
    get_app_data_dir().join("active_config.json")
}

pub fn load_state() -> AppStateData {
    let path = get_state_path();
    if !path.exists() {
        return AppStateData::default();
    }
    match fs::read_to_string(&path) {
        Ok(content) => serde_json::from_str(&content).unwrap_or_default(),
        Err(_) => AppStateData::default(),
    }
}

pub fn save_state(state: &AppStateData) -> Result<()> {
    let path = get_state_path();
    let tmp = path.with_extension("json.tmp");
    let json = serde_json::to_string_pretty(state)?;
    fs::write(&tmp, json)?;
    if path.exists() {
        let _ = fs::remove_file(&path);
    }
    fs::rename(&tmp, &path)?;
    Ok(())
}

/// Ensures bundled xray.exe, wintun.dll, geoip.dat, geosite.dat are copied to AppData/MaligonVPN/bin
/// if not already present (or if AppData bin is missing xray.exe).
pub fn ensure_core_assets(resource_dir: Option<&Path>) -> PathBuf {
    let bin_dir = get_bin_dir();
    let files = ["xray.exe", "wintun.dll", "geoip.dat", "geosite.dat"];

    let mut search_dirs: Vec<PathBuf> = Vec::new();
    if let Some(res) = resource_dir {
        search_dirs.push(res.join("resources"));
        search_dirs.push(res.to_path_buf());
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            search_dirs.push(parent.join("resources"));
            search_dirs.push(parent.to_path_buf());
        }
    }
    // Dev fallback
    search_dirs.push(PathBuf::from("resources"));
    search_dirs.push(PathBuf::from("src-tauri/resources"));

    for file in files {
        let dest = bin_dir.join(file);
        if !dest.exists() {
            for dir in &search_dirs {
                let src = dir.join(file);
                if src.exists() {
                    let _ = fs::copy(&src, &dest);
                    break;
                }
            }
        }
    }

    bin_dir
}
