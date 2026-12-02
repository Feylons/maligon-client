import React, { useEffect, useState } from "react";
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Globe,
  Power,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import { EmojiText } from "@/components/ui/emoji-text";
import {
  AppStateData,
  ConnectionStatus,
  IpInfo,
  ProxyMode,
  RoutingMode,
  ServerProfile,
  TrafficStats,
} from "@/types";
import { cn, formatBytes, formatDuration, formatSpeed } from "@/lib/utils";
import { translations } from "@/lib/i18n";

interface HomeViewProps {
  data: AppStateData;
  status: ConnectionStatus;
  stats: TrafficStats;
  speedHistory: { up: number; down: number }[];
  onConnect: (profileId?: string) => Promise<void>;
  onDisconnect: () => Promise<void>;
  onSelectProfile: (profileId: string) => Promise<void>;
  onSelectFastest: () => Promise<void>;
  onUpdateModes: (routingMode: RoutingMode, proxyMode: ProxyMode) => Promise<void>;
  onCheckIp: (viaProxy: boolean) => Promise<IpInfo>;
  onTestLatency: () => Promise<number>;
  onRelaunchAdmin: () => Promise<void>;
  onNavigateProfiles: () => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  data,
  status,
  stats,
  speedHistory,
  onConnect,
  onDisconnect,
  onSelectProfile,
  onSelectFastest,
  onUpdateModes,
  onCheckIp,
  onTestLatency,
  onRelaunchAdmin,
  onNavigateProfiles,
}) => {
  const t = translations[data.preferences.language];
  const [now, setNow] = useState(Math.floor(Date.now() / 1000));
  const [ipInfo, setIpInfo] = useState<IpInfo | null>(null);
  const [ipLoading, setIpLoading] = useState(false);
  const [httpPing, setHttpPing] = useState<number | null>(null);
  const [pingLoading, setPingLoading] = useState(false);

  const activeProfile: ServerProfile | undefined = data.profiles.find(
    (p) => p.id === (status.active_profile_id || data.active_profile_id)
  );

  useEffect(() => {
    if (status.state !== "connected") return;
    const timer = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(timer);
  }, [status.state]);

  const isConnected = status.state === "connected";
  const isConnecting = status.state === "connecting";
  const isError = status.state === "error";
  const uptimeSec =
    isConnected && status.connected_since ? Math.max(0, now - status.connected_since) : 0;

  const handleTogglePower = async () => {
    if (isConnected || isConnecting) {
      await onDisconnect();
    } else {
      await onConnect(activeProfile?.id);
    }
  };

  const handleIpCheck = async (viaProxy: boolean) => {
    setIpLoading(true);
    try {
      const info = await onCheckIp(viaProxy);
      setIpInfo(info);
    } catch {
      // handled by parent toast
    } finally {
      setIpLoading(false);
    }
  };

  const handleHttpPing = async () => {
    setPingLoading(true);
    try {
      const ms = await onTestLatency();
      setHttpPing(ms);
    } catch {
      setHttpPing(null);
    } finally {
      setPingLoading(false);
    }
  };

  // Sparkline SVG path helper
  const maxRate = Math.max(
    1024,
    ...speedHistory.map((p) => Math.max(p.up, p.down))
  );
  const buildPath = (values: number[], width: number, height: number) => {
    if (values.length < 2) return "";
    return values
      .map((val, i) => {
        const x = (i / (values.length - 1)) * width;
        const y = height - (val / maxRate) * (height - 6) - 3;
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  };

  return (
    <div className="space-y-4">
      {/* Hero Power Card (Material Design 3) */}
      <Card>
        <CardContent className="p-6">
          <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
            {/* Left: MD3 Large FAB Power Button + Status */}
            <div className="flex items-center gap-5">
              <button
                onClick={handleTogglePower}
                disabled={!activeProfile && !isConnected}
                className={cn(
                  "group flex h-24 w-24 shrink-0 items-center justify-center rounded-[28px] transition-colors duration-200 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed",
                  isConnected
                    ? "bg-md-tertiary-container text-md-on-tertiary-container hover:opacity-90"
                    : isConnecting
                    ? "bg-amber-500/20 text-amber-300"
                    : isError
                    ? "bg-md-error-container text-md-on-error-container hover:opacity-90"
                    : "bg-md-primary-container text-md-on-primary-container hover:opacity-90"
                )}
              >
                <Power className="h-9 w-9" />
              </button>

              <div className="space-y-1.5">
                <div className="flex items-center gap-2.5">
                  <Badge
                    variant={
                      isConnected
                        ? "emerald"
                        : isConnecting
                        ? "amber"
                        : isError
                        ? "red"
                        : "secondary"
                    }
                    className="gap-1.5 px-2.5 py-0.5 text-xs"
                  >
                    {isConnected ? (
                      <ShieldCheck className="h-3.5 w-3.5" />
                    ) : isError ? (
                      <ShieldAlert className="h-3.5 w-3.5" />
                    ) : (
                      <Shield className="h-3.5 w-3.5" />
                    )}
                    {t.status[status.state]}
                  </Badge>
                  {isConnected && (
                    <span className="font-mono text-xs text-muted-foreground tabular-nums">
                      {formatDuration(uptimeSec)}
                    </span>
                  )}
                </div>

                <h2 className="text-xl font-semibold tracking-tight">
                  {activeProfile ? <EmojiText text={activeProfile.name} /> : t.home.noServer}
                </h2>

                {activeProfile ? (
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    <Badge variant="outline" className="font-mono uppercase">
                      {activeProfile.protocol}
                    </Badge>
                    <Badge variant="outline" className="font-mono uppercase">
                      {activeProfile.transport.transport_type}
                    </Badge>
                    {activeProfile.security.security_type !== "none" && (
                      <Badge variant="sky" className="font-mono uppercase">
                        {activeProfile.security.security_type}
                      </Badge>
                    )}
                    <span className="font-mono">
                      {activeProfile.address}:{activeProfile.port}
                    </span>
                    {activeProfile.latency_ms !== null && (
                      <Badge
                        variant={
                          activeProfile.latency_ms < 120
                            ? "emerald"
                            : activeProfile.latency_ms < 250
                            ? "amber"
                            : "red"
                        }
                        className="tabular-nums"
                      >
                        {activeProfile.latency_ms} ms
                      </Badge>
                    )}
                  </div>
                ) : (
                  <Button variant="outline" size="sm" onClick={onNavigateProfiles} className="mt-1">
                    {t.home.selectServer}
                  </Button>
                )}

                {status.error_message && (
                  <p className="text-xs text-red-400 max-w-md">{status.error_message}</p>
                )}
              </div>
            </div>

            {/* Right: Quick Server Switcher */}
            <div className="flex flex-col gap-2 min-w-[260px]">
              <span className="text-xs font-medium text-muted-foreground">
                {t.home.quickSwitch}
              </span>
              <div className="flex items-center gap-2">
                <Select
                  value={activeProfile?.id || ""}
                  onChange={(e) => e.target.value && onSelectProfile(e.target.value)}
                  disabled={data.profiles.length === 0}
                >
                  {data.profiles.length === 0 && (
                    <option value="">{t.home.noServer}</option>
                  )}
                  {data.profiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.protocol.toUpperCase()}
                      {p.latency_ms ? ` · ${p.latency_ms}ms` : ""})
                    </option>
                  ))}
                </Select>
                <Button
                  variant="outline"
                  size="icon"
                  title={t.home.bestPing}
                  onClick={onSelectFastest}
                  disabled={data.profiles.length === 0}
                >
                  <Sparkles className="h-4 w-4" />
                </Button>
              </div>
              <div className="flex items-center justify-between text-[11px] text-muted-foreground font-mono">
                <span>SOCKS5: :{data.core.socks_port}</span>
                <span>HTTP: :{data.core.http_port}</span>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Routing & Proxy Mode Switchers */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">{t.home.routingMode}</CardTitle>
            <CardDescription>Xray-core Routing Engine</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-3 overflow-hidden rounded-full border border-md-outline divide-x divide-md-outline">
              {(
                [
                  { id: "rule", label: t.home.modeRule },
                  { id: "global", label: t.home.modeGlobal },
                  { id: "direct", label: t.home.modeDirect },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  onClick={() => onUpdateModes(m.id, data.core.proxy_mode)}
                  className={cn(
                    "px-3 py-2.5 text-xs font-medium transition-colors cursor-pointer",
                    data.core.routing_mode === m.id
                      ? "bg-md-secondary-container text-md-on-secondary-container"
                      : "bg-transparent text-foreground hover:bg-md-surface-highest/60"
                  )}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">{t.home.proxyMode}</CardTitle>
            <CardDescription>Windows Traffic Interception</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            <div className="grid grid-cols-3 overflow-hidden rounded-full border border-md-outline divide-x divide-md-outline">
              {(
                [
                  { id: "system_proxy", label: t.home.sysProxy },
                  { id: "tun", label: t.home.tunMode },
                  { id: "manual", label: t.home.manualMode },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  onClick={() => onUpdateModes(data.core.routing_mode, m.id)}
                  className={cn(
                    "px-3 py-2.5 text-xs font-medium transition-colors cursor-pointer",
                    data.core.proxy_mode === m.id
                      ? "bg-md-secondary-container text-md-on-secondary-container"
                      : "bg-transparent text-foreground hover:bg-md-surface-highest/60"
                  )}
                >
                  {m.label}
                </button>
              ))}
            </div>
            {data.core.proxy_mode === "tun" && !status.is_admin && (
              <div className="flex items-center justify-between rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
                <span>{t.home.tunAdminHint}</span>
                <Button size="sm" variant="outline" onClick={onRelaunchAdmin} className="h-7 text-xs">
                  {t.home.relaunchAdmin}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Live Traffic + IP Check */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="md:col-span-2">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-sm flex items-center gap-2">
                  <Activity className="h-4 w-4 text-emerald-400" />
                  {t.home.sessionTraffic}
                </CardTitle>
                <CardDescription>Xray StatsService · 1s interval</CardDescription>
              </div>
              <div className="flex items-center gap-4 text-xs tabular-nums">
                <div className="flex items-center gap-1.5">
                  <ArrowUp className="h-3.5 w-3.5 text-sky-400" />
                  <span className="text-muted-foreground">{t.home.upload}:</span>
                  <span className="font-mono font-medium">{formatSpeed(stats.upload_bps)}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <ArrowDown className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="text-muted-foreground">{t.home.download}:</span>
                  <span className="font-mono font-medium">{formatSpeed(stats.download_bps)}</span>
                </div>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="h-28 w-full rounded-lg border bg-background/50 p-2">
              <svg viewBox="0 0 400 90" className="h-full w-full overflow-visible" preserveAspectRatio="none">
                <path
                  d={buildPath(speedHistory.map((s) => s.down), 400, 90)}
                  fill="none"
                  stroke="#10b981"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <path
                  d={buildPath(speedHistory.map((s) => s.up), 400, 90)}
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="1.5"
                  strokeDasharray="3 3"
                  strokeLinecap="round"
                />
              </svg>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg border bg-background/40 px-3 py-2 flex items-center justify-between">
                <span className="text-muted-foreground">Total RX</span>
                <span className="font-mono font-medium tabular-nums">
                  {formatBytes(stats.total_download)}
                </span>
              </div>
              <div className="rounded-lg border bg-background/40 px-3 py-2 flex items-center justify-between">
                <span className="text-muted-foreground">Total TX</span>
                <span className="font-mono font-medium tabular-nums">
                  {formatBytes(stats.total_upload)}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <Globe className="h-4 w-4 text-muted-foreground" />
              {t.home.ipCheck}
            </CardTitle>
            <CardDescription>GeoIP & HTTP 204 Ping</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              <Button
                size="sm"
                variant="outline"
                disabled={!isConnected || ipLoading}
                onClick={() => handleIpCheck(true)}
              >
                {t.home.checkProxyIp}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={ipLoading}
                onClick={() => handleIpCheck(false)}
              >
                {t.home.checkDirectIp}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={!isConnected || pingLoading}
                onClick={handleHttpPing}
              >
                <Zap className="h-3.5 w-3.5" />
                {httpPing ? `${httpPing} ms` : t.home.proxyLatency}
              </Button>
            </div>

            {ipInfo ? (
              <div className="rounded-lg border bg-background/50 p-3 space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-semibold text-sm">{ipInfo.ip}</span>
                  <Badge variant={ipInfo.via_proxy ? "emerald" : "secondary"}>
                    {ipInfo.via_proxy ? "VPN" : "Direct"}
                  </Badge>
                </div>
                <div className="text-muted-foreground">
                  {[ipInfo.country, ipInfo.city].filter(Boolean).join(", ") || "—"}
                </div>
                {ipInfo.isp && (
                  <div className="text-[11px] text-muted-foreground truncate">{ipInfo.isp}</div>
                )}
                <div className="text-[11px] font-mono text-emerald-400">
                  {ipInfo.latency_ms} ms
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
                {ipLoading ? "..." : "ipwho.is"}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};
