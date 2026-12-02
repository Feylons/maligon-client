import React, { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Activity,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  Edit3,
  Gauge,
  Globe,
  Link2,
  Plus,
  QrCode,
  RefreshCw,
  Route,
  Save,
  Server,
  Sliders,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { EmojiText } from "@/components/ui/emoji-text";
import { ProfileEditorDialog, createEmptyProfile } from "@/components/ProfileEditorDialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import maligonBlackLogo from "@/assets/maligon_black.png";
import maligonWhiteLogo from "@/assets/maligon_white.png";
import {
  AppPreferences,
  AppStateData,
  ConnectionStatus,
  CoreInfoBundle,
  CoreSettings,
  IpInfo,
  LogEntry,
  ProxyMode,
  RoutingMode,
  RoutingRule,
  ServerProfile,
  TrafficStats,
} from "@/types";
import { cn, formatBytes, formatSpeed } from "@/lib/utils";

type TabId = "modes" | "servers" | "routing" | "core" | "system";

interface MaligonSettingsProps {
  data: AppStateData;
  status: ConnectionStatus;
  stats: TrafficStats;
  logs: LogEntry[];
  coreInfo: CoreInfoBundle | null;
  onBack: () => Promise<void>;
  onSelectProfile: (id: string) => Promise<void>;
  onUpsertProfile: (profile: ServerProfile) => Promise<void>;
  onDeleteProfile: (id: string) => Promise<void>;
  onImportClipboard: () => Promise<void>;
  onImportText: (text: string) => Promise<void>;
  onAddSub: (url: string, name?: string) => Promise<void>;
  onRefreshSub: (subId: string) => Promise<void>;
  onDeleteSub: (subId: string) => Promise<void>;
  onExportUri: (id: string) => Promise<string>;
  onSaveCore: (core: CoreSettings, reconnect: boolean) => Promise<void>;
  onSavePreferences: (prefs: AppPreferences) => Promise<void>;
  onCheckIp: (viaProxy: boolean) => Promise<IpInfo>;
  onPreviewConfig: () => Promise<string>;
  onTestConfig: (rawJson: string) => Promise<string>;
  onUpdateXray: () => Promise<void>;
  onUpdateGeo: (source: "global" | "ru") => Promise<void>;
  onClearLogs: () => Promise<void>;
}

/** Official Material 3 Switch (52x32dp) with check/close icon inside thumb */
const M3Switch: React.FC<{ checked: boolean; onChange: (v: boolean) => void }> = ({
  checked,
  onChange,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className={cn(
      "relative inline-flex h-[32px] w-[52px] shrink-0 items-center rounded-full border-2 transition-colors duration-[200ms] ease-[cubic-bezier(0.34,0.80,0.34,1.00)] cursor-pointer",
      checked
        ? "border-primary bg-primary"
        : "border-md-outline bg-md-surface-highest"
    )}
  >
    <span
      className={cn(
        "flex items-center justify-center rounded-full transition-all duration-[350ms] ease-[cubic-bezier(0.42,1.67,0.21,0.90)]",
        checked
          ? "h-[24px] w-[24px] translate-x-[22px] bg-primary-foreground text-primary"
          : "h-[16px] w-[16px] translate-x-[6px] bg-md-outline text-md-surface-highest"
      )}
    >
      {checked ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : null}
    </span>
  </button>
);

/** M3 Expressive Grouped List Item rounding helper */
function groupItemShape(idx: number, total: number): string {
  if (total <= 1) return "rounded-[20px]";
  if (idx === 0) return "rounded-t-[20px] rounded-b-[4px]";
  if (idx === total - 1) return "rounded-b-[20px] rounded-t-[4px]";
  return "rounded-[4px]";
}

export const MaligonSettings: React.FC<MaligonSettingsProps> = ({
  data,
  status,
  stats,
  logs,
  coreInfo,
  onBack,
  onSelectProfile,
  onUpsertProfile,
  onDeleteProfile,
  onImportClipboard,
  onImportText,
  onAddSub,
  onRefreshSub,
  onDeleteSub,
  onExportUri,
  onSaveCore,
  onSavePreferences,
  onCheckIp,
  onPreviewConfig,
  onTestConfig,
  onUpdateXray,
  onUpdateGeo,
  onClearLogs,
}) => {
  const [tab, setTab] = useState<TabId>("modes");
  const [coreDraft, setCoreDraft] = useState<CoreSettings>(() => structuredClone(data.core));
  const [prefsDraft, setPrefsDraft] = useState<AppPreferences>(() => structuredClone(data.preferences));
  const [ipInfo, setIpInfo] = useState<IpInfo | null>(null);
  const [ipLoading, setIpLoading] = useState(false);

  const [editingProfile, setEditingProfile] = useState<ServerProfile | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [subUrl, setSubUrl] = useState("");
  const [subName, setSubName] = useState("");
  const [subModalOpen, setSubModalOpen] = useState(false);
  const [uriModalOpen, setUriModalOpen] = useState(false);
  const [uriText, setUriText] = useState("");
  const [qrUri, setQrUri] = useState<string | null>(null);
  const [qrTitle, setQrTitle] = useState("");

  const [previewJson, setPreviewJson] = useState("");
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  useEffect(() => {
    setCoreDraft(structuredClone(data.core));
  }, [data.core]);

  useEffect(() => {
    setPrefsDraft(structuredClone(data.preferences));
  }, [data.preferences]);

  useEffect(() => {
    if (tab === "core") {
      onPreviewConfig().then(setPreviewJson).catch(() => {});
    }
  }, [tab, data.core, onPreviewConfig]);

  const isDark = data.preferences.theme === "dark";
  const isRu = data.preferences.language === "ru";

  const fieldCls =
    "w-full rounded-[12px] border border-md-outline-variant bg-md-surface-lowest px-3.5 py-2.5 text-xs text-foreground outline-none transition-colors focus:border-primary";
  const filledBtn =
    "inline-flex items-center justify-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs text-primary-foreground transition-opacity hover:opacity-90 cursor-pointer disabled:opacity-40";
  const tonalBtn =
    "inline-flex items-center justify-center gap-1.5 rounded-full bg-md-secondary-container px-4 py-2 text-xs text-md-on-secondary-container transition-opacity hover:opacity-90 cursor-pointer disabled:opacity-40";
  const outlinedBtn =
    "inline-flex items-center justify-center gap-1.5 rounded-full border border-md-outline px-3.5 py-1.5 text-xs text-primary transition-colors hover:bg-primary/10 cursor-pointer disabled:opacity-40";

  const navItems: { id: TabId; label: string; icon: React.ReactNode }[] = [
    { id: "modes", label: isRu ? "Режимы" : "Modes", icon: <Activity className="h-[18px] w-[18px]" /> },
    { id: "servers", label: isRu ? "Серверы" : "Servers", icon: <Server className="h-[18px] w-[18px]" /> },
    { id: "routing", label: isRu ? "Правила" : "Routing", icon: <Route className="h-[18px] w-[18px]" /> },
    { id: "core", label: isRu ? "Ядро" : "Core", icon: <Cpu className="h-[18px] w-[18px]" /> },
    { id: "system", label: isRu ? "Система" : "System", icon: <Sliders className="h-[18px] w-[18px]" /> },
  ];

  const handleModeSwitch = async (routingMode: RoutingMode, proxyMode: ProxyMode) => {
    const next = { ...coreDraft, routing_mode: routingMode, proxy_mode: proxyMode };
    setCoreDraft(next);
    await onSaveCore(next, true);
  };

  const handleIpCheck = async (viaProxy: boolean) => {
    setIpLoading(true);
    try {
      const res = await onCheckIp(viaProxy);
      setIpInfo(res);
    } finally {
      setIpLoading(false);
    }
  };

  const addCustomRule = () => {
    const r: RoutingRule = {
      id: crypto.randomUUID(),
      name: isRu ? "Новое правило" : "New Rule",
      enabled: true,
      outbound_tag: "proxy",
      domain: [],
      ip: [],
      port: "",
      network: "",
      protocol: [],
      process: [],
    };
    setCoreDraft({ ...coreDraft, routing_rules: [r, ...coreDraft.routing_rules] });
  };

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-md-surface text-foreground select-none">
      {/* M3 Top App Bar */}
      <header className="relative flex h-[48px] shrink-0 items-center justify-between px-2">
        <button
          onClick={onBack}
          className="z-10 flex h-[36px] items-center gap-1.5 rounded-full bg-md-surface-high px-3.5 text-xs text-foreground transition-colors hover:bg-md-surface-highest cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{isRu ? "Назад" : "Back"}</span>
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
            className="h-[18px] w-auto pointer-events-none"
          />
        </div>

        <div className="z-10 flex items-center gap-1.5">
          <button
            onClick={() => void getCurrentWindow().minimize()}
            className="flex h-[32px] w-[32px] items-center justify-center rounded-full bg-md-surface-high text-foreground transition-colors hover:bg-md-surface-highest cursor-pointer"
          >
            <span className="text-[22px] leading-none mb-0.5">-</span>
          </button>
          <button
            onClick={() => void getCurrentWindow().hide()}
            className="flex h-[32px] w-[32px] items-center justify-center rounded-full bg-md-surface-high text-foreground transition-colors hover:bg-md-surface-highest cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main Scrollable Content */}
      <main
        key={tab}
        className="flex-1 overflow-y-auto px-4 pb-4 pt-1 space-y-4 animate-[md3-fade-scale_200ms_cubic-bezier(0.34,0.80,0.34,1.00)_both]"
      >
        {/* TAB 1: MODES & STATUS */}
        {tab === "modes" && (
          <>
            <section className="space-y-2">
              <div className="px-1 text-[11px] uppercase tracking-wider text-muted-foreground">
                {isRu ? "Перехват трафика" : "Traffic Mode"}
              </div>
              {/* M3 Segmented Button Group */}
              <div className="grid grid-cols-3 overflow-hidden rounded-full border border-md-outline divide-x divide-md-outline">
                {(
                  [
                    { id: "system_proxy", label: isRu ? "Системный" : "Sys Proxy" },
                    { id: "tun", label: "TUN" },
                    { id: "manual", label: isRu ? "Порты" : "Ports" },
                  ] as const
                ).map((m) => {
                  const active = coreDraft.proxy_mode === m.id;
                  return (
                    <button
                      key={m.id}
                      onClick={() => handleModeSwitch(coreDraft.routing_mode, m.id)}
                      className={cn(
                        "flex items-center justify-center gap-1.5 py-2.5 px-2 text-xs transition-colors cursor-pointer",
                        active
                          ? "bg-md-secondary-container text-md-on-secondary-container"
                          : "bg-transparent text-foreground hover:bg-md-surface-high"
                      )}
                    >
                      {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="space-y-2">
              <div className="px-1 text-[11px] uppercase tracking-wider text-muted-foreground">
                {isRu ? "Маршрутизация" : "Routing Mode"}
              </div>
              <div className="grid grid-cols-3 overflow-hidden rounded-full border border-md-outline divide-x divide-md-outline">
                {(
                  [
                    { id: "rule", label: isRu ? "По правилам" : "Rule" },
                    { id: "global", label: isRu ? "Весь трафик" : "Global" },
                    { id: "direct", label: isRu ? "Напрямую" : "Direct" },
                  ] as const
                ).map((m) => {
                  const active = coreDraft.routing_mode === m.id;
                  return (
                    <button
                      key={m.id}
                      onClick={() => handleModeSwitch(m.id, coreDraft.proxy_mode)}
                      className={cn(
                        "flex items-center justify-center gap-1.5 py-2.5 px-2 text-xs transition-colors cursor-pointer",
                        active
                          ? "bg-md-secondary-container text-md-on-secondary-container"
                          : "bg-transparent text-foreground hover:bg-md-surface-high"
                      )}
                    >
                      {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* M3 Expressive Grouped List: Traffic & Ports */}
            <section className="space-y-2">
              <div className="px-1 text-[11px] uppercase tracking-wider text-muted-foreground">
                {isRu ? "Сессия и сеть" : "Session & Network"}
              </div>
              <div className="space-y-[2px]">
                <div className={cn("flex items-center justify-between bg-md-surface-container px-4 py-3.5", groupItemShape(0, 3))}>
                  <div>
                    <div className="text-sm">↓ Download</div>
                    <div className="text-[11px] text-muted-foreground tabular-nums">
                      {formatBytes(stats.total_download)}
                    </div>
                  </div>
                  <div className="text-sm text-primary tabular-nums">
                    {formatSpeed(stats.download_bps)}
                  </div>
                </div>
                <div className={cn("flex items-center justify-between bg-md-surface-container px-4 py-3.5", groupItemShape(1, 3))}>
                  <div>
                    <div className="text-sm">↑ Upload</div>
                    <div className="text-[11px] text-muted-foreground tabular-nums">
                      {formatBytes(stats.total_upload)}
                    </div>
                  </div>
                  <div className="text-sm text-primary tabular-nums">
                    {formatSpeed(stats.upload_bps)}
                  </div>
                </div>
                <div className={cn("flex items-center justify-between bg-md-surface-container px-4 py-3.5", groupItemShape(2, 3))}>
                  <span className="text-sm">{isRu ? "Локальные порты" : "Local Ports"}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    SOCKS :{status.socks_port} · HTTP :{status.http_port}
                  </span>
                </div>
              </div>
            </section>

            <section className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <span className="text-[11px] uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Globe className="h-3.5 w-3.5" />
                  {isRu ? "Проверка IP" : "IP Check"}
                </span>
                <div className="flex gap-2">
                  <button
                    disabled={status.state !== "connected" || ipLoading}
                    onClick={() => handleIpCheck(true)}
                    className={tonalBtn}
                  >
                    {isRu ? "Через VPN" : "Via VPN"}
                  </button>
                  <button
                    disabled={ipLoading}
                    onClick={() => handleIpCheck(false)}
                    className={outlinedBtn}
                  >
                    {isRu ? "Напрямую" : "Direct"}
                  </button>
                </div>
              </div>
              {ipInfo && (
                <div className="flex items-center justify-between rounded-[20px] bg-md-surface-container px-4 py-3.5">
                  <div>
                    <div className="text-sm text-primary tabular-nums">{ipInfo.ip}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {[ipInfo.country, ipInfo.city, ipInfo.isp].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                  <span className="rounded-full bg-md-primary-container px-3 py-1 text-xs text-md-on-primary-container tabular-nums">
                    {ipInfo.latency_ms} ms
                  </span>
                </div>
              )}
            </section>
          </>
        )}

        {/* TAB 2: SERVERS & SUBSCRIPTIONS */}
        {tab === "servers" && (
          <>
            <div className="flex flex-wrap gap-2">
              <button onClick={onImportClipboard} className={filledBtn}>
                <Plus className="h-3.5 w-3.5" />
                {isRu ? "Из буфера" : "Clipboard"}
              </button>
              <button onClick={() => setSubModalOpen(true)} className={tonalBtn}>
                <Link2 className="h-3.5 w-3.5" />
                {isRu ? "Подписка" : "Sub URL"}
              </button>
              <button onClick={() => setUriModalOpen(true)} className={tonalBtn}>
                <Plus className="h-3.5 w-3.5" />
                URI
              </button>
              <button
                onClick={() => {
                  setEditingProfile(createEmptyProfile());
                  setEditorOpen(true);
                }}
                className={outlinedBtn}
              >
                <Edit3 className="h-3.5 w-3.5" />
                {isRu ? "Вручную" : "Manual"}
              </button>
            </div>

            {data.subscriptions.length > 0 && (
              <div className="space-y-[2px]">
                {data.subscriptions.map((sub, idx) => {
                  const used = (sub.upload_bytes || 0) + (sub.download_bytes || 0);
                  return (
                    <div
                      key={sub.id}
                      className={cn(
                        "flex items-center justify-between gap-2 bg-md-surface-container px-4 py-3",
                        groupItemShape(idx, data.subscriptions.length)
                      )}
                    >
                      <div className="min-w-0">
                        <div className="text-sm truncate">
                          <EmojiText text={sub.name} />
                        </div>
                        <div className="text-[11px] text-muted-foreground tabular-nums truncate">
                          {formatBytes(used)}
                          {sub.total_bytes ? ` / ${formatBytes(sub.total_bytes)}` : ""}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          onClick={() => onRefreshSub(sub.id)}
                          className="p-2 rounded-full bg-md-surface-high hover:bg-md-surface-highest cursor-pointer"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => onDeleteSub(sub.id)}
                          className="p-2 rounded-full bg-md-error-container text-md-on-error-container cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="space-y-2">
              {data.profiles.map((p) => {
                const active = p.id === (status.active_profile_id || data.active_profile_id);
                return (
                  <div
                    key={p.id}
                    onClick={() => onSelectProfile(p.id)}
                    className={cn(
                      "flex items-center justify-between gap-2 px-4 py-3 transition-colors cursor-pointer",
                      active
                        ? "bg-[#7d5260] text-white rounded-[16px]"
                        : "bg-md-surface-container text-foreground rounded-full hover:bg-md-surface-high"
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm truncate">
                        <EmojiText text={p.name} />
                      </div>
                      <div className="text-[11px] opacity-70 uppercase truncate">
                        {p.protocol} · {p.transport.transport_type} · {p.address}:{p.port}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => {
                          setEditingProfile(p);
                          setEditorOpen(true);
                        }}
                        className="p-1.5 rounded-full hover:bg-black/15 cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={async () => {
                          const uri = await onExportUri(p.id);
                          setQrUri(uri);
                          setQrTitle(p.name);
                        }}
                        className="p-1.5 rounded-full hover:bg-black/15 cursor-pointer"
                      >
                        <QrCode className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => onDeleteProfile(p.id)}
                        className="p-1.5 rounded-full hover:bg-black/15 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* TAB 3: ROUTING & DNS */}
        {tab === "routing" && (
          <>
            <div className="flex items-center justify-between">
              <button onClick={addCustomRule} className={tonalBtn}>
                <Plus className="h-3.5 w-3.5" />
                {isRu ? "Добавить правило" : "Add Rule"}
              </button>
              <button onClick={() => onSaveCore(coreDraft, true)} className={filledBtn}>
                <Save className="h-3.5 w-3.5" />
                {isRu ? "Применить" : "Apply"}
              </button>
            </div>

            <div className="space-y-[2px]">
              {coreDraft.routing_rules.map((rule, idx) => (
                <div
                  key={rule.id}
                  className={cn(
                    "bg-md-surface-container p-3.5 space-y-2.5",
                    groupItemShape(idx, coreDraft.routing_rules.length)
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <M3Switch
                        checked={rule.enabled}
                        onChange={(v) => {
                          const next = [...coreDraft.routing_rules];
                          next[idx] = { ...next[idx], enabled: v };
                          setCoreDraft({ ...coreDraft, routing_rules: next });
                        }}
                      />
                      <input
                        className={cn(fieldCls, "py-1.5")}
                        value={rule.name}
                        onChange={(e) => {
                          const next = [...coreDraft.routing_rules];
                          next[idx] = { ...next[idx], name: e.target.value };
                          setCoreDraft({ ...coreDraft, routing_rules: next });
                        }}
                      />
                    </div>
                    <select
                      className={cn(fieldCls, "w-24 py-1.5")}
                      value={rule.outbound_tag}
                      onChange={(e) => {
                        const next = [...coreDraft.routing_rules];
                        next[idx] = { ...next[idx], outbound_tag: e.target.value };
                        setCoreDraft({ ...coreDraft, routing_rules: next });
                      }}
                    >
                      <option value="proxy">proxy</option>
                      <option value="direct">direct</option>
                      <option value="block">block</option>
                    </select>
                    <button
                      onClick={() =>
                        setCoreDraft({
                          ...coreDraft,
                          routing_rules: coreDraft.routing_rules.filter((_, i) => i !== idx),
                        })
                      }
                      className="p-2 rounded-full hover:bg-md-surface-high cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      className={cn(fieldCls, "py-1.5 text-[11px]")}
                      placeholder="geosite:youtube, domain:ru"
                      value={rule.domain.join(", ")}
                      onChange={(e) => {
                        const next = [...coreDraft.routing_rules];
                        next[idx] = {
                          ...next[idx],
                          domain: e.target.value.split(",").map((s) => s.trim()).filter(Boolean),
                        };
                        setCoreDraft({ ...coreDraft, routing_rules: next });
                      }}
                    />
                    <input
                      className={cn(fieldCls, "py-1.5 text-[11px]")}
                      placeholder="geoip:private, discord.exe"
                      value={rule.ip.join(", ")}
                      onChange={(e) => {
                        const next = [...coreDraft.routing_rules];
                        next[idx] = {
                          ...next[idx],
                          ip: e.target.value.split(",").map((s) => s.trim()).filter(Boolean),
                        };
                        setCoreDraft({ ...coreDraft, routing_rules: next });
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-[2px]">
              <div className={cn("flex items-center justify-between bg-md-surface-container px-4 py-3", groupItemShape(0, 3))}>
                <div>
                  <div className="text-sm">Xray DNS</div>
                  <div className="text-[11px] text-muted-foreground">DoH / UDP Resolver</div>
                </div>
                <M3Switch
                  checked={coreDraft.dns.enabled}
                  onChange={(v) =>
                    setCoreDraft({ ...coreDraft, dns: { ...coreDraft.dns, enabled: v } })
                  }
                />
              </div>
              <div className={cn("flex items-center justify-between bg-md-surface-container px-4 py-3", groupItemShape(1, 3))}>
                <div>
                  <div className="text-sm">FakeDNS</div>
                  <div className="text-[11px] text-muted-foreground">198.18.0.0/15</div>
                </div>
                <M3Switch
                  checked={coreDraft.dns.use_fakedns}
                  onChange={(v) =>
                    setCoreDraft({ ...coreDraft, dns: { ...coreDraft.dns, use_fakedns: v } })
                  }
                />
              </div>
              <div className={cn("flex flex-wrap gap-2 bg-md-surface-container px-4 py-3", groupItemShape(2, 3))}>
                <button
                  disabled={busyAction === "geo"}
                  onClick={async () => {
                    setBusyAction("geo");
                    try {
                      await onUpdateGeo("global");
                    } finally {
                      setBusyAction(null);
                    }
                  }}
                  className={tonalBtn}
                >
                  <Download className="h-3.5 w-3.5" />
                  GeoIP / GeoSite (Global)
                </button>
                <button
                  disabled={busyAction === "geo"}
                  onClick={async () => {
                    setBusyAction("geo");
                    try {
                      await onUpdateGeo("ru");
                    } finally {
                      setBusyAction(null);
                    }
                  }}
                  className={outlinedBtn}
                >
                  <Download className="h-3.5 w-3.5" />
                  RU Freedom
                </button>
              </div>
            </div>
          </>
        )}

        {/* TAB 4: CORE, FRAGMENT, MUX, RAW JSON */}
        {tab === "core" && (
          <>
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">
                {coreInfo?.core.version || "Xray-core"}
              </span>
              <button onClick={() => onSaveCore(coreDraft, true)} className={filledBtn}>
                <Save className="h-3.5 w-3.5" />
                {isRu ? "Применить" : "Apply"}
              </button>
            </div>

            <div className="rounded-[20px] bg-md-surface-container p-4 grid grid-cols-3 gap-2.5">
              <div>
                <div className="text-[11px] text-muted-foreground mb-1">SOCKS5</div>
                <input
                  type="number"
                  className={cn(fieldCls, "tabular-nums")}
                  value={coreDraft.socks_port}
                  onChange={(e) =>
                    setCoreDraft({ ...coreDraft, socks_port: Number(e.target.value) || 10808 })
                  }
                />
              </div>
              <div>
                <div className="text-[11px] text-muted-foreground mb-1">HTTP</div>
                <input
                  type="number"
                  className={cn(fieldCls, "tabular-nums")}
                  value={coreDraft.http_port}
                  onChange={(e) =>
                    setCoreDraft({ ...coreDraft, http_port: Number(e.target.value) || 10809 })
                  }
                />
              </div>
              <div>
                <div className="text-[11px] text-muted-foreground mb-1">TUN MTU</div>
                <input
                  type="number"
                  className={cn(fieldCls, "tabular-nums")}
                  value={coreDraft.tun.mtu}
                  onChange={(e) =>
                    setCoreDraft({
                      ...coreDraft,
                      tun: { ...coreDraft.tun, mtu: Number(e.target.value) || 1500 },
                    })
                  }
                />
              </div>
            </div>

            <div className="space-y-[2px]">
              {[
                {
                  title: "Allow LAN",
                  sub: "0.0.0.0 inbound binding",
                  val: coreDraft.allow_lan,
                  set: (v: boolean) => setCoreDraft({ ...coreDraft, allow_lan: v }),
                },
                {
                  title: "Sniffing",
                  sub: "HTTP / TLS / QUIC domain sniffing",
                  val: coreDraft.sniffing_enabled,
                  set: (v: boolean) => setCoreDraft({ ...coreDraft, sniffing_enabled: v }),
                },
                {
                  title: "TLS Fragment (Anti-DPI)",
                  sub: `${coreDraft.fragment.packets} · ${coreDraft.fragment.length}`,
                  val: coreDraft.fragment.enabled,
                  set: (v: boolean) =>
                    setCoreDraft({
                      ...coreDraft,
                      fragment: { ...coreDraft.fragment, enabled: v },
                    }),
                },
                {
                  title: "Mux",
                  sub: `Concurrency ${coreDraft.mux_default.concurrency}`,
                  val: coreDraft.mux_default.enabled,
                  set: (v: boolean) =>
                    setCoreDraft({
                      ...coreDraft,
                      mux_default: { ...coreDraft.mux_default, enabled: v },
                    }),
                },
              ].map((row, idx, arr) => (
                <div
                  key={row.title}
                  className={cn(
                    "flex items-center justify-between bg-md-surface-container px-4 py-3",
                    groupItemShape(idx, arr.length)
                  )}
                >
                  <div>
                    <div className="text-sm">{row.title}</div>
                    <div className="text-[11px] text-muted-foreground">{row.sub}</div>
                  </div>
                  <M3Switch checked={row.val} onChange={row.set} />
                </div>
              ))}
            </div>

            <div className="rounded-[20px] bg-md-surface-container p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3 text-xs">
                  <M3Switch
                    checked={coreDraft.use_raw_config_override}
                    onChange={(v) =>
                      setCoreDraft({
                        ...coreDraft,
                        use_raw_config_override: v,
                        raw_config_override:
                          v && !coreDraft.raw_config_override.trim()
                            ? previewJson
                            : coreDraft.raw_config_override,
                      })
                    }
                  />
                  <span>Raw config.json</span>
                </div>
                <div className="flex gap-1.5">
                  <button
                    onClick={async () => {
                      const target = coreDraft.use_raw_config_override
                        ? coreDraft.raw_config_override
                        : previewJson;
                      try {
                        const msg = await onTestConfig(target);
                        setTestResult({ ok: true, msg });
                      } catch (e) {
                        setTestResult({ ok: false, msg: String(e) });
                      }
                    }}
                    className={tonalBtn}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Test
                  </button>
                  <button
                    disabled={busyAction === "xray"}
                    onClick={async () => {
                      setBusyAction("xray");
                      try {
                        await onUpdateXray();
                      } finally {
                        setBusyAction(null);
                      }
                    }}
                    className={outlinedBtn}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Update
                  </button>
                </div>
              </div>

              {testResult && (
                <div
                  className={cn(
                    "rounded-[12px] p-2.5 text-[11px] font-mono whitespace-pre-wrap",
                    testResult.ok
                      ? "bg-[#0d8f46]/20 text-emerald-300"
                      : "bg-md-error-container text-md-on-error-container"
                  )}
                >
                  {testResult.msg}
                </div>
              )}

              <textarea
                className={cn(fieldCls, "min-h-[160px] font-mono text-[11px]")}
                readOnly={!coreDraft.use_raw_config_override}
                value={coreDraft.use_raw_config_override ? coreDraft.raw_config_override : previewJson}
                onChange={(e) => setCoreDraft({ ...coreDraft, raw_config_override: e.target.value })}
              />
            </div>
          </>
        )}

        {/* TAB 5: SYSTEM, PING, SUBSCRIPTIONS & LOGS */}
        {tab === "system" && (
          <>
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] uppercase tracking-wider text-muted-foreground">
                {isRu ? "Система и поведение" : "System & Behavior"}
              </span>
              <button onClick={() => onSavePreferences(prefsDraft)} className={filledBtn}>
                <Save className="h-3.5 w-3.5" />
                {isRu ? "Сохранить" : "Save"}
              </button>
            </div>

            <div className="rounded-[20px] bg-md-surface-container p-4 grid grid-cols-2 gap-2.5">
              <div>
                <div className="text-[11px] text-muted-foreground mb-1">
                  {isRu ? "Язык" : "Language"}
                </div>
                <select
                  className={fieldCls}
                  value={prefsDraft.language}
                  onChange={(e) =>
                    setPrefsDraft({ ...prefsDraft, language: e.target.value as "ru" | "en" })
                  }
                >
                  <option value="ru">Русский</option>
                  <option value="en">English</option>
                </select>
              </div>
              <div>
                <div className="text-[11px] text-muted-foreground mb-1">
                  {isRu ? "Тема" : "Theme"}
                </div>
                <select
                  className={fieldCls}
                  value={prefsDraft.theme}
                  onChange={(e) =>
                    setPrefsDraft({ ...prefsDraft, theme: e.target.value as "dark" | "light" })
                  }
                >
                  <option value="dark">Dark</option>
                  <option value="light">Light</option>
                </select>
              </div>
            </div>

            <div className="space-y-[2px]">
              {[
                {
                  title: isRu ? "Автозапуск с Windows" : "Launch with Windows",
                  val: prefsDraft.autostart,
                  set: (v: boolean) => setPrefsDraft({ ...prefsDraft, autostart: v }),
                },
                {
                  title: isRu ? "Автоподключение при старте" : "Auto-connect on launch",
                  val: prefsDraft.auto_connect,
                  set: (v: boolean) => setPrefsDraft({ ...prefsDraft, auto_connect: v }),
                },
                {
                  title: isRu ? "Запускать свёрнутым в трей" : "Start minimized",
                  val: prefsDraft.start_minimized,
                  set: (v: boolean) => setPrefsDraft({ ...prefsDraft, start_minimized: v }),
                },
              ].map((row, idx, arr) => (
                <div
                  key={row.title}
                  className={cn(
                    "flex items-center justify-between bg-md-surface-container px-4 py-3",
                    groupItemShape(idx, arr.length)
                  )}
                >
                  <span className="text-sm">{row.title}</span>
                  <M3Switch checked={row.val} onChange={row.set} />
                </div>
              ))}
            </div>

            {/* PING (Happ-style) */}
            <section className="space-y-2">
              <div className="px-1 text-[11px] uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Gauge className="h-3.5 w-3.5" />
                {isRu ? "Пинг (как в Happ)" : "Ping Settings"}
              </div>
              <div className="space-y-[2px]">
                <div className={cn("bg-md-surface-container p-4 space-y-2.5", groupItemShape(0, 2))}>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <div className="text-[11px] text-muted-foreground mb-1">
                        {isRu ? "Метод" : "Method"}
                      </div>
                      <select
                        className={fieldCls}
                        value={prefsDraft.ping_method || "tcp"}
                        onChange={(e) =>
                          setPrefsDraft({
                            ...prefsDraft,
                            ping_method: e.target.value as "tcp" | "url",
                          })
                        }
                      >
                        <option value="tcp">TCP Connect</option>
                        <option value="url">URL Test (HTTP 204)</option>
                      </select>
                    </div>
                    <div>
                      <div className="text-[11px] text-muted-foreground mb-1">
                        {isRu ? "Таймаут (мс)" : "Timeout (ms)"}
                      </div>
                      <input
                        type="number"
                        className={cn(fieldCls, "tabular-nums")}
                        value={prefsDraft.ping_timeout_ms || 3000}
                        onChange={(e) =>
                          setPrefsDraft({
                            ...prefsDraft,
                            ping_timeout_ms: Number(e.target.value) || 3000,
                          })
                        }
                      />
                    </div>
                  </div>

                  <div>
                    <div className="text-[11px] text-muted-foreground mb-1">URL</div>
                    <input
                      className={cn(fieldCls, "text-[11px]")}
                      value={prefsDraft.ping_test_url}
                      onChange={(e) =>
                        setPrefsDraft({ ...prefsDraft, ping_test_url: e.target.value })
                      }
                    />
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {[
                        { label: "gstatic 204", url: "https://www.gstatic.com/generate_204" },
                        { label: "cloudflare", url: "https://cp.cloudflare.com/" },
                        { label: "firefox", url: "http://detectportal.firefox.com/success.txt" },
                      ].map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() =>
                            setPrefsDraft({ ...prefsDraft, ping_test_url: preset.url })
                          }
                          className={cn(
                            "rounded-full px-3 py-1 text-[11px] transition-colors cursor-pointer",
                            prefsDraft.ping_test_url === preset.url
                              ? "bg-md-secondary-container text-md-on-secondary-container"
                              : "bg-md-surface-high text-muted-foreground hover:text-foreground"
                          )}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className={cn("flex items-center justify-between bg-md-surface-container px-4 py-3", groupItemShape(1, 2))}>
                  <span className="text-sm">
                    {isRu ? "Автовыбор лучшего сервера" : "Auto-select fastest"}
                  </span>
                  <M3Switch
                    checked={!!prefsDraft.auto_select_fastest}
                    onChange={(v) => setPrefsDraft({ ...prefsDraft, auto_select_fastest: v })}
                  />
                </div>
              </div>
            </section>

            {/* SUBSCRIPTIONS */}
            <section className="space-y-2">
              <div className="px-1 text-[11px] uppercase tracking-wider text-muted-foreground">
                {isRu ? "Подписки" : "Subscriptions"}
              </div>
              <div className="space-y-[2px]">
                <div className={cn("bg-md-surface-container p-4", groupItemShape(0, 2))}>
                  <div className="text-[11px] text-muted-foreground mb-1">User-Agent</div>
                  <select
                    className={fieldCls}
                    value={prefsDraft.sub_user_agent || "MaligonVPN/1.0"}
                    onChange={(e) =>
                      setPrefsDraft({ ...prefsDraft, sub_user_agent: e.target.value })
                    }
                  >
                    <option value="MaligonVPN/1.0">MaligonVPN/1.0</option>
                    <option value="Happ/1.0">Happ/1.0</option>
                    <option value="v2rayNG/1.9.0">v2rayNG/1.9.0</option>
                    <option value="ClashMetaForAndroid/2.10">ClashMetaForAndroid</option>
                  </select>
                </div>
                <div className={cn("flex items-center justify-between bg-md-surface-container px-4 py-3", groupItemShape(1, 2))}>
                  <span className="text-sm">
                    {isRu ? "Обновлять подписки при старте" : "Update on launch"}
                  </span>
                  <M3Switch
                    checked={!!prefsDraft.sub_auto_update_on_start}
                    onChange={(v) =>
                      setPrefsDraft({ ...prefsDraft, sub_auto_update_on_start: v })
                    }
                  />
                </div>
              </div>
            </section>

            {/* LOGS */}
            <section className="rounded-[20px] bg-md-surface-container p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs flex items-center gap-1.5 text-muted-foreground">
                  <Terminal className="h-3.5 w-3.5" />
                  Xray Logs
                </span>
                <div className="flex gap-1.5">
                  <button
                    onClick={() =>
                      navigator.clipboard.writeText(
                        logs.map((l) => `[${l.timestamp}] [${l.level}] ${l.message}`).join("\n")
                      )
                    }
                    className={tonalBtn}
                  >
                    <Copy className="h-3 w-3" />
                    Copy
                  </button>
                  <button onClick={onClearLogs} className={outlinedBtn}>
                    {isRu ? "Очистить" : "Clear"}
                  </button>
                </div>
              </div>
              <div className="h-40 overflow-y-auto rounded-[12px] bg-md-surface-lowest p-3 font-mono text-[11px] space-y-1">
                {logs
                  .slice(-150)
                  .reverse()
                  .map((l) => (
                    <div key={l.id} className="break-all leading-snug">
                      <span className="opacity-50 mr-1.5">{l.timestamp}</span>
                      <span
                        className={cn(
                          "mr-1.5 uppercase",
                          l.level === "error"
                            ? "text-red-400"
                            : l.level === "warning"
                            ? "text-amber-400"
                            : "text-emerald-400"
                        )}
                      >
                        {l.level}
                      </span>
                      <span>{l.message}</span>
                    </div>
                  ))}
              </div>
            </section>
          </>
        )}
      </main>

      {/* Official M3 Bottom Navigation Bar */}
      <nav className="grid h-[68px] shrink-0 grid-cols-5 bg-md-surface-container px-2 border-t border-md-outline-variant/40">
        {navItems.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className="flex flex-col items-center justify-center gap-1 cursor-pointer group"
            >
              <span
                className={cn(
                  "flex h-[32px] w-[56px] items-center justify-center rounded-full transition-all duration-[350ms] ease-[cubic-bezier(0.42,1.67,0.21,0.90)]",
                  active
                    ? "bg-md-secondary-container text-md-on-secondary-container"
                    : "text-muted-foreground group-hover:bg-md-surface-highest"
                )}
              >
                {item.icon}
              </span>
              <span
                className={cn(
                  "text-[11px] leading-none transition-colors",
                  active ? "text-foreground" : "text-muted-foreground"
                )}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Modals */}
      <ProfileEditorDialog
        profile={editingProfile}
        open={editorOpen}
        onOpenChange={setEditorOpen}
        onSave={onUpsertProfile}
        language={data.preferences.language}
      />

      <Dialog open={subModalOpen} onOpenChange={setSubModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{isRu ? "Добавить подписку" : "Add Subscription"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <input
              className={fieldCls}
              placeholder="https://..."
              value={subUrl}
              onChange={(e) => setSubUrl(e.target.value)}
            />
            <input
              className={fieldCls}
              placeholder={isRu ? "Название (необязательно)" : "Name (optional)"}
              value={subName}
              onChange={(e) => setSubName(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => setSubModalOpen(false)} className={outlinedBtn}>
                {isRu ? "Отмена" : "Cancel"}
              </button>
              <button
                onClick={async () => {
                  if (!subUrl.trim()) return;
                  await onAddSub(subUrl.trim(), subName.trim() || undefined);
                  setSubUrl("");
                  setSubName("");
                  setSubModalOpen(false);
                }}
                className={filledBtn}
              >
                {isRu ? "Добавить" : "Add"}
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={uriModalOpen} onOpenChange={setUriModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>URI / Base64</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <textarea
              className={cn(fieldCls, "min-h-[120px] font-mono")}
              placeholder="vless://...&#10;vmess://..."
              value={uriText}
              onChange={(e) => setUriText(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => setUriModalOpen(false)} className={outlinedBtn}>
                {isRu ? "Отмена" : "Cancel"}
              </button>
              <button
                onClick={async () => {
                  if (!uriText.trim()) return;
                  await onImportText(uriText.trim());
                  setUriText("");
                  setUriModalOpen(false);
                }}
                className={filledBtn}
              >
                {isRu ? "Импорт" : "Import"}
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!qrUri} onOpenChange={(v) => !v && setQrUri(null)}>
        <DialogContent className="max-w-xs">
          <DialogHeader>
            <DialogTitle>{qrTitle}</DialogTitle>
          </DialogHeader>
          {qrUri && (
            <div className="flex flex-col items-center gap-3 py-2">
              <div className="rounded-2xl bg-white p-3">
                <QRCodeSVG value={qrUri} size={190} />
              </div>
              <button
                onClick={() => navigator.clipboard.writeText(qrUri)}
                className={cn(filledBtn, "w-full")}
              >
                {isRu ? "Копировать ссылку" : "Copy URI"}
              </button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};
