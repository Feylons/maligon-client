use crate::models::{
    AppStateData, ConnectionState, ConnectionStatus, CoreVersionInfo, GeoAssetInfo, LogEntry,
    ProxyMode, TrafficStats,
};
use crate::storage::{get_active_config_path, get_bin_dir};
use crate::sys_proxy::{clear_system_proxy, is_process_elevated, set_system_proxy};
use crate::xray_config::build_xray_config;
use anyhow::{anyhow, Result};
use std::collections::VecDeque;
use std::fs;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::{Child, Command};
use tokio::sync::Mutex;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

static LOG_SEQ: AtomicU64 = AtomicU64::new(1);

pub struct XrayManager {
    pub data: Arc<Mutex<AppStateData>>,
    pub child: Arc<Mutex<Option<Child>>>,
    pub status: Arc<Mutex<ConnectionStatus>>,
    pub stats: Arc<Mutex<TrafficStats>>,
    pub logs: Arc<Mutex<VecDeque<LogEntry>>>,
    pub session_id: Arc<AtomicU64>,
}

impl XrayManager {
    pub fn new(initial_data: AppStateData) -> Self {
        let active_id = initial_data.active_profile_id.clone();
        let proxy_mode = initial_data.core.proxy_mode.clone();
        let routing_mode = initial_data.core.routing_mode.clone();
        let socks_port = initial_data.core.socks_port;
        let http_port = initial_data.core.http_port;

        Self {
            data: Arc::new(Mutex::new(initial_data)),
            child: Arc::new(Mutex::new(None)),
            status: Arc::new(Mutex::new(ConnectionStatus {
                state: ConnectionState::Disconnected,
                active_profile_id: active_id,
                connected_since: None,
                proxy_mode,
                routing_mode,
                socks_port,
                http_port,
                is_admin: is_process_elevated(),
                error_message: None,
            })),
            stats: Arc::new(Mutex::new(TrafficStats::default())),
            logs: Arc::new(Mutex::new(VecDeque::with_capacity(1500))),
            session_id: Arc::new(AtomicU64::new(0)),
        }
    }

    pub async fn push_log(&self, app: &AppHandle, level: &str, source: &str, message: String) {
        let entry = LogEntry {
            id: LOG_SEQ.fetch_add(1, Ordering::Relaxed),
            timestamp: chrono::Local::now().format("%H:%M:%S").to_string(),
            level: level.to_string(),
            source: source.to_string(),
            message,
        };
        {
            let mut guard = self.logs.lock().await;
            if guard.len() >= 1500 {
                guard.pop_front();
            }
            guard.push_back(entry.clone());
        }
        let _ = app.emit("xray-log", entry);
    }

    pub async fn emit_status(&self, app: &AppHandle) {
        let status = self.status.lock().await.clone();
        let _ = app.emit("connection-status", status);
    }

