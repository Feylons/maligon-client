import React, { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { readText } from "@tauri-apps/plugin-clipboard-manager";
import { disable as disableAutostart, enable as enableAutostart } from "@tauri-apps/plugin-autostart";
import { CompactWindow } from "@/components/CompactWindow";
import {
  AppPreferences,
  AppStateData,
  ConnectionStatus,
  CoreInfoBundle,
  CoreSettings,
  IpInfo,
  LogEntry,
  ServerProfile,
  StateSnapshot,
  TrafficStats,
} from "@/types";
import { cn } from "@/lib/utils";

const MaligonSettings = lazy(() =>
  import("@/components/MaligonSettings").then((m) => ({ default: m.MaligonSettings }))
);

interface ToastMessage {
  id: number;
  text: string;
  type: "ok" | "err";
}

export function App() {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [data, setData] = useState<AppStateData | null>(null);
  const [status, setStatus] = useState<ConnectionStatus | null>(null);
  const [stats, setStats] = useState<TrafficStats>({
    upload_bps: 0,
    download_bps: 0,
    total_upload: 0,
    total_download: 0,
  });
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [coreInfo, setCoreInfo] = useState<CoreInfoBundle | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((text: string, type: "ok" | "err" = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-3), { id, text, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  const refreshCoreInfo = useCallback(async () => {
    try {
      const info = await invoke<CoreInfoBundle>("get_core_info");
      setCoreInfo(info);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const snap = await invoke<StateSnapshot>("get_state_snapshot");
        setData(snap.data);
        setStatus(snap.status);
        setStats(snap.stats);
        setLogs(snap.logs);
        void refreshCoreInfo();
      } catch (e) {
        pushToast(String(e), "err");
      }
    })();

    const unlistenStatus = listen<ConnectionStatus>("connection-status", (e) => {
      setStatus(e.payload);
    });
    const unlistenStats = listen<TrafficStats>("traffic-stats", (e) => {
      setStats(e.payload);
    });
    const unlistenLog = listen<LogEntry>("xray-log", (e) => {
      setLogs((prev) => [...prev.slice(-1499), e.payload]);
    });
    const unlistenState = listen<AppStateData>("state-updated", (e) => {
      setData(e.payload);
    });
    const unlistenDeepLinkToast = listen<{ text: string; type: "ok" | "err" }>(
      "deep-link-toast",
      (e) => {
        pushToast(e.payload.text, e.payload.type);
      }
    );

    return () => {
      unlistenStatus.then((f) => f());
      unlistenStats.then((f) => f());
      unlistenLog.then((f) => f());
      unlistenState.then((f) => f());
      unlistenDeepLinkToast.then((f) => f());
    };
  }, [pushToast, refreshCoreInfo]);

  useEffect(() => {
    if (!data) return;
    const root = document.documentElement;
    if (data.preferences.theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [data?.preferences.theme]);

  const openSettingsWorkspace = async () => {
    setSettingsOpen(true);
    try {
      await invoke("animate_window_size", { width: 540, height: 640 });
    } catch {
      // ignore
    }
  };

  const closeSettingsWorkspace = async () => {
    setSettingsOpen(false);
    try {
      await invoke("animate_window_size", { width: 398, height: 370 });
    } catch {
      // ignore
    }
  };

  const handleConnect = async (profileId?: string) => {
    try {
      const st = await invoke<ConnectionStatus>("connect_vpn", {
        profileId: profileId ?? null,
      });
      setStatus(st);
    } catch (e) {
      pushToast(String(e), "err");
    }
  };

  const handleDisconnect = async () => {
    try {
      const st = await invoke<ConnectionStatus>("disconnect_vpn");
      setStatus(st);
    } catch (e) {
      pushToast(String(e), "err");
    }
  };

  const handleSelectProfile = async (profileId: string) => {
    try {
      const st = await invoke<ConnectionStatus>("set_active_profile", { profileId });
      setStatus(st);
      setData((prev) => (prev ? { ...prev, active_profile_id: profileId } : prev));
    } catch (e) {
      pushToast(String(e), "err");
    }
  };

  const handleUpsertProfile = async (profile: ServerProfile) => {
    try {
      const next = await invoke<AppStateData>("upsert_profile", { profile });
      setData(next);
      pushToast("Saved");
    } catch (e) {
      pushToast(String(e), "err");
    }
  };

  const handleDeleteProfile = async (profileId: string) => {
    try {
      const next = await invoke<AppStateData>("delete_profile", { profileId });
      setData(next);
    } catch (e) {
      pushToast(String(e), "err");
    }
  };

  const handleImportText = async (text: string) => {
    try {
      const [next, res] = await invoke<[AppStateData, { added_profiles: number }]>(
        "import_from_text",
        { text, groupId: null }
      );
      setData(next);
      pushToast(`+${res.added_profiles} server(s)`);
    } catch (e) {
      pushToast(String(e), "err");
    }
  };

  const handleAddSub = async (url: string, customName?: string) => {
    try {
      const [next, res] = await invoke<[AppStateData, { added_profiles: number }]>(
        "add_subscription",
        { url, customName: customName ?? null }
      );
      setData(next);
      pushToast(`+${res.added_profiles} server(s)`);
    } catch (e) {
      pushToast(String(e), "err");
    }
  };

  const handleImportClipboard = async () => {
    try {
      const clip = (await readText())?.trim() || "";
      if (!clip) {
        pushToast("Clipboard is empty", "err");
        return;
      }
      if (/^https?:\/\//i.test(clip) && !clip.includes("\n")) {
        await handleAddSub(clip);
      } else {
        await handleImportText(clip);
      }
    } catch (e) {
      pushToast(String(e), "err");
    }
  };

  const handleRefreshSub = async (subId: string) => {
    try {
      const [next, res] = await invoke<[AppStateData, { added_profiles: number }]>(
        "refresh_subscription",
        { subId }
      );
      setData(next);
      pushToast(`Updated (${res.added_profiles} servers)`);
    } catch (e) {
      pushToast(String(e), "err");
    }
  };

  const handleRefreshAllSubs = async () => {
    if (!data) return;
    for (const sub of data.subscriptions) {
      await handleRefreshSub(sub.id);
    }
  };

  const handleDeleteSub = async (subId: string) => {
    try {
      const next = await invoke<AppStateData>("delete_subscription", { subId });
      setData(next);
    } catch (e) {
      pushToast(String(e), "err");
    }
  };

  const handlePingAll = async () => {
    try {
      const profiles = await invoke<ServerProfile[]>("ping_all_profiles");
      setData((prev) => (prev ? { ...prev, profiles } : prev));
    } catch (e) {
      pushToast(String(e), "err");
    }
  };

  const handleSaveCore = async (core: CoreSettings, reconnectIfActive: boolean) => {
    try {
      const next = await invoke<AppStateData>("update_core_settings", {
        core,
        reconnectIfActive,
      });
      setData(next);
      pushToast("Applied");
    } catch (e) {
      pushToast(String(e), "err");
    }
  };

  const handleSavePreferences = async (preferences: AppPreferences) => {
    try {
      if (preferences.autostart !== data?.preferences.autostart) {
        if (preferences.autostart) {
          await enableAutostart().catch(() => {});
        } else {
          await disableAutostart().catch(() => {});
        }
      }
      const next = await invoke<AppStateData>("update_preferences", { preferences });
      setData(next);
      pushToast("Saved");
    } catch (e) {
      pushToast(String(e), "err");
    }
  };

  const handleToggleTheme = async () => {
    if (!data) return;
    const nextTheme = data.preferences.theme === "dark" ? "light" : "dark";
    await handleSavePreferences({ ...data.preferences, theme: nextTheme });
  };

  if (!data || !status) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#17141d] text-sm text-[#f3edf7]">
        maligon.
      </div>
    );
  }

  return (
    <>
      {!settingsOpen ? (
        <CompactWindow
          data={data}
          status={status}
          onConnect={handleConnect}
          onDisconnect={handleDisconnect}
          onSelectProfile={handleSelectProfile}
          onImportClipboard={handleImportClipboard}
          onToggleTheme={handleToggleTheme}
          onOpenSettings={openSettingsWorkspace}
          onPingAll={handlePingAll}
          onRefreshAllSubs={handleRefreshAllSubs}
        />
      ) : (
        <Suspense
          fallback={
            <div className="flex h-screen items-center justify-center bg-[#17141d] text-xs text-[#f3edf7]">
              ...
            </div>
          }
        >
          <MaligonSettings
            data={data}
            status={status}
            stats={stats}
            logs={logs}
            coreInfo={coreInfo}
            onBack={closeSettingsWorkspace}
            onSelectProfile={handleSelectProfile}
            onUpsertProfile={handleUpsertProfile}
            onDeleteProfile={handleDeleteProfile}
            onImportClipboard={handleImportClipboard}
            onImportText={handleImportText}
            onAddSub={handleAddSub}
            onRefreshSub={handleRefreshSub}
            onDeleteSub={handleDeleteSub}
            onExportUri={(profileId) =>
              invoke<string>("export_profile_uri", { profileId })
            }
            onSaveCore={handleSaveCore}
            onSavePreferences={handleSavePreferences}
            onCheckIp={async (viaProxy) => {
              try {
                return await invoke<IpInfo>("check_ip", { viaProxy });
              } catch (e) {
                pushToast(String(e), "err");
                throw e;
              }
            }}
            onPreviewConfig={() =>
              invoke<string>("preview_xray_config", { profileId: null })
            }
            onTestConfig={(rawJson) =>
              invoke<string>("test_xray_config", { rawJson })
            }
            onUpdateXray={async () => {
              try {
                const info = await invoke<CoreInfoBundle>("update_xray_core");
                setCoreInfo(info);
                pushToast("Xray-core updated");
              } catch (e) {
                pushToast(String(e), "err");
              }
            }}
            onUpdateGeo={async (source) => {
              try {
                await invoke("update_geo_assets", { source });
                await refreshCoreInfo();
                pushToast("GeoIP / GeoSite updated");
              } catch (e) {
                pushToast(String(e), "err");
              }
            }}
            onClearLogs={async () => {
              await invoke("clear_logs");
              setLogs([]);
            }}
          />
        </Suspense>
      )}

      {/* Toasts */}
      <div className="fixed bottom-3 right-3 z-50 flex flex-col gap-1.5">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={cn(
              "rounded-[12px] px-3.5 py-2 text-xs shadow-md",
              toast.type === "err"
                ? "bg-[#93000a] text-[#ffdad6]"
                : "bg-[#302b38] text-[#f3edf7] border border-[#49454f]"
            )}
          >
            {toast.text}
          </div>
        ))}
      </div>
    </>
  );
}

export default App;
