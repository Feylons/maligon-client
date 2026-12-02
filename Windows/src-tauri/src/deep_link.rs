use crate::models::AppStateData;
use crate::network::fetch_subscription;
use crate::storage::save_state;
use crate::uri_parser::parse_import_payload;
use crate::xray_manager::XrayManager;
use percent_encoding::percent_decode_str;
use serde::Serialize;
use std::sync::Arc;
use tauri::{AppHandle, Emitter};
use url::Url;

#[derive(Clone, Serialize)]
struct DeepLinkToast {
    text: String,
    #[serde(rename = "type")]
    kind: &'static str,
}

fn emit_toast(app: &AppHandle, text: impl Into<String>, kind: &'static str) {
    let _ = app.emit(
        "deep-link-toast",
        DeepLinkToast {
            text: text.into(),
            kind,
        },
    );
}

fn emit_state(app: &AppHandle, data: &AppStateData) {
    let _ = app.emit("state-updated", data.clone());
}

/// Registers the `maligon://` URL protocol in HKCU\Software\Classes\maligon (no admin required).
#[cfg(target_os = "windows")]
pub fn register_url_scheme() {
    use winreg::enums::*;
    use winreg::RegKey;

    let Ok(exe_path) = std::env::current_exe() else {
        return;
    };
    let exe_str = exe_path.to_string_lossy();
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let Ok((base_key, _)) = hkcu.create_subkey(r"Software\Classes\maligon") else {
        return;
    };
    let _ = base_key.set_value("", &"URL:Maligon VPN Protocol");
    let _ = base_key.set_value("URL Protocol", &"");

    if let Ok((icon_key, _)) = base_key.create_subkey("DefaultIcon") {
        let _ = icon_key.set_value("", &format!("{exe_str},0"));
    }
    if let Ok((cmd_key, _)) = base_key.create_subkey(r"shell\open\command") {
        let _ = cmd_key.set_value("", &format!("\"{exe_str}\" \"%1\""));
    }
}

#[cfg(not(target_os = "windows"))]
pub fn register_url_scheme() {}

enum DeepLinkAction {
    Connect,
    Disconnect,
    Import(String),
}

fn decode_if_needed(s: &str) -> String {
    let trimmed = s.trim();
    if trimmed.contains("://") {
        return trimmed.to_string();
    }
    let decoded = percent_decode_str(trimmed).decode_utf8_lossy().to_string();
    decoded.trim().to_string()
}

fn parse_maligon_url(raw: &str) -> Option<DeepLinkAction> {
    let trimmed = raw.trim().trim_matches('"');
    if trimmed.len() < 10 || !trimmed[..10].eq_ignore_ascii_case("maligon://") {
        return None;
    }
    let rest = trimmed[10..].trim();
    if rest.is_empty() {
        return None;
    }

    let lower = rest.to_lowercase();
    if lower == "connect" || lower == "connect/" {
        return Some(DeepLinkAction::Connect);
    }
    if lower == "disconnect" || lower == "disconnect/" {
        return Some(DeepLinkAction::Disconnect);
    }

    if let Ok(parsed) = Url::parse(trimmed) {
        if let Some((_, val)) = parsed
            .query_pairs()
            .find(|(k, _)| matches!(k.as_ref(), "url" | "uri" | "link" | "sub"))
        {
            let payload = decode_if_needed(&val);
            if !payload.is_empty() {
                return Some(DeepLinkAction::Import(payload));
            }
        }
    }

    // Support:
    // - maligon://add/https://...
    // - maligon://add/vless://...
    // - maligon://import/... or maligon://sub/...
    for prefix in ["add/", "import/", "sub/"] {
        if lower.starts_with(prefix) && !rest[prefix.len()..].starts_with('?') {
            let payload = decode_if_needed(&rest[prefix.len()..]);
            if !payload.is_empty() {
                return Some(DeepLinkAction::Import(payload));
            }
        }
    }

    // Fallback: maligon://vless://... or maligon://https://...
    let payload = decode_if_needed(rest);
    if !payload.is_empty() {
        Some(DeepLinkAction::Import(payload))
    } else {
        None
    }
}

pub fn find_maligon_arg(args: &[String]) -> Option<String> {
    args.iter()
        .find(|a| {
            let t = a.trim().trim_matches('"');
            t.len() >= 10 && t[..10].eq_ignore_ascii_case("maligon://")
        })
        .cloned()
}