    pub async fn connect(&self, app: &AppHandle, profile_id: Option<String>) -> Result<ConnectionStatus> {
        // Stop existing session first
        self.disconnect(app).await?;

        let (profile, core) = {
            let mut data = self.data.lock().await;
            if let Some(pid) = profile_id {
                data.active_profile_id = Some(pid);
                let _ = crate::storage::save_state(&data);
            }
            let active_id = data
                .active_profile_id
                .clone()
                .ok_or_else(|| anyhow!("No server selected"))?;
            let profile = data
                .profiles
                .iter()
                .find(|p| p.id == active_id)
                .cloned()
                .ok_or_else(|| anyhow!("Selected server not found"))?;
            (profile, data.core.clone())
        };

        if core.proxy_mode == ProxyMode::Tun && !is_process_elevated() {
            return Err(anyhow!(
                "TUN mode requires Administrator privileges. Please relaunch as Administrator."
            ));
        }

        let bin_dir = get_bin_dir();
        let xray_exe = bin_dir.join("xray.exe");
        if !xray_exe.exists() {
            return Err(anyhow!(
                "xray.exe not found in {}. Download Xray-core in Core settings.",
                bin_dir.display()
            ));
        }

        // Clean up any orphaned xray.exe launched from our bin_dir
        kill_stale_own_xray(&xray_exe);

        let mut core = core;
        core.socks_port = pick_free_port(core.socks_port, &[]);
        core.http_port = pick_free_port(core.http_port, &[core.socks_port]);
        core.api_port = pick_free_port(core.api_port, &[core.socks_port, core.http_port]);

        {
            let mut st = self.status.lock().await;
            st.state = ConnectionState::Connecting;
            st.active_profile_id = Some(profile.id.clone());
            st.proxy_mode = core.proxy_mode.clone();
            st.routing_mode = core.routing_mode.clone();
            st.socks_port = core.socks_port;
            st.http_port = core.http_port;
            st.error_message = None;
        }
        self.emit_status(app).await;

        let config_val = build_xray_config(&profile, &core)?;
        let config_path = get_active_config_path();
        fs::write(&config_path, serde_json::to_string_pretty(&config_val)?)?;

        self.push_log(
            app,
            "info",
            "app",
            format!(
                "Starting Xray-core for '{}' ({}:{}) in {:?} / {:?} mode",
                profile.name, profile.address, profile.port, core.proxy_mode, core.routing_mode
            ),
        )
        .await;

        let mut cmd = Command::new(&xray_exe);
        cmd.arg("run")
            .arg("-c")
            .arg(&config_path)
            .current_dir(&bin_dir)
            .env("XRAY_LOCATION_ASSET", &bin_dir)
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped());

        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);

        let mut child = cmd.spawn()?;
        let stdout = child.stdout.take();
        let stderr = child.stderr.take();

        let sid = self.session_id.fetch_add(1, Ordering::SeqCst) + 1;

        {
            let mut c_guard = self.child.lock().await;
            *c_guard = Some(child);
        }
        {
            let mut stats_guard = self.stats.lock().await;
            *stats_guard = TrafficStats::default();
        }

        // Apply Windows System Proxy if needed
        if core.proxy_mode == ProxyMode::SystemProxy {
            if let Err(e) = set_system_proxy(core.http_port, &core.system_proxy_bypass) {
                self.push_log(
                    app,
                    "warning",
                    "app",
                    format!("Failed to set Windows system proxy: {e}"),
                )
                .await;
            } else {
                self.push_log(
                    app,
                    "info",
                    "app",
                    format!("Windows System Proxy enabled -> 127.0.0.1:{}", core.http_port),
                )
                .await;
            }
        }

        // Stream stdout
        if let Some(out) = stdout {
            let app_c = app.clone();
            let logs_c = self.logs.clone();
            tokio::spawn(async move {
                let mut reader = BufReader::new(out).lines();
                while let Ok(Some(line)) = reader.next_line().await {
                    let level = detect_xray_level(&line);
                    let entry = LogEntry {
                        id: LOG_SEQ.fetch_add(1, Ordering::Relaxed),
                        timestamp: chrono::Local::now().format("%H:%M:%S").to_string(),
                        level,
                        source: "xray".to_string(),
                        message: line,
                    };
                    {
                        let mut g = logs_c.lock().await;
                        if g.len() >= 1500 {
                            g.pop_front();
                        }
                        g.push_back(entry.clone());
                    }
                    let _ = app_c.emit("xray-log", entry);
                }
            });
        }

        // Stream stderr
        if let Some(err) = stderr {
            let app_c = app.clone();
            let logs_c = self.logs.clone();
            tokio::spawn(async move {
                let mut reader = BufReader::new(err).lines();
                while let Ok(Some(line)) = reader.next_line().await {
                    let entry = LogEntry {
                        id: LOG_SEQ.fetch_add(1, Ordering::Relaxed),
                        timestamp: chrono::Local::now().format("%H:%M:%S").to_string(),
                        level: "error".to_string(),
                        source: "xray".to_string(),
                        message: line,
                    };
                    {
                        let mut g = logs_c.lock().await;
                        if g.len() >= 1500 {
                            g.pop_front();
                        }
                        g.push_back(entry.clone());
                    }
                    let _ = app_c.emit("xray-log", entry);
                }
            });
        }

        // Wait until Xray inbound is actually listening (or process exits early)
        let ready_start = std::time::Instant::now();
        loop {
            tokio::time::sleep(std::time::Duration::from_millis(80)).await;
            let early_exit = {
                let mut guard = self.child.lock().await;
                if let Some(c) = guard.as_mut() {
                    match c.try_wait() {
                        Ok(Some(code)) => {
                            *guard = None;
                            Some(format!("Xray exited unexpectedly ({code})"))
                        }
                        Ok(None) => None,
                        Err(e) => {
                            *guard = None;
                            Some(format!("Process wait error: {e}"))
                        }
                    }
                } else {
                    Some("Process stopped".to_string())
                }
            };

            if let Some(err_msg) = early_exit {
                let _ = clear_system_proxy();
                tokio::time::sleep(std::time::Duration::from_millis(80)).await;
                let detailed_err = {
                    let lg = self.logs.lock().await;
                    let raw = lg
                        .iter()
                        .rev()
                        .find(|l| l.level == "error" && l.source == "xray")
                        .map(|l| l.message.clone())
                        .unwrap_or(err_msg);
                    if raw.contains("Failed to register rings") || raw.contains("0x000004DF") {
                        "TUN занят другим VPN-клиентом (закройте его или переключите режим на Системный прокси)".to_string()
                    } else {
                        raw
                    }
                };
                {
                    let mut st = self.status.lock().await;
                    st.state = ConnectionState::Error;
                    st.connected_since = None;
                    st.error_message = Some(detailed_err);
                }
                self.emit_status(app).await;
                return Ok(self.status.lock().await.clone());
            }

            let port_ready = tokio::net::TcpStream::connect(("127.0.0.1", core.socks_port))
                .await
                .is_ok();
            if port_ready && ready_start.elapsed() >= std::time::Duration::from_millis(350) {
                break;
            }
            if ready_start.elapsed() >= std::time::Duration::from_secs(4) {
                break;
            }
        }

        // Update state to Connected
        {
            let mut st = self.status.lock().await;
            st.state = ConnectionState::Connected;
            st.connected_since = Some(chrono::Utc::now().timestamp());
        }
        self.emit_status(app).await;

        // Spawn process watcher + stats poller for this session
        let app_poll = app.clone();
        let child_arc = self.child.clone();
        let status_arc = self.status.clone();
        let stats_arc = self.stats.clone();
        let sid_arc = self.session_id.clone();
        let logs_poll = self.logs.clone();
        let api_port = core.api_port;
        let was_sys_proxy = core.proxy_mode == ProxyMode::SystemProxy;

        tokio::spawn(async move {
            let mut prev_up: u64 = 0;
            let mut prev_down: u64 = 0;

            loop {
                tokio::time::sleep(std::time::Duration::from_secs(1)).await;
                if sid_arc.load(Ordering::SeqCst) != sid {
                    break;
                }

                // Check if child exited unexpectedly
                let exited = {
                    let mut guard = child_arc.lock().await;
                    if let Some(c) = guard.as_mut() {
                        match c.try_wait() {
                            Ok(Some(code)) => {
                                *guard = None;
                                Some(format!("Xray exited unexpectedly ({code})"))
                            }
                            Ok(None) => None,
                            Err(e) => {
                                *guard = None;
                                Some(format!("Process wait error: {e}"))
                            }
                        }
                    } else {
                        break;
                    }
                };

                if let Some(err_msg) = exited {
                    if was_sys_proxy {
                        let _ = clear_system_proxy();
                    }
                    // Give stderr reader a brief moment to flush last error line
                    tokio::time::sleep(std::time::Duration::from_millis(80)).await;
                    let detailed_err = {
                        let lg = logs_poll.lock().await;
                        let raw = lg
                            .iter()
                            .rev()
                            .find(|l| l.level == "error" && l.source == "xray")
                            .map(|l| l.message.clone())
                            .unwrap_or(err_msg);
                        if raw.contains("Failed to register rings") || raw.contains("0x000004DF") {
                            "TUN занят другим VPN-клиентом (закройте его или переключите режим на Системный прокси)".to_string()
                        } else {
                            raw
                        }
                    };
                    let mut st = status_arc.lock().await;
                    st.state = ConnectionState::Error;
                    st.connected_since = None;
                    st.error_message = Some(detailed_err);
                    let st_clone = st.clone();
                    drop(st);
                    let _ = app_poll.emit("connection-status", st_clone);
                    break;
                }

                // Query Xray StatsService via `xray api statsquery`
                if let Ok((up, down)) = query_xray_stats(&xray_exe, api_port).await {
                    let up_bps = up.saturating_sub(prev_up);
                    let down_bps = down.saturating_sub(prev_down);
                    prev_up = up;
                    prev_down = down;

                    let snapshot = TrafficStats {
                        upload_bps: up_bps,
                        download_bps: down_bps,
                        total_upload: up,
                        total_download: down,
                    };
                    {
                        let mut sg = stats_arc.lock().await;
                        *sg = snapshot.clone();
                    }
                    let _ = app_poll.emit("traffic-stats", snapshot);
                }
            }
        });

        Ok(self.status.lock().await.clone())
    }

    pub async fn disconnect(&self, app: &AppHandle) -> Result<ConnectionStatus> {
        self.session_id.fetch_add(1, Ordering::SeqCst);

        let had_child = {
            let mut guard = self.child.lock().await;
            if let Some(mut child) = guard.take() {
                let _ = child.kill().await;
                let _ = child.wait().await;
                true
            } else {
                false
            }
        };

        let _ = clear_system_proxy();

        {
            let mut sg = self.stats.lock().await;
            *sg = TrafficStats::default();
        }
        let _ = app.emit("traffic-stats", TrafficStats::default());

        {
            let mut st = self.status.lock().await;
            st.state = ConnectionState::Disconnected;
            st.connected_since = None;
            st.error_message = None;
        }

        if had_child {
            self.push_log(app, "info", "app", "Disconnected. System proxy restored.".to_string())
                .await;
        }
        self.emit_status(app).await;
        Ok(self.status.lock().await.clone())
    }
}

