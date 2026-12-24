# MMT Sync on Linux

MMT Sync v0.9.0 ships native Linux packages next to the Windows installers.

## Requirements

- x86_64 Linux
- WebKitGTK 4.1 (`libwebkit2gtk-4.1-0`)
- GTK 3 (`libgtk-3-0`)
- Ayatana AppIndicator (`libayatana-appindicator3-1`) for the tray icon

Live iRacing IRSDK telemetry stays on Windows. On Linux the app starts in Replay / simulation mode and can read local `.ibt` files.

## Install

Debian / Ubuntu (`.deb`):

```bash
sudo apt-get update
sudo apt-get install -y ./MMT.Sync_0.9.0_amd64.deb
```

AppImage:

```bash
chmod +x MMT.Sync_0.9.0_amd64.AppImage
./MMT.Sync_0.9.0_amd64.AppImage
```

Verify the download against `SHA256SUMS.txt` from the same GitHub release:

```bash
sha256sum -c SHA256SUMS.txt
```

## Data paths

- Config and token: `~/.config/MMT Sync/`
- Setups (when present): `~/Documents/iRacing/setups` or `~/Documentos/iRacing/setups`
- Telemetry: `~/Documents/iRacing/telemetry`

Pit broadcast commands are Windows-only. Setup sync, overlays, Replay mode and local `.ibt` analysis run on Linux.
