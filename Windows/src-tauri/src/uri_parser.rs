use crate::models::{Protocol, SecurityType, ServerProfile, TransportType};
use anyhow::{anyhow, Result};
use base64::{engine::general_purpose, Engine as _};
use percent_encoding::{percent_decode_str, utf8_percent_encode, NON_ALPHANUMERIC};
use serde_json::Value;
use std::collections::HashMap;
use url::Url;

pub fn decode_base64_flexible(input: &str) -> Result<String> {
    let trimmed = input.trim();
    let cleaned: String = trimmed.chars().filter(|c| !c.is_whitespace()).collect();
    let padded = match cleaned.len() % 4 {
        2 => format!("{cleaned}=="),
        3 => format!("{cleaned}="),
        _ => cleaned.clone(),
    };

    if let Ok(bytes) = general_purpose::STANDARD.decode(&padded) {
        if let Ok(s) = String::from_utf8(bytes) {
            return Ok(s);
        }
    }
    if let Ok(bytes) = general_purpose::URL_SAFE.decode(&padded) {
        if let Ok(s) = String::from_utf8(bytes) {
            return Ok(s);
        }
    }
    if let Ok(bytes) = general_purpose::STANDARD_NO_PAD.decode(&cleaned) {
        if let Ok(s) = String::from_utf8(bytes) {
            return Ok(s);
        }
    }
    if let Ok(bytes) = general_purpose::URL_SAFE_NO_PAD.decode(&cleaned) {
        if let Ok(s) = String::from_utf8(bytes) {
            return Ok(s);
        }
    }
    Err(anyhow!("Invalid base64 payload"))
}

fn percent_decode(s: &str) -> String {
    percent_decode_str(s).decode_utf8_lossy().to_string()
}

fn query_map(url: &Url) -> HashMap<String, String> {
    url.query_pairs()
        .map(|(k, v)| (k.to_string(), v.to_string()))
        .collect()
}

fn parse_transport_type(s: &str) -> TransportType {
    match s.to_lowercase().as_str() {
        "xhttp" | "splithttp" => TransportType::Xhttp,
        "ws" | "websocket" => TransportType::Ws,
        "grpc" => TransportType::Grpc,
        "httpupgrade" => TransportType::HttpUpgrade,
        "kcp" | "mkcp" => TransportType::Kcp,
        _ => TransportType::Raw,
    }
}

fn parse_security_type(s: &str) -> SecurityType {
    match s.to_lowercase().as_str() {
        "tls" => SecurityType::Tls,
        "reality" => SecurityType::Reality,
        _ => SecurityType::None,
    }
}

fn apply_common_params(profile: &mut ServerProfile, q: &HashMap<String, String>) {
    if let Some(t) = q.get("type").or_else(|| q.get("net")) {
        profile.transport.transport_type = parse_transport_type(t);
    }
    if let Some(host) = q.get("host") {
        profile.transport.host = host.clone();
    }
    if let Some(path) = q.get("path") {
        profile.transport.path = path.clone();
    }
    if let Some(mode) = q.get("mode") {
        profile.transport.mode = mode.clone();
    }
    if let Some(sn) = q.get("serviceName").or_else(|| q.get("servicename")) {
        profile.transport.service_name = sn.clone();
    }
    if let Some(auth) = q.get("authority") {
        profile.transport.authority = auth.clone();
    }
    if let Some(ht) = q.get("headerType").or_else(|| q.get("headertype")) {
        profile.transport.header_type = ht.clone();
    }
    if let Some(seed) = q.get("seed") {
        profile.transport.seed = seed.clone();
    }
    if let Some(extra) = q.get("extra") {
        profile.transport.extra_json = extra.clone();
    }

    if let Some(sec) = q.get("security") {
        profile.security.security_type = parse_security_type(sec);
    }
    if let Some(sni) = q.get("sni").or_else(|| q.get("peer")) {
        profile.security.sni = sni.clone();
    }
    if let Some(alpn) = q.get("alpn") {
        profile.security.alpn = alpn.clone();
    }
    if let Some(fp) = q.get("fp") {
        profile.security.fingerprint = fp.clone();
    }
    if let Some(allow) = q.get("allowInsecure").or_else(|| q.get("insecure")) {
        profile.security.allow_insecure = allow == "1" || allow.eq_ignore_ascii_case("true");
    }
    if let Some(pbk) = q.get("pbk") {
        profile.security.public_key = pbk.clone();
    }
    if let Some(sid) = q.get("sid") {
        profile.security.short_id = sid.clone();
    }
    if let Some(spx) = q.get("spx") {
        profile.security.spider_x = spx.clone();
    }
    if let Some(pqv) = q.get("pqv") {
        profile.security.mldsa65_verify = pqv.clone();
    }
    if let Some(ech) = q.get("ech") {
        profile.security.ech_config_list = ech.clone();
    }
}