fn kill_stale_own_xray(xray_exe: &std::path::Path) {
    #[cfg(target_os = "windows")]
    unsafe {
        use windows_sys::Win32::Foundation::CloseHandle;
        use windows_sys::Win32::System::Diagnostics::ToolHelp::{
            CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
            TH32CS_SNAPPROCESS,
        };
        use windows_sys::Win32::System::Threading::{
            OpenProcess, QueryFullProcessImageNameW, TerminateProcess,
            PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_TERMINATE,
        };

        let target_path = xray_exe.to_string_lossy().to_lowercase();
        let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snap == windows_sys::Win32::Foundation::INVALID_HANDLE_VALUE {
            return;
        }
        let mut entry: PROCESSENTRY32W = std::mem::zeroed();
        entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;

        if Process32FirstW(snap, &mut entry) != 0 {
            loop {
                let name_len = entry
                    .szExeFile
                    .iter()
                    .position(|&c| c == 0)
                    .unwrap_or(entry.szExeFile.len());
                let exe_name = String::from_utf16_lossy(&entry.szExeFile[..name_len]);
                if exe_name.eq_ignore_ascii_case("xray.exe") {
                    let proc_handle = OpenProcess(
                        PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_TERMINATE,
                        0,
                        entry.th32ProcessID,
                    );
                    if !proc_handle.is_null() {
                        let mut buf = [0u16; 512];
                        let mut size = buf.len() as u32;
                        if QueryFullProcessImageNameW(proc_handle, 0, buf.as_mut_ptr(), &mut size)
                            != 0
                        {
                            let full_path =
                                String::from_utf16_lossy(&buf[..size as usize]).to_lowercase();
                            if full_path == target_path {
                                TerminateProcess(proc_handle, 1);
                            }
                        }
                        CloseHandle(proc_handle);
                    }
                }
                if Process32NextW(snap, &mut entry) == 0 {
                    break;
                }
            }
        }
        CloseHandle(snap);
    }
}

