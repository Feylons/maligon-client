import React, { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Protocol, SecurityType, ServerProfile, TransportType } from "@/types";

interface ProfileEditorDialogProps {
  profile: ServerProfile | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (profile: ServerProfile) => Promise<void>;
  language: "ru" | "en";
}

export function createEmptyProfile(): ServerProfile {
  return {
    id: crypto.randomUUID(),
    name: "New Server",
    group_id: "local",
    protocol: "vless",
    address: "",
    port: 443,
    uuid_or_password: "",
    encryption: "none",
    flow: "xtls-rprx-vision",
    method: "2022-blake3-aes-128-gcm",
    alter_id: 0,
    username: "",
    transport: {
      transport_type: "raw",
      host: "",
      path: "",
      mode: "auto",
      service_name: "",
      authority: "",
      header_type: "none",
      seed: "",
      extra_json: "",
    },
    security: {
      security_type: "reality",
      sni: "",
      alpn: "",
      fingerprint: "chrome",
      allow_insecure: false,
      public_key: "",
      short_id: "",
      spider_x: "/",
      mldsa65_verify: "",
      ech_config_list: "",
    },
    mux: {
      enabled: false,
      concurrency: 8,
      xudp_concurrency: 16,
      xudp_proxy_udp443: "reject",
    },
    sockopt: {
      tcp_fast_open: false,
      tcp_no_delay: true,
      tcp_keep_alive_interval: 30,
      dialer_proxy: "",
      interface_name: "",
    },
    use_fragment: false,
    raw_uri: "",
    latency_ms: null,
    last_tested_at: null,
  };
}