pub fn parse_uri(raw: &str, group_id: &str) -> Result<ServerProfile> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(anyhow!("Empty URI"));
    }

    let lower = trimmed.to_lowercase();
    let mut profile = if lower.starts_with("vless://") {
        parse_vless(trimmed)?
    } else if lower.starts_with("vmess://") {
        parse_vmess(trimmed)?
    } else if lower.starts_with("trojan://") {
        parse_trojan(trimmed)?
    } else if lower.starts_with("ss://") {
        parse_shadowsocks(trimmed)?
    } else if lower.starts_with("socks://") || lower.starts_with("socks5://") {
        parse_socks(trimmed)?
    } else if lower.starts_with("http://") || lower.starts_with("https://") {
        parse_http_proxy(trimmed)?
    } else {
        return Err(anyhow!("Неподдерживаемый формат ссылки"));
    };

    profile.group_id = group_id.to_string();
    profile.raw_uri = trimmed.to_string();
    if profile.name.trim().is_empty() {
        profile.name = format!("{}:{}", profile.address, profile.port);
    }
    Ok(profile)
}

fn parse_vless(raw: &str) -> Result<ServerProfile> {
    let url = Url::parse(raw)?;
    let address = url.host_str().ok_or_else(|| anyhow!("Missing host"))?.trim_matches(|c| c == '[' || c == ']').to_string();
    let port = url.port().unwrap_or(443);
    let uuid = percent_decode(url.username());
    if uuid.is_empty() {
        return Err(anyhow!("Missing VLESS UUID"));
    }
    let q = query_map(&url);

    let mut profile = ServerProfile {
        protocol: Protocol::Vless,
        address,
        port,
        uuid_or_password: uuid,
        encryption: q.get("encryption").cloned().unwrap_or_else(|| "none".to_string()),
        flow: q.get("flow").cloned().unwrap_or_default(),
        name: url.fragment().map(percent_decode).unwrap_or_default(),
        ..Default::default()
    };
    apply_common_params(&mut profile, &q);
    Ok(profile)
}

