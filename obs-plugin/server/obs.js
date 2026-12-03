// Integração com o OBS WebSocket v5 (embutido no OBS 28+): cria/atualiza a Browser Source da sala.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import WebSocket from 'ws';

const cfgPath = () => path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'obs-studio', 'plugin_config', 'obs-websocket', 'config.json');
const readCfg = () => {
  try { return JSON.parse(fs.readFileSync(cfgPath(), 'utf8')); } catch { return null; }
};

function rpc(url, password, requestType, requestData = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const timer = setTimeout(() => { try { ws.terminate(); } catch {} reject(new Error('OBS não respondeu em 4 s. O OBS está aberto?')); }, 4000);
    let id = 0;
    const done = (fn, v) => { clearTimeout(timer); try { ws.close(); } catch {} fn(v); };
    ws.on('error', (e) => done(reject, new Error('OBS WebSocket: ' + e.message)));
    ws.on('message', (raw) => {
      let m;
      try { m = JSON.parse(String(raw)); } catch { return; }
      if (m.op === 0) {
        const d = m.d || {};
        const auth = d.authentication ? (() => {
          const secret = crypto.createHash('sha256').update(String(password || '') + String(d.authentication.salt || '')).digest('base64');
          return crypto.createHash('sha256').update(secret + String(d.authentication.challenge || '')).digest('base64');
        })() : undefined;
        ws.send(JSON.stringify({ op: 1, d: { rpcVersion: 1, ...(auth ? { authentication: auth } : {}) } }));
        return;
      }
      if (m.op === 2) {
        ws.send(JSON.stringify({ op: 6, d: { requestType, requestId: String(++id), requestData } }));
        return;
      }
      if (m.op === 7 && m.d?.requestId) {
        if (m.d.requestStatus?.result) done(resolve, m.d.responseData || {});
        else done(reject, new Error(m.d.requestStatus?.comment || `OBS recusou ${requestType}`));
      }
    });
  });
}

export async function obsStatus() {
  const c = readCfg();
  if (!c) return { available: false, error: 'OBS WebSocket não configurado; abra o OBS uma vez.' };
  if (!c.server_enabled) return { available: false, error: 'OBS WebSocket está desligado (Ferramentas → Configurações do WebSocket).' };
  try {
    await rpc(`ws://127.0.0.1:${c.server_port || 4455}`, c.server_password, 'GetVersion');
    return { available: true, port: c.server_port || 4455 };
  } catch (e) { return { available: false, error: e.message }; }
}

export async function obsStartVirtualCam() {
  const c = readCfg();
  if (!c) throw new Error('OBS WebSocket não configurado; abra o OBS uma vez.');
  const wsUrl = `ws://127.0.0.1:${c.server_port || 4455}`;
  try {
    return await rpc(wsUrl, c.server_password, 'StartVirtualCam');
  } catch (e) {
    // Se já estiver ligada, o OBS recusa; não é erro para o retorno.
    if (/already|active|já/i.test(e.message)) return { ok: true, already: true };
    throw e;
  }
}

export async function obsStopVirtualCam() {
  const c = readCfg();
  if (!c) return;
  try { await rpc(`ws://127.0.0.1:${c.server_port || 4455}`, c.server_password, 'StopVirtualCam'); } catch {}
}

export async function obsScenes() {
  const c = readCfg();
  if (!c) return { scenes: [], current: '' };
  const wsUrl = `ws://127.0.0.1:${c.server_port || 4455}`;
  const r = await rpc(wsUrl, c.server_password, 'GetSceneList');
  return { scenes: (r.scenes || []).map((s) => s.sceneName).filter(Boolean), current: r.currentProgramSceneName || '' };
}

export async function obsInputs() {
  const c = readCfg();
  if (!c) return [];
  const r = await rpc(`ws://127.0.0.1:${c.server_port || 4455}`, c.server_password, 'GetInputList');
  return (r.inputs || []).map((i) => ({ name: i.inputName, kind: i.inputKind })).filter((i) => i.name);
}

export async function obsSetProgramScene(sceneName) {
  const c = readCfg();
  if (!c) throw new Error('OBS WebSocket não configurado.');
  return rpc(`ws://127.0.0.1:${c.server_port || 4455}`, c.server_password, 'SetCurrentProgramScene', { sceneName });
}

export async function obsMediaAction(inputName, action) {
  const c = readCfg();
  if (!c) throw new Error('OBS WebSocket não configurado.');
  const map = { restart: 'OBS_WEBSOCKET_MEDIA_INPUT_ACTION_RESTART', play: 'OBS_WEBSOCKET_MEDIA_INPUT_ACTION_PLAY', pause: 'OBS_WEBSOCKET_MEDIA_INPUT_ACTION_PAUSE', stop: 'OBS_WEBSOCKET_MEDIA_INPUT_ACTION_STOP' };
  return rpc(`ws://127.0.0.1:${c.server_port || 4455}`, c.server_password, 'TriggerMediaInputAction', { inputName, mediaAction: map[action] || map.pause });
}

