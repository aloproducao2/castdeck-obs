// CastCall for OBS — servidor local de salas e convidados (extraído do CastDeck).
// HTTP + WebSocket de sinalização WebRTC em topologia estrela (host = página da chamada/OBS).
import express from 'express';
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import dgram from 'node:dgram';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { SignalingHub } from './signaling.js';
import { obsAddSource, obsStatus, obsStartVirtualCam, obsStopVirtualCam, obsScenes, obsInputs, obsSetProgramScene, obsMediaAction, obsSetPgmSource, obsRestorePgmSource } from './obs.js';

const HERE = (() => { try { return path.dirname(fileURLToPath(import.meta.url)); } catch { return __dirname; } })();
const ROOT = process.pkg ? path.dirname(process.execPath) : path.dirname(HERE);
const PUBLIC = path.join(ROOT, 'public');
const PORT = Number(process.env.CASTCALL_PORT) || 4390;
const DATA = process.env.CASTCALL_DATA || path.join(process.env.APPDATA || os.homedir(), 'CastCall');
const ROOMS_FILE = path.join(DATA, 'rooms.json');
fs.mkdirSync(DATA, { recursive: true });

const readJSON = (f, fb) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fb; } };
const writeJSON = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v, null, 2)); };
const clean = (s, n = 60) => String(s ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, n);
const lanIps = () => {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const i of list || []) if (i.family === 'IPv4' && !i.internal) out.push({ address: i.address, name });
  }
  return out;
};

let rooms = readJSON(ROOMS_FILE, []);
if (!Array.isArray(rooms) || !rooms.length) {
  rooms = [{ id: crypto.randomBytes(4).toString('hex'), name: 'Sala 1', key: crypto.randomBytes(10).toString('hex'), createdAt: Date.now() }];
  writeJSON(ROOMS_FILE, rooms);
}
const saveRooms = () => writeJSON(ROOMS_FILE, rooms);
const roomById = (id) => rooms.find((r) => r.id === id) || null;