export const ProfileEditorDialog: React.FC<ProfileEditorDialogProps> = ({
  profile,
  open,
  onOpenChange,
  onSave,
  language,
}) => {
  const [draft, setDraft] = useState<ServerProfile>(profile || createEmptyProfile());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(profile ? structuredClone(profile) : createEmptyProfile());
  }, [profile, open]);

  const isRu = language === "ru";

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(draft);
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {isRu ? "Тотальная конфигурация сервера" : "Full Server Configuration"}
          </DialogTitle>
        </DialogHeader>

        <Tabs defaultValue="general" className="flex-1 overflow-hidden flex flex-col">
          <TabsList className="grid w-full grid-cols-4">
            <TabsTrigger value="general">{isRu ? "Основное" : "General"}</TabsTrigger>
            <TabsTrigger value="transport">{isRu ? "Транспорт" : "Transport"}</TabsTrigger>
            <TabsTrigger value="security">{isRu ? "TLS / REALITY" : "Security"}</TabsTrigger>
            <TabsTrigger value="advanced">{isRu ? "Mux / Sockopt" : "Advanced"}</TabsTrigger>
          </TabsList>

          <div className="overflow-y-auto pr-1 mt-3 space-y-4 max-h-[54vh]">
            {/* GENERAL */}
            <TabsContent value="general" className="space-y-3 mt-0">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>{isRu ? "Название" : "Name"}</Label>
                  <Input
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>{isRu ? "Протокол" : "Protocol"}</Label>
                  <Select
                    value={draft.protocol}
                    onChange={(e) =>
                      setDraft({ ...draft, protocol: e.target.value as Protocol })
                    }
                  >
                    <option value="vless">VLESS</option>
                    <option value="vmess">VMess</option>
                    <option value="trojan">Trojan</option>
                    <option value="shadowsocks">Shadowsocks</option>
                    <option value="socks">SOCKS5</option>
                    <option value="http">HTTP / HTTPS</option>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2 space-y-1.5">
                  <Label>{isRu ? "Адрес (IP / Домен)" : "Address"}</Label>
                  <Input
                    className="font-mono"
                    value={draft.address}
                    onChange={(e) => setDraft({ ...draft, address: e.target.value })}
                    placeholder="example.com"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>{isRu ? "Порт" : "Port"}</Label>
                  <Input
                    type="number"
                    className="font-mono"
                    value={draft.port}
                    onChange={(e) =>
                      setDraft({ ...draft, port: Number(e.target.value) || 443 })
                    }
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>
                  {draft.protocol === "vless" || draft.protocol === "vmess"
                    ? "UUID"
                    : isRu
                    ? "Пароль / Ключ"
                    : "Password / Key"}
                </Label>
                <Input
                  className="font-mono"
                  value={draft.uuid_or_password}
                  onChange={(e) =>
                    setDraft({ ...draft, uuid_or_password: e.target.value })
                  }
                />
              </div>

              {draft.protocol === "vless" && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>Flow</Label>
                    <Select
                      value={draft.flow}
                      onChange={(e) => setDraft({ ...draft, flow: e.target.value })}
                    >
                      <option value="">(none)</option>
                      <option value="xtls-rprx-vision">xtls-rprx-vision</option>
                      <option value="xtls-rprx-vision-udp443">xtls-rprx-vision-udp443</option>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Encryption</Label>
                    <Input
                      className="font-mono"
                      value={draft.encryption}
                      onChange={(e) => setDraft({ ...draft, encryption: e.target.value })}
                      placeholder="none"
                    />
                  </div>
                </div>
              )}

              {draft.protocol === "vmess" && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>Security (Cipher)</Label>
                    <Select
                      value={draft.encryption || "auto"}
                      onChange={(e) => setDraft({ ...draft, encryption: e.target.value })}
                    >
                      <option value="auto">auto</option>
                      <option value="aes-128-gcm">aes-128-gcm</option>
                      <option value="chacha20-poly1305">chacha20-poly1305</option>
                      <option value="none">none</option>
                      <option value="zero">zero</option>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Alter ID</Label>
                    <Input
                      type="number"
                      value={draft.alter_id}
                      onChange={(e) =>
                        setDraft({ ...draft, alter_id: Number(e.target.value) || 0 })
                      }
                    />
                  </div>
                </div>
              )}

              {draft.protocol === "shadowsocks" && (
                <div className="space-y-1.5">
                  <Label>Method</Label>
                  <Select
                    value={draft.method}
                    onChange={(e) => setDraft({ ...draft, method: e.target.value })}
                  >
                    <option value="2022-blake3-aes-128-gcm">2022-blake3-aes-128-gcm</option>
                    <option value="2022-blake3-aes-256-gcm">2022-blake3-aes-256-gcm</option>
                    <option value="2022-blake3-chacha20-poly1305">2022-blake3-chacha20-poly1305</option>
                    <option value="aes-256-gcm">aes-256-gcm</option>
                    <option value="aes-128-gcm">aes-128-gcm</option>
                    <option value="chacha20-ietf-poly1305">chacha20-ietf-poly1305</option>
                  </Select>
                </div>
              )}

              {(draft.protocol === "socks" || draft.protocol === "http") && (
                <div className="space-y-1.5">
                  <Label>{isRu ? "Имя пользователя (опционально)" : "Username (optional)"}</Label>
                  <Input
                    value={draft.username}
                    onChange={(e) => setDraft({ ...draft, username: e.target.value })}
                  />
                </div>
              )}
            </TabsContent>

            {/* TRANSPORT */}
            <TabsContent value="transport" className="space-y-3 mt-0">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>{isRu ? "Тип транспорта" : "Transport Type"}</Label>
                  <Select
                    value={draft.transport.transport_type}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        transport: {
                          ...draft.transport,
                          transport_type: e.target.value as TransportType,
                        },
                      })
                    }
                  >
                    <option value="raw">RAW (TCP)</option>
                    <option value="xhttp">XHTTP (SplitHTTP)</option>
                    <option value="ws">WebSocket (ws)</option>
                    <option value="grpc">gRPC</option>
                    <option value="httpupgrade">HTTPUpgrade</option>
                    <option value="kcp">mKCP</option>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Mode (XHTTP / gRPC)</Label>
                  <Input
                    className="font-mono"
                    value={draft.transport.mode}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        transport: { ...draft.transport, mode: e.target.value },
                      })
                    }
                    placeholder="auto / packet-up / stream-up / multi"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Host</Label>
                  <Input
                    className="font-mono"
                    value={draft.transport.host}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        transport: { ...draft.transport, host: e.target.value },
                      })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Path</Label>
                  <Input
                    className="font-mono"
                    value={draft.transport.path}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        transport: { ...draft.transport, path: e.target.value },
                      })
                    }
                    placeholder="/"
                  />
                </div>
              </div>

              {draft.transport.transport_type === "grpc" && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>Service Name</Label>
                    <Input
                      className="font-mono"
                      value={draft.transport.service_name}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          transport: { ...draft.transport, service_name: e.target.value },
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Authority</Label>
                    <Input
                      className="font-mono"
                      value={draft.transport.authority}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          transport: { ...draft.transport, authority: e.target.value },
                        })
                      }
                    />
                  </div>
                </div>
              )}

              {draft.transport.transport_type === "xhttp" && (
                <div className="space-y-1.5">
                  <Label>XHTTP Extra JSON (optional)</Label>
                  <Textarea
                    className="font-mono text-xs"
                    value={draft.transport.extra_json}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        transport: { ...draft.transport, extra_json: e.target.value },
                      })
                    }
                    placeholder='{"scMaxEachPostBytes": 1000000}'
                  />
                </div>
              )}

              {(draft.transport.transport_type === "raw" ||
                draft.transport.transport_type === "kcp") && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>Header Type</Label>
                    <Input
                      className="font-mono"
                      value={draft.transport.header_type}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          transport: { ...draft.transport, header_type: e.target.value },
                        })
                      }
                      placeholder="none / http / srtp / dtls"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>KCP Seed</Label>
                    <Input
                      className="font-mono"
                      value={draft.transport.seed}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          transport: { ...draft.transport, seed: e.target.value },
                        })
                      }
                    />
                  </div>
                </div>
              )}
            </TabsContent>

            {/* SECURITY */}
            <TabsContent value="security" className="space-y-3 mt-0">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>{isRu ? "Защита канала" : "Security"}</Label>
                  <Select
                    value={draft.security.security_type}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        security: {
                          ...draft.security,
                          security_type: e.target.value as SecurityType,
                        },
                      })
                    }
                  >
                    <option value="none">None</option>
                    <option value="tls">TLS</option>
                    <option value="reality">REALITY</option>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>uTLS Fingerprint (fp)</Label>
                  <Select
                    value={draft.security.fingerprint}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        security: { ...draft.security, fingerprint: e.target.value },
                      })
                    }
                  >
                    <option value="">(default)</option>
                    <option value="chrome">chrome</option>
                    <option value="firefox">firefox</option>
                    <option value="safari">safari</option>
                    <option value="ios">ios</option>
                    <option value="android">android</option>
                    <option value="edge">edge</option>
                    <option value="random">random</option>
                    <option value="randomized">randomized</option>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>SNI (Server Name)</Label>
                  <Input
                    className="font-mono"
                    value={draft.security.sni}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        security: { ...draft.security, sni: e.target.value },
                      })
                    }
                    placeholder="www.microsoft.com"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>ALPN</Label>
                  <Input
                    className="font-mono"
                    value={draft.security.alpn}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        security: { ...draft.security, alpn: e.target.value },
                      })
                    }
                    placeholder="h2,http/1.1"
                  />
                </div>
              </div>

              {draft.security.security_type === "reality" && (
                <div className="space-y-3 rounded-lg border p-3 bg-background/40">
                  <div className="space-y-1.5">
                    <Label>REALITY Public Key (pbk)</Label>
                    <Input
                      className="font-mono"
                      value={draft.security.public_key}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          security: { ...draft.security, public_key: e.target.value },
                        })
                      }
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label>Short ID (sid)</Label>
                      <Input
                        className="font-mono"
                        value={draft.security.short_id}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            security: { ...draft.security, short_id: e.target.value },
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>SpiderX (spx)</Label>
                      <Input
                        className="font-mono"
                        value={draft.security.spider_x}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            security: { ...draft.security, spider_x: e.target.value },
                          })
                        }
                        placeholder="/"
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label>ML-DSA-65 Verify (pqv, optional)</Label>
                    <Input
                      className="font-mono"
                      value={draft.security.mldsa65_verify}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          security: { ...draft.security, mldsa65_verify: e.target.value },
                        })
                      }
                    />
                  </div>
                </div>
              )}

              {draft.security.security_type === "tls" && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between rounded-lg border p-3">
                    <Label>{isRu ? "Разрешить недоверенные сертификаты (allowInsecure)" : "Allow Insecure TLS"}</Label>
                    <Switch
                      checked={draft.security.allow_insecure}
                      onCheckedChange={(v) =>
                        setDraft({
                          ...draft,
                          security: { ...draft.security, allow_insecure: v },
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>ECH Config List (optional)</Label>
                    <Input
                      className="font-mono"
                      value={draft.security.ech_config_list}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          security: { ...draft.security, ech_config_list: e.target.value },
                        })
                      }
                    />
                  </div>
                </div>
              )}
            </TabsContent>

            {/* ADVANCED */}
            <TabsContent value="advanced" className="space-y-3 mt-0">
              <div className="flex items-center justify-between rounded-lg border p-3">
                <div>
                  <div className="text-sm font-medium">Mux</div>
                  <div className="text-xs text-muted-foreground">
                    {isRu ? "Мультиплексирование соединений (не для Vision)" : "Multiplexing (ignored when Flow is set)"}
                  </div>
                </div>
                <Switch
                  checked={draft.mux.enabled}
                  onCheckedChange={(v) =>
                    setDraft({ ...draft, mux: { ...draft.mux, enabled: v } })
                  }
                />
              </div>
              {draft.mux.enabled && (
                <div className="grid grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <Label>Concurrency</Label>
                    <Input
                      type="number"
                      value={draft.mux.concurrency}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          mux: { ...draft.mux, concurrency: Number(e.target.value) || 8 },
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>XUDP Concurrency</Label>
                    <Input
                      type="number"
                      value={draft.mux.xudp_concurrency}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          mux: { ...draft.mux, xudp_concurrency: Number(e.target.value) || 16 },
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>xudpProxyUDP443</Label>
                    <Select
                      value={draft.mux.xudp_proxy_udp443}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          mux: { ...draft.mux, xudp_proxy_udp443: e.target.value },
                        })
                      }
                    >
                      <option value="reject">reject</option>
                      <option value="allow">allow</option>
                      <option value="skip">skip</option>
                    </Select>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between rounded-lg border p-3">
                <div>
                  <div className="text-sm font-medium">TLS Fragment (Anti-DPI)</div>
                  <div className="text-xs text-muted-foreground">
                    {isRu ? "Фрагментировать TLS ClientHello через fragment-out" : "Chain outbound through TLS fragment dialer"}
                  </div>
                </div>
                <Switch
                  checked={draft.use_fragment}
                  onCheckedChange={(v) => setDraft({ ...draft, use_fragment: v })}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex items-center justify-between rounded-lg border p-3">
                  <Label>TCP Fast Open</Label>
                  <Switch
                    checked={draft.sockopt.tcp_fast_open}
                    onCheckedChange={(v) =>
                      setDraft({
                        ...draft,
                        sockopt: { ...draft.sockopt, tcp_fast_open: v },
                      })
                    }
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg border p-3">
                  <Label>TCP NoDelay</Label>
                  <Switch
                    checked={draft.sockopt.tcp_no_delay}
                    onCheckedChange={(v) =>
                      setDraft({
                        ...draft,
                        sockopt: { ...draft.sockopt, tcp_no_delay: v },
                      })
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label>KeepAlive (sec)</Label>
                  <Input
                    type="number"
                    value={draft.sockopt.tcp_keep_alive_interval}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        sockopt: {
                          ...draft.sockopt,
                          tcp_keep_alive_interval: Number(e.target.value) || 0,
                        },
                      })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Dialer Proxy Tag</Label>
                  <Input
                    className="font-mono"
                    value={draft.sockopt.dialer_proxy}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        sockopt: { ...draft.sockopt, dialer_proxy: e.target.value },
                      })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Interface Name</Label>
                  <Input
                    className="font-mono"
                    value={draft.sockopt.interface_name}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        sockopt: { ...draft.sockopt, interface_name: e.target.value },
                      })
                    }
                  />
                </div>
              </div>
            </TabsContent>
          </div>
        </Tabs>

        <div className="mt-4 flex justify-end gap-2 border-t pt-4">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {isRu ? "Отмена" : "Cancel"}
          </Button>
          <Button variant="emerald" onClick={handleSave} disabled={saving || !draft.address}>
            {isRu ? "Сохранить профиль" : "Save Profile"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};
