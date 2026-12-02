import React, { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Download, Plus, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CoreSettings, DnsServerConfig, GeoAssetInfo, RoutingRule } from "@/types";
import { formatBytes } from "@/lib/utils";
import { translations } from "@/lib/i18n";

interface RoutingViewProps {
  core: CoreSettings;
  assets: GeoAssetInfo[];
  language: "ru" | "en";
  onSaveCore: (core: CoreSettings, reconnect: boolean) => Promise<void>;
  onUpdateGeo: (source: "global" | "ru") => Promise<void>;
}

export const RoutingView: React.FC<RoutingViewProps> = ({
  core,
  assets,
  language,
  onSaveCore,
  onUpdateGeo,
}) => {
  const t = translations[language];
  const isRu = language === "ru";
  const [draft, setDraft] = useState<CoreSettings>(structuredClone(core));
  const [geoLoading, setGeoLoading] = useState(false);

  useEffect(() => {
    setDraft(structuredClone(core));
  }, [core]);

  const addRule = () => {
    const newRule: RoutingRule = {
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
    setDraft({ ...draft, routing_rules: [newRule, ...draft.routing_rules] });
  };

  const updateRule = (idx: number, patch: Partial<RoutingRule>) => {
    const next = [...draft.routing_rules];
    next[idx] = { ...next[idx], ...patch };
    setDraft({ ...draft, routing_rules: next });
  };

  const moveRule = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= draft.routing_rules.length) return;
    const next = [...draft.routing_rules];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    setDraft({ ...draft, routing_rules: next });
  };

  const removeRule = (idx: number) => {
    setDraft({
      ...draft,
      routing_rules: draft.routing_rules.filter((_, i) => i !== idx),
    });
  };

  const addDnsServer = () => {
    const srv: DnsServerConfig = {
      address: "https://8.8.8.8/dns-query",
      port: null,
      domains: [],
      expect_ips: [],
      skip_fallback: false,
    };
    setDraft({
      ...draft,
      dns: { ...draft.dns, servers: [...draft.dns.servers, srv] },
    });
  };

  const updateDnsServer = (idx: number, patch: Partial<DnsServerConfig>) => {
    const next = [...draft.dns.servers];
    next[idx] = { ...next[idx], ...patch };
    setDraft({ ...draft, dns: { ...draft.dns, servers: next } });
  };

  const removeDnsServer = (idx: number) => {
    setDraft({
      ...draft,
      dns: {
        ...draft.dns,
        servers: draft.dns.servers.filter((_, i) => i !== idx),
      },
    });
  };

  const handleGeoUpdate = async (source: "global" | "ru") => {
    setGeoLoading(true);
    try {
      await onUpdateGeo(source);
    } finally {
      setGeoLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold tracking-tight">{t.routing.title}</h2>
        <Button variant="emerald" size="sm" onClick={() => onSaveCore(draft, true)}>
          <Save className="h-4 w-4" />
          {t.routing.saveApply}
        </Button>
      </div>

      <Tabs defaultValue="rules">
        <TabsList>
          <TabsTrigger value="rules">{t.routing.rulesTab}</TabsTrigger>
          <TabsTrigger value="dns">{t.routing.dnsTab}</TabsTrigger>
          <TabsTrigger value="geo">{t.routing.geoTab}</TabsTrigger>
        </TabsList>

        {/* ROUTING RULES */}
        <TabsContent value="rules" className="space-y-4">
          <Card>
            <CardContent className="p-4 grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label>{t.routing.domainStrategy}</Label>
                <Select
                  value={draft.domain_strategy}
                  onChange={(e) => setDraft({ ...draft, domain_strategy: e.target.value })}
                >
                  <option value="AsIs">AsIs</option>
                  <option value="IPIfNonMatch">IPIfNonMatch</option>
                  <option value="IPOnDemand">IPOnDemand</option>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>{t.routing.domainMatcher}</Label>
                <Select
                  value={draft.domain_matcher}
                  onChange={(e) => setDraft({ ...draft, domain_matcher: e.target.value })}
                >
                  <option value="hybrid">hybrid</option>
                  <option value="linear">linear</option>
                </Select>
              </div>
            </CardContent>
          </Card>

          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground">
              {isRu
                ? "Правила применяются сверху вниз в режиме 'По правилам'"
                : "Rules are evaluated top-to-bottom in Rule mode"}
            </span>
            <Button variant="outline" size="sm" onClick={addRule}>
              <Plus className="h-4 w-4" />
              {t.routing.addRule}
            </Button>
          </div>

          <div className="space-y-2.5">
            {draft.routing_rules.map((rule, idx) => (
              <Card key={rule.id} className={!rule.enabled ? "opacity-60" : ""}>
                <CardContent className="p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 flex-1 min-w-[200px]">
                      <Switch
                        checked={rule.enabled}
                        onCheckedChange={(v) => updateRule(idx, { enabled: v })}
                      />
                      <Input
                        className="h-8 max-w-xs font-medium"
                        value={rule.name}
                        onChange={(e) => updateRule(idx, { name: e.target.value })}
                      />
                      <Select
                        className="h-8 w-32 font-mono text-xs"
                        value={rule.outbound_tag}
                        onChange={(e) => updateRule(idx, { outbound_tag: e.target.value })}
                      >
                        <option value="proxy">proxy</option>
                        <option value="direct">direct</option>
                        <option value="block">block</option>
                      </Select>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => moveRule(idx, -1)}>
                        <ArrowUp className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => moveRule(idx, 1)}>
                        <ArrowDown className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-red-400"
                        onClick={() => removeRule(idx)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>

                  <div className="grid gap-2.5 md:grid-cols-3">
                    <div className="space-y-1">
                      <Label>Domains (comma-separated)</Label>
                      <Input
                        className="h-8 font-mono text-xs"
                        placeholder="geosite:youtube, domain:ru"
                        value={rule.domain.join(", ")}
                        onChange={(e) =>
                          updateRule(idx, {
                            domain: e.target.value
                              .split(",")
                              .map((s) => s.trim())
                              .filter(Boolean),
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>IPs / CIDR</Label>
                      <Input
                        className="h-8 font-mono text-xs"
                        placeholder="geoip:private, 1.1.1.1/32"
                        value={rule.ip.join(", ")}
                        onChange={(e) =>
                          updateRule(idx, {
                            ip: e.target.value
                              .split(",")
                              .map((s) => s.trim())
                              .filter(Boolean),
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Process / Port / Protocol</Label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <Input
                          className="h-8 font-mono text-xs"
                          placeholder="discord.exe"
                          value={rule.process.join(", ")}
                          onChange={(e) =>
                            updateRule(idx, {
                              process: e.target.value
                                .split(",")
                                .map((s) => s.trim())
                                .filter(Boolean),
                            })
                          }
                        />
                        <Input
                          className="h-8 font-mono text-xs"
                          placeholder="port e.g. 443"
                          value={rule.port}
                          onChange={(e) => updateRule(idx, { port: e.target.value })}
                        />
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        {/* DNS */}
        <TabsContent value="dns" className="space-y-4">
          <Card>
            <CardContent className="p-4 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-sm font-medium">Xray Internal DNS</div>
                  <div className="text-xs text-muted-foreground">
                    {isRu ? "Встроенный DNS-резолвер (DoH/UDP/FakeDNS)" : "Built-in Xray DNS resolver"}
                  </div>
                </div>
                <Switch
                  checked={draft.dns.enabled}
                  onCheckedChange={(v) =>
                    setDraft({ ...draft, dns: { ...draft.dns, enabled: v } })
                  }
                />
              </div>

              <div className="grid gap-3 md:grid-cols-3">
                <div className="space-y-1.5">
                  <Label>Query Strategy</Label>
                  <Select
                    value={draft.dns.query_strategy}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        dns: { ...draft.dns, query_strategy: e.target.value },
                      })
                    }
                  >
                    <option value="UseIP">UseIP</option>
                    <option value="UseIPv4">UseIPv4</option>
                    <option value="UseIPv6">UseIPv6</option>
                  </Select>
                </div>
                <div className="flex items-center justify-between rounded-lg border p-3">
                  <Label>Disable Cache</Label>
                  <Switch
                    checked={draft.dns.disable_cache}
                    onCheckedChange={(v) =>
                      setDraft({ ...draft, dns: { ...draft.dns, disable_cache: v } })
                    }
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg border p-3">
                  <Label>Disable Fallback</Label>
                  <Switch
                    checked={draft.dns.disable_fallback}
                    onCheckedChange={(v) =>
                      setDraft({ ...draft, dns: { ...draft.dns, disable_fallback: v } })
                    }
                  />
                </div>
              </div>

              <div className="rounded-lg border p-3 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-medium">FakeDNS</div>
                    <div className="text-xs text-muted-foreground">
                      {isRu ? "Ускорение резолвинга для TUN-режима" : "Synthetic IP pool for TUN mode"}
                    </div>
                  </div>
                  <Switch
                    checked={draft.dns.use_fakedns}
                    onCheckedChange={(v) =>
                      setDraft({ ...draft, dns: { ...draft.dns, use_fakedns: v } })
                    }
                  />
                </div>
                {draft.dns.use_fakedns && (
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label>IP Pool</Label>
                      <Input
                        className="font-mono"
                        value={draft.dns.fakedns_pool}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            dns: { ...draft.dns, fakedns_pool: e.target.value },
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Pool Size</Label>
                      <Input
                        type="number"
                        className="font-mono"
                        value={draft.dns.fakedns_pool_size}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            dns: {
                              ...draft.dns,
                              fakedns_pool_size: Number(e.target.value) || 65535,
                            },
                          })
                        }
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-2">
                <Label className="text-sm text-foreground">DNS Servers</Label>
                <Button variant="outline" size="sm" onClick={addDnsServer}>
                  <Plus className="h-4 w-4" />
                  Add DNS
                </Button>
              </div>

              <div className="space-y-2">
                {draft.dns.servers.map((srv, idx) => (
                  <div key={idx} className="grid gap-2 rounded-lg border p-3 md:grid-cols-12 items-end">
                    <div className="md:col-span-4 space-y-1">
                      <Label>Address</Label>
                      <Input
                        className="h-8 font-mono text-xs"
                        value={srv.address}
                        onChange={(e) => updateDnsServer(idx, { address: e.target.value })}
                      />
                    </div>
                    <div className="md:col-span-4 space-y-1">
                      <Label>Domains</Label>
                      <Input
                        className="h-8 font-mono text-xs"
                        placeholder="geosite:category-ru"
                        value={srv.domains.join(", ")}
                        onChange={(e) =>
                          updateDnsServer(idx, {
                            domains: e.target.value
                              .split(",")
                              .map((s) => s.trim())
                              .filter(Boolean),
                          })
                        }
                      />
                    </div>
                    <div className="md:col-span-3 space-y-1">
                      <Label>Expect IPs</Label>
                      <Input
                        className="h-8 font-mono text-xs"
                        placeholder="geoip:ru"
                        value={srv.expect_ips.join(", ")}
                        onChange={(e) =>
                          updateDnsServer(idx, {
                            expect_ips: e.target.value
                              .split(",")
                              .map((s) => s.trim())
                              .filter(Boolean),
                          })
                        }
                      />
                    </div>
                    <div className="md:col-span-1 flex justify-end">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-red-400"
                        onClick={() => removeDnsServer(idx)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* GEO ASSETS */}
        <TabsContent value="geo" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">GeoIP & GeoSite Databases</CardTitle>
              <CardDescription>
                {isRu
                  ? "Файлы правил для geosite: и geoip: в маршрутизации"
                  : "Rule databases used by geosite: and geoip: matchers"}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 md:grid-cols-3">
                {assets.map((a) => (
                  <div key={a.name} className="rounded-lg border p-3 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-sm font-medium">{a.name}</span>
                      <Badge variant={a.exists ? "emerald" : "red"}>
                        {a.exists ? "OK" : "Missing"}
                      </Badge>
                    </div>
                    <div className="text-xs text-muted-foreground font-mono">
                      {formatBytes(a.size_bytes)}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={geoLoading}
                  onClick={() => handleGeoUpdate("global")}
                >
                  <Download className="h-4 w-4" />
                  {t.routing.updateGeoGlobal}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={geoLoading}
                  onClick={() => handleGeoUpdate("ru")}
                >
                  <Download className="h-4 w-4" />
                  {t.routing.updateGeoRu}
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
};