// ---------- túnel público para convidados ----------
// Cloudflare quick tunnel primeiro; localhost.run (SSH) como reserva, igual ao CastDeck.
// O túnel é verificado de fora e reiniciado sozinho quando o link morre.
class Tunnel {
  constructor() {
    this.proc = null;
    this.url = null;
    this.status = 'off';
    this.error = null;
    this.port = PORT;
    this.wanted = false;
    this.provider = 'cloudflare';
    this.attempts = 0;
    this.timer = null;
    this.healthTimer = null;
    this.startTimer = null;
  }
  info() { return { status: this.status, url: this.url, error: this.error, provider: this.provider }; }
  set(status, extra = {}) { this.status = status; Object.assign(this, extra); }
  clear() {
    clearTimeout(this.timer); clearTimeout(this.startTimer); clearInterval(this.healthTimer);
    this.timer = this.startTimer = this.healthTimer = null;
  }
  start(port) {
    if (port) this.port = port;
    this.wanted = true;
    if (this.proc || this.status === 'starting') return;
    this.set('starting', { url: null, error: null });
    this.attempts++;
    const cloudflare = this.provider !== 'localhostrun';
    const exe = process.env.CASTCALL_CLOUDFLARED || path.join(ROOT, 'cloudflared.exe');
    let cmd, args, re;
    if (cloudflare) {
      if (!fs.existsSync(exe)) {
        this.error = 'cloudflared.exe não encontrado ao lado do CastCall.';
        return this.failover();
      }
      cmd = exe;
      args = ['tunnel', '--url', `http://127.0.0.1:${this.port}`, '--no-autoupdate', '--protocol', 'http2'];
      re = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i;
    } else {
      cmd = 'ssh';
      args = ['-T', '-o', 'StrictHostKeyChecking=no', '-o', 'UserKnownHostsFile=NUL', '-o', 'ServerAliveInterval=20', '-o', 'ServerAliveCountMax=3', '-R', `80:127.0.0.1:${this.port}`, 'nokey@localhost.run'];
      re = /https:\/\/[a-z0-9-]+\.lhr\.life/i;
    }
    let proc;
    try { proc = spawn(cmd, args, { windowsHide: true }); } catch (e) { this.error = e.message; return this.failover(); }
    this.proc = proc;
    let buf = '', candidate = '';
    const onData = (d) => {
      buf = (buf + String(d)).slice(-6000);
      if (!candidate) { const m = buf.match(re); if (m) { candidate = m[0]; this.verify(proc, candidate); } }
    };
    proc.stdout.on('data', onData);
    proc.stderr.on('data', onData);
    proc.on('error', (e) => { if (this.proc === proc) { this.error = e.message; this.set('error', { error: e.message }); } });
    proc.on('close', () => {
      if (this.proc !== proc) return;
      this.proc = null;
      this.clear();
      if (!this.wanted) return this.set('off', { url: null });
      this.set('error', { url: null, error: 'O túnel caiu. Reconectando…' });
      this.failover();
    });
    this.startTimer = setTimeout(() => {
      if (this.proc === proc && this.status !== 'on') { this.error = 'O túnel não abriu o link a tempo.'; try { proc.kill(); } catch {} }
    }, 90000);
  }
  async verify(proc, url) {
    for (let i = 0; i < 25 && this.proc === proc && this.wanted; i++) {
      try {
        const r = await fetch(`${url}/api/public/ice`, { signal: AbortSignal.timeout(8000) });
        if (r.ok) {
          if (this.proc !== proc) return;
          this.attempts = 0;
          this.set('on', { url, error: null });
          clearTimeout(this.startTimer); this.startTimer = null;
          clearInterval(this.healthTimer);
          this.healthTimer = setInterval(() => this.health(proc, url), 45000);
          return;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 2500));
    }
    if (this.proc === proc && this.status !== 'on') {
      this.error = 'O link público não respondeu.';
      try { proc.kill(); } catch {}
    }
  }
  async health(proc, url) {
    if (this.proc !== proc) return;
    for (let i = 0; i < 3; i++) {
      try { const r = await fetch(`${url}/api/public/ice`, { signal: AbortSignal.timeout(8000) }); if (r.ok) return; } catch {}
      await new Promise((r) => setTimeout(r, 4000));
    }
    if (this.proc === proc) { this.error = 'O link parou de responder.'; try { proc.kill(); } catch {} }
  }
  failover() {
    if (!this.wanted) return;
    this.provider = this.provider === 'cloudflare' ? 'localhostrun' : 'cloudflare';
    this.set('starting', { url: null });
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { if (this.wanted && !this.proc) this.start(this.port); }, Math.min(20000, 2500 * Math.max(1, this.attempts)));
  }
  stop() {
    this.wanted = false;
    this.clear();
    try { this.proc?.kill(); } catch {}
    this.proc = null;
    this.set('off', { url: null });
  }
}
const tunnel = new Tunnel();
let mtxProc = null;

