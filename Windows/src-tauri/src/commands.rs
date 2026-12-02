use crate::models::{
    AppPreferences, AppStateData, ConnectionState, ConnectionStatus, CoreSettings, CoreVersionInfo,
    GeoAssetInfo, ImportResult, IpInfo, LogEntry, ServerProfile, TrafficStats,
};
use crate::network::{
    check_ip_info, download_geo_assets, download_xray_latest, fetch_subscription, ping_many,
    tcp_ping, test_proxy_url_latency,
};
use crate::storage::{get_bin_dir, save_state};
use crate::sys_proxy::{clear_system_proxy, relaunch_as_admin};
use crate::uri_parser::{parse_import_payload, profile_to_uri};
use crate::xray_config::build_xray_config;
use crate::xray_manager::{
    get_core_version_info, get_geo_assets_info, run_xray_keygen, XrayManager,
};
use serde::Serialize;
use std::sync::Arc;
use tauri::{AppHandle, State};
use tokio::io::AsyncWriteExt;
use tokio::process::Command;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Serialize)]
pub struct StateSnapshot {
    pub data: AppStateData,
    pub status: ConnectionStatus,
    pub stats: TrafficStats,
    pub logs: Vec<LogEntry>,
}

#[derive(Serialize)]
pub struct CoreInfoBundle {
    pub core: CoreVersionInfo,
    pub assets: Vec<GeoAssetInfo>,
}

#[tauri::command]
pub async fn get_state_snapshot(manager: State<'_, Arc<XrayManager>>) -> Result<StateSnapshot, String> {
    let data = manager.data.lock().await.clone();
    let status = manager.status.lock().await.clone();
    let stats = manager.stats.lock().await.clone();
    let logs = manager.logs.lock().await.iter().cloned().collect();
    Ok(StateSnapshot {
        data,
        status,
        stats,
        logs,
    })
}

