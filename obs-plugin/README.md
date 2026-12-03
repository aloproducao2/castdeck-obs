# CastDeck for OBS — installer and dock

This folder contains the OBS-facing part of CastDeck:

- `native/` — native OBS plugin (`castcall-output.dll`) written in C.
- `server/` — plugin server (`CastCall-Server.exe`) plus the OBS bridge.
- `public/` — web UI used by the OBS dock and by legacy call pages.
- `installer/` — Inno Setup script (`CastCall.iss`), post-install script and
  the installer README.
- `scripts/` — launcher (`castdeck-obs.cmd`), post-install and helper scripts.
- `build.mjs` — builds the server bundle and the Inno Setup installer.

## How the dock works

The installer registers a custom browser dock in OBS:

```
ExtraBrowserDocks=[{"title":"CastDeck","url":"http://127.0.0.1:3200/obs-studio"}]
```

The native plugin starts the packaged CastDeck server in headless mode. The
dock then loads the real CastDeck studio, served by that server.

## Installer

The Inno Setup script is `installer/CastCall.iss` (legacy file name, CastDeck
content). It includes:

- native plugin installation into the OBS plugins folder;
- the packaged CastDeck server and helper binaries;
- AGPL-3.0 license page and third-party licenses;
- OBS WebSocket setup, dock configuration and firewall rules;
- OBS shortcuts with `--enable-media-stream` (camera/mic access);
- cleanup of the old CastCall dock (`:4390`).

Build:

```powershell
node build/build-exe.mjs --targets win-x64   # from the CastDeck repo
node obs-plugin/build.mjs                    # builds the installer
```

Output: `dist/CastDeck-for-OBS-Setup-<version>.exe`.

## Requirements

- Windows 10/11 x64
- OBS Studio 28+ (64-bit)
- OBS WebSocket enabled (the installer does it automatically)

See the root [README](../README.md) and [docs/BUILDING.md](../docs/BUILDING.md)
for details.
