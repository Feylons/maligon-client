use crate::models::{IpInfo, ServerProfile, Subscription};
use crate::storage::get_bin_dir;
use crate::uri_parser::{decode_base64_flexible, parse_import_payload};
use anyhow::{anyhow, Result};
use serde_json::Value;
use std::fs;
use std::io::{Cursor, Read};
use std::net::SocketAddr;
use std::time::{Duration, Instant};
use tokio::net::TcpStream;

pub async fn tcp_ping(address: &str, port: u16, timeout_ms: u64) -> Option<i64> {
    let addr_str = format!("{address}:{port}");
    let start = Instant::now();
    let res = tokio::time::timeout(Duration::from_millis(timeout_ms.max(300)), async {
        let resolved: SocketAddr = tokio::net::lookup_host(&addr_str)
            .await
            .ok()?
            .next()?;
        TcpStream::connect(resolved).await.ok()
    })
    .await;

    match res {
        Ok(Some(_stream)) => Some(start.elapsed().as_millis().max(1) as i64),
        _ => None,
    }
}

pub async fn ping_many(
    targets: Vec<(String, String, u16)>,
    timeout_ms: u64,
) -> Vec<(String, Option<i64>)> {
    let mut set = tokio::task::JoinSet::new();
    for (id, addr, port) in targets {
        set.spawn(async move {
            let ms = tcp_ping(&addr, port, timeout_ms).await;
            (id, ms)
        });
    }
    let mut results = Vec::new();
    while let Some(res) = set.join_next().await {
        if let Ok(item) = res {
            results.push(item);
        }
    }
    results
}

pub async fn fetch_subscription(
    url: &str,
    existing_sub: Option<Subscription>,
    user_agent: &str,
) -> Result<(Subscription, Vec<ServerProfile>, Vec<String>)> {
    let ua = if user_agent.trim().is_empty() {
        "MaligonVPN/1.0 (Xray-core; Windows)"
    } else {
        user_agent.trim()
    };
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .user_agent(ua)
        .build()?;

    let resp = client.get(url).send().await?;
    if !resp.status().is_success() {
        return Err(anyhow!("HTTP {}", resp.status()));
    }

    let headers = resp.headers().clone();
    let body = resp.text().await?;

    let mut sub = existing_sub.unwrap_or_else(|| Subscription {
        url: url.to_string(),
        ..Default::default()
    });
    sub.url = url.to_string();
    sub.updated_at = chrono::Utc::now().timestamp();

    if let Some(title) = headers.get("profile-title").and_then(|v| v.to_str().ok()) {
        let cleaned = if let Some(b64) = title.strip_prefix("base64:") {
            decode_base64_flexible(b64).unwrap_or_else(|_| title.to_string())
        } else {
            title.to_string()
        };
        if !cleaned.trim().is_empty() {
            sub.name = cleaned.trim().to_string();
        }
    } else if sub.name == "Subscription" || sub.name.is_empty() {
        if let Ok(parsed) = url::Url::parse(url) {
            if let Some(host) = parsed.host_str() {
                sub.name = host.to_string();
            }
        }
    }

    if let Some(interval) = headers
        .get("profile-update-interval")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.parse::<u32>().ok())
    {
        sub.auto_update_minutes = interval.saturating_mul(60);
    }

    if let Some(web_url) = headers
        .get("profile-web-page-url")
        .and_then(|v| v.to_str().ok())
    {
        sub.web_page_url = Some(web_url.to_string());
    }

    if let Some(userinfo) = headers
        .get("subscription-userinfo")
        .and_then(|v| v.to_str().ok())
    {
        for part in userinfo.split(';') {
            let mut kv = part.trim().splitn(2, '=');
            if let (Some(k), Some(v)) = (kv.next(), kv.next()) {
                match k.trim().to_lowercase().as_str() {
                    "upload" => sub.upload_bytes = v.trim().parse::<u64>().ok(),
                    "download" => sub.download_bytes = v.trim().parse::<u64>().ok(),
                    "total" => sub.total_bytes = v.trim().parse::<u64>().ok(),
                    "expire" => sub.expire_timestamp = v.trim().parse::<i64>().ok(),
                    _ => {}
                }
            }
        }
    }

    let (profiles, errors) = parse_import_payload(&body, &sub.id);
    Ok((sub, profiles, errors))
}