// ---------- retorno PGM: câmera virtual do OBS + áudio do plugin por UDP ----------
const PGM_AUDIO_PORT = 4391;
let pgmProc = null;
let pgmSock = null;
let pgmStarting = false;
let pgmLastStart = 0;
let pgmWanted = false;
let pgmScene = '';
let pgmVideoSource = '';
let pgmAudioSource = '';
let pgmRestore = null;
let pgmAudioQueue = [];
let pgmAudioBytes = 0;
const pgmFfmpeg = () => {
  const local = path.join(ROOT, 'ffmpeg.exe');
  return fs.existsSync(local) ? local : process.env.CASTCALL_FFMPEG || 'ffmpeg';
};
function pgmFlushAudio() {
  if (!pgmProc) return;
  while (pgmAudioQueue.length) {
    const b = pgmAudioQueue[0];
    if (!pgmProc.stdio[3].write(b)) return;
    pgmAudioQueue.shift();
    pgmAudioBytes -= b.length;
  }
}
async function startPgmPublisher(force = false) {
  if (!pgmWanted && !force) return;
  if (pgmProc || pgmStarting || Date.now() - pgmLastStart < 1500) return;
  pgmStarting = true;
  pgmLastStart = Date.now();
  try {
    // Liga a câmera virtual; se o OBS já estiver com ela ligada, tudo bem.
    await obsStartVirtualCam();
  } catch (e) {
    console.warn('[CastCall] câmera virtual do OBS indisponível:', e.message);
    pgmStarting = false;
    return;
  }
  if (pgmProc) { pgmStarting = false; return; }
  const args = [
    '-hide_banner', '-loglevel', 'warning', '-nostats',
    '-f', 'dshow', '-i', 'video=OBS Virtual Camera',
    '-f', 'f32le', '-ar', '48000', '-ac', '2', '-i', 'pipe:3',
    '-vf', 'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2',
    '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '160k', '-f', 'flv', 'rtmp://127.0.0.1:1935/castcall',
  ];
  const p = spawn(pgmFfmpeg(), args, { stdio: ['ignore', 'ignore', 'pipe', 'pipe'] });
  pgmProc = p;
  p.stderr.on('data', (d) => {
    const s = String(d).trim();
    if (s) console.warn('[CastCall PGM]', s.slice(-240));
  });
  p.stdio[3].on('drain', () => { if (pgmProc === p) pgmFlushAudio(); });
  p.stdio[3].on('error', () => {});
  p.on('error', (e) => {
    console.warn('[CastCall PGM] FFmpeg:', e.message);
    if (pgmProc === p) pgmProc = null;
    pgmStarting = false;
  });
  p.on('exit', (code) => {
    if (pgmProc === p) pgmProc = null;
    pgmStarting = false;
    if (code) console.warn('[CastCall PGM] FFmpeg saiu', code);
  });
  pgmStarting = false;
  pgmFlushAudio();
}
function pgmFeedAudio(buf) {
  if (!pgmWanted) return;
  pgmAudioQueue.push(buf);
  pgmAudioBytes += buf.length;
  const max = 2 * 1024 * 1024;
  while (pgmAudioBytes > max && pgmAudioQueue.length) {
    const old = pgmAudioQueue.shift();
    pgmAudioBytes -= old.length;
  }
  if (pgmProc) pgmFlushAudio();
  else startPgmPublisher().catch(() => {});
}
pgmSock = dgram.createSocket('udp4');
pgmSock.on('message', (msg) => { if (msg.length) pgmFeedAudio(msg); });
pgmSock.on('error', (e) => console.warn('[CastCall PGM] UDP:', e.message));
try { pgmSock.bind(PGM_AUDIO_PORT, '127.0.0.1'); } catch (e) { console.warn('[CastCall PGM] bind:', e.message); }