fn parse_vmess(raw: &str) -> Result<ServerProfile> {
    let body = raw[8..].trim();
    if let Ok(decoded) = decode_base64_flexible(body) {
        if let Ok(v) = serde_json::from_str::<Value>(&decoded) {
            let address = v.get("add").and_then(|x| x.as_str()).unwrap_or("").to_string();
            if address.is_empty() {
                return Err(anyhow!("Missing VMess address"));
            }
            let port = v
                .get("port")
                .and_then(|x| {
                    x.as_u64()
                        .or_else(|| x.as_str().and_then(|s| s.parse::<u64>().ok()))
                })
                .unwrap_or(443) as u16;
            let alter_id = v
                .get("aid")
                .and_then(|x| {
                    x.as_u64()
                        .or_else(|| x.as_str().and_then(|s| s.parse::<u64>().ok()))
                })
                .unwrap_or(0) as u16;

            let mut profile = ServerProfile {
                protocol: Protocol::Vmess,
                name: v.get("ps").and_then(|x| x.as_str()).unwrap_or("").to_string(),
                address,
                port,
                uuid_or_password: v.get("id").and_then(|x| x.as_str()).unwrap_or("").to_string(),
                encryption: v
                    .get("scy")
                    .and_then(|x| x.as_str())
                    .filter(|s| !s.is_empty())
                    .unwrap_or("auto")
                    .to_string(),
                alter_id,
                ..Default::default()
            };

            let net = v.get("net").and_then(|x| x.as_str()).unwrap_or("tcp");
            profile.transport.transport_type = parse_transport_type(net);
            profile.transport.host = v.get("host").and_then(|x| x.as_str()).unwrap_or("").to_string();
            profile.transport.path = v.get("path").and_then(|x| x.as_str()).unwrap_or("").to_string();
            profile.transport.header_type = v.get("type").and_then(|x| x.as_str()).unwrap_or("").to_string();
            if profile.transport.transport_type == TransportType::Grpc {
                profile.transport.service_name = profile.transport.path.clone();
            }

            let tls = v.get("tls").and_then(|x| x.as_str()).unwrap_or("");
            profile.security.security_type = if tls.eq_ignore_ascii_case("tls") {
                SecurityType::Tls
            } else if tls.eq_ignore_ascii_case("reality") {
                SecurityType::Reality
            } else {
                SecurityType::None
            };
            profile.security.sni = v.get("sni").and_then(|x| x.as_str()).unwrap_or("").to_string();
            profile.security.alpn = v.get("alpn").and_then(|x| x.as_str()).unwrap_or("").to_string();
            profile.security.fingerprint = v.get("fp").and_then(|x| x.as_str()).unwrap_or("").to_string();
            return Ok(profile);
        }
    }

    // Fallback: standard URI vmess://uuid@host:port?params#name
    let url = Url::parse(raw)?;
    let address = url.host_str().ok_or_else(|| anyhow!("Missing host"))?.trim_matches(|c| c == '[' || c == ']').to_string();
    let port = url.port().unwrap_or(443);
    let q = query_map(&url);
    let mut profile = ServerProfile {
        protocol: Protocol::Vmess,
        address,
        port,
        uuid_or_password: percent_decode(url.username()),
        encryption: q.get("encryption").cloned().unwrap_or_else(|| "auto".to_string()),
        name: url.fragment().map(percent_decode).unwrap_or_default(),
        ..Default::default()
    };
    apply_common_params(&mut profile, &q);
    Ok(profile)
}

fn parse_trojan(raw: &str) -> Result<ServerProfile> {
    let url = Url::parse(raw)?;
    let address = url.host_str().ok_or_else(|| anyhow!("Missing host"))?.trim_matches(|c| c == '[' || c == ']').to_string();
    let port = url.port().unwrap_or(443);
    let password = percent_decode(url.username());
    let q = query_map(&url);

    let mut profile = ServerProfile {
        protocol: Protocol::Trojan,
        address,
        port,
        uuid_or_password: password,
        name: url.fragment().map(percent_decode).unwrap_or_default(),
        ..Default::default()
    };
    profile.security.security_type = SecurityType::Tls; // Trojan defaults to TLS unless overridden
    apply_common_params(&mut profile, &q);
    Ok(profile)
}

fn parse_shadowsocks(raw: &str) -> Result<ServerProfile> {
    // Handle fragment first
    let (without_frag, frag) = match raw.split_once('#') {
        Some((a, b)) => (a, percent_decode(b)),
        None => (raw, String::new()),
    };
    let rest = &without_frag[5..]; // strip "ss://"
    let (main_part, _query) = match rest.split_once('?') {
        Some((a, b)) => (a, b),
        None => (rest, ""),
    };

    let (method, password, address, port) = if let Some((userinfo, hostport)) = main_part.split_once('@') {
        let decoded_userinfo = if !userinfo.contains(':') {
            decode_base64_flexible(userinfo)?
        } else {
            percent_decode(userinfo)
        };
        let (m, p) = decoded_userinfo
            .split_once(':')
            .ok_or_else(|| anyhow!("Invalid Shadowsocks userinfo"))?;
        let (h, pt) = split_host_port(hostport)?;
        (m.to_string(), p.to_string(), h, pt)
    } else {
        let decoded = decode_base64_flexible(main_part)?;
        let (userinfo, hostport) = decoded
            .rsplit_once('@')
            .ok_or_else(|| anyhow!("Invalid legacy Shadowsocks URI"))?;
        let (m, p) = userinfo
            .split_once(':')
            .ok_or_else(|| anyhow!("Invalid Shadowsocks userinfo"))?;
        let (h, pt) = split_host_port(hostport)?;
        (m.to_string(), p.to_string(), h, pt)
    };

    Ok(ServerProfile {
        protocol: Protocol::Shadowsocks,
        name: frag,
        address,
        port,
        method,
        uuid_or_password: password,
        ..Default::default()
    })
}

