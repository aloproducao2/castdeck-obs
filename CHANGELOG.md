## 0.2.45

- Atualizado com o CastDeck 2.1.29.
- Botão OBS restrito ao dock do plugin.
- Correção do vertical em AMD/AMF; servidor embarcado 2.1.29.

## 0.2.44

- Atualizado com o CastDeck 2.1.27.
- Correção de áudio no vertical + horizontal simultâneos (destino de áudio independente).
- Inclui as correções de legenda, WhatsApp e mídia da versão 2.1.27.

# Changelog

All notable changes to **CastDeck for OBS** are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and the project adheres to [Semantic Versioning](https://semver.org/).

## [0.2.43] — 2026-12-04

### Changed
- Bundled CastDeck updated to **2.1.2**: simultaneous horizontal and vertical
  output, caption/translation fixes, screen sharing in the Sources panel and
  recognizer stability.
- The updater now verifies the GitHub asset **SHA-256** before launching the
  installer and retries the download once.
- A `.sha256` checksum is published next to the installer in every release.

### Fixed
- An incomplete download could reach the installer and fail with
  "The setup files are corrupted"; size and SHA-256 are now validated.

## [0.2.42] — 2026-12-03

### Added
- **Semi-automatic updater**: the studio checks GitHub Releases
  (`GET /api/obs/update`), shows an **Update vX** button in the OBS dock,
  downloads the installer and opens it elevated with `/CLOSEAPPLICATIONS`.
- The installer writes `{app}\version.txt` for version detection.
- `/obs-studio` opens the studio with `?obs=1`, enabling dock-only UI such as the
  update button.

### Changed
- Includes the 0.2.41 quality work: 60 Mbps PGM, 1920×1080 composition and a
  Browser Source created at the compositor resolution.

## [0.2.41] — 2026-12-03

### Changed
- **High-bitrate local output**: the `/out` WebRTC signal for OBS now uses up to
  **60 Mbps** for PGM (40 Mbps for isolated sources, 320 kbps audio) in the
  `ultra` profile.
- Program composition now renders at **1920×1080** on the horizontal stage,
  regardless of the streaming preset.
- The `CastDeck` Browser Source is created with the compositor resolution
  (1920×1080) and the preset fps, avoiding downscale/upscale inside OBS.

### Fixed
- Invalid `degradationPreference: 'quality'` replaced with
  `maintain-resolution`, so Chrome no longer lowers the resolution under
  "congestion" on localhost.
- Quality parameters are re-applied for ~4 s after connect so the encoder
  reaches the target bitrate quickly.

## [0.2.40] — 2026-12-03

### Added
- **OBS button** in the studio top bar (`#btn-send-obs`) to create/update a
  `CastDeck` Browser Source with the program (`POST /api/obs/send`).
- Native plugin starts the CastDeck server through `castdeck-obs.cmd` with
  `NO_OPEN=1` (headless, no separate window).
- Windows **Job Object** (`KILL_ON_JOB_CLOSE`) so the server and its children
  stop when OBS exits, even after a crash.
- Installer creates OBS shortcuts with `--enable-media-stream` and patches the
  existing OBS shortcuts (camera/mic access in the dock).
- Installer page with the full **AGPL-3.0** license, bilingual README, and
  third-party licenses in `licenses/`.
- Dedicated compact layout for the OBS dock: always-visible menu rail (72 px),
  one-line top bar, icon-only bottom bar under 640 px, contained PGM, compact
  GC/media deck.

### Fixed
- Crash on OBS shutdown (`obs_output_destroy` / `audio_output_disconnect`):
  the legacy UDP output is no longer auto-started and is safely stopped on
  module unload.
- Orphan `castdeck-server.exe` after closing OBS.
- Resources menu clipped off-screen on narrow docks.
- Side drawer close button overlapping the first rail item.
- PGM overflowing the stage column on small docks.

### Changed
- Legacy `castcall_output` only starts with `CASTCALL_AUTOSTART=1`.
- Repository documentation standardized in English.

## [0.2.31] — 2026-12-03

### Added
- Dock loads the real CastDeck studio (`http://127.0.0.1:3200/obs-studio`).
- OBS ↔ CastDeck bridge endpoints: `/api/obs/status`, `/scenes`, `/inputs`,
  `/pgm`, `/send`.
- `/obs-studio` route that opens (or creates) the first studio for the dock.

### Fixed
- Dock no longer loads the old CastCall manager.
- PGM start/stop restores the previous scene and input mute states.

## [0.2.23] — 2026-12-02

### Added
- First build with the CastDeck server bundled and the dock pointing to
  `/obs-studio`.
- Launcher with dedicated port (3200/3445) and isolated data dir.

### Fixed
- CastDeck server no longer opens its own window inside OBS.

## [0.2.18] — 2026-12-01

### Added
- Manual PGM source selection (video + audio) through the control panel.
- Layout creator with draggable/resizable slots and presets.
- Names/visual settings (show names, bubble/block/minimal, rounded corners,
  border, shadow) and scene snapshots.