fn pick_free_port(preferred: u16, exclude: &[u16]) -> u16 {
    for offset in 0..30u16 {
        let candidate = preferred.saturating_add(offset);
        if candidate == 0 || exclude.contains(&candidate) {
            continue;
        }
        if std::net::TcpListener::bind(("127.0.0.1", candidate)).is_ok() {
            return candidate;
        }
    }
    if let Ok(listener) = std::net::TcpListener::bind(("127.0.0.1", 0)) {
        if let Ok(addr) = listener.local_addr() {
            return addr.port();
        }
    }
    preferred
}

fn detect_xray_level(line: &str) -> String {
    if line.contains("[Error]") || line.contains("Failed to") || line.contains("panic") {
        "error".to_string()
    } else if line.contains("[Warning]") {
        "warning".to_string()
    } else if line.contains("[Debug]") {
        "debug".to_string()
    } else {
        "info".to_string()
    }
}

async fn query_xray_stats(xray_exe: &std::path::Path, api_port: u16) -> Result<(u64, u64)> {
    let mut cmd = Command::new(xray_exe);
    cmd.arg("api")
        .arg("statsquery")
        .arg(format!("--server=127.0.0.1:{api_port}"))
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::null());

    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let out = tokio::time::timeout(std::time::Duration::from_millis(800), cmd.output()).await??;
    if !out.status.success() {
        return Err(anyhow!("statsquery failed"));
    }

    let text = String::from_utf8_lossy(&out.stdout);
    let val: serde_json::Value = serde_json::from_str(&text)?;
    let mut up: u64 = 0;
    let mut down: u64 = 0;

    if let Some(arr) = val.get("stat").and_then(|s| s.as_array()) {
        for item in arr {
            let name = item.get("name").and_then(|n| n.as_str()).unwrap_or("");
            let value = item
                .get("value")
                .and_then(|v| {
                    v.as_u64()
                        .or_else(|| v.as_str().and_then(|s| s.parse::<u64>().ok()))
                })
                .unwrap_or(0);
            if name == "outbound>>>proxy>>>traffic>>>uplink" {
                up = value;
            } else if name == "outbound>>>proxy>>>traffic>>>downlink" {
                down = value;
            }
        }
    }

    Ok((up, down))
}

