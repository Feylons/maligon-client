import React, { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  AlertCircle,
  PlusCircle,
  Power,
} from "lucide-react";
import { CONNECTED_SHAPES, ExpressiveShape, ShapeSet } from "@/components/ShapeSet";
import { CircularFlag, extractFirstFlagCode } from "@/components/ui/emoji-text";
import { MaterialSymbol } from "@/components/ui/material-symbol";
import maligonBlackLogo from "@/assets/maligon_black.png";
import maligonWhiteLogo from "@/assets/maligon_white.png";
import { AppStateData, ConnectionStatus } from "@/types";
import { cn, formatDuration } from "@/lib/utils";

interface CompactWindowProps {
  data: AppStateData;
  status: ConnectionStatus;
  onConnect: (profileId?: string) => Promise<void>;
  onDisconnect: () => Promise<void>;
  onSelectProfile: (profileId: string) => Promise<void>;
  onImportClipboard: () => Promise<void>;
  onToggleTheme: () => Promise<void>;
  onOpenSettings: () => Promise<void>;
  onPingAll: () => Promise<void>;
  onRefreshAllSubs: () => Promise<void>;
}

const BlurText: React.FC<{
  text: string;
  className?: string;
  staggerMs?: number;
  perCharKey?: boolean;
}> = ({ text, className, staggerMs = 18, perCharKey = false }) => {
  const chars = Array.from(text);
  return (
    <span className={className} aria-label={text}>
      {chars.map((ch, idx) => (
        <span
          key={perCharKey ? `${idx}-${ch}` : `${text}-${idx}-${ch}`}
          style={{
            animationDelay: perCharKey ? "0ms" : `${Math.min(idx, 18) * staggerMs}ms`,
          }}
          className="inline-block whitespace-pre animate-[md3-char-blur_260ms_cubic-bezier(0.34,0.80,0.34,1.00)_both]"
        >
          {ch}
        </span>
      ))}
    </span>
  );
};

