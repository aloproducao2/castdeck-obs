// Build do CastCall for OBS: servidor único (esbuild + pkg) + instalador Inno Setup.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const DIST = path.join(HERE, 'dist');
const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const run = (cmd, args, cwd = ROOT) => {
  console.log('▶', cmd, args.join(' '));
  const r = spawnSync(cmd, args, { cwd, stdio: 'inherit', shell: /\.(cmd|bat)$/i.test(cmd) });
  if (r.status !== 0) process.exit(r.status || 1);
};
fs.mkdirSync(DIST, { recursive: true });
function bumpInstallerVersion() {
  const iss = path.join(HERE, 'installer', 'CastCall.iss');
  let s = fs.readFileSync(iss, 'utf8');
  const m = s.match(/#define MyAppVersion "(\d+)\.(\d+)\.(\d+)"/);
  if (!m) return;
  const next = `${m[1]}.${m[2]}.${Number(m[3]) + 1}`;
  s = s.replace(m[0], `#define MyAppVersion "${next}"`);
  fs.writeFileSync(iss, s, 'utf8');
  console.log('▶ versão do instalador:', next);
}
bumpInstallerVersion();

const esbuild = path.join(ROOT, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');
const pkg = path.join(ROOT, 'node_modules', '.bin', process.platform === 'win32' ? 'pkg.cmd' : 'pkg');
run(esbuild, ['obs-plugin/server/index.js', '--bundle', '--platform=node', '--format=cjs', `--outfile=${path.join(DIST, 'server.cjs')}`, '--log-level=warning']);
run(pkg, [path.join(DIST, 'server.cjs'), '--targets', 'node22-win-x64', `--output=${path.join(DIST, 'CastCall-Server.exe')}`, '--compress', 'GZip']);
fs.rmSync(path.join(DIST, 'public'), { recursive: true, force: true });
fs.cpSync(path.join(HERE, 'public'), path.join(DIST, 'public'), { recursive: true });
fs.copyFileSync(path.join(HERE, 'cloudflared.exe'), path.join(DIST, 'cloudflared.exe'));
fs.copyFileSync(path.join(ROOT, 'data', 'bin', 'ffmpeg.exe'), path.join(DIST, 'ffmpeg.exe'));
fs.copyFileSync(path.join(ROOT, 'data', 'bin', 'mediamtx.exe'), path.join(DIST, 'mediamtx.exe'));
fs.copyFileSync(path.join(HERE, 'scripts', 'postinstall.ps1'), path.join(HERE, 'installer', 'postinstall.ps1'));
fs.copyFileSync(path.join(HERE, 'scripts', 'start-hidden.vbs'), path.join(HERE, 'installer', 'start-hidden.vbs'));
fs.copyFileSync(path.join(HERE, 'scripts', 'castdeck-obs.cmd'), path.join(HERE, 'installer', 'castdeck-obs.cmd'));
// Servidor do CastDeck (estúdio real) empacotado para o dock do OBS.
const cdServer = path.join(ROOT, 'build', 'tmp', 'castdeck-server.exe');
if (fs.existsSync(cdServer)) {
  fs.mkdirSync(path.join(DIST, 'CastDeck'), { recursive: true });
  fs.copyFileSync(cdServer, path.join(DIST, 'CastDeck', 'castdeck-server.exe'));
} else {
  console.log('  (aviso: build/tmp/castdeck-server.exe não encontrado — rode build/build-exe.mjs --targets win-x64)');
}
const iscc = process.env.ISCC || 'C:\\Users\\migue\\AppData\\Local\\Programs\\Inno Setup 6\\ISCC.exe';
run(iscc, ['CastCall.iss'], path.join(HERE, 'installer'));
console.log('\n✔ CastCall pronto em obs-plugin/dist');
