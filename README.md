# Maligon VPN

Desktop VPN client for Windows powered by **Xray-core** (`v26.11.9`), built with **Rust (Tauri v2)** and a **shadcn/ui** React + TypeScript interface.

## Features

- **Protocols**: `VLESS` (with `xtls-rprx-vision`, `REALITY`, `XHTTP`), `VMess`, `Trojan`, `Shadowsocks` (including 2022 ciphers), `SOCKS5`, `HTTP/HTTPS`
- **Transports**: `RAW (TCP)`, `XHTTP (SplitHTTP)`, `WebSocket`, `gRPC`, `HTTPUpgrade`, `mKCP`
- **Security**: `REALITY` (`pbk`, `sid`, `spx`, `mldsa65Verify`), `TLS` (`uTLS` fingerprints, `ALPN`, `ECH`, `allowInsecure`)
- **Traffic Modes**:
  - **System Proxy** (Windows WinINet Registry + instant refresh notification & auto-cleanup on exit)
  - **TUN Mode** (Xray-core native Wintun adapter with UAC elevation helper)
  - **Manual Ports** (SOCKS5 + HTTP inbounds)
- **Routing & DNS**:
  - `Rule` / `Global` / `Direct` modes
  - Ordered Routing Rules editor (`geosite:`, `geoip:`, domain, IP/CIDR, port, process name)
  - Built-in Xray DNS + FakeDNS + DoH/UDP server rules
  - One-click `geoip.dat` & `geosite.dat` updater (`Loyalsoldier` & `RU Freedom`)
- **Subscriptions & Profiles**:
  - Clipboard / URL / Base64 / QR code import & export
  - `Subscription-Userinfo` quota & expiration display
  - Concurrent Rust TCP ping & automatic fastest server selection
- **Core & Diagnostics**:
  - Live `xray.exe` StatsService throughput chart & session TX/RX counters
  - TLS Fragment (anti-DPI), Mux, Sockopt (`tcpFastOpen`, `tcpNoDelay`, `dialerProxy`)
  - Full `config.json` preview, `xray run -test` validator, Raw JSON Override mode, and built-in Xray keygen tools (`uuid`, `x25519`, `wg`, `mldsa65`, `mlkem768`)

## Development (Windows)

```powershell
cd Windows
npm install
npm run tauri dev
```

## Build Release

```powershell
cd Windows
npm run tauri build -- --no-bundle
```

Binary output: `Windows/src-tauri/target/release/maligon-vpn.exe`