fn parse_socks(raw: &str) -> Result<ServerProfile> {
    let normalized = if raw.to_lowercase().starts_with("socks5://") {
        format!("socks://{}", &raw[9..])
    } else {
        raw.to_string()
    };
    let url = Url::parse(&normalized)?;
    let address = url.host_str().ok_or_else(|| anyhow!("Missing host"))?.trim_matches(|c| c == '[' || c == ']').to_string();
    let port = url.port().unwrap_or(1080);
    let username = percent_decode(url.username());
    let password = url.password().map(percent_decode).unwrap_or_default();

    Ok(ServerProfile {
        protocol: Protocol::Socks,
        name: url.fragment().map(percent_decode).unwrap_or_default(),
        address,
        port,
        username,
        uuid_or_password: password,
        ..Default::default()
    })
}

fn parse_http_proxy(raw: &str) -> Result<ServerProfile> {
    let url = Url::parse(raw)?;
    let address = url.host_str().ok_or_else(|| anyhow!("Missing host"))?.trim_matches(|c| c == '[' || c == ']').to_string();
    let is_https = url.scheme().eq_ignore_ascii_case("https");
    let port = url.port().unwrap_or(if is_https { 443 } else { 8080 });
    let username = percent_decode(url.username());
    let password = url.password().map(percent_decode).unwrap_or_default();

    let mut profile = ServerProfile {
        protocol: Protocol::Http,
        name: url.fragment().map(percent_decode).unwrap_or_default(),
        address,
        port,
        username,
        uuid_or_password: password,
        ..Default::default()
    };
    if is_https {
        profile.security.security_type = SecurityType::Tls;
    }
    Ok(profile)
}

fn split_host_port(hostport: &str) -> Result<(String, u16)> {
    let trimmed = hostport.trim().trim_end_matches('/');
    if trimmed.starts_with('[') {
        if let Some((h, p)) = trimmed.rsplit_once("]:") {
            let host = h.trim_start_matches('[').to_string();
            let port = p.parse::<u16>()?;
            return Ok((host, port));
        }
    }
    let (h, p) = trimmed
        .rsplit_once(':')
        .ok_or_else(|| anyhow!("Missing port in host:port"))?;
    Ok((h.to_string(), p.parse::<u16>()?))
}

/// Parses subscription payload or clipboard text containing one or more URIs (plain or base64-encoded).
pub fn parse_import_payload(payload: &str, group_id: &str) -> (Vec<ServerProfile>, Vec<String>) {
    let trimmed = payload.trim();
    if trimmed.is_empty() {
        return (vec![], vec!["Input is empty".to_string()]);
    }

    let decoded_text = if !trimmed.contains("://") && !trimmed.starts_with('{') {
        decode_base64_flexible(trimmed).unwrap_or_else(|_| trimmed.to_string())
    } else {
        trimmed.to_string()
    };

    let mut profiles = Vec::new();
    let mut errors = Vec::new();

    for line in decoded_text.lines() {
        let l = line.trim();
        if l.is_empty() || l.starts_with('#') || l.starts_with("//") {
            continue;
        }
        match parse_uri(l, group_id) {
            Ok(p) => profiles.push(p),
            Err(e) => errors.push(format!("{}: {}", &l[..l.len().min(32)], e)),
        }
    }

    (profiles, errors)
}

fn enc(s: &str) -> String {
    utf8_percent_encode(s, NON_ALPHANUMERIC).to_string()
}

