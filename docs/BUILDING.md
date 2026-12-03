# Building from source

The installer bundles a packaged build of the CastDeck server, so the plugin
repository alone is not enough to produce a full installer. You need a
CastDeck checkout that can build `build/tmp/castdeck-server.exe`.

## Requirements

- Windows 10/11 x64
- Node.js 20+
- [Inno Setup 6](https://jrsoftware.org/isinfo.php)
- Visual Studio 2022 Build Tools (C++), Windows SDK
- OBS Studio 32.2.1 headers (`libobs`) for the native plugin
- A CastDeck checkout at `D:\REA` (default path used by the pipeline)

## 1. Build the CastDeck server (from the CastDeck repo)

```powershell
cd D:\REA
node build/build-exe.mjs --targets win-x64
```

This creates `build/tmp/castdeck-server.exe` (server-only binary) and also
refresh `dist/CastDeck.exe`.

## 2. Build the OBS plugin server bundle + installer

```powershell
cd D:\REA
node obs-plugin/build.mjs
```

The script:

1. bundles `obs-plugin/server/index.js` with esbuild;
2. packs it with `pkg` into `obs-plugin/dist/CastCall-Server.exe`;
3. copies the public UI, binaries and `build/tmp/castdeck-server.exe`;
4. bumps `MyAppVersion` in `obs-plugin/installer/CastCall.iss`;
5. compiles the installer with Inno Setup.

Output:

```
obs-plugin/dist/CastDeck-for-OBS-Setup-<version>.exe
```

## 3. Build the native plugin only

```cmd
cd obs-plugin\native
build.cmd
```

Requirements: `obs-studio/libobs` headers next to the native folder (OBS
32.2.1), MSVC Build Tools and the Windows SDK. The output is
`castcall-output.dll`.

## Versioning

The installer version is stored in `installer/CastCall.iss`:

```
#define MyAppVersion "0.2.41"
```

`build.mjs` increments the patch number on every build. Keep the root
`CHANGELOG.md` updated and tag releases as `v<version>`.

## Release checklist

1. Build `castdeck-server.exe` from the CastDeck repo.
2. Run `node obs-plugin/build.mjs`.
3. Smoke test: install, open OBS, check the dock, send PGM, close OBS (no crash,
   no orphan `castdeck-server.exe`).
4. Commit and push source changes.
5. Create a GitHub release and attach the installer.
6. Upload the installer to the VPS (see below).

## VPS upload

The download mirror lives at `cast.flue.live`. Deploy credentials are in
`deploy/deploy.json` in the CastDeck repo (host, user and SSH key). The plugin
installer is uploaded with SFTP to:

```
/var/www/cast.flue.live/downloads/plugins/obs/
```

Example (Node, from the CastDeck repo, uses the `ssh2` dependency):

```js
import fs from 'node:fs';
import os from 'node:os';
import { Client } from 'ssh2';
const cfg = JSON.parse(fs.readFileSync('deploy/deploy.json'));
const conn = new Client();
conn.on('ready', async () => {
  const sftp = await new Promise((res, rej) => conn.sftp((e, s) => e ? rej(e) : res(s)));
  await new Promise((res, rej) => sftp.fastPut(
    'obs-plugin/dist/CastDeck-for-OBS-Setup-0.2.41.exe',
    '/var/www/cast.flue.live/downloads/plugins/obs/CastDeck-for-OBS-Setup-0.2.41.exe',
    e => e ? rej(e) : res()));
  conn.end();
});
conn.connect({ host: cfg.host, username: cfg.user, privateKey: fs.readFileSync(cfg.key.replace(/^~/, os.homedir())) });
```
