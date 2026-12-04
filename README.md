<div align="center">
  <img src="docs/banner.png" alt="CastDeck for OBS Studio" width="100%">
</div>

<h1 align="center">CastDeck for OBS</h1>

<p align="center">
  <b>The full CastDeck studio inside OBS Studio.</b><br>
  Stage, guests, scenes, layouts, media, backgrounds and PGM — all in a native OBS dock.
</p>

<p align="center">
  <a href="https://github.com/aloproducao2/castdeck-obs/releases"><img alt="Release" src="https://img.shields.io/github/v/release/aloproducao2/castdeck-obs?style=flat-square&color=8b6dff"></a>
  <a href="https://github.com/aloproducao2/castdeck-obs/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/aloproducao2/castdeck-obs/total?style=flat-square&color=3ddc97"></a>
  <img alt="OBS" src="https://img.shields.io/badge/OBS%20Studio-28%2B-8b6dff?style=flat-square">
  <img alt="Windows" src="https://img.shields.io/badge/Windows-10%20%2F%2011-0078D4?style=flat-square">
  <img alt="License" src="https://img.shields.io/badge/license-AGPL--3.0-3ddc97?style=flat-square">
</p>

<p align="center">
  <a href="https://cast.flue.live/downloads/plugins/obs/CastDeck-for-OBS-Setup-0.2.43.exe"><b>⬇ Download the installer</b></a>
  ·
  <a href="https://github.com/aloproducao2/castdeck-obs/releases/latest">GitHub Releases</a>
  ·
  <a href="docs/ARCHITECTURE.md">Architecture</a>
  ·
  <a href="docs/BUILDING.md">Building</a>
</p>

---

## Why CastDeck for OBS?

Most "guest call" tools live outside OBS: you compose in one app and push a
window into OBS. CastDeck for OBS flips that — **the studio runs inside OBS**.
You keep OBS in control of the program, and the CastDeck dock gives you the
stage, the guests and the scene tools without switching windows.

- No second application window.
- No window capture hacks.
- The original CastDeck app is untouched (own data dir and port).

---

## Screenshots

| CastDeck studio in the OBS dock | Compact mode (always-visible menu rail) |
|---|---|
| ![CastDeck studio dock](docs/dock.png) | ![Compact mode](docs/dock-compact.png) |

---

## Features

| Area | What you get |
|---|---|
| **Dock** | The real CastDeck studio UI inside OBS, with the same modules and visual language. |
| **Stage** | Bring guests to the stage, mute, camera on/off, spotlight, solo and drag to reorder. |
| **Scenes** | Quick scenes (F1–F6) that save layout, stage, solo, background and visual settings. |
| **Layouts** | Grid, feature, solo and a **custom layout creator** (drag/resize up to 8 slots). |
| **Names & visuals** | Show/hide names, bubble/block/minimal name tags, rounded corners, border and shadow. |
| **Backgrounds** | Solid color or image behind the composition. |
| **Playout** | Control the OBS media sources from the panel. |
| **Send PGM to OBS** | One click on the **OBS** button creates/updates a `CastDeck` Browser Source with the program. |
| **Camera & mic** | The installer creates OBS shortcuts with `--enable-media-stream`, so the dock can capture camera/mic. |
| **Compact dock** | Menu rail stays visible at any width; top bar and bottom bar never clip. |
| **Zero setup** | OBS WebSocket, dock, firewall rules, shortcuts and license are configured by the installer. |
| **Auto-update** | Checks GitHub Releases and opens the installer when a new version is available (one click + UAC). |

---

## Installation

1. Download the installer:
   **[CastDeck-for-OBS-Setup-0.2.43.exe](https://cast.flue.live/downloads/plugins/obs/CastDeck-for-OBS-Setup-0.2.43.exe)**
   (or grab it from [Releases](https://github.com/aloproducao2/castdeck-obs/releases/latest)).
2. Run it and accept the UAC prompt.
3. Open OBS through the **OBS Studio (CastDeck)** shortcut
   (it already includes the camera/mic flag).
4. The **CastDeck** dock appears in OBS under **View → Docks**.

The installer also patches existing OBS shortcuts to include
`--enable-media-stream`, so the dock always has camera and microphone access.

### Requirements

| | |
|---|---|
| OS | Windows 10 or 11 (64-bit) |
| OBS | OBS Studio 28+ (64-bit) — tested on 32.2.1 |
| OBS WebSocket | Built-in; the installer enables it automatically |
| Build (optional) | Node.js 20+, Inno Setup 6, MSVC Build Tools |

---

## Verifying the download

Each release publishes a `.sha256` file next to the installer. On Windows:

```powershell
Get-FileHash .\CastDeck-for-OBS-Setup-0.2.43.exe -Algorithm SHA256
```

For 0.2.43 the expected value is:

```text
1f42ebe7ba502e0387e3c60e3034eebd6e7c209a2853d33b5db0b89c90f640cd
```

If the hash or the file size (277,360,801 bytes) does not match, the download is
incomplete: download again, preferably from GitHub Releases, to a local folder
(avoid OneDrive/network folders) and check your antivirus quarantine.

## How it works

```
┌─────────────┐   OBS WebSocket (4455)   ┌────────────────────┐
│  OBS Studio │◄────────────────────────►│  CastDeck server   │
│  + dock     │   scenes / sources       │  headless :3200    │
└──────┬──────┘                          └─────────┬──────────┘
       │ virtual camera / program audio            │ WebRTC
       ▼                                           ▼
   PGM source  ────────────────────────────►  guests
```

- The native plugin (`castcall-output.dll`) starts the CastDeck server **without opening a window**.
- The server uses its own port and data dir (`%APPDATA%\CastCall\CastDeckData`) — the installed CastDeck app is never modified.
- The OBS ↔ CastDeck bridge (`/api/obs/*`) uses **obs-websocket** to list scenes/sources, build the PGM scene and isolate audio.
- The server and its children are tied to OBS through a **Job Object** (`KILL_ON_JOB_CLOSE`), so they stop when OBS closes — even after a crash.

More details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## Repository layout

```
obs-plugin/
  native/        native OBS plugin in C (castcall-output.dll)
  server/        plugin server + OBS bridge
  public/        web UI loaded by the OBS dock
  installer/     Inno Setup script and README
  scripts/       postinstall, launcher, shortcut helpers
  build.mjs      builds the server bundle and the installer
docs/            README images and technical docs
CHANGELOG.md     release history
LICENSE          AGPL-3.0
```

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| Dock doesn't show up | Re-run `postinstall.ps1` from the install dir, or restart OBS. |
| Camera/mic blocked in the dock | Open OBS through the **OBS Studio (CastDeck)** shortcut (`--enable-media-stream`). |
| Server won't start | Check port 3200: `netstat -ano | findstr :3200`; kill a stale `castdeck-server.exe`. |
| OBS crashes on exit | Update to the latest release; old builds released the legacy output during shutdown. |
| Black/blank program source in OBS | Use the **OBS** button in the studio top bar to recreate the `CastDeck` Browser Source. |

---

## Contributing

Issues and pull requests are welcome. Please keep the repository standard in
**English** (code comments, docs and commit messages). Product UI strings may
remain localized (pt-BR) for end users.

---

## License

Distributed under the **GNU Affero General Public License v3.0 (AGPL-3.0-only)**.
See [LICENSE](LICENSE).

Copyright (C) 2026 Miguel Kallemback / [flue.live](https://flue.live).