pub fn profile_to_uri(p: &ServerProfile) -> String {
    let host = if p.address.contains(':') && !p.address.starts_with('[') {
        format!("[{}]", p.address)
    } else {
        p.address.clone()
    };

    match p.protocol {
        Protocol::Vless | Protocol::Trojan => {
            let scheme = if p.protocol == Protocol::Vless { "vless" } else { "trojan" };
            let mut params: Vec<String> = Vec::new();
            if p.protocol == Protocol::Vless {
                let enc_val = if p.encryption.is_empty() { "none" } else { &p.encryption };
                params.push(format!("encryption={}", enc(enc_val)));
                if !p.flow.is_empty() {
                    params.push(format!("flow={}", enc(&p.flow)));
                }
            }
            let t = match p.transport.transport_type {
                TransportType::Raw => "raw",
                TransportType::Xhttp => "xhttp",
                TransportType::Ws => "ws",
                TransportType::Grpc => "grpc",
                TransportType::HttpUpgrade => "httpupgrade",
                TransportType::Kcp => "kcp",
            };
            params.push(format!("type={t}"));
            if !p.transport.host.is_empty() {
                params.push(format!("host={}", enc(&p.transport.host)));
            }
            if !p.transport.path.is_empty() {
                params.push(format!("path={}", enc(&p.transport.path)));
            }
            if !p.transport.mode.is_empty() {
                params.push(format!("mode={}", enc(&p.transport.mode)));
            }
            if !p.transport.service_name.is_empty() {
                params.push(format!("serviceName={}", enc(&p.transport.service_name)));
            }
            let sec = match p.security.security_type {
                SecurityType::None => "none",
                SecurityType::Tls => "tls",
                SecurityType::Reality => "reality",
            };
            params.push(format!("security={sec}"));
            if !p.security.sni.is_empty() {
                params.push(format!("sni={}", enc(&p.security.sni)));
            }
            if !p.security.fingerprint.is_empty() {
                params.push(format!("fp={}", enc(&p.security.fingerprint)));
            }
            if !p.security.alpn.is_empty() {
                params.push(format!("alpn={}", enc(&p.security.alpn)));
            }
            if p.security.allow_insecure {
                params.push("allowInsecure=1".to_string());
            }
            if p.security.security_type == SecurityType::Reality {
                if !p.security.public_key.is_empty() {
                    params.push(format!("pbk={}", enc(&p.security.public_key)));
                }
                if !p.security.short_id.is_empty() {
                    params.push(format!("sid={}", enc(&p.security.short_id)));
                }
                if !p.security.spider_x.is_empty() {
                    params.push(format!("spx={}", enc(&p.security.spider_x)));
                }
            }
            format!(
                "{}://{}@{}:{}?{}#{}",
                scheme,
                enc(&p.uuid_or_password),
                host,
                p.port,
                params.join("&"),
                enc(&p.name)
            )
        }
        Protocol::Vmess => {
            let net = match p.transport.transport_type {
                TransportType::Raw => "tcp",
                TransportType::Xhttp => "xhttp",
                TransportType::Ws => "ws",
                TransportType::Grpc => "grpc",
                TransportType::HttpUpgrade => "httpupgrade",
                TransportType::Kcp => "kcp",
            };
            let tls = match p.security.security_type {
                SecurityType::Tls => "tls",
                SecurityType::Reality => "reality",
                SecurityType::None => "",
            };
            let json = serde_json::json!({
                "v": "2",
                "ps": p.name,
                "add": p.address,
                "port": p.port,
                "id": p.uuid_or_password,
                "aid": p.alter_id,
                "scy": if p.encryption.is_empty() { "auto" } else { &p.encryption },
                "net": net,
                "type": if p.transport.header_type.is_empty() { "none" } else { &p.transport.header_type },
                "host": p.transport.host,
                "path": if p.transport.transport_type == TransportType::Grpc { &p.transport.service_name } else { &p.transport.path },
                "tls": tls,
                "sni": p.security.sni,
                "alpn": p.security.alpn,
                "fp": p.security.fingerprint
            });
            let b64 = general_purpose::STANDARD.encode(json.to_string());
            format!("vmess://{b64}")
        }
        Protocol::Shadowsocks => {
            let userinfo = format!("{}:{}", p.method, p.uuid_or_password);
            let b64 = general_purpose::URL_SAFE_NO_PAD.encode(userinfo);
            format!("ss://{}@{}:{}#{}", b64, host, p.port, enc(&p.name))
        }
        Protocol::Socks => {
            if p.username.is_empty() {
                format!("socks://{}:{}#{}", host, p.port, enc(&p.name))
            } else {
                format!(
                    "socks://{}:{}@{}:{}#{}",
                    enc(&p.username),
                    enc(&p.uuid_or_password),
                    host,
                    p.port,
                    enc(&p.name)
                )
            }
        }
        Protocol::Http => {
            let scheme = if p.security.security_type == SecurityType::Tls { "https" } else { "http" };
            if p.username.is_empty() {
                format!("{}://{}:{}#{}", scheme, host, p.port, enc(&p.name))
            } else {
                format!(
                    "{}://{}:{}@{}:{}#{}",
                    scheme,
                    enc(&p.username),
                    enc(&p.uuid_or_password),
                    host,
                    p.port,
                    enc(&p.name)
                )
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_vless_reality() {
        let uri = "vless://11111111-1111-1111-1111-111111111111@1.2.3.4:443?encryption=none&flow=xtls-rprx-vision&security=reality&sni=www.microsoft.com&fp=chrome&pbk=abc123&sid=01ab&spx=%2F&type=raw#Maligon%20DE";
        let p = parse_uri(uri, "local").unwrap();
        assert_eq!(p.protocol, Protocol::Vless);
        assert_eq!(p.address, "1.2.3.4");
        assert_eq!(p.port, 443);
        assert_eq!(p.flow, "xtls-rprx-vision");
        assert_eq!(p.security.security_type, SecurityType::Reality);
        assert_eq!(p.security.sni, "www.microsoft.com");
        assert_eq!(p.security.public_key, "abc123");
        assert_eq!(p.security.short_id, "01ab");
        assert_eq!(p.name, "Maligon DE");
    }

    #[test]
    fn test_parse_vmess_base64() {
        let raw_json = r#"{"v":"2","ps":"NL Server","add":"5.6.7.8","port":8443,"id":"22222222-2222-2222-2222-222222222222","aid":0,"net":"ws","host":"cdn.example.com","path":"/ws","tls":"tls","sni":"cdn.example.com"}"#;
        let uri = format!("vmess://{}", general_purpose::STANDARD.encode(raw_json));
        let p = parse_uri(&uri, "sub1").unwrap();
        assert_eq!(p.protocol, Protocol::Vmess);
        assert_eq!(p.name, "NL Server");
        assert_eq!(p.transport.transport_type, TransportType::Ws);
        assert_eq!(p.security.security_type, SecurityType::Tls);
        assert_eq!(p.port, 8443);
    }

    #[test]
    fn test_parse_ss_sip002() {
        let cred = general_purpose::URL_SAFE_NO_PAD.encode("aes-256-gcm:secretpass");
        let uri = format!("ss://{cred}@9.9.9.9:8388#SS-Node");
        let p = parse_uri(&uri, "local").unwrap();
        assert_eq!(p.protocol, Protocol::Shadowsocks);
        assert_eq!(p.method, "aes-256-gcm");
        assert_eq!(p.uuid_or_password, "secretpass");
        assert_eq!(p.port, 8388);
        assert_eq!(p.name, "SS-Node");
    }

    #[test]
    fn test_base64_subscription_import() {
        let list = "vless://11111111-1111-1111-1111-111111111111@1.1.1.1:443?security=tls#Node1\ntrojan://pass@2.2.2.2:443?sni=example.com#Node2";
        let b64 = general_purpose::STANDARD.encode(list);
        let (profiles, errors) = parse_import_payload(&b64, "sub1");
        assert!(errors.is_empty());
        assert_eq!(profiles.len(), 2);
        assert_eq!(profiles[0].name, "Node1");
        assert_eq!(profiles[1].protocol, Protocol::Trojan);
    }
}