// Monta um programa dedicado com a fonte de vídeo escolhida e isola a fonte de
// áudio no mixer do OBS. Devolve o estado anterior para restaurar ao parar.
export async function obsSetPgmSource({ video, audio }) {
  const c = readCfg();
  if (!c) throw new Error('OBS WebSocket não configurado.');
  const wsUrl = `ws://127.0.0.1:${c.server_port || 4455}`;
  const scenes = await rpc(wsUrl, c.server_password, 'GetSceneList');
  const previousScene = scenes.currentProgramSceneName || '';
  const name = 'CastCall PGM';
  if (!(scenes.scenes || []).some((s) => s.sceneName === name)) {
    await rpc(wsUrl, c.server_password, 'CreateScene', { sceneName: name });
  }
  const items = await rpc(wsUrl, c.server_password, 'GetSceneItemList', { sceneName: name }).catch(() => ({ sceneItems: [] }));
  for (const it of items.sceneItems || []) {
    await rpc(wsUrl, c.server_password, 'RemoveSceneItem', { sceneName: name, sceneItemId: it.sceneItemId }).catch(() => {});
  }
  if (!video) throw new Error('Escolha uma fonte de vídeo.');
  const created = await rpc(wsUrl, c.server_password, 'CreateSceneItem', { sceneName: name, sourceName: video, sceneItemEnabled: true });
  if (created.sceneItemId != null) {
    await rpc(wsUrl, c.server_password, 'SetSceneItemTransform', {
      sceneName: name, sceneItemId: created.sceneItemId,
      sceneItemTransform: { boundsType: 'OBS_BOUNDS_SCALE_INNER', boundsWidth: 1280, boundsHeight: 720, boundsAlignment: 0, positionX: 0, positionY: 0 },
    }).catch(() => {});
  }
  await rpc(wsUrl, c.server_password, 'SetCurrentProgramScene', { sceneName: name });

  const mutes = {};
  const inputs = await rpc(wsUrl, c.server_password, 'GetInputList').catch(() => ({ inputs: [] }));
  for (const i of inputs.inputs || []) {
    try {
      const cur = await rpc(wsUrl, c.server_password, 'GetInputMute', { inputName: i.inputName });
      mutes[i.inputName] = !!cur.inputMuted;
      // Sem áudio escolhido: mantém o mix do programa. Com fonte: isola só ela.
      if (audio) await rpc(wsUrl, c.server_password, 'SetInputMute', { inputName: i.inputName, inputMuted: i.inputName !== audio });
    } catch {}
  }
  return { scene: name, previousScene, mutes };
}

export async function obsRestorePgmSource(state = {}) {
  const c = readCfg();
  if (!c) return;
  const wsUrl = `ws://127.0.0.1:${c.server_port || 4455}`;
  for (const [inputName, muted] of Object.entries(state.mutes || {})) {
    await rpc(wsUrl, c.server_password, 'SetInputMute', { inputName, inputMuted: !!muted }).catch(() => {});
  }
  if (state.previousScene) await rpc(wsUrl, c.server_password, 'SetCurrentProgramScene', { sceneName: state.previousScene }).catch(() => {});
}

export async function obsAddSource({ url, title }) {
  const c = readCfg();
  if (!c) throw new Error('OBS WebSocket não configurado; abra o OBS uma vez.');
  if (!c.server_enabled) throw new Error('Ligue o servidor WebSocket no OBS: Ferramentas → Configurações do WebSocket → Ativar.');
  const wsUrl = `ws://127.0.0.1:${c.server_port || 4455}`;
  const password = c.server_password;
  const inputName = String(title || 'CastCall').slice(0, 60);
  const scene = await rpc(wsUrl, password, 'GetCurrentProgramScene');
  const sceneName = scene.currentProgramSceneName || scene.sceneName;
  const inputs = await rpc(wsUrl, password, 'GetInputList').catch(() => ({ inputs: [] }));
  const exists = (inputs.inputs || []).some((x) => x.inputName === inputName);
  const settings = {
    url: `${url}${url.includes('?') ? '&' : '?'}v=${Date.now()}`,
    width: 1280,
    height: 720,
    fps_custom: true,
    fps: 30,
    shutdown: false,
    restart_when_active: false,
    reroute_audio: true,
    css: 'body{margin:0;overflow:hidden;background:transparent}',
  };
  if (exists) {
    await rpc(wsUrl, password, 'SetInputSettings', { inputName, inputSettings: settings, overlay: true });
    return { ok: true, updated: true, inputName, sceneName };
  }
  await rpc(wsUrl, password, 'CreateInput', {
    sceneName,
    inputName,
    inputKind: 'browser_source',
    inputSettings: settings,
    sceneItemEnabled: true,
  });
  return { ok: true, created: true, inputName, sceneName };
}
