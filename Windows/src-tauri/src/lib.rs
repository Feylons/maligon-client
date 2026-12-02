mod commands;
mod deep_link;
mod models;
mod network;
mod storage;
mod sys_proxy;
mod uri_parser;
mod xray_config;
mod xray_manager;

use crate::storage::{ensure_core_assets, load_state};
use crate::sys_proxy::clear_system_proxy;
use crate::xray_manager::XrayManager;
use std::sync::Arc;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Manager, RunEvent};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let initial_data = load_state();
    let auto_connect = initial_data.preferences.auto_connect;
    let start_minimized = initial_data.preferences.start_minimized;
    let manager = Arc::new(XrayManager::new(initial_data));

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.show();
                let _ = win.unminimize();
                let _ = win.set_focus();
            }
            if let Some(url) = deep_link::find_maligon_arg(&args) {
                let app_handle = app.clone();
                let mgr = app.state::<Arc<XrayManager>>().inner().clone();
                tauri::async_runtime::spawn(async move {
                    deep_link::handle_deep_link(app_handle, mgr, url).await;
                });
            }
        }))
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--minimized"]),
        ))
        .manage(manager.clone())
        .setup(move |app| {
            deep_link::register_url_scheme();

            let startup_args: Vec<String> = std::env::args().collect();
            if let Some(url) = deep_link::find_maligon_arg(&startup_args) {
                let app_handle = app.handle().clone();
                let mgr = manager.clone();
                tauri::async_runtime::spawn(async move {
                    tokio::time::sleep(std::time::Duration::from_millis(600)).await;
                    deep_link::handle_deep_link(app_handle, mgr, url).await;
                });
            }

            let res_dir = app.path().resource_dir().ok();
            std::thread::spawn(move || {
                ensure_core_assets(res_dir.as_deref());
            });

            // Tray setup
            let show_item = MenuItem::with_id(app, "show", "Open Maligon VPN", true, None::<&str>)?;
            let toggle_item =
                MenuItem::with_id(app, "toggle", "Connect / Disconnect", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_item, &toggle_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("Maligon VPN")
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.show();
                            let _ = win.unminimize();
                            let _ = win.set_focus();
                        }
                    }
                    "toggle" => {
                        let app_handle = app.clone();
                        let mgr = app.state::<Arc<XrayManager>>().inner().clone();
                        tauri::async_runtime::spawn(async move {
                            let is_conn = {
                                let st = mgr.status.lock().await;
                                st.state == crate::models::ConnectionState::Connected
                            };
                            if is_conn {
                                let _ = mgr.disconnect(&app_handle).await;
                            } else {
                                let _ = mgr.connect(&app_handle, None).await;
                            }
                        });
                    }
                    "quit" => {
                        let app_handle = app.clone();
                        let mgr = app.state::<Arc<XrayManager>>().inner().clone();
                        tauri::async_runtime::spawn(async move {
                            let _ = mgr.disconnect(&app_handle).await;
                            let _ = clear_system_proxy();
                            app_handle.exit(0);
                        });
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.show();
                            let _ = win.unminimize();
                            let _ = win.set_focus();
                        }
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }
            let _tray = tray_builder.build(app)?;

            if start_minimized {
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.hide();
                }
            }

            if auto_connect {
                let app_handle = app.handle().clone();
                let mgr = manager.clone();
                tauri::async_runtime::spawn(async move {
                    let _ = mgr.connect(&app_handle, None).await;
                });
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                // Hide to system tray cleanly when closing main window
                let _ = window.hide();
                api.prevent_close();
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_state_snapshot,
            commands::connect_vpn,
            commands::disconnect_vpn,
            commands::set_active_profile,
            commands::upsert_profile,
            commands::delete_profile,
            commands::import_from_text,
            commands::export_profile_uri,
            commands::add_subscription,
            commands::refresh_subscription,
            commands::delete_subscription,
            commands::ping_profile,
            commands::ping_all_profiles,
            commands::select_fastest_profile,
            commands::update_core_settings,
            commands::update_preferences,
            commands::preview_xray_config,
            commands::test_xray_config,
            commands::clear_logs,
            commands::check_ip,
            commands::test_proxy_latency,
            commands::get_core_info,
            commands::update_xray_core,
            commands::update_geo_assets,
            commands::run_keygen,
            commands::relaunch_admin,
            commands::animate_window_size,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(move |app_handle, event| {
        if let RunEvent::ExitRequested { .. } | RunEvent::Exit = event {
            let mgr = app_handle.state::<Arc<XrayManager>>().inner().clone();
            tauri::async_runtime::block_on(async {
                let _ = mgr.disconnect(app_handle).await;
            });
            let _ = clear_system_proxy();
        }
    });
}