pub async fn get_core_version_info() -> CoreVersionInfo {
    let bin_dir = get_bin_dir();
    let xray_exe = bin_dir.join("xray.exe");
    let is_admin = is_process_elevated();

    if !xray_exe.exists() {
        return CoreVersionInfo {
            installed: false,
            version: "Not installed".to_string(),
            path: xray_exe.display().to_string(),
            is_admin,
        };
    }

    let mut cmd = Command::new(&xray_exe);
    cmd.arg("version")
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::null());
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let version = match cmd.output().await {
        Ok(out) => String::from_utf8_lossy(&out.stdout)
            .lines()
            .next()
            .unwrap_or("Unknown")
            .to_string(),
        Err(_) => "Unknown".to_string(),
    };

    CoreVersionInfo {
        installed: true,
        version,
        path: xray_exe.display().to_string(),
        is_admin,
    }
}

pub fn get_geo_assets_info() -> Vec<GeoAssetInfo> {
    let bin_dir = get_bin_dir();
    ["geoip.dat", "geosite.dat", "wintun.dll"]
        .iter()
        .map(|name| {
            let path = bin_dir.join(name);
            if let Ok(meta) = fs::metadata(&path) {
                let modified_at = meta
                    .modified()
                    .ok()
                    .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                    .map(|d| d.as_secs() as i64);
                GeoAssetInfo {
                    name: name.to_string(),
                    exists: true,
                    size_bytes: meta.len(),
                    modified_at,
                }
            } else {
                GeoAssetInfo {
                    name: name.to_string(),
                    exists: false,
                    size_bytes: 0,
                    modified_at: None,
                }
            }
        })
        .collect()
}

pub async fn run_xray_keygen(kind: &str) -> Result<String> {
    let xray_exe = get_bin_dir().join("xray.exe");
    if !xray_exe.exists() {
        return Err(anyhow!("xray.exe not found"));
    }
    let arg = match kind {
        "uuid" => "uuid",
        "x25519" => "x25519",
        "wg" => "wg",
        "mldsa65" => "mldsa65",
        "mlkem768" => "mlkem768",
        _ => return Err(anyhow!("Unknown keygen tool")),
    };
    let mut cmd = Command::new(&xray_exe);
    cmd.arg(arg)
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped());
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let out = cmd.output().await?;
    Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
}