#[tauri::command]
pub async fn connect_vpn(
    app: AppHandle,
    manager: State<'_, Arc<XrayManager>>,
    profile_id: Option<String>,
) -> Result<ConnectionStatus, String> {
    manager
        .connect(&app, profile_id)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn disconnect_vpn(
    app: AppHandle,
    manager: State<'_, Arc<XrayManager>>,
) -> Result<ConnectionStatus, String> {
    manager.disconnect(&app).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn set_active_profile(
    app: AppHandle,
    manager: State<'_, Arc<XrayManager>>,
    profile_id: String,
) -> Result<ConnectionStatus, String> {
    let was_connected = {
        let st = manager.status.lock().await;
        st.state == ConnectionState::Connected || st.state == ConnectionState::Connecting
    };

    {
        let mut data = manager.data.lock().await;
        data.active_profile_id = Some(profile_id.clone());
        save_state(&data).map_err(|e| e.to_string())?;
    }

    {
        let mut st = manager.status.lock().await;
        st.active_profile_id = Some(profile_id.clone());
    }

    if was_connected {
        manager
            .connect(&app, Some(profile_id))
            .await
            .map_err(|e| e.to_string())
    } else {
        manager.emit_status(&app).await;
        Ok(manager.status.lock().await.clone())
    }
}

#[tauri::command]
pub async fn upsert_profile(
    manager: State<'_, Arc<XrayManager>>,
    profile: ServerProfile,
) -> Result<AppStateData, String> {
    let mut data = manager.data.lock().await;
    if let Some(existing) = data.profiles.iter_mut().find(|p| p.id == profile.id) {
        *existing = profile;
    } else {
        let should_select = data.active_profile_id.is_none();
        let pid = profile.id.clone();
        data.profiles.push(profile);
        if should_select {
            data.active_profile_id = Some(pid);
        }
    }
    save_state(&data).map_err(|e| e.to_string())?;
    Ok(data.clone())
}

#[tauri::command]
pub async fn delete_profile(
    app: AppHandle,
    manager: State<'_, Arc<XrayManager>>,
    profile_id: String,
) -> Result<AppStateData, String> {
    let is_active_connected = {
        let st = manager.status.lock().await;
        st.state == ConnectionState::Connected
            && st.active_profile_id.as_deref() == Some(profile_id.as_str())
    };
    if is_active_connected {
        let _ = manager.disconnect(&app).await;
    }

    let mut data = manager.data.lock().await;
    data.profiles.retain(|p| p.id != profile_id);
    if data.active_profile_id.as_deref() == Some(profile_id.as_str()) {
        data.active_profile_id = data.profiles.first().map(|p| p.id.clone());
    }
    save_state(&data).map_err(|e| e.to_string())?;
    Ok(data.clone())
}

#[tauri::command]
pub async fn import_from_text(
    app: AppHandle,
    manager: State<'_, Arc<XrayManager>>,
    text: String,
    group_id: Option<String>,
) -> Result<(AppStateData, ImportResult), String> {
    let gid = group_id.unwrap_or_else(|| "local".to_string());
    let (profiles, errors) = parse_import_payload(&text, &gid);

    if profiles.is_empty() {
        return Err(if errors.is_empty() {
            "В буфере нет поддерживаемых ссылок (vless://, vmess://, trojan://, ss://)".to_string()
        } else if errors.iter().all(|e| e.contains("Неподдерживаемый формат") || e.contains("Unsupported URI scheme")) {
            "Не найдено ни одной валидной VPN-ссылки (vless://, vmess://, trojan://, ss://)".to_string()
        } else if errors.len() > 2 {
            format!("{} (и ещё {} ошибок)", errors[..2].join("; "), errors.len() - 2)
        } else {
            errors.join("; ")
        });
    }

    let (added, snapshot) = {
        let mut data = manager.data.lock().await;
        let mut unique_new = Vec::new();
        for p in profiles {
            let is_dup_existing = data.profiles.iter().any(|e| {
                (!e.raw_uri.is_empty() && e.raw_uri == p.raw_uri)
                    || (e.protocol == p.protocol
                        && e.address == p.address
                        && e.port == p.port
                        && e.uuid_or_password == p.uuid_or_password)
            });
            let is_dup_batch = unique_new.iter().any(|e: &crate::models::ServerProfile| {
                (!e.raw_uri.is_empty() && e.raw_uri == p.raw_uri)
                    || (e.protocol == p.protocol
                        && e.address == p.address
                        && e.port == p.port
                        && e.uuid_or_password == p.uuid_or_password)
            });
            if !is_dup_existing && !is_dup_batch {
                unique_new.push(p);
            }
        }
        if unique_new.is_empty() {
            return Err("Такой сервер уже добавлен".to_string());
        }
        let added = unique_new.len();
        if data.active_profile_id.is_none() {
            data.active_profile_id = unique_new.first().map(|p| p.id.clone());
        }
        data.profiles.extend(unique_new);
        save_state(&data).map_err(|e| e.to_string())?;
        (added, data.clone())
    };

    manager
        .push_log(&app, "info", "app", format!("Imported {added} server(s)"))
        .await;

    Ok((
        snapshot,
        ImportResult {
            added_profiles: added,
            subscription: None,
            errors,
        },
    ))
}

#[tauri::command]
pub async fn export_profile_uri(
    manager: State<'_, Arc<XrayManager>>,
    profile_id: String,
) -> Result<String, String> {
    let data = manager.data.lock().await;
    let profile = data
        .profiles
        .iter()
        .find(|p| p.id == profile_id)
        .ok_or_else(|| "Profile not found".to_string())?;
    Ok(profile_to_uri(profile))
}

#[tauri::command]
pub async fn add_subscription(
    app: AppHandle,
    manager: State<'_, Arc<XrayManager>>,
    url: String,
    custom_name: Option<String>,
) -> Result<(AppStateData, ImportResult), String> {
    let ua = {
        let data = manager.data.lock().await;
        data.preferences.sub_user_agent.clone()
    };
    let (mut sub, profiles, errors) = fetch_subscription(url.trim(), None, &ua)
        .await
        .map_err(|e| e.to_string())?;

    if let Some(name) = custom_name {
        if !name.trim().is_empty() {
            sub.name = name.trim().to_string();
        }
    }

    let added = profiles.len();
    let snapshot = {
        let mut data = manager.data.lock().await;
        if data.active_profile_id.is_none() {
            data.active_profile_id = profiles.first().map(|p| p.id.clone());
        }
        data.subscriptions.push(sub.clone());
        data.profiles.extend(profiles);
        save_state(&data).map_err(|e| e.to_string())?;
        data.clone()
    };

    manager
        .push_log(
            &app,
            "info",
            "app",
            format!("Added subscription '{}' ({added} servers)", sub.name),
        )
        .await;

    Ok((
        snapshot,
        ImportResult {
            added_profiles: added,
            subscription: Some(sub),
            errors,
        },
    ))
}

#[tauri::command]
pub async fn refresh_subscription(
    app: AppHandle,
    manager: State<'_, Arc<XrayManager>>,
    sub_id: String,
) -> Result<(AppStateData, ImportResult), String> {
    let (existing, ua) = {
        let data = manager.data.lock().await;
        let sub = data
            .subscriptions
            .iter()
            .find(|s| s.id == sub_id)
            .cloned()
            .ok_or_else(|| "Subscription not found".to_string())?;
        (sub, data.preferences.sub_user_agent.clone())
    };

    let sub_url = existing.url.clone();
    let (updated_sub, new_profiles, errors) = fetch_subscription(&sub_url, Some(existing), &ua)
        .await
        .map_err(|e| e.to_string())?;

    let added = new_profiles.len();
    let snapshot = {
        let mut data = manager.data.lock().await;
        // Preserve active profile selection if possible by matching address+port+name
        let old_active = data.active_profile_id.as_ref().and_then(|aid| {
            data.profiles
                .iter()
                .find(|p| &p.id == aid && p.group_id == sub_id)
                .map(|p| (p.name.clone(), p.address.clone(), p.port))
        });

        data.profiles.retain(|p| p.group_id != sub_id);
        let mut inserted_ids = Vec::new();
        for p in new_profiles {
            inserted_ids.push((p.id.clone(), p.name.clone(), p.address.clone(), p.port));
            data.profiles.push(p);
        }

        if let Some((oname, oaddr, oport)) = old_active {
            if let Some((nid, _, _, _)) = inserted_ids
                .iter()
                .find(|(_, n, a, pt)| n == &oname && a == &oaddr && pt == &oport)
            {
                data.active_profile_id = Some(nid.clone());
            } else {
                data.active_profile_id = data.profiles.first().map(|p| p.id.clone());
            }
        } else if data.active_profile_id.is_none() {
            data.active_profile_id = data.profiles.first().map(|p| p.id.clone());
        }

        if let Some(s) = data.subscriptions.iter_mut().find(|s| s.id == sub_id) {
            *s = updated_sub.clone();
        }
        save_state(&data).map_err(|e| e.to_string())?;
        data.clone()
    };

    manager
        .push_log(
            &app,
            "info",
            "app",
            format!("Refreshed subscription '{}' ({added} servers)", updated_sub.name),
        )
        .await;

    Ok((
        snapshot,
        ImportResult {
            added_profiles: added,
            subscription: Some(updated_sub),
            errors,
        },
    ))
}

#[tauri::command]
pub async fn delete_subscription(
    app: AppHandle,
    manager: State<'_, Arc<XrayManager>>,
    sub_id: String,
) -> Result<AppStateData, String> {
    let should_disconnect = {
        let data = manager.data.lock().await;
        let st = manager.status.lock().await;
        st.state == ConnectionState::Connected
            && st
                .active_profile_id
                .as_ref()
                .and_then(|id| data.profiles.iter().find(|p| &p.id == id))
                .map(|p| p.group_id == sub_id)
                .unwrap_or(false)
    };
    if should_disconnect {
        let _ = manager.disconnect(&app).await;
    }

    let mut data = manager.data.lock().await;
    data.subscriptions.retain(|s| s.id != sub_id);
    data.profiles.retain(|p| p.group_id != sub_id);
    if !data
        .active_profile_id
        .as_ref()
        .map(|id| data.profiles.iter().any(|p| &p.id == id))
        .unwrap_or(false)
    {
        data.active_profile_id = data.profiles.first().map(|p| p.id.clone());
    }
    save_state(&data).map_err(|e| e.to_string())?;
    Ok(data.clone())
}

#[tauri::command]
pub async fn ping_profile(
    manager: State<'_, Arc<XrayManager>>,
    profile_id: String,
) -> Result<(String, Option<i64>), String> {
    let (addr, port, timeout_ms) = {
        let data = manager.data.lock().await;
        let p = data
            .profiles
            .iter()
            .find(|p| p.id == profile_id)
            .ok_or_else(|| "Profile not found".to_string())?;
        (p.address.clone(), p.port, data.preferences.ping_timeout_ms)
    };

    let ms = tcp_ping(&addr, port, timeout_ms).await;
    let now = chrono::Utc::now().timestamp();
    {
        let mut data = manager.data.lock().await;
        if let Some(p) = data.profiles.iter_mut().find(|p| p.id == profile_id) {
            p.latency_ms = ms;
            p.last_tested_at = Some(now);
        }
        let _ = save_state(&data);
    }
    Ok((profile_id, ms))
}

#[tauri::command]
pub async fn ping_all_profiles(
    manager: State<'_, Arc<XrayManager>>,
) -> Result<Vec<ServerProfile>, String> {
    let (targets, timeout_ms): (Vec<(String, String, u16)>, u64) = {
        let data = manager.data.lock().await;
        (
            data.profiles
                .iter()
                .map(|p| (p.id.clone(), p.address.clone(), p.port))
                .collect(),
            data.preferences.ping_timeout_ms,
        )
    };

    let results = ping_many(targets, timeout_ms).await;
    let now = chrono::Utc::now().timestamp();

    let mut data = manager.data.lock().await;
    for (id, ms) in results {
        if let Some(p) = data.profiles.iter_mut().find(|p| p.id == id) {
            p.latency_ms = ms;
            p.last_tested_at = Some(now);
        }
    }
    save_state(&data).map_err(|e| e.to_string())?;
    Ok(data.profiles.clone())
}

#[tauri::command]
pub async fn select_fastest_profile(
    app: AppHandle,
    manager: State<'_, Arc<XrayManager>>,
) -> Result<AppStateData, String> {
    let profiles = ping_all_profiles(manager.clone()).await?;
    let best = profiles
        .iter()
        .filter_map(|p| p.latency_ms.map(|ms| (p.id.clone(), ms)))
        .min_by_key(|(_, ms)| *ms)
        .map(|(id, _)| id)
        .ok_or_else(|| "All servers timed out".to_string())?;

    let was_connected = {
        let st = manager.status.lock().await;
        st.state == ConnectionState::Connected
    };

    let snapshot = {
        let mut data = manager.data.lock().await;
        data.active_profile_id = Some(best.clone());
        save_state(&data).map_err(|e| e.to_string())?;
        data.clone()
    };

    if was_connected {
        let _ = manager.connect(&app, Some(best)).await;
    } else {
        let mut st = manager.status.lock().await;
        st.active_profile_id = snapshot.active_profile_id.clone();
        drop(st);
        manager.emit_status(&app).await;
    }

    Ok(snapshot)
}

#[tauri::command]
pub async fn update_core_settings(
    app: AppHandle,
    manager: State<'_, Arc<XrayManager>>,
    core: CoreSettings,
    reconnect_if_active: bool,
) -> Result<AppStateData, String> {
    let snapshot = {
        let mut data = manager.data.lock().await;
        data.core = core.clone();
        save_state(&data).map_err(|e| e.to_string())?;
        data.clone()
    };

    {
        let mut st = manager.status.lock().await;
        st.proxy_mode = core.proxy_mode.clone();
        st.routing_mode = core.routing_mode.clone();
        st.socks_port = core.socks_port;
        st.http_port = core.http_port;
    }

    let is_connected = {
        let st = manager.status.lock().await;
        st.state == ConnectionState::Connected
    };

    if is_connected && reconnect_if_active {
        manager
            .connect(&app, None)
            .await
            .map_err(|e| e.to_string())?;
    } else {
        manager.emit_status(&app).await;
    }

    Ok(snapshot)
}

#[tauri::command]
pub async fn update_preferences(
    manager: State<'_, Arc<XrayManager>>,
    preferences: AppPreferences,
) -> Result<AppStateData, String> {
    let mut data = manager.data.lock().await;
    data.preferences = preferences;
    save_state(&data).map_err(|e| e.to_string())?;
    Ok(data.clone())
}

#[tauri::command]
pub async fn preview_xray_config(
    manager: State<'_, Arc<XrayManager>>,
    profile_id: Option<String>,
) -> Result<String, String> {
    let data = manager.data.lock().await;
    let pid = profile_id.or_else(|| data.active_profile_id.clone());
    let profile = pid
        .as_ref()
        .and_then(|id| data.profiles.iter().find(|p| &p.id == id))
        .cloned()
        .unwrap_or_default();

    let val = build_xray_config(&profile, &data.core).map_err(|e| e.to_string())?;
    serde_json::to_string_pretty(&val).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn test_xray_config(raw_json: String) -> Result<String, String> {
    let bin_dir = get_bin_dir();
    let xray_exe = bin_dir.join("xray.exe");
    if !xray_exe.exists() {
        return Err("xray.exe not found".to_string());
    }

    let mut cmd = Command::new(&xray_exe);
    cmd.arg("run")
        .arg("-test")
        .arg("-c")
        .arg("stdin:")
        .current_dir(&bin_dir)
        .env("XRAY_LOCATION_ASSET", &bin_dir)
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped());

    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = cmd.spawn().map_err(|e| e.to_string())?;
    if let Some(mut stdin) = child.stdin.take() {
        stdin
            .write_all(raw_json.as_bytes())
            .await
            .map_err(|e| e.to_string())?;
    }
    let output = child.wait_with_output().await.map_err(|e| e.to_string())?;
    let stdout = String::from_utf8_lossy(&output.stdout).to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).to_string();
    if output.status.success() {
        Ok(stdout)
    } else {
        Err(format!("{stdout}\n{stderr}"))
    }
}

#[tauri::command]
pub async fn clear_logs(manager: State<'_, Arc<XrayManager>>) -> Result<(), String> {
    let mut guard = manager.logs.lock().await;
    guard.clear();
    Ok(())
}

#[tauri::command]
pub async fn check_ip(
    manager: State<'_, Arc<XrayManager>>,
    via_proxy: bool,
) -> Result<IpInfo, String> {
    let socks_port = if via_proxy {
        let st = manager.status.lock().await;
        if st.state != ConnectionState::Connected {
            return Err("VPN is not connected".to_string());
        }
        Some(st.socks_port)
    } else {
        None
    };

    check_ip_info(socks_port).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn test_proxy_latency(manager: State<'_, Arc<XrayManager>>) -> Result<u64, String> {
    let (port, url) = {
        let st = manager.status.lock().await;
        if st.state != ConnectionState::Connected {
            return Err("VPN is not connected".to_string());
        }
        let data = manager.data.lock().await;
        (st.socks_port, data.preferences.ping_test_url.clone())
    };
    test_proxy_url_latency(port, &url)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn get_core_info() -> Result<CoreInfoBundle, String> {
    let core = get_core_version_info().await;
    let assets = get_geo_assets_info();
    Ok(CoreInfoBundle { core, assets })
}

#[tauri::command]
pub async fn update_xray_core(
    app: AppHandle,
    manager: State<'_, Arc<XrayManager>>,
) -> Result<CoreInfoBundle, String> {
    let is_connected = {
        let st = manager.status.lock().await;
        st.state == ConnectionState::Connected
    };
    if is_connected {
        let _ = manager.disconnect(&app).await;
    }

    let tag = download_xray_latest().await.map_err(|e| e.to_string())?;
    manager
        .push_log(&app, "info", "app", format!("Updated Xray-core to {tag}"))
        .await;
    get_core_info().await
}

#[tauri::command]
pub async fn update_geo_assets(
    app: AppHandle,
    manager: State<'_, Arc<XrayManager>>,
    source: String,
) -> Result<Vec<GeoAssetInfo>, String> {
    let msg = download_geo_assets(&source)
        .await
        .map_err(|e| e.to_string())?;
    manager.push_log(&app, "info", "app", msg).await;
    Ok(get_geo_assets_info())
}

#[tauri::command]
pub async fn run_keygen(kind: String) -> Result<String, String> {
    run_xray_keygen(&kind).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn relaunch_admin(
    app: AppHandle,
    manager: State<'_, Arc<XrayManager>>,
) -> Result<(), String> {
    let _ = manager.disconnect(&app).await;
    let _ = clear_system_proxy();
    relaunch_as_admin().map_err(|e| e.to_string())?;
    app.exit(0);
    Ok(())
}

#[tauri::command]
pub async fn animate_window_size(
    app: AppHandle,
    width: f64,
    height: f64,
) -> Result<(), String> {
    use tauri::{Manager, PhysicalPosition, PhysicalSize};

    let win = app
        .get_webview_window("main")
        .ok_or_else(|| "Main window not found".to_string())?;

    let scale = win.scale_factor().unwrap_or(1.0);
    let cur_size = win.inner_size().map_err(|e| e.to_string())?;
    let cur_pos = win.outer_position().map_err(|e| e.to_string())?;

    let start_w = cur_size.width as f64;
    let start_h = cur_size.height as f64;
    let target_w = (width * scale).round();
    let target_h = (height * scale).round();

    let center_x = cur_pos.x as f64 + start_w / 2.0;
    let center_y = cur_pos.y as f64 + start_h / 2.0;

    let steps = 18u32;
    let step_ms = 11u64;

    for i in 1..=steps {
        let t = i as f64 / steps as f64;
        // Cubic ease-out
        let eased = 1.0 - (1.0 - t).powi(3);
        let w = (start_w + (target_w - start_w) * eased).round();
        let h = (start_h + (target_h - start_h) * eased).round();
        let x = (center_x - w / 2.0).round() as i32;
        let y = (center_y - h / 2.0).round().max(0.0) as i32;

        let _ = win.set_size(PhysicalSize::new(w as u32, h as u32));
        let _ = win.set_position(PhysicalPosition::new(x, y));
        tokio::time::sleep(std::time::Duration::from_millis(step_ms)).await;
    }

    Ok(())
}
