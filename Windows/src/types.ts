export type Protocol = "vless" | "vmess" | "trojan" | "shadowsocks" | "socks" | "http";
export type TransportType = "raw" | "xhttp" | "ws" | "grpc" | "httpupgrade" | "kcp";
export type SecurityType = "none" | "tls" | "reality";
export type RoutingMode = "rule" | "global" | "direct";
export type ProxyMode = "system_proxy" | "tun" | "manual";
export type ConnectionState = "disconnected" | "connecting" | "connected" | "error";

export interface TransportConfig {
  transport_type: TransportType;
  host: string;
  path: string;
  mode: string;
  service_name: string;
  authority: string;
  header_type: string;
  seed: string;
  extra_json: string;
}

export interface SecurityConfig {
  security_type: SecurityType;
  sni: string;
  alpn: string;
  fingerprint: string;
  allow_insecure: boolean;
  public_key: string;
  short_id: string;
  spider_x: string;
  mldsa65_verify: string;
  ech_config_list: string;
}

export interface MuxConfig {
  enabled: boolean;
  concurrency: number;
  xudp_concurrency: number;
  xudp_proxy_udp443: string;
}

export interface SockoptConfig {
  tcp_fast_open: boolean;
  tcp_no_delay: boolean;
  tcp_keep_alive_interval: number;
  dialer_proxy: string;
  interface_name: string;
}

export interface ServerProfile {
  id: string;
  name: string;
  group_id: string;
  protocol: Protocol;
  address: string;
  port: number;
  uuid_or_password: string;
  encryption: string;
  flow: string;
  method: string;
  alter_id: number;
  username: string;
  transport: TransportConfig;
  security: SecurityConfig;
  mux: MuxConfig;
  sockopt: SockoptConfig;
  use_fragment: boolean;
  raw_uri: string;
  latency_ms: number | null;
  last_tested_at: number | null;
}

export interface Subscription {
  id: string;
  name: string;
  url: string;
  updated_at: number;
  auto_update_minutes: number;
  upload_bytes: number | null;
  download_bytes: number | null;
  total_bytes: number | null;
  expire_timestamp: number | null;
  web_page_url: string | null;
}

export interface RoutingRule {
  id: string;
  name: string;
  enabled: boolean;
  outbound_tag: "proxy" | "direct" | "block" | string;
  domain: string[];
  ip: string[];
  port: string;
  network: string;
  protocol: string[];
  process: string[];
}

export interface DnsServerConfig {
  address: string;
  port: number | null;
  domains: string[];
  expect_ips: string[];
  skip_fallback: boolean;
}

export interface DnsConfig {
  enabled: boolean;
  query_strategy: string;
  disable_cache: boolean;
  disable_fallback: boolean;
  disable_fallback_if_match: boolean;
  use_fakedns: boolean;
  fakedns_pool: string;
  fakedns_pool_size: number;
  servers: DnsServerConfig[];
}

export interface FragmentConfig {
  enabled: boolean;
  packets: string;
  length: string;
  interval: string;
}

export interface TunConfig {
  interface_name: string;
  mtu: number;
  gateway: string[];
  dns: string[];
  auto_route: boolean;
}

export interface CoreSettings {
  socks_port: number;
  http_port: number;
  api_port: number;
  allow_lan: boolean;
  sniffing_enabled: boolean;
  sniffing_dest_override: string[];
  sniffing_route_only: boolean;
  log_level: string;
  routing_mode: RoutingMode;
  domain_strategy: string;
  domain_matcher: string;
  proxy_mode: ProxyMode;
  system_proxy_bypass: string;
  mux_default: MuxConfig;
  fragment: FragmentConfig;
  tun: TunConfig;
  dns: DnsConfig;
  routing_rules: RoutingRule[];
  use_raw_config_override: boolean;
  raw_config_override: string;
}

export interface AppPreferences {
  language: "ru" | "en";
  theme: "dark" | "light";
  auto_connect: boolean;
  start_minimized: boolean;
  autostart: boolean;
  ping_test_url: string;
  ping_method: "tcp" | "url";
  ping_timeout_ms: number;
  auto_select_fastest: boolean;
  sub_user_agent: string;
  sub_auto_update_on_start: boolean;
}

export interface AppStateData {
  profiles: ServerProfile[];
  subscriptions: Subscription[];
  active_profile_id: string | null;
  core: CoreSettings;
  preferences: AppPreferences;
}

export interface ConnectionStatus {
  state: ConnectionState;
  active_profile_id: string | null;
  connected_since: number | null;
  proxy_mode: ProxyMode;
  routing_mode: RoutingMode;
  socks_port: number;
  http_port: number;
  is_admin: boolean;
  error_message: string | null;
}

export interface TrafficStats {
  upload_bps: number;
  download_bps: number;
  total_upload: number;
  total_download: number;
}

export interface LogEntry {
  id: number;
  timestamp: string;
  level: string;
  source: string;
  message: string;
}

export interface IpInfo {
  ip: string;
  country: string | null;
  city: string | null;
  isp: string | null;
  via_proxy: boolean;
  latency_ms: number;
}

export interface CoreVersionInfo {
  installed: boolean;
  version: string;
  path: string;
  is_admin: boolean;
}

export interface GeoAssetInfo {
  name: string;
  exists: boolean;
  size_bytes: number;
  modified_at: number | null;
}

export interface CoreInfoBundle {
  core: CoreVersionInfo;
  assets: GeoAssetInfo[];
}

export interface StateSnapshot {
  data: AppStateData;
  status: ConnectionStatus;
  stats: TrafficStats;
  logs: LogEntry[];
}
