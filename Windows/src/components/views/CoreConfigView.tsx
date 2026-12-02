import React, { useEffect, useState } from "react";
import { CheckCircle2, Copy, Download, KeyRound, RefreshCw, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CoreInfoBundle, CoreSettings } from "@/types";
import { translations } from "@/lib/i18n";

interface CoreConfigViewProps {
  core: CoreSettings;
  coreInfo: CoreInfoBundle | null;
  language: "ru" | "en";
  onSaveCore: (core: CoreSettings, reconnect: boolean) => Promise<void>;
  onPreviewConfig: () => Promise<string>;
  onTestConfig: (rawJson: string) => Promise<string>;
  onUpdateXray: () => Promise<void>;
  onKeygen: (kind: string) => Promise<string>;
}

export const CoreConfigView: React.FC<CoreConfigViewProps> = ({
  core,
  coreInfo,
  language,
  onSaveCore,
  onPreviewConfig,
  onTestConfig,
  onUpdateXray,
  onKeygen,
}) => {
  const t = translations[language];
  const isRu = language === "ru";
  const [draft, setDraft] = useState<CoreSettings>(structuredClone(core));
  const [previewJson, setPreviewJson] = useState<string>("");
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [updatingXray, setUpdatingXray] = useState(false);
  const [keygenOutput, setKeygenOutput] = useState("");

  useEffect(() => {
    setDraft(structuredClone(core));
  }, [core]);

  const loadPreview = async () => {
    const json = await onPreviewConfig();
    setPreviewJson(json);
  };

  useEffect(() => {
    loadPreview();
  }, [core]);

  const handleTest = async () => {
    const target = draft.use_raw_config_override ? draft.raw_config_override : previewJson;
    try {
      const out = await onTestConfig(target);
      setTestResult({ ok: true, text: out });
    } catch (e: unknown) {
      setTestResult({ ok: false, text: String(e) });
    }
  };

  const handleUpdateXray = async () => {
    setUpdatingXray(true);
    try {
      await onUpdateXray();
    } finally {
      setUpdatingXray(false);
    }
  };

  const handleKeygen = async (kind: string) => {
    const out = await onKeygen(kind);
    setKeygenOutput(out);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold tracking-tight">{t.core.title}</h2>
        <Button variant="emerald" size="sm" onClick={() => onSaveCore(draft, true)}>
          <Save className="h-4 w-4" />
          {t.core.saveApply}
        </Button>
      </div>

      <Tabs defaultValue="inbounds">
        <TabsList>
          <TabsTrigger value="inbounds">{t.core.inboundsTab}</TabsTrigger>
          <TabsTrigger value="raw" onClick={loadPreview}>
            {t.core.rawTab}
          </TabsTrigger>
          <TabsTrigger value="core">{t.core.coreTab}</TabsTrigger>
        </TabsList>

        {/* INBOUNDS / FRAGMENT / MUX / TUN */}
        <TabsContent value="inbounds" className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">Inbounds & Sniffing</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 md:grid-cols-4">
                <div className="space-y-1.5">
                  <Label>SOCKS5 Port</Label>
                  <Input
                    type="number"
                    className="font-mono"
                    value={draft.socks_port}
                    onChange={(e) =>
                      setDraft({ ...draft, socks_port: Number(e.target.value) || 10808 })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>HTTP Port</Label>
                  <Input
                    type="number"
                    className="font-mono"
                    value={draft.http_port}
                    onChange={(e) =>
                      setDraft({ ...draft, http_port: Number(e.target.value) || 10809 })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Xray API Port</Label>
                  <Input
                    type="number"
                    className="font-mono"
                    value={draft.api_port}
                    onChange={(e) =>
                      setDraft({ ...draft, api_port: Number(e.target.value) || 10085 })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Log Level</Label>
                  <Select
                    value={draft.log_level}
                    onChange={(e) => setDraft({ ...draft, log_level: e.target.value })}
                  >
                    <option value="debug">debug</option>
                    <option value="info">info</option>
                    <option value="warning">warning</option>
                    <option value="error">error</option>
                    <option value="none">none</option>
                  </Select>
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-3">
                <div className="flex items-center justify-between rounded-lg border p-3">
                  <Label>Allow LAN (0.0.0.0)</Label>
                  <Switch
                    checked={draft.allow_lan}
                    onCheckedChange={(v) => setDraft({ ...draft, allow_lan: v })}
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg border p-3">
                  <Label>Traffic Sniffing</Label>
                  <Switch
                    checked={draft.sniffing_enabled}
                    onCheckedChange={(v) => setDraft({ ...draft, sniffing_enabled: v })}
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg border p-3">
                  <Label>Sniffing RouteOnly</Label>
                  <Switch
                    checked={draft.sniffing_route_only}
                    onCheckedChange={(v) => setDraft({ ...draft, sniffing_route_only: v })}
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            {/* Global TLS Fragment */}
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="text-sm">TLS Fragment (Global)</CardTitle>
                    <CardDescription>
                      {isRu ? "Обход DPI путём фрагментации пакетов" : "Anti-DPI packet fragmentation"}
                    </CardDescription>
                  </div>
                  <Switch
                    checked={draft.fragment.enabled}
                    onCheckedChange={(v) =>
                      setDraft({
                        ...draft,
                        fragment: { ...draft.fragment, enabled: v },
                      })
                    }
                  />
                </div>
              </CardHeader>
              <CardContent className="grid grid-cols-3 gap-2">
                <div className="space-y-1">
                  <Label>Packets</Label>
                  <Input
                    className="font-mono text-xs"
                    value={draft.fragment.packets}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        fragment: { ...draft.fragment, packets: e.target.value },
                      })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label>Length</Label>
                  <Input
                    className="font-mono text-xs"
                    value={draft.fragment.length}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        fragment: { ...draft.fragment, length: e.target.value },
                      })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label>Interval (ms)</Label>
                  <Input
                    className="font-mono text-xs"
                    value={draft.fragment.interval}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        fragment: { ...draft.fragment, interval: e.target.value },
                      })
                    }
                  />
                </div>
              </CardContent>
            </Card>

            {/* Global Mux */}
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="text-sm">Mux Defaults</CardTitle>
                    <CardDescription>
                      {isRu ? "Объединение TCP/UDP потоков" : "Default connection multiplexing"}
                    </CardDescription>
                  </div>
                  <Switch
                    checked={draft.mux_default.enabled}
                    onCheckedChange={(v) =>
                      setDraft({
                        ...draft,
                        mux_default: { ...draft.mux_default, enabled: v },
                      })
                    }
                  />
                </div>
              </CardHeader>
              <CardContent className="grid grid-cols-3 gap-2">
                <div className="space-y-1">
                  <Label>Concurrency</Label>
                  <Input
                    type="number"
                    className="font-mono text-xs"
                    value={draft.mux_default.concurrency}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        mux_default: {
                          ...draft.mux_default,
                          concurrency: Number(e.target.value) || 8,
                        },
                      })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label>XUDP</Label>
                  <Input
                    type="number"
                    className="font-mono text-xs"
                    value={draft.mux_default.xudp_concurrency}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        mux_default: {
                          ...draft.mux_default,
                          xudp_concurrency: Number(e.target.value) || 16,
                        },
                      })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label>UDP443</Label>
                  <Select
                    className="text-xs"
                    value={draft.mux_default.xudp_proxy_udp443}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        mux_default: {
                          ...draft.mux_default,
                          xudp_proxy_udp443: e.target.value,
                        },
                      })
                    }
                  >
                    <option value="reject">reject</option>
                    <option value="allow">allow</option>
                    <option value="skip">skip</option>
                  </Select>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* TUN Settings */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">Wintun TUN Interface</CardTitle>
              <CardDescription>
                {isRu ? "Нативный TUN-адаптер Xray-core" : "Native Xray-core Wintun configuration"}
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 md:grid-cols-4 items-end">
              <div className="space-y-1">
                <Label>Interface Name</Label>
                <Input
                  className="font-mono text-xs"
                  value={draft.tun.interface_name}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      tun: { ...draft.tun, interface_name: e.target.value },
                    })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label>MTU</Label>
                <Input
                  type="number"
                  className="font-mono text-xs"
                  value={draft.tun.mtu}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      tun: { ...draft.tun, mtu: Number(e.target.value) || 1500 },
                    })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label>Gateway CIDR</Label>
                <Input
                  className="font-mono text-xs"
                  value={draft.tun.gateway.join(", ")}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      tun: {
                        ...draft.tun,
                        gateway: e.target.value
                          .split(",")
                          .map((s) => s.trim())
                          .filter(Boolean),
                      },
                    })
                  }
                />
              </div>
              <div className="flex items-center justify-between rounded-lg border p-2.5 h-9">
                <Label>Auto Route</Label>
                <Switch
                  checked={draft.tun.auto_route}
                  onCheckedChange={(v) =>
                    setDraft({ ...draft, tun: { ...draft.tun, auto_route: v } })
                  }
                />
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* RAW JSON */}
        <TabsContent value="raw" className="space-y-3">
          <Card>
            <CardContent className="p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <Switch
                    checked={draft.use_raw_config_override}
                    onCheckedChange={(v) => {
                      setDraft({
                        ...draft,
                        use_raw_config_override: v,
                        raw_config_override:
                          v && !draft.raw_config_override.trim()
                            ? previewJson
                            : draft.raw_config_override,
                      });
                    }}
                  />
                  <div>
                    <div className="text-sm font-medium">
                      {isRu ? "Ручной Raw JSON Override" : "Custom Raw JSON Override"}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {isRu
                        ? "Использовать ваш JSON напрямую вместо автогенератора"
                        : "Use custom JSON directly instead of auto-generated config"}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={loadPreview}>
                    <RefreshCw className="h-3.5 w-3.5" />
                    Refresh
                  </Button>
                  <Button variant="outline" size="sm" onClick={handleTest}>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {t.core.validateJson}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      navigator.clipboard.writeText(
                        draft.use_raw_config_override
                          ? draft.raw_config_override
                          : previewJson
                      )
                    }
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy
                  </Button>
                </div>
              </div>

              {testResult && (
                <div
                  className={`rounded-lg border p-2.5 text-xs font-mono whitespace-pre-wrap ${
                    testResult.ok
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                      : "border-red-500/40 bg-red-500/10 text-red-300"
                  }`}
                >
                  {testResult.text}
                </div>
              )}

              <Textarea
                className="min-h-[380px] font-mono text-xs leading-relaxed"
                readOnly={!draft.use_raw_config_override}
                value={
                  draft.use_raw_config_override
                    ? draft.raw_config_override
                    : previewJson
                }
                onChange={(e) =>
                  setDraft({ ...draft, raw_config_override: e.target.value })
                }
              />
            </CardContent>
          </Card>
        </TabsContent>

        {/* CORE MANAGER & KEYGEN */}
        <TabsContent value="core" className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">Xray-core Binary</CardTitle>
              <CardDescription>https://github.com/XTLS/Xray-core</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3.5">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-medium">
                      {coreInfo?.core.version || "Loading..."}
                    </span>
                    <Badge variant={coreInfo?.core.installed ? "emerald" : "red"}>
                      {coreInfo?.core.installed ? "Ready" : "Missing"}
                    </Badge>
                  </div>
                  <div className="font-mono text-[11px] text-muted-foreground">
                    {coreInfo?.core.path}
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleUpdateXray}
                  disabled={updatingXray}
                >
                  <Download className="h-4 w-4" />
                  {updatingXray ? "Downloading..." : t.core.updateXray}
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm flex items-center gap-2">
                <KeyRound className="h-4 w-4" />
                {t.core.keygen}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {["uuid", "x25519", "wg", "mldsa65", "mlkem768"].map((kind) => (
                  <Button
                    key={kind}
                    variant="outline"
                    size="sm"
                    className="font-mono"
                    onClick={() => handleKeygen(kind)}
                  >
                    xray {kind}
                  </Button>
                ))}
              </div>
              {keygenOutput && (
                <pre className="rounded-lg border bg-background p-3 font-mono text-xs overflow-x-auto select-all">
                  {keygenOutput}
                </pre>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
};
