use crate::models::{
    CoreSettings, Protocol, ProxyMode, RoutingMode, SecurityType, ServerProfile, TransportType,
};
use anyhow::Result;
use serde_json::{json, Map, Value};

pub fn build_xray_config(profile: &ServerProfile, core: &CoreSettings) -> Result<Value> {
    if core.use_raw_config_override && !core.raw_config_override.trim().is_empty() {
        let parsed: Value = serde_json::from_str(&core.raw_config_override)?;
        return Ok(parsed);
    }

    let listen_addr = if core.allow_lan { "0.0.0.0" } else { "127.0.0.1" };

    let sniffing = json!({
        "enabled": core.sniffing_enabled,
        "destOverride": if core.sniffing_dest_override.is_empty() {
            vec!["http".to_string(), "tls".to_string()]
        } else {
            core.sniffing_dest_override.clone()
        },
        "routeOnly": core.sniffing_route_only
    });

    // Inbounds
    let mut inbounds = vec![
        json!({
            "tag": "api-in",
            "listen": "127.0.0.1",
            "port": core.api_port,
            "protocol": "dokodemo-door",
            "settings": {
                "address": "127.0.0.1"
            }
        }),
        json!({
            "tag": "socks-in",
            "listen": listen_addr,
            "port": core.socks_port,
            "protocol": "socks",
            "settings": {
                "auth": "noauth",
                "udp": true,
                "ip": listen_addr
            },
            "sniffing": sniffing
        }),
        json!({
            "tag": "http-in",
            "listen": listen_addr,
            "port": core.http_port,
            "protocol": "http",
            "settings": {
                "allowTransparent": false
            },
            "sniffing": sniffing
        }),
    ];

    if core.proxy_mode == ProxyMode::Tun {
        let mut tun_settings = Map::new();
        tun_settings.insert("name".into(), json!(core.tun.interface_name));
        tun_settings.insert("mtu".into(), json!(core.tun.mtu));
        if !core.tun.gateway.is_empty() {
            tun_settings.insert("gateway".into(), json!(core.tun.gateway));
        }
        if !core.tun.dns.is_empty() {
            tun_settings.insert("dns".into(), json!(core.tun.dns));
        }
        if core.tun.auto_route {
            tun_settings.insert(
                "autoSystemRoutingTable".into(),
                json!(["0.0.0.0/0", "::/0"]),
            );
        }

        let mut tun_sniffing = sniffing.clone();
        if core.dns.use_fakedns {
            tun_sniffing = json!({
                "enabled": true,
                "destOverride": ["fakedns", "http", "tls", "quic"],
                "routeOnly": core.sniffing_route_only
            });
        }

        inbounds.push(json!({
            "tag": "tun-in",
            "port": 0,
            "protocol": "tun",
            "settings": Value::Object(tun_settings),
            "sniffing": tun_sniffing
        }));
    }

    // Main proxy outbound
    let use_fragment = core.fragment.enabled || profile.use_fragment;
    let proxy_outbound = build_proxy_outbound(profile, core, use_fragment);

    let mut outbounds = vec![proxy_outbound];

    if use_fragment {
        outbounds.push(json!({
            "tag": "fragment-out",
            "protocol": "freedom",
            "settings": {
                "domainStrategy": "AsIs",
                "fragment": {
                    "packets": core.fragment.packets,
                    "length": core.fragment.length,
                    "interval": core.fragment.interval
                }
            },
            "streamSettings": {
                "sockopt": {
                    "tcpNoDelay": true,
                    "tcpKeepAliveInterval": 30
                }
            }
        }));
    }

    outbounds.push(json!({
        "tag": "direct",
        "protocol": "freedom",
        "streamSettings": {
            "sockopt": {
                "domainStrategy": "UseIPv4"
            }
        }
    }));

    outbounds.push(json!({
        "tag": "block",
        "protocol": "blackhole",
        "settings": {
            "response": {
                "type": "http"
            }
        }
    }));

    outbounds.push(json!({
        "tag": "dns-out",
        "protocol": "dns"
    }));

    // Routing rules
    let mut rules: Vec<Value> = vec![json!({
        "type": "field",
        "inboundTag": ["api-in"],
        "outboundTag": "api"
    })];

    match core.routing_mode {
        RoutingMode::Direct => {
            rules.push(json!({
                "type": "field",
                "network": "tcp,udp",
                "outboundTag": "direct"
            }));
        }
        RoutingMode::Global => {
            // Keep LAN private traffic direct so local connections don't break
            rules.push(json!({
                "type": "field",
                "ip": ["geoip:private"],
                "outboundTag": "direct"
            }));
            rules.push(json!({
                "type": "field",
                "network": "tcp,udp",
                "outboundTag": "proxy"
            }));
        }
        RoutingMode::Rule => {
            if core.proxy_mode == ProxyMode::Tun && core.dns.enabled {
                rules.push(json!({
                    "type": "field",
                    "inboundTag": ["tun-in"],
                    "port": "53",
                    "outboundTag": "dns-out"
                }));
            }

            for rule in &core.routing_rules {
                if !rule.enabled {
                    continue;
                }
                let mut r = Map::new();
                r.insert("type".into(), json!("field"));
                r.insert("outboundTag".into(), json!(rule.outbound_tag));

                let domains: Vec<String> = rule
                    .domain
                    .iter()
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty())
                    .collect();
                if !domains.is_empty() {
                    r.insert("domain".into(), json!(domains));
                }

                let ips: Vec<String> = rule
                    .ip
                    .iter()
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty())
                    .collect();
                if !ips.is_empty() {
                    r.insert("ip".into(), json!(ips));
                }

                if !rule.port.trim().is_empty() {
                    r.insert("port".into(), json!(rule.port.trim()));
                }
                if !rule.network.trim().is_empty() {
                    r.insert("network".into(), json!(rule.network.trim()));
                }

                let protos: Vec<String> = rule
                    .protocol
                    .iter()
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty())
                    .collect();
                if !protos.is_empty() {
                    r.insert("protocol".into(), json!(protos));
                }

                let procs: Vec<String> = rule
                    .process
                    .iter()
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty())
                    .collect();
                if !procs.is_empty() {
                    r.insert("process".into(), json!(procs));
                }

                // Only include rule if at least one matcher exists
                if r.len() > 2 {
                    rules.push(Value::Object(r));
                }
            }

            rules.push(json!({
                "type": "field",
                "network": "tcp,udp",
                "outboundTag": "proxy"
            }));
        }
    }

    let mut root = Map::new();
    root.insert(
        "log".into(),
        json!({
            "loglevel": core.log_level
        }),
    );
    root.insert("stats".into(), json!({}));
    root.insert(
        "api".into(),
        json!({
            "tag": "api",
            "services": ["StatsService"]
        }),
    );
    root.insert(
        "policy".into(),
        json!({
            "levels": {
                "0": {
                    "statsUserUplink": true,
                    "statsUserDownlink": true
                }
            },
            "system": {
                "statsInboundUplink": true,
                "statsInboundDownlink": true,
                "statsOutboundUplink": true,
                "statsOutboundDownlink": true
            }
        }),
    );

    if core.dns.enabled {
        let mut servers: Vec<Value> = Vec::new();
        if core.dns.use_fakedns {
            servers.push(json!("fakedns"));
            root.insert(
                "fakedns".into(),
                json!([{
                    "ipPool": core.dns.fakedns_pool,
                    "poolSize": core.dns.fakedns_pool_size
                }]),
            );
        }
        for s in &core.dns.servers {
            if s.address.trim().is_empty() {
                continue;
            }
            if s.domains.is_empty() && s.expect_ips.is_empty() && s.port.is_none() && !s.skip_fallback
            {
                servers.push(json!(s.address.trim()));
            } else {
                let mut srv = Map::new();
                srv.insert("address".into(), json!(s.address.trim()));
                if let Some(pt) = s.port {
                    srv.insert("port".into(), json!(pt));
                }
                if !s.domains.is_empty() {
                    srv.insert("domains".into(), json!(s.domains));
                }
                if !s.expect_ips.is_empty() {
                    srv.insert("expectIPs".into(), json!(s.expect_ips));
                }
                if s.skip_fallback {
                    srv.insert("skipFallback".into(), json!(true));
                }
                servers.push(Value::Object(srv));
            }
        }
        root.insert(
            "dns".into(),
            json!({
                "servers": servers,
                "queryStrategy": core.dns.query_strategy,
                "disableCache": core.dns.disable_cache,
                "disableFallback": core.dns.disable_fallback,
                "disableFallbackIfMatch": core.dns.disable_fallback_if_match
            }),
        );
    }

    root.insert("inbounds".into(), Value::Array(inbounds));
    root.insert("outbounds".into(), Value::Array(outbounds));
    root.insert(
        "routing".into(),
        json!({
            "domainStrategy": core.domain_strategy,
            "domainMatcher": core.domain_matcher,
            "rules": rules
        }),
    );

    Ok(Value::Object(root))
}