pub async fn handle_deep_link(app: AppHandle, manager: Arc<XrayManager>, raw_url: String) {
    let Some(action) = parse_maligon_url(&raw_url) else {
        return;
    };

    match action {
        DeepLinkAction::Connect => {
            if let Err(e) = manager.connect(&app, None).await {
                emit_toast(&app, e.to_string(), "err");
            }
        }
        DeepLinkAction::Disconnect => {
            if let Err(e) = manager.disconnect(&app).await {
                emit_toast(&app, e.to_string(), "err");
            }
        }
        DeepLinkAction::Import(payload) => {
            let lower = payload.to_lowercase();
            if lower.starts_with("http://") || lower.starts_with("https://") {
                let (ua, existing_sub) = {
                    let data = manager.data.lock().await;
                    let sub = data
                        .subscriptions
                        .iter()
                        .find(|s| s.url == payload)
                        .cloned();
                    (data.preferences.sub_user_agent.clone(), sub)
                };
                let existing_id = existing_sub.as_ref().map(|s| s.id.clone());

                match fetch_subscription(&payload, existing_sub, &ua).await {
                    Ok((sub, profiles, _errors)) => {
                        let count = profiles.len();
                        let snapshot = {
                            let mut data = manager.data.lock().await;
                            if let Some(eid) = &existing_id {
                                data.profiles.retain(|p| p.group_id != *eid);
                                if let Some(slot) = data.subscriptions.iter_mut().find(|s| s.id == *eid) {
                                    *slot = sub.clone();
                                }
                            } else {
                                data.subscriptions.push(sub.clone());
                            }
                            if data.active_profile_id.is_none() {
                                data.active_profile_id = profiles.first().map(|p| p.id.clone());
                            }
                            data.profiles.extend(profiles);
                            if let Err(e) = save_state(&data) {
                                emit_toast(&app, e.to_string(), "err");
                                return;
                            }
                            data.clone()
                        };
                        emit_state(&app, &snapshot);
                        let msg = if existing_id.is_some() {
                            format!("Подписка «{}» обновлена ({count} серв.)", sub.name)
                        } else {
                            format!("Подписка «{}» добавлена ({count} серв.)", sub.name)
                        };
                        emit_toast(&app, msg, "ok");
                    }
                    Err(e) => {
                        emit_toast(&app, format!("Ошибка подписки: {e}"), "err");
                    }
                }
            } else {
                let (profiles, _errors) = parse_import_payload(&payload, "local");
                if profiles.is_empty() {
                    emit_toast(
                        &app,
                        "Не найдено ни одной валидной VPN-ссылки",
                        "err",
                    );
                    return;
                }

                let (added, snapshot) = {
                    let mut data = manager.data.lock().await;
                    let mut unique_new = Vec::new();
                    for p in profiles {
                        let is_dup = data.profiles.iter().any(|e| {
                            (!e.raw_uri.is_empty() && e.raw_uri == p.raw_uri)
                                || (e.protocol == p.protocol
                                    && e.address == p.address
                                    && e.port == p.port
                                    && e.uuid_or_password == p.uuid_or_password)
                        }) || unique_new.iter().any(|e: &crate::models::ServerProfile| {
                            (!e.raw_uri.is_empty() && e.raw_uri == p.raw_uri)
                                || (e.protocol == p.protocol
                                    && e.address == p.address
                                    && e.port == p.port
                                    && e.uuid_or_password == p.uuid_or_password)
                        });
                        if !is_dup {
                            unique_new.push(p);
                        }
                    }
                    if unique_new.is_empty() {
                        emit_toast(&app, "Такой сервер уже добавлен", "err");
                        return;
                    }
                    let added = unique_new.len();
                    if data.active_profile_id.is_none() {
                        data.active_profile_id = unique_new.first().map(|p| p.id.clone());
                    }
                    data.profiles.extend(unique_new);
                    if let Err(e) = save_state(&data) {
                        emit_toast(&app, e.to_string(), "err");
                        return;
                    }
                    (added, data.clone())
                };
                emit_state(&app, &snapshot);
                emit_toast(&app, format!("Добавлено серверов: {added}"), "ok");
            }
        }
    }
}