// ---------- salas ----------
const app = express();
app.use(express.json({ limit: '1mb' }));
app.use((req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
app.use(express.static(PUBLIC, { index: false }));

const localOnly = (req, res, next) => {
  const ip = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  if (ip === '127.0.0.1' || ip === '::1' || ip === 'localhost') return next();
  res.status(403).json({ error: 'Só neste computador.' });
};
const publicBase = () => tunnel.url || `http://${lanIps()[0]?.address || '127.0.0.1'}:${PORT}`;
const roomInfo = (r) => ({
  ...r,
  online: hub?.rooms.get(r.id)?.clients?.size || 0,
  guestUrl: `${publicBase()}/join/${r.id}`,
  obsUrl: `http://127.0.0.1:${PORT}/call/${r.id}`,
  localUrl: `http://127.0.0.1:${PORT}/join/${r.id}`,
});

app.get('/', (req, res) => res.sendFile(path.join(PUBLIC, 'manager.html')));
app.get('/join/:id', (req, res) => res.sendFile(path.join(PUBLIC, 'guest.html')));
app.get('/call/:id', (req, res) => res.sendFile(path.join(PUBLIC, 'call.html')));
app.get('/control/:id', (req, res) => res.sendFile(path.join(PUBLIC, 'control.html')));
app.get('/api/rooms', localOnly, (req, res) => res.json({ rooms: rooms.map(roomInfo), tunnel: tunnel.info(), port: PORT }));
app.post('/api/rooms', localOnly, (req, res) => {
  const name = clean(req.body?.name, 40) || `Sala ${rooms.length + 1}`;
  const r = { id: crypto.randomBytes(4).toString('hex'), name, key: crypto.randomBytes(10).toString('hex'), createdAt: Date.now() };
  rooms.push(r);
  saveRooms();
  res.json(roomInfo(r));
});
app.delete('/api/rooms/:id', localOnly, (req, res) => {
  rooms = rooms.filter((r) => r.id !== req.params.id);
  saveRooms();
  res.json({ ok: true });
});
app.post('/api/tunnel', localOnly, (req, res) => {
  if (req.body?.on === false) tunnel.stop(); else tunnel.start();
  res.json(tunnel.info());
});
app.post('/api/open-manager', localOnly, (req, res) => {
  const url = `http://127.0.0.1:${PORT}/`;
  try {
    if (process.platform === 'win32') spawn('cmd.exe', ['/c', 'start', '', url], { windowsHide: true, detached: true, stdio: 'ignore' }).unref();
    else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    res.json({ ok: true, url });
  } catch (e) { res.status(500).json({ error: e.message }); }
});
app.get('/api/public/return', (req, res) => {
  const base = process.env.CASTCALL_WHEP_BASE || '/whep';
  res.json({ whep: base, hls: '/pgm/index.m3u8', path: 'castcall', source: 'pgm' });
});
// Proxy HLS do MediaMTX pela mesma origem do CastCall. O HLS direto em :8888
// tem cookie de sessão e CORS; o convidado recebia 401 e caía no canvas WebRTC
// (vídeo duplicado). O proxy mantém o cookie do MediaMTX no servidor.
let pgmCookies = new Map();
const pgmCookieHeader = () => [...pgmCookies].map(([k, v]) => `${k}=${v}`).join('; ');
const pgmStoreCookies = (list) => {
  for (const raw of list || []) {
    const first = String(raw).split(';')[0];
    const i = first.indexOf('=');
    if (i > 0) pgmCookies.set(first.slice(0, i).trim(), first.slice(i + 1).trim());
  }
};
const pgmProxy = (req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  const rel = u.pathname.replace(/^\/+/, '');
  const target = `/castcall/${rel}${u.search}`;
  const request = (path, depth) => {
    const headers = { accept: req.headers.accept || '*/*', 'user-agent': req.headers['user-agent'] || 'CastCall' };
    const cookie = pgmCookieHeader();
    if (cookie) headers.cookie = cookie;
    if (req.headers.range) headers.range = req.headers.range;
    const up = http.get({ host: '127.0.0.1', port: 8888, path, headers }, (r) => {
      pgmStoreCookies(r.headers['set-cookie']);
      const loc = r.headers.location;
      if (loc && depth < 3) {
        // O MediaMTX usa 302 + cookie de sessão. Segue internamente para o
        // convidado receber 200 na mesma origem, sem CORS/cookie no navegador.
        r.resume();
        try {
          const next = new URL(String(loc), `http://127.0.0.1:8888${path}`);
          return request(`${next.pathname}${next.search}`, depth + 1);
        } catch {}
      }
      if (r.headers['content-type']) res.setHeader('Content-Type', r.headers['content-type']);
      if (r.headers['cache-control']) res.setHeader('Cache-Control', r.headers['cache-control']);
      if (r.headers['accept-ranges']) res.setHeader('Accept-Ranges', r.headers['accept-ranges']);
      res.statusCode = r.statusCode || 502;
      r.pipe(res);
    });
    up.on('error', () => { try { res.status(502).end('PGM HLS indisponível'); } catch {} });
  };
  request(target, 0);
};
app.use('/pgm', pgmProxy);
app.post('/whep', express.text({ type: ['application/sdp', 'text/plain'], limit: '256kb' }), (req, res) => {
  const body = String(req.body || '');
  const up = http.request({ host: '127.0.0.1', port: 8889, path: '/castcall/whep', method: 'POST', headers: { 'content-type': 'application/sdp', 'content-length': Buffer.byteLength(body) } }, (r) => {
    res.statusCode = r.statusCode || 502;
    if (r.headers['content-type']) res.setHeader('Content-Type', r.headers['content-type']);
    r.pipe(res);
  });
  up.on('error', () => { try { res.status(502).end('WHEP indisponível'); } catch {} });
  up.end(body);
});
app.get('/api/public/ice', (req, res) => res.json({ iceServers: [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }] }));
app.get('/api/rooms/:id/live', localOnly, (req, res) => {
  const r = hub?.room(req.params.id);
  if (!r) return res.status(404).json({ error: 'Sala não encontrada.' });
  res.json({
    ui: r.uiState || { layout: 'grid', solo: '', featured: '', order: [] },
    preview: r.preview || '',
    thumbs: r.thumbs || [],
    guests: [...r.clients.values()].filter((c) => c.role === 'guest').map((c) => ({ id: c.id, name: c.name, state: c.state, cohost: !!c.cohost })),
    host: !!r.host,
  });
});
app.put('/api/rooms/:id/ui', localOnly, (req, res) => {
  const r = hub?.room(req.params.id);
  if (!r) return res.status(404).json({ error: 'Sala não encontrada.' });
  const cur = r.uiState || { layout: 'grid', solo: '', featured: '', order: [], slots: [], visual: { showNames: true, nameStyle: 'bubble', rounded: 14, border: false, shadow: true }, background: { type: 'color', value: '#090c13' } };
  const b = req.body || {};
  const order = Array.isArray(b.order)
    ? b.order.map((x) => clean(x, 80)).filter(Boolean).slice(0, 32)
    : (Array.isArray(cur.order) ? cur.order : []);
  const bg = b.background && typeof b.background === 'object'
    ? { type: b.background.type === 'image' ? 'image' : 'color', value: clean(b.background.value, 600) || '#090c13' }
    : cur.background;
  const v = b.visual && typeof b.visual === 'object' ? b.visual : {};
  const visual = {
    showNames: v.showNames === undefined ? cur.visual?.showNames !== false : !!v.showNames,
    nameStyle: ['bubble', 'block', 'minimal'].includes(v.nameStyle) ? v.nameStyle : (cur.visual?.nameStyle || 'bubble'),
    rounded: Number.isFinite(Number(v.rounded)) ? Math.max(0, Math.min(30, Math.round(Number(v.rounded)))) : (cur.visual?.rounded ?? 14),
    border: v.border === undefined ? !!cur.visual?.border : !!v.border,
    shadow: v.shadow === undefined ? cur.visual?.shadow !== false : !!v.shadow,
  };
  const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? Math.min(1, Math.max(0, Math.round(n * 1000) / 1000)) : d; };
  const slots = Array.isArray(b.slots)
    ? b.slots.slice(0, 8).map((s) => ({ x: num(s.x), y: num(s.y), w: Math.max(0.04, num(s.w, 0.5)), h: Math.max(0.04, num(s.h, 0.5)) }))
    : (Array.isArray(cur.slots) ? cur.slots : []);
  const custom = /^c-[a-z0-9]{3,12}$/.test(String(b.layout || ''));
  r.uiState = {
    layout: custom || ['grid', 'feature', 'solo'].includes(b.layout) ? b.layout : cur.layout,
    solo: typeof b.solo === 'string' ? String(b.solo).slice(0, 40) : cur.solo,
    featured: typeof b.featured === 'string' ? String(b.featured).slice(0, 40) : cur.featured,
    order,
    slots,
    visual,
    background: bg,
  };
  if (r.host) hub.send(r.host, { type: 'ui-state', state: r.uiState });
  res.json({ ok: true, ui: r.uiState });
});
// Cenas do palco: salva layout + ordem dos convidados e reaplica com um clique.
app.get('/api/rooms/:id/scenes', localOnly, (req, res) => {
  const cfg = roomById(req.params.id);
  if (!cfg) return res.status(404).json({ error: 'Sala não encontrada.' });
  res.json({ scenes: Array.isArray(cfg.scenes) ? cfg.scenes : [] });
});
app.post('/api/rooms/:id/scenes', localOnly, (req, res) => {
  const cfg = roomById(req.params.id);
  const live = hub?.room(req.params.id);
  if (!cfg) return res.status(404).json({ error: 'Sala não encontrada.' });
  const name = clean(req.body?.name, 40) || `Cena ${(cfg.scenes?.length || 0) + 1}`;
  const snap = live?.uiState || {};
  const scene = {
    id: crypto.randomBytes(4).toString('hex'),
    name,
    layout: snap.layout || 'grid',
    solo: snap.solo || '',
    featured: snap.featured || '',
    order: Array.isArray(snap.order) ? snap.order : [],
    slots: Array.isArray(snap.slots) ? snap.slots : [],
    visual: snap.visual || { showNames: true, nameStyle: 'bubble', rounded: 14, border: false, shadow: true },
    background: snap.background || { type: 'color', value: '#090c13' },
  };
  cfg.scenes = Array.isArray(cfg.scenes) ? cfg.scenes : [];
  cfg.scenes.push(scene);
  saveRooms();
  res.json({ ok: true, scene });
});
app.post('/api/rooms/:id/scenes/:sid/apply', localOnly, (req, res) => {
  const cfg = roomById(req.params.id);
  const live = hub?.room(req.params.id);
  const scene = (cfg?.scenes || []).find((s) => s.id === req.params.sid);
  if (!cfg || !live || !scene) return res.status(404).json({ error: 'Cena não encontrada.' });
  live.uiState = { layout: scene.layout, solo: scene.solo, featured: scene.featured, order: scene.order || [], slots: scene.slots || [], visual: scene.visual || { showNames: true, nameStyle: 'bubble', rounded: 14, border: false, shadow: true }, background: scene.background || { type: 'color', value: '#090c13' } };
  if (live.host) hub.send(live.host, { type: 'ui-state', state: live.uiState });
  res.json({ ok: true, ui: live.uiState });
});
app.delete('/api/rooms/:id/scenes/:sid', localOnly, (req, res) => {
  const cfg = roomById(req.params.id);
  if (!cfg) return res.status(404).json({ error: 'Sala não encontrada.' });
  cfg.scenes = (cfg.scenes || []).filter((s) => s.id !== req.params.sid);
  saveRooms();
  res.json({ ok: true });
});
app.post('/api/rooms/:id/guest/:gid/control', localOnly, (req, res) => {
  const r = hub?.room(req.params.id);
  if (!r) return res.status(404).json({ error: 'Sala não encontrada.' });
  const target = r.clients.get(req.params.gid);
  if (!target) return res.status(404).json({ error: 'Convidado não está na sala.' });
  const action = String(req.body?.action || '').slice(0, 30);
  if (!['mute', 'unmute', 'cam-off', 'cam-on', 'kick'].includes(action)) return res.status(400).json({ error: 'Ação inválida.' });
  hub.send(target, { type: 'control', action, data: req.body?.data ?? null });
  if (action === 'kick') setTimeout(() => { try { target.ws.close(4001, 'kicked'); } catch {} }, 300);
  res.json({ ok: true });
});
app.post('/api/rooms/:id/obs', localOnly, async (req, res) => {
  const r = roomById(req.params.id);
  if (!r) return res.status(404).json({ error: 'Sala não encontrada.' });
  try {
    const ret = await obsAddSource({ url: `http://127.0.0.1:${PORT}/call/${r.id}`, title: `CastCall · ${r.name}` });
    res.json(ret);
  } catch (e) { res.status(500).json({ error: e.message }); }
});
app.get('/api/obs/status', localOnly, async (req, res) => res.json(await obsStatus()));
app.get('/api/obs/scenes', localOnly, async (req, res) => {
  try { res.json(await obsScenes()); } catch (e) { res.status(500).json({ error: e.message }); }
});
app.get('/api/obs/inputs', localOnly, async (req, res) => {
  try { res.json({ inputs: await obsInputs() }); } catch (e) { res.status(500).json({ error: e.message }); }
});
app.post('/api/obs/media', localOnly, async (req, res) => {
  try { await obsMediaAction(String(req.body?.input || ''), String(req.body?.action || 'pause')); res.json({ ok: true }); }
  catch (e) { res.status(500).json({ error: e.message }); }
});
app.get('/api/obs/pgm', localOnly, (req, res) => res.json({ on: !!pgmProc, wanted: pgmWanted, scene: pgmScene, video: pgmVideoSource, audio: pgmAudioSource }));
app.post('/api/obs/pgm', localOnly, async (req, res) => {
  const on = !!req.body?.on;
  if (!on) {
    pgmWanted = false;
    pgmAudioQueue = [];
    pgmAudioBytes = 0;
    try { pgmProc?.kill(); } catch {}
    pgmProc = null;
    try { if (pgmRestore) await obsRestorePgmSource(pgmRestore); } catch {}
    pgmRestore = null;
    try { await obsStopVirtualCam(); } catch {}
    return res.json({ ok: true, on: false });
  }
  pgmWanted = true;
  const video = clean(req.body?.video, 120);
  const audio = clean(req.body?.audio, 120);
  const scene = clean(req.body?.scene, 120);
  const room = clean(req.body?.room, 40);
  try {
    // Recarrega a Browser Source da chamada com cache-buster: CEF guarda o
    // call.html antigo e o retorno ficaria no canvas em vez do PGM novo.
    if (room) {
      const cfg = roomById(room);
      if (cfg) await obsAddSource({ url: `http://127.0.0.1:${PORT}/call/${room}?v=${Date.now()}`, title: `CastCall · ${cfg.name}` }).catch(() => {});
    }
    if (video) {
      pgmRestore = await obsSetPgmSource({ video, audio });
      pgmScene = pgmRestore.scene || 'CastCall PGM';
      pgmVideoSource = video;
      pgmAudioSource = audio;
    } else if (scene) {
      await obsSetProgramScene(scene); pgmScene = scene; pgmVideoSource = ''; pgmAudioSource = '';
    } else {
      const s = await obsScenes();
      pgmScene = s.current || pgmScene;
    }
    await startPgmPublisher(true);
    for (let i = 0; i < 20 && !pgmProc; i++) await new Promise((r) => setTimeout(r, 100));
    if (!pgmProc) return res.status(503).json({ error: 'Não foi possível iniciar o PGM. Verifique a câmera virtual/OBS.' });
    res.json({ ok: true, on: true, scene: pgmScene, video: pgmVideoSource, audio: pgmAudioSource });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

const hub = new SignalingHub({
  studioExists: (id) => !!roomById(id),
  outKey: (id) => roomById(id)?.key || '',
});
wss.on('connection', (ws, req) => {
  const ip = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  hub.handle(ws, { isLocal: ip === '127.0.0.1' || ip === '::1' || ip === 'localhost' });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[CastCall] http://127.0.0.1:${PORT}`);
  tunnel.start(PORT);
  const mtx = path.join(ROOT, 'mediamtx.exe');
  if (fs.existsSync(mtx)) {
    try { mtxProc = spawn(mtx, [path.join(ROOT, 'mediamtx.yml')], { windowsHide: true, stdio: 'ignore' }); mtxProc.unref(); console.log('[CastCall] MediaMTX iniciado'); } catch {}
  }
});
const killCastCallHelpers = () => {
  if (process.platform !== 'win32') return;
  try {
    spawnSync('powershell.exe', ['-NoProfile', '-Command',
      "Get-Process ffmpeg -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '*CastCall*' } | Stop-Process -Force"],
      { windowsHide: true, timeout: 4000 });
  } catch {}
};
const shutdown = () => {
  try { tunnel.stop(); } catch {}
  try { killCastCallHelpers(); } catch {}
  try { pgmSock?.close(); } catch {}
  try { pgmProc?.kill(); } catch {}
  try { obsStopVirtualCam(); } catch {}
  try { mtxProc?.kill(); } catch {}
  try { server.close(); } catch {}
  process.exit(0);
};
// Se o OBS foi fechado, este servidor (e MediaMTX/túneis) também encerra.
if (process.platform === 'win32' && process.env.CASTCALL_NO_WATCH !== '1') {
  setInterval(() => {
    try {
      const r = spawnSync('tasklist', ['/FI', 'IMAGENAME eq obs64.exe', '/NH'], { windowsHide: true, encoding: 'utf8', timeout: 2500 });
      if (!/obs64\.exe/i.test(r.stdout || '')) shutdown();
    } catch {}
  }, 3500).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