fn build_proxy_outbound(profile: &ServerProfile, core: &CoreSettings, use_fragment: bool) -> Value {
    let (protocol_str, settings) = match profile.protocol {
        Protocol::Vless => {
            let mut user = Map::new();
            user.insert("id".into(), json!(profile.uuid_or_password));
            user.insert(
                "encryption".into(),
                json!(if profile.encryption.is_empty() {
                    "none"
                } else {
                    &profile.encryption
                }),
            );
            if !profile.flow.is_empty() {
                user.insert("flow".into(), json!(profile.flow));
            }
            (
                "vless",
                json!({
                    "vnext": [{
                        "address": profile.address,
                        "port": profile.port,
                        "users": [Value::Object(user)]
                    }]
                }),
            )
        }
        Protocol::Vmess => (
            "vmess",
            json!({
                "vnext": [{
                    "address": profile.address,
                    "port": profile.port,
                    "users": [{
                        "id": profile.uuid_or_password,
                        "alterId": profile.alter_id,
                        "security": if profile.encryption.is_empty() { "auto" } else { &profile.encryption }
                    }]
                }]
            }),
        ),
        Protocol::Trojan => (
            "trojan",
            json!({
                "servers": [{
                    "address": profile.address,
                    "port": profile.port,
                    "password": profile.uuid_or_password
                }]
            }),
        ),
        Protocol::Shadowsocks => (
            "shadowsocks",
            json!({
                "servers": [{
                    "address": profile.address,
                    "port": profile.port,
                    "method": profile.method,
                    "password": profile.uuid_or_password
                }]
            }),
        ),
        Protocol::Socks => {
            let mut server = Map::new();
            server.insert("address".into(), json!(profile.address));
            server.insert("port".into(), json!(profile.port));
            if !profile.username.is_empty() || !profile.uuid_or_password.is_empty() {
                server.insert(
                    "users".into(),
                    json!([{
                        "user": profile.username,
                        "pass": profile.uuid_or_password
                    }]),
                );
            }
            (
                "socks",
                json!({
                    "servers": [Value::Object(server)]
                }),
            )
        }
        Protocol::Http => {
            let mut server = Map::new();
            server.insert("address".into(), json!(profile.address));
            server.insert("port".into(), json!(profile.port));
            if !profile.username.is_empty() || !profile.uuid_or_password.is_empty() {
                server.insert(
                    "users".into(),
                    json!([{
                        "user": profile.username,
                        "pass": profile.uuid_or_password
                    }]),
                );
            }
            (
                "http",
                json!({
                    "servers": [Value::Object(server)]
                }),
            )
        }
    };

    // Stream settings
    let mut stream = Map::new();
    let network = match profile.transport.transport_type {
        TransportType::Raw => "raw",
        TransportType::Xhttp => "xhttp",
        TransportType::Ws => "ws",
        TransportType::Grpc => "grpc",
        TransportType::HttpUpgrade => "httpupgrade",
        TransportType::Kcp => "kcp",
    };
    stream.insert("network".into(), json!(network));

    match profile.transport.transport_type {
        TransportType::Raw => {
            if profile.transport.header_type == "http" {
                let mut req = Map::new();
                if !profile.transport.path.is_empty() {
                    req.insert("path".into(), json!([profile.transport.path]));
                }
                if !profile.transport.host.is_empty() {
                    req.insert(
                        "headers".into(),
                        json!({ "Host": [profile.transport.host] }),
                    );
                }
                stream.insert(
                    "rawSettings".into(),
                    json!({
                        "header": {
                            "type": "http",
                            "request": Value::Object(req)
                        }
                    }),
                );
            }
        }
        TransportType::Xhttp => {
            let mut xhttp = Map::new();
            if !profile.transport.host.is_empty() {
                xhttp.insert("host".into(), json!(profile.transport.host));
            }
            if !profile.transport.path.is_empty() {
                xhttp.insert("path".into(), json!(profile.transport.path));
            }
            if !profile.transport.mode.is_empty() {
                xhttp.insert("mode".into(), json!(profile.transport.mode));
            }
            if !profile.transport.extra_json.trim().is_empty() {
                if let Ok(extra_val) = serde_json::from_str::<Value>(&profile.transport.extra_json) {
                    xhttp.insert("extra".into(), extra_val);
                }
            }
            stream.insert("xhttpSettings".into(), Value::Object(xhttp));
        }
        TransportType::Ws => {
            let mut ws = Map::new();
            ws.insert(
                "path".into(),
                json!(if profile.transport.path.is_empty() {
                    "/"
                } else {
                    &profile.transport.path
                }),
            );
            if !profile.transport.host.is_empty() {
                ws.insert("host".into(), json!(profile.transport.host));
            }
            stream.insert("wsSettings".into(), Value::Object(ws));
        }
        TransportType::Grpc => {
            let mut grpc = Map::new();
            if !profile.transport.service_name.is_empty() {
                grpc.insert("serviceName".into(), json!(profile.transport.service_name));
            }
            if !profile.transport.authority.is_empty() {
                grpc.insert("authority".into(), json!(profile.transport.authority));
            }
            if profile.transport.mode == "multi" {
                grpc.insert("multiMode".into(), json!(true));
            }
            stream.insert("grpcSettings".into(), Value::Object(grpc));
        }
        TransportType::HttpUpgrade => {
            let mut hu = Map::new();
            hu.insert(
                "path".into(),
                json!(if profile.transport.path.is_empty() {
                    "/"
                } else {
                    &profile.transport.path
                }),
            );
            if !profile.transport.host.is_empty() {
                hu.insert("host".into(), json!(profile.transport.host));
            }
            stream.insert("httpupgradeSettings".into(), Value::Object(hu));
        }
        TransportType::Kcp => {
            let mut kcp = Map::new();
            if !profile.transport.header_type.is_empty() {
                kcp.insert(
                    "header".into(),
                    json!({ "type": profile.transport.header_type }),
                );
            }
            if !profile.transport.seed.is_empty() {
                kcp.insert("seed".into(), json!(profile.transport.seed));
            }
            stream.insert("kcpSettings".into(), Value::Object(kcp));
        }
    }

    match profile.security.security_type {
        SecurityType::None => {
            stream.insert("security".into(), json!("none"));
        }
        SecurityType::Tls => {
            stream.insert("security".into(), json!("tls"));
            let mut tls = Map::new();
            let sni = if !profile.security.sni.is_empty() {
                profile.security.sni.clone()
            } else if !profile.transport.host.is_empty() {
                profile.transport.host.clone()
            } else {
                profile.address.clone()
            };
            tls.insert("serverName".into(), json!(sni));
            tls.insert("allowInsecure".into(), json!(profile.security.allow_insecure));
            if !profile.security.fingerprint.is_empty() {
                tls.insert("fingerprint".into(), json!(profile.security.fingerprint));
            }
            if !profile.security.alpn.is_empty() {
                let alpn_vec: Vec<String> = profile
                    .security
                    .alpn
                    .split(',')
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty())
                    .collect();
                if !alpn_vec.is_empty() {
                    tls.insert("alpn".into(), json!(alpn_vec));
                }
            }
            if !profile.security.ech_config_list.is_empty() {
                tls.insert(
                    "echConfigList".into(),
                    json!(profile.security.ech_config_list),
                );
            }
            stream.insert("tlsSettings".into(), Value::Object(tls));
        }
        SecurityType::Reality => {
            stream.insert("security".into(), json!("reality"));
            let mut reality = Map::new();
            reality.insert(
                "fingerprint".into(),
                json!(if profile.security.fingerprint.is_empty() {
                    "chrome"
                } else {
                    &profile.security.fingerprint
                }),
            );
            if !profile.security.sni.is_empty() {
                reality.insert("serverName".into(), json!(profile.security.sni));
            }
            reality.insert("publicKey".into(), json!(profile.security.public_key));
            reality.insert("shortId".into(), json!(profile.security.short_id));
            if !profile.security.spider_x.is_empty() {
                reality.insert("spiderX".into(), json!(profile.security.spider_x));
            }
            if !profile.security.mldsa65_verify.is_empty() {
                reality.insert(
                    "mldsa65Verify".into(),
                    json!(profile.security.mldsa65_verify),
                );
            }
            stream.insert("realitySettings".into(), Value::Object(reality));
        }
    }

    // Sockopt
    let mut sockopt = Map::new();
    if profile.sockopt.tcp_fast_open {
        sockopt.insert("tcpFastOpen".into(), json!(true));
    }
    if profile.sockopt.tcp_no_delay {
        sockopt.insert("tcpNoDelay".into(), json!(true));
    }
    if profile.sockopt.tcp_keep_alive_interval > 0 {
        sockopt.insert(
            "tcpKeepAliveInterval".into(),
            json!(profile.sockopt.tcp_keep_alive_interval),
        );
    }
    if !profile.sockopt.interface_name.is_empty() {
        sockopt.insert("interface".into(), json!(profile.sockopt.interface_name));
    }
    if use_fragment {
        sockopt.insert("dialerProxy".into(), json!("fragment-out"));
    } else if !profile.sockopt.dialer_proxy.is_empty() {
        sockopt.insert("dialerProxy".into(), json!(profile.sockopt.dialer_proxy));
    }
    if !sockopt.is_empty() {
        stream.insert("sockopt".into(), Value::Object(sockopt));
    }

    // Mux (disabled if VLESS flow is set, per Xray spec!)
    let mux_cfg = if profile.mux.enabled {
        &profile.mux
    } else {
        &core.mux_default
    };
    let mux_enabled = mux_cfg.enabled && profile.flow.is_empty();

    let mut outbound = Map::new();
    outbound.insert("tag".into(), json!("proxy"));
    outbound.insert("protocol".into(), json!(protocol_str));
    outbound.insert("settings".into(), settings);
    outbound.insert("streamSettings".into(), Value::Object(stream));
    if mux_enabled {
        outbound.insert(
            "mux".into(),
            json!({
                "enabled": true,
                "concurrency": mux_cfg.concurrency,
                "xudpConcurrency": mux_cfg.xudp_concurrency,
                "xudpProxyUDP443": mux_cfg.xudp_proxy_udp443
            }),
        );
    }

    Value::Object(outbound)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::uri_parser::parse_uri;

    #[test]
    fn test_build_xray_config_vless_reality_with_fragment() {
        let uri = "vless://11111111-1111-1111-1111-111111111111@example.com:443?encryption=none&flow=xtls-rprx-vision&security=reality&sni=www.google.com&fp=chrome&pbk=pubkey123&sid=01&type=raw#Test";
        let profile = parse_uri(uri, "local").unwrap();
        let mut core = CoreSettings::default();
        core.fragment.enabled = true;

        let cfg = build_xray_config(&profile, &core).unwrap();
        let outbounds = cfg["outbounds"].as_array().unwrap();
        assert_eq!(outbounds[0]["tag"], "proxy");
        assert_eq!(
            outbounds[0]["streamSettings"]["sockopt"]["dialerProxy"],
            "fragment-out"
        );
        assert!(outbounds.iter().any(|o| o["tag"] == "fragment-out"));
    }
}
