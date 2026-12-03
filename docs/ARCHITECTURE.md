# Architecture

CastDeck for OBS is split into three layers: a **native OBS plugin**, a
**headless CastDeck server**, and the **CastDeck web studio** loaded in an OBS
dock.

```
OBS Studio (64-bit)
├── Custom Browser Dock "CastDeck"
│     └── http://127.0.0.1:3200/obs-studio  → CastDeck studio UI
│
└── Native plugin: castcall-output.dll
      ├── launches  %ProgramFiles%\CastCall\castdeck-obs.cmd
      │     PORT=3200
      │     HTTPS_PORT=3445
      │     NO_OPEN=1
      │     CASTDECK_DATA=%APPDATA%\CastCall\CastDeckData
      ├── Job Object (KILL_ON_JOB_CLOSE)  → server dies with OBS
      └── OBS ↔ CastDeck bridge via obs-websocket (4455)

CastDeck server (headless, packaged)
├── serves the studio UI and the /api/obs/* bridge
├── WebSocket signaling + WebRTC for guests
├── MediaMTX/FFmpeg for ingest/egress
└── Cloudflare tunnel for remote guests
```

## Native plugin (`obs-plugin/native/castcall-output.c`)

Responsible for the OBS side of the integration:

- `obs_module_load`
  - starts the CastDeck launcher (`castdeck-obs.cmd`) through `cmd.exe /c`;
  - creates a **Job Object** with `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE` and
    assigns the launcher to it, so the server and its child processes
    (`mediamtx`, `ffmpeg`, `cloudflared`) are terminated by Windows when OBS
    exits — including when OBS crashes;
  - registers the legacy `castcall_output` (raw UDP audio). It is **not**
    auto-started unless `CASTCALL_AUTOSTART=1` is set.
- `obs_module_unload`
  - removes the tick callback;
  - if the legacy output is active: `obs_output_stop`, wait until inactive,
    `obs_output_force_stop`, then `obs_output_release`;
  - kills any remaining CastCall/CastDeck helper processes and closes the job.

## Server bridge (`server/obs-bridge.js` inside CastDeck)

Mounted at `/api/obs/*` on the CastDeck server (localhost only):

| Endpoint | Purpose |
|---|---|
| `GET /api/obs/status` | Is obs-websocket reachable? |
| `GET /api/obs/scenes` | List OBS scenes |
| `GET /api/obs/inputs` | List OBS sources |
| `GET /api/obs/pgm` | Current PGM state |
| `POST /api/obs/pgm` | Start/stop PGM: creates `CastDeck PGM`, isolates audio, starts virtual camera, restores scene/mutes on stop |
| `POST /api/obs/send` | Create/update a `CastDeck` Browser Source pointing to `http://127.0.0.1:3200/out/<studio>?src=pgm` |

The bridge talks to OBS through the obs-websocket protocol (op 0/1/2/6/7),
including authentication from `%APPDATA%\obs-studio\plugin_config\obs-websocket\config.json`.

## Studio UI (`public/`)

The dock loads the real CastDeck studio. The dock-specific behavior lives in
`public/css/modules/studio.css` under the `max-width: 1000px` / `700px`
breakpoints:

- `side-mini` rail (72 px) stays visible, with a flyout panel;
- top bar wraps or hides secondary actions so it fits in one line;
- bottom bar becomes icon-only under 640 px;
- `program-box` is forced to `flex: 1 1 0; min-width: 0` so the PGM never
  overflows the stage column;
- the GC/media deck is compacted;
- `#side-drawer-close` is hidden in rail mode so it doesn't cover the first item.

`studio.js` exposes `#btn-send-obs` (top bar) and positions the Resources menu
with clamped `left/top` values plus `max-height` scrolling.

## Data and ports

| What | Where |
|---|---|
| Server data | `%APPDATA%\CastCall\CastDeckData` |
| HTTP (local) | `127.0.0.1:3200` |
| HTTPS (LAN guests) | `:3445` |
| obs-websocket | `127.0.0.1:4455` |
| OBS plugin | `%ProgramFiles%\obs-studio\obs-plugins\64bit\castcall-output.dll` |
| Launcher | `%ProgramFiles%\CastCall\castdeck-obs.cmd` |
| Packaged server | `%ProgramFiles%\CastCall\CastDeck\castdeck-server.exe` |

## Why a packaged server?

The installer embeds a `pkg` build of the CastDeck server so users do not need
Node.js. The build pipeline is:

1. `node build/build-exe.mjs --targets win-x64` produces
   `build/tmp/castdeck-server.exe` (the server-only pkg binary).
2. `node obs-plugin/build.mjs` copies it to `obs-plugin/dist/CastDeck/`, builds
   the plugin server bundle, compiles the Inno Setup installer and bumps the
   installer version.

See [BUILDING.md](BUILDING.md).