pub async fn check_ip_info(socks_port: Option<u16>) -> Result<IpInfo> {
    let mut builder = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .user_agent("MaligonVPN/1.0");

    let via_proxy = if let Some(port) = socks_port {
        let proxy = reqwest::Proxy::all(format!("socks5h://127.0.0.1:{port}"))?;
        builder = builder.proxy(proxy);
        true
    } else {
        false
    };

    let client = builder.build()?;
    let start = Instant::now();
    let resp = client.get("https://ipwho.is/").send().await?;
    let latency_ms = start.elapsed().as_millis() as u64;
    let json: Value = resp.json().await?;

    let ip = json
        .get("ip")
        .and_then(|v| v.as_str())
        .unwrap_or("Unknown")
        .to_string();
    let country = json
        .get("country")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    let city = json
        .get("city")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    let isp = json
        .get("connection")
        .and_then(|c| c.get("isp"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());

    Ok(IpInfo {
        ip,
        country,
        city,
        isp,
        via_proxy,
        latency_ms,
    })
}

pub async fn test_proxy_url_latency(socks_port: u16, test_url: &str) -> Result<u64> {
    let proxy = reqwest::Proxy::all(format!("socks5h://127.0.0.1:{socks_port}"))?;
    let client = reqwest::Client::builder()
        .proxy(proxy)
        .timeout(Duration::from_secs(8))
        .build()?;
    let start = Instant::now();
    let resp = client.get(test_url).send().await?;
    let _ = resp.status();
    Ok(start.elapsed().as_millis().max(1) as u64)
}

pub async fn download_xray_latest() -> Result<String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(120))
        .user_agent("MaligonVPN/1.0")
        .build()?;

    let release: Value = client
        .get("https://api.github.com/repos/XTLS/Xray-core/releases/latest")
        .send()
        .await?
        .json()
        .await?;

    let tag = release
        .get("tag_name")
        .and_then(|v| v.as_str())
        .unwrap_or("latest")
        .to_string();

    let assets = release
        .get("assets")
        .and_then(|v| v.as_array())
        .ok_or_else(|| anyhow!("No assets in release"))?;

    let download_url = assets
        .iter()
        .find(|a| {
            a.get("name")
                .and_then(|n| n.as_str())
                .map(|n| n.eq_ignore_ascii_case("Xray-windows-64.zip"))
                .unwrap_or(false)
        })
        .and_then(|a| a.get("browser_download_url"))
        .and_then(|u| u.as_str())
        .ok_or_else(|| anyhow!("Xray-windows-64.zip not found in release"))?;

    let bytes = client.get(download_url).send().await?.bytes().await?;
    let bin_dir = get_bin_dir();

    let mut archive = zip::ZipArchive::new(Cursor::new(bytes))?;
    for i in 0..archive.len() {
        let mut file = archive.by_index(i)?;
        let name = file.name().to_string();
        if matches!(
            name.as_str(),
            "xray.exe" | "wintun.dll" | "geoip.dat" | "geosite.dat"
        ) {
            let out_path = bin_dir.join(&name);
            let tmp_path = bin_dir.join(format!("{name}.new"));
            let mut buf = Vec::new();
            file.read_to_end(&mut buf)?;
            fs::write(&tmp_path, buf)?;
            if out_path.exists() {
                let _ = fs::remove_file(&out_path);
            }
            fs::rename(&tmp_path, &out_path)?;
        }
    }

    Ok(tag)
}

pub async fn download_geo_assets(source: &str) -> Result<String> {
    let (geoip_url, geosite_url) = match source {
        "ru" => (
            "https://github.com/runetfreedom/russia-v2ray-rules-dat/releases/latest/download/geoip.dat",
            "https://github.com/runetfreedom/russia-v2ray-rules-dat/releases/latest/download/geosite.dat",
        ),
        _ => (
            "https://github.com/Loyalsoldier/v2ray-rules-dat/releases/latest/download/geoip.dat",
            "https://github.com/Loyalsoldier/v2ray-rules-dat/releases/latest/download/geosite.dat",
        ),
    };

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(120))
        .user_agent("MaligonVPN/1.0")
        .build()?;

    let bin_dir = get_bin_dir();

    let geoip_bytes = client.get(geoip_url).send().await?.bytes().await?;
    fs::write(bin_dir.join("geoip.dat"), geoip_bytes)?;

    let geosite_bytes = client.get(geosite_url).send().await?.bytes().await?;
    fs::write(bin_dir.join("geosite.dat"), geosite_bytes)?;

    Ok(format!("Updated geoip.dat & geosite.dat ({source})"))
}
