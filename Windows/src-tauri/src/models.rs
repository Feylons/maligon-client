use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Protocol {
    Vless,
    Vmess,
    Trojan,
    Shadowsocks,
    Socks,
    Http,
}

impl Default for Protocol {
    fn default() -> Self {
        Self::Vless
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum TransportType {
    Raw,
    Xhttp,
    Ws,
    Grpc,
    HttpUpgrade,
    Kcp,
}

impl Default for TransportType {
    fn default() -> Self {
        Self::Raw
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum SecurityType {
    None,
    Tls,
    Reality,
}

impl Default for SecurityType {
    fn default() -> Self {
        Self::None
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct TransportConfig {
    pub transport_type: TransportType,
    pub host: String,
    pub path: String,
    pub mode: String, // for xhttp (auto, packet-up, stream-up, stream-one) or grpc (gun, multi)
    pub service_name: String,
    pub authority: String,
    pub header_type: String, // none, http, srtp, utp, wechat-video, dtls, wireguard
    pub seed: String,
    pub extra_json: String, // optional raw xhttp extra JSON
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct SecurityConfig {
    pub security_type: SecurityType,
    pub sni: String,
    pub alpn: String, // comma-separated, e.g. "h2,http/1.1"
    pub fingerprint: String, // chrome, firefox, safari, ios, android, edge, random, randomized
    pub allow_insecure: bool,
    pub public_key: String, // REALITY pbk
    pub short_id: String,   // REALITY sid
    pub spider_x: String,   // REALITY spx
    pub mldsa65_verify: String,
    pub ech_config_list: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct MuxConfig {
    pub enabled: bool,
    pub concurrency: i32,
    pub xudp_concurrency: i32,
    pub xudp_proxy_udp443: String, // reject, allow, skip
}

impl Default for MuxConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            concurrency: 8,
            xudp_concurrency: 16,
            xudp_proxy_udp443: "reject".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct SockoptConfig {
    pub tcp_fast_open: bool,
    pub tcp_no_delay: bool,
    pub tcp_keep_alive_interval: i32,
    pub dialer_proxy: String,
    pub interface_name: String,
}

impl Default for SockoptConfig {
    fn default() -> Self {
        Self {
            tcp_fast_open: false,
            tcp_no_delay: true,
            tcp_keep_alive_interval: 30,
            dialer_proxy: String::new(),
            interface_name: String::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct ServerProfile {
    pub id: String,
    pub name: String,
    pub group_id: String, // "local" or subscription id
    pub protocol: Protocol,
    pub address: String,
    pub port: u16,
    pub uuid_or_password: String,
    pub encryption: String, // VLESS encryption ("none" or custom), VMess security ("auto", "aes-128-gcm", etc.)
    pub flow: String,       // VLESS flow ("xtls-rprx-vision", "")
    pub method: String,     // Shadowsocks cipher
    pub alter_id: u16,      // VMess alterId
    pub username: String,   // SOCKS/HTTP username
    pub transport: TransportConfig,
    pub security: SecurityConfig,
    pub mux: MuxConfig,
    pub sockopt: SockoptConfig,
    pub use_fragment: bool,
    pub raw_uri: String,
    pub latency_ms: Option<i64>,
    pub last_tested_at: Option<i64>,
}

impl Default for ServerProfile {
    fn default() -> Self {
        Self {
            id: uuid::Uuid::new_v4().to_string(),
            name: "New Server".to_string(),
            group_id: "local".to_string(),
            protocol: Protocol::Vless,
            address: String::new(),
            port: 443,
            uuid_or_password: String::new(),
            encryption: "none".to_string(),
            flow: String::new(),
            method: "2022-blake3-aes-128-gcm".to_string(),
            alter_id: 0,
            username: String::new(),
            transport: TransportConfig::default(),
            security: SecurityConfig::default(),
            mux: MuxConfig::default(),
            sockopt: SockoptConfig::default(),
            use_fragment: false,
            raw_uri: String::new(),
            latency_ms: None,
            last_tested_at: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Subscription {
    pub id: String,
    pub name: String,
    pub url: String,
    pub updated_at: i64,
    pub auto_update_minutes: u32,
    pub upload_bytes: Option<u64>,
    pub download_bytes: Option<u64>,
    pub total_bytes: Option<u64>,
    pub expire_timestamp: Option<i64>,
    pub web_page_url: Option<String>,
}

impl Default for Subscription {
    fn default() -> Self {
        Self {
            id: uuid::Uuid::new_v4().to_string(),
            name: "Subscription".to_string(),
            url: String::new(),
            updated_at: chrono::Utc::now().timestamp(),
            auto_update_minutes: 60,
            upload_bytes: None,
            download_bytes: None,
            total_bytes: None,
            expire_timestamp: None,
            web_page_url: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum RoutingMode {
    Rule,
    Global,
    Direct,
}

impl Default for RoutingMode {
    fn default() -> Self {
        Self::Rule
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ProxyMode {
    SystemProxy,
    Tun,
    Manual,
}

impl Default for ProxyMode {
    fn default() -> Self {
        Self::SystemProxy
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct RoutingRule {
    pub id: String,
    pub name: String,
    pub enabled: bool,
    pub outbound_tag: String, // "proxy", "direct", "block"
    pub domain: Vec<String>,
    pub ip: Vec<String>,
    pub port: String,
    pub network: String, // "", "tcp", "udp", "tcp,udp"
    pub protocol: Vec<String>, // "http", "tls", "bittorrent", "quic"
    pub process: Vec<String>,
}

impl Default for RoutingRule {
    fn default() -> Self {
        Self {
            id: uuid::Uuid::new_v4().to_string(),
            name: "Custom Rule".to_string(),
            enabled: true,
            outbound_tag: "proxy".to_string(),
            domain: Vec::new(),
            ip: Vec::new(),
            port: String::new(),
            network: String::new(),
            protocol: Vec::new(),
            process: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct DnsServerConfig {
    pub address: String,
    pub port: Option<u16>,
    pub domains: Vec<String>,
    pub expect_ips: Vec<String>,
    pub skip_fallback: bool,
}

impl Default for DnsServerConfig {
    fn default() -> Self {
        Self {
            address: "https://1.1.1.1/dns-query".to_string(),
            port: None,
            domains: Vec::new(),
            expect_ips: Vec::new(),
            skip_fallback: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct DnsConfig {
    pub enabled: bool,
    pub query_strategy: String, // "UseIP", "UseIPv4", "UseIPv6"
    pub disable_cache: bool,
    pub disable_fallback: bool,
    pub disable_fallback_if_match: bool,
    pub use_fakedns: bool,
    pub fakedns_pool: String,
    pub fakedns_pool_size: u32,
    pub servers: Vec<DnsServerConfig>,
}

impl Default for DnsConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            query_strategy: "UseIPv4".to_string(),
            disable_cache: false,
            disable_fallback: false,
            disable_fallback_if_match: true,
            use_fakedns: false,
            fakedns_pool: "198.18.0.0/15".to_string(),
            fakedns_pool_size: 65535,
            servers: vec![
                DnsServerConfig {
                    address: "https://1.1.1.1/dns-query".to_string(),
                    port: None,
                    domains: vec![],
                    expect_ips: vec![],
                    skip_fallback: false,
                },
                DnsServerConfig {
                    address: "77.88.8.8".to_string(),
                    port: Some(53),
                    domains: vec!["geosite:category-ru".to_string(), "domain:ru".to_string()],
                    expect_ips: vec!["geoip:ru".to_string()],
                    skip_fallback: true,
                },
                DnsServerConfig {
                    address: "8.8.8.8".to_string(),
                    port: Some(53),
                    domains: vec![],
                    expect_ips: vec![],
                    skip_fallback: false,
                },
            ],
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct FragmentConfig {
    pub enabled: bool,
    pub packets: String,  // "tlshello", "1-3", "1-5"
    pub length: String,   // "100-200", "10-20"
    pub interval: String, // "10-20"
}

impl Default for FragmentConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            packets: "tlshello".to_string(),
            length: "100-200".to_string(),
            interval: "10-20".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct TunConfig {
    pub interface_name: String,
    pub mtu: u32,
    pub gateway: Vec<String>,
    pub dns: Vec<String>,
    pub auto_route: bool,
}

impl Default for TunConfig {
    fn default() -> Self {
        Self {
            interface_name: "MaligonTUN".to_string(),
            mtu: 1500,
            gateway: vec!["10.0.0.1/16".to_string()],
            dns: vec!["1.1.1.1".to_string(), "8.8.8.8".to_string()],
            auto_route: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct CoreSettings {
    pub socks_port: u16,
    pub http_port: u16,
    pub api_port: u16,
    pub allow_lan: bool,
    pub sniffing_enabled: bool,
    pub sniffing_dest_override: Vec<String>,
    pub sniffing_route_only: bool,
    pub log_level: String, // "debug", "info", "warning", "error", "none"
    pub routing_mode: RoutingMode,
    pub domain_strategy: String, // "AsIs", "IPIfNonMatch", "IPOnDemand"
    pub domain_matcher: String,  // "hybrid", "linear"
    pub proxy_mode: ProxyMode,
    pub system_proxy_bypass: String,
    pub mux_default: MuxConfig,
    pub fragment: FragmentConfig,
    pub tun: TunConfig,
    pub dns: DnsConfig,
    pub routing_rules: Vec<RoutingRule>,
    pub use_raw_config_override: bool,
    pub raw_config_override: String,
}

pub fn default_routing_rules() -> Vec<RoutingRule> {
    vec![
        RoutingRule {
            id: "rule-ads".to_string(),
            name: "Block Ads & Trackers".to_string(),
            enabled: true,
            outbound_tag: "block".to_string(),
            domain: vec!["geosite:category-ads-all".to_string()],
            ip: vec![],
            port: String::new(),
            network: String::new(),
            protocol: vec![],
            process: vec![],
        },
        RoutingRule {
            id: "rule-private-ip".to_string(),
            name: "Private & LAN IPs Direct".to_string(),
            enabled: true,
            outbound_tag: "direct".to_string(),
            domain: vec![],
            ip: vec!["geoip:private".to_string()],
            port: String::new(),
            network: String::new(),
            protocol: vec![],
            process: vec![],
        },
        RoutingRule {
            id: "rule-private-domain".to_string(),
            name: "Private & Local Domains Direct".to_string(),
            enabled: true,
            outbound_tag: "direct".to_string(),
            domain: vec!["geosite:private".to_string(), "domain:local".to_string()],
            ip: vec![],
            port: String::new(),
            network: String::new(),
            protocol: vec![],
            process: vec![],
        },
        RoutingRule {
            id: "rule-ru-direct".to_string(),
            name: "RU Domains & IPs Direct".to_string(),
            enabled: false,
            outbound_tag: "direct".to_string(),
            domain: vec!["geosite:category-gov-ru".to_string(), "domain:ru".to_string()],
            ip: vec!["geoip:ru".to_string()],
            port: String::new(),
            network: String::new(),
            protocol: vec![],
            process: vec![],
        },
        RoutingRule {
            id: "rule-bittorrent".to_string(),
            name: "BitTorrent Direct".to_string(),
            enabled: false,
            outbound_tag: "direct".to_string(),
            domain: vec![],
            ip: vec![],
            port: String::new(),
            network: String::new(),
            protocol: vec!["bittorrent".to_string()],
            process: vec![],
        },
    ]
}

impl Default for CoreSettings {
    fn default() -> Self {
        Self {
            socks_port: 10808,
            http_port: 10809,
            api_port: 10085,
            allow_lan: false,
            sniffing_enabled: true,
            sniffing_dest_override: vec![
                "http".to_string(),
                "tls".to_string(),
                "quic".to_string(),
            ],
            sniffing_route_only: false,
            log_level: "warning".to_string(),
            routing_mode: RoutingMode::Rule,
            domain_strategy: "IPIfNonMatch".to_string(),
            domain_matcher: "hybrid".to_string(),
            proxy_mode: ProxyMode::SystemProxy,
            system_proxy_bypass: "localhost;127.*;10.*;172.16.*;172.17.*;172.18.*;172.19.*;172.20.*;172.21.*;172.22.*;172.23.*;172.24.*;172.25.*;172.26.*;172.27.*;172.28.*;172.29.*;172.30.*;172.31.*;192.168.*;<local>".to_string(),
            mux_default: MuxConfig::default(),
            fragment: FragmentConfig::default(),
            tun: TunConfig::default(),
            dns: DnsConfig::default(),
            routing_rules: default_routing_rules(),
            use_raw_config_override: false,
            raw_config_override: String::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AppPreferences {
    pub language: String, // "ru" or "en"
    pub theme: String,    // "dark" or "light"
    pub auto_connect: bool,
    pub start_minimized: bool,
    pub autostart: bool,
    pub ping_test_url: String,
    pub ping_method: String,      // "tcp" or "url"
    pub ping_timeout_ms: u64,     // e.g. 3000
    pub auto_select_fastest: bool,
    pub sub_user_agent: String,
    pub sub_auto_update_on_start: bool,
}

impl Default for AppPreferences {
    fn default() -> Self {
        Self {
            language: "ru".to_string(),
            theme: "dark".to_string(),
            auto_connect: false,
            start_minimized: false,
            autostart: false,
            ping_test_url: "https://www.gstatic.com/generate_204".to_string(),
            ping_method: "tcp".to_string(),
            ping_timeout_ms: 3000,
            auto_select_fastest: false,
            sub_user_agent: "MaligonVPN/1.0".to_string(),
            sub_auto_update_on_start: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct AppStateData {
    pub profiles: Vec<ServerProfile>,
    pub subscriptions: Vec<Subscription>,
    pub active_profile_id: Option<String>,
    pub core: CoreSettings,
    pub preferences: AppPreferences,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ConnectionState {
    Disconnected,
    Connecting,
    Connected,
    Error,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConnectionStatus {
    pub state: ConnectionState,
    pub active_profile_id: Option<String>,
    pub connected_since: Option<i64>,
    pub proxy_mode: ProxyMode,
    pub routing_mode: RoutingMode,
    pub socks_port: u16,
    pub http_port: u16,
    pub is_admin: bool,
    pub error_message: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct TrafficStats {
    pub upload_bps: u64,
    pub download_bps: u64,
    pub total_upload: u64,
    pub total_download: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LogEntry {
    pub id: u64,
    pub timestamp: String,
    pub level: String, // "info", "warning", "error", "debug"
    pub source: String, // "xray", "app"
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IpInfo {
    pub ip: String,
    pub country: Option<String>,
    pub city: Option<String>,
    pub isp: Option<String>,
    pub via_proxy: bool,
    pub latency_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CoreVersionInfo {
    pub installed: bool,
    pub version: String,
    pub path: String,
    pub is_admin: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GeoAssetInfo {
    pub name: String,
    pub exists: bool,
    pub size_bytes: u64,
    pub modified_at: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImportResult {
    pub added_profiles: usize,
    pub subscription: Option<Subscription>,
    pub errors: Vec<String>,
}