export const CompactWindow: React.FC<CompactWindowProps> = ({
  data,
  status,
  onConnect,
  onDisconnect,
  onSelectProfile,
  onImportClipboard,
  onToggleTheme,
  onOpenSettings,
  onPingAll,
  onRefreshAllSubs,
}) => {
  const [view, setView] = useState<"main" | "list">("main");
  const [pinging, setPinging] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));
  const [connectedShape, setConnectedShape] = useState<ExpressiveShape>("cookie-4");

  useEffect(() => {
    if (status.state !== "connected") return;
    setConnectedShape((prev) => {
      const pool = CONNECTED_SHAPES.filter((s) => s !== prev);
      return pool[Math.floor(Math.random() * pool.length)] || "cookie-4";
    });
    setNowSec(Math.floor(Date.now() / 1000));
    const id = setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(id);
  }, [status.state, status.connected_since]);

  const uptimeSec =
    status.state === "connected" && status.connected_since
      ? Math.max(0, nowSec - status.connected_since)
      : 0;

  const isDark = data.preferences.theme === "dark";
  const hasServers = data.profiles.length > 0;
  const activeId = status.active_profile_id || data.active_profile_id;

  const handleMinimize = () => {
    void getCurrentWindow().minimize();
  };

  const handleClose = () => {
    void getCurrentWindow().hide();
  };

  const handlePrimaryClick = async () => {
    if (!hasServers) {
      await onImportClipboard();
      return;
    }
    if (status.state === "connected" || status.state === "connecting") {
      await onDisconnect();
    } else {
      await onConnect(activeId || undefined);
    }
  };

  const handlePing = async () => {
    setPinging(true);
    try {
      await onPingAll();
    } finally {
      setPinging(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshAllSubs();
    } finally {
      setRefreshing(false);
    }
  };

  const bgMain = "bg-[var(--md-surface)] text-[var(--md-on-surface)]";
  const headBtn =
    "bg-transparent text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)] hover:bg-[color-mix(in_srgb,var(--md-on-surface)_8%,transparent)] active:bg-[color-mix(in_srgb,var(--md-on-surface)_12%,transparent)]";

  // Determine active state props without shifting layout
  const stateConfig = (() => {
    if (!hasServers) {
      return {
        shape: "very-sunny" as const,
        fill: isDark ? "#d0bcff" : "#6750a4",
        label: "add server from clipboard",
        labelSize: "text-[22px]",
        icon: (
          <PlusCircle
            className="h-12 w-12 transition-all duration-300"
            strokeWidth={1.8}
            color={isDark ? "#381e72" : "#ffffff"}
          />
        ),
        errorText: null as string | null,
      };
    }
    if (status.state === "connected") {
      return {
        shape: connectedShape,
        fill: "#0d8f46",
        label: "connected",
        labelSize: "text-[24px]",
        icon: (
          <Power
            className="h-13 w-13 text-white transition-all duration-300"
            strokeWidth={2.2}
          />
        ),
        errorText: null as string | null,
      };
    }
    if (status.state === "error") {
      return {
        shape: "squircle" as const,
        fill: isDark ? "#f2b8b5" : "#b3261e",
        label: "error.",
        labelSize: "text-[24px]",
        icon: (
          <AlertCircle
            className="h-13 w-13 transition-all duration-300"
            strokeWidth={2.2}
            color={isDark ? "#601410" : "#ffffff"}
          />
        ),
        errorText: status.error_message || null,
      };
    }
    const isConnecting = status.state === "connecting";
    return {
      shape: "sunny" as const,
      fill: isDark ? "#ccc2dc" : "#625b71",
      label: isConnecting ? "connecting..." : "disconnected",
      labelSize: "text-[24px]",
      icon: (
        <Power
          className={cn(
            "h-13 w-13 transition-all duration-300",
            isConnecting && "animate-pulse"
          )}
          strokeWidth={2.2}
          color={isDark ? "#332d41" : "#ffffff"}
        />
      ),
      errorText: null as string | null,
    };
  })();

  const renderMainState = () => (
    <div className="relative flex h-full w-full flex-col items-center justify-center pb-5">
      <button
        onClick={handlePrimaryClick}
        title={stateConfig.errorText || undefined}
        className="group relative flex h-[150px] w-[150px] items-center justify-center cursor-pointer transition-transform duration-[350ms] ease-[cubic-bezier(0.42,1.67,0.21,0.90)] hover:scale-[1.03] active:scale-[0.94]"
      >
        <ShapeSet shape={stateConfig.shape} fill={stateConfig.fill} size={150} />
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
          {stateConfig.icon}
        </span>
      </button>

      <span
        className={cn(
          "mt-2 font-semibold tracking-tight text-center leading-tight",
          stateConfig.labelSize
        )}
      >
        <BlurText text={stateConfig.label} staggerMs={16} />
      </span>

      {/* Fixed-position uptime under connected so shape & title NEVER jump */}
      {status.state === "connected" && (
        <span className="pointer-events-none absolute bottom-4 left-0 right-0 text-center text-[14px] font-semibold opacity-70 tabular-nums">
          <BlurText text={formatDuration(uptimeSec)} perCharKey />
        </span>
      )}

      {/* Fixed-position error detail so shape & title NEVER jump */}
      {stateConfig.errorText && (
        <span className="pointer-events-none absolute bottom-3 left-5 right-5 truncate text-center text-[11px] opacity-65">
          {stateConfig.errorText}
        </span>
      )}
    </div>
  );

  return (
    <div className={cn("flex h-screen w-screen flex-col select-none overflow-hidden", bgMain)}>
      {/* Custom Frameless Top App Bar (40px) */}
      <header className="relative flex h-[40px] shrink-0 items-center justify-between px-2">
        <button
          onClick={() => setView(view === "main" ? "list" : "main")}
          className={cn(
            "z-10 flex h-8 w-8 items-center justify-center rounded-full transition-colors cursor-pointer",
            headBtn
          )}
          title={view === "list" ? "Back" : "Servers"}
        >
          <MaterialSymbol name={view === "list" ? "arrow_back" : "menu"} size={20} />
        </button>

        <div
          data-tauri-drag-region
          className="absolute inset-0 flex items-center justify-center cursor-grab active:cursor-grabbing"
        >
          <img
            src={isDark ? maligonWhiteLogo : maligonBlackLogo}
            alt="maligon."
            data-tauri-drag-region
            draggable={false}
            className="h-[22px] w-auto pointer-events-none select-none"
          />
        </div>

        <div className="z-10 flex items-center gap-0.5">
          <button
            onClick={handleMinimize}
            className={cn(
              "flex h-8 w-8 items-center justify-center rounded-full transition-colors cursor-pointer",
              headBtn
            )}
            title="Minimize"
          >
            <MaterialSymbol name="remove" size={20} />
          </button>
          <button
            onClick={handleClose}
            className={cn(
              "flex h-8 w-8 items-center justify-center rounded-full transition-colors cursor-pointer",
              headBtn
            )}
            title="Hide to Tray"
          >
            <MaterialSymbol name="close" size={20} />
          </button>
        </div>
      </header>

      {/* Main Body */}
      {view === "main" ? (
        <main
          key="main"
          className="relative flex-1 overflow-hidden px-6 animate-[md3-fade-scale_200ms_cubic-bezier(0.34,0.80,0.34,1.00)_both]"
        >
          {renderMainState()}
        </main>
      ) : (
        <main
          key="list"
          className="flex flex-1 flex-col gap-3 overflow-hidden px-3 py-2.5 animate-[md3-enter-up_350ms_cubic-bezier(0.42,1.67,0.21,0.90)_both]"
        >
          {/* M3 Floating Toolbar (48px, full pill, Surface Container Highest) */}
          <div className="mx-auto flex h-[48px] w-fit shrink-0 items-center justify-center gap-1 rounded-full bg-[var(--md-surface-container-highest)] px-2 text-[var(--md-on-surface-variant)] shadow-xs">
            <button
              onClick={onToggleTheme}
              className="flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-[color-mix(in_srgb,var(--md-on-surface)_8%,transparent)] hover:text-[var(--md-on-surface)] cursor-pointer"
              title={isDark ? "Light theme" : "Dark theme"}
            >
              <MaterialSymbol name={isDark ? "light_mode" : "dark_mode"} size={20} />
            </button>
            <button
              onClick={onOpenSettings}
              className="flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-[color-mix(in_srgb,var(--md-on-surface)_8%,transparent)] hover:text-[var(--md-on-surface)] cursor-pointer"
              title="Settings"
            >
              <MaterialSymbol name="settings" size={20} />
            </button>
            <button
              onClick={onImportClipboard}
              className="flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-[color-mix(in_srgb,var(--md-on-surface)_8%,transparent)] hover:text-[var(--md-on-surface)] cursor-pointer"
              title="Add from clipboard"
            >
              <MaterialSymbol name="add_circle" size={20} />
            </button>
            <button
              onClick={handlePing}
              disabled={pinging || !hasServers}
              className="flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-[color-mix(in_srgb,var(--md-on-surface)_8%,transparent)] hover:text-[var(--md-on-surface)] cursor-pointer disabled:opacity-40"
              title="Ping all servers"
            >
              <MaterialSymbol name="speed" size={20} className={cn(pinging && "animate-spin")} />
            </button>
            <button
              onClick={handleRefresh}
              disabled={refreshing || data.subscriptions.length === 0}
              className="flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-[color-mix(in_srgb,var(--md-on-surface)_8%,transparent)] hover:text-[var(--md-on-surface)] cursor-pointer disabled:opacity-40"
              title="Refresh subscriptions"
            >
              <MaterialSymbol name="refresh" size={20} className={cn(refreshing && "animate-spin")} />
            </button>
          </div>

          {/* M3 Expressive Segmented Server List */}
          <div className="flex flex-1 flex-col gap-[3px] overflow-y-auto">
            {!hasServers ? (
              <div className="flex h-full flex-col items-center justify-center gap-3 text-center text-sm text-[var(--md-on-surface-variant)] px-4">
                <span>Нет серверов</span>
                <button
                  onClick={onImportClipboard}
                  className="rounded-full bg-[var(--md-primary-container)] px-5 py-2.5 text-xs font-medium text-[var(--md-on-primary-container)] transition-opacity hover:opacity-90 cursor-pointer"
                >
                  Вставить из буфера
                </button>
              </div>
            ) : (
              data.profiles.map((p, idx) => {
                const isSelected = p.id === activeId;
                const total = data.profiles.length;
                const { code, cleanText } = extractFirstFlagCode(p.name);
                const dotParts = cleanText.split(/\s*·\s*/);
                const serverTitle = dotParts[0] || cleanText || p.name;
                const serverDetail =
                  dotParts.length > 1
                    ? dotParts.slice(1).join(" · ")
                    : [
                        p.protocol.toUpperCase(),
                        p.transport.transport_type !== "raw"
                          ? p.transport.transport_type.toUpperCase()
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ");

                const outerR = "22px";
                const innerR = "6px";
                const pillR = "28px";
                const cornerStyle = isSelected
                  ? {
                      borderTopLeftRadius: pillR,
                      borderTopRightRadius: pillR,
                      borderBottomLeftRadius: pillR,
                      borderBottomRightRadius: pillR,
                    }
                  : total === 1
                  ? {
                      borderTopLeftRadius: outerR,
                      borderTopRightRadius: outerR,
                      borderBottomLeftRadius: outerR,
                      borderBottomRightRadius: outerR,
                    }
                  : idx === 0
                  ? {
                      borderTopLeftRadius: outerR,
                      borderTopRightRadius: outerR,
                      borderBottomLeftRadius: innerR,
                      borderBottomRightRadius: innerR,
                    }
                  : idx === total - 1
                  ? {
                      borderTopLeftRadius: innerR,
                      borderTopRightRadius: innerR,
                      borderBottomLeftRadius: outerR,
                      borderBottomRightRadius: outerR,
                    }
                  : {
                      borderTopLeftRadius: innerR,
                      borderTopRightRadius: innerR,
                      borderBottomLeftRadius: innerR,
                      borderBottomRightRadius: innerR,
                    };

                return (
                  <button
                    key={p.id}
                    onClick={async () => {
                      await onSelectProfile(p.id);
                    }}
                    style={{
                      ...cornerStyle,
                      animationDelay: `${Math.min(idx, 8) * 26}ms`,
                    }}
                    className={cn(
                      "flex min-h-[56px] w-full shrink-0 items-center justify-between gap-3 px-4 py-2 text-left transition-[border-radius,background-color,color,transform] duration-300 ease-[cubic-bezier(0.2,0,0,1)] active:scale-[0.985] cursor-pointer animate-[md3-enter-up_350ms_cubic-bezier(0.42,1.67,0.21,0.90)_both]",
                      isSelected
                        ? "bg-[var(--md-tertiary-container)] text-[var(--md-on-tertiary-container)]"
                        : "bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)] hover:bg-[color-mix(in_srgb,var(--md-on-surface)_5%,var(--md-surface-container-high))]"
                    )}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <CircularFlag
                        code={code}
                        size={28}
                        fallback={<MaterialSymbol name="public" size={18} />}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[16px] font-medium leading-tight">
                          {serverTitle}
                        </div>
                        <div
                          className={cn(
                            "mt-0.5 truncate text-[12px] font-normal leading-tight",
                            isSelected
                              ? "text-[var(--md-on-tertiary-container)] opacity-75"
                              : "text-[var(--md-on-surface-variant)] opacity-75"
                          )}
                        >
                          {serverDetail}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {p.latency_ms !== null && (
                        <span
                          className={cn(
                            "font-mono text-[12px] font-medium tabular-nums",
                            isSelected
                              ? "text-[var(--md-on-tertiary-container)] opacity-85"
                              : "text-[var(--md-on-surface-variant)] opacity-80"
                          )}
                        >
                          {p.latency_ms} ms
                        </span>
                      )}
                      {isSelected && (
                        <MaterialSymbol name="check_circle" size={20} />
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </main>
      )}
    </div>
  );
};
