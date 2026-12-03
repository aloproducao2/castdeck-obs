<div align="center">
  <img src="docs/banner.png" alt="CastDeck para OBS Studio" width="100%">
</div>

# CastDeck para OBS

[![OBS](https://img.shields.io/badge/OBS%20Studio-28%2B-8b6dff)](https://obsproject.com/)
[![Windows](https://img.shields.io/badge/Windows-10%20%2F%2011-0078D4)](https://www.microsoft.com/windows)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-3ddc97)](LICENSE)
[![Version](https://img.shields.io/badge/version-0.2.40-8b6dff)](https://cast.flue.live/)

Leve o **estúdio do CastDeck para dentro do OBS Studio**. O painel completo do
CastDeck (palco, convidados, cenas, layouts, mídia, fundos e PGM) roda como
**dock nativo do OBS**, sem abrir janela separada e sem sair do OBS.

> **Baixar:** [CastDeck-for-OBS-Setup-0.2.40.exe](https://cast.flue.live/downloads/plugins/obs/CastDeck-for-OBS-Setup-0.2.40.exe)

---

## Screenshots

| Estúdio no dock do OBS | Modo compacto (trilho de menus) |
|---|---|
| ![Estúdio CastDeck no OBS](docs/dock.png) | ![Modo compacto](docs/dock-compact.png) |

---

## Recursos

- **Dock do CastDeck no OBS** — o estúdio real, não uma cópia simplificada.
- **Palco e convidados** — chamadas de vídeo, mute, câmera, destaque e solo.
- **Cenas e layouts** — grade, destaque, solo e **criador de layouts personalizados** (arraste e redimensione os espaços).
- **Nomes e visual** — mostrar/ocultar nomes, estilos de tarja, cantos, borda e sombra.
- **Fundo e playout** — cor/imagem de fundo e controle das mídias do OBS.
- **PGM para o OBS** — botão **OBS** na navbar cria/atualiza a fonte Browser do programa no OBS.
- **Permissão de câmera/mic** — o instalador cria atalhos do OBS já com `--enable-media-stream`.
- **Layout compacto** — trilho lateral sempre visível e topbar/barra inferior sem cortes em docks estreitos.
- **Tudo automático** — WebSocket do OBS, dock, firewall, licença e atalhos configurados pelo instalador.

---

## Instalação

1. Baixe o instalador:
   [CastDeck-for-OBS-Setup-0.2.40.exe](https://cast.flue.live/downloads/plugins/obs/CastDeck-for-OBS-Setup-0.2.40.exe)
2. Execute e aceite o UAC.
3. Abra o OBS pelo atalho **OBS Studio (CastDeck)** (já vem com câmera/mic liberados).
4. O painel **CastDeck** aparece no OBS em **Exibir → Docks**.

O instalador também corrige os atalhos já existentes do OBS para abrirem com
`--enable-media-stream`, então o dock sempre terá acesso a câmera e microfone.

### Requisitos

- Windows 10 ou 11 (64 bits)
- OBS Studio 28+ (64 bits)
- OBS WebSocket habilitado (o instalador ativa)

---

## Como funciona

```
┌─────────────┐   WebSocket 4455   ┌──────────────────┐
│  OBS Studio │◄──────────────────►│  Servidor        │
│  (dock)     │   cenas/fontes     │  CastDeck :3200  │
│             │                    │  (headless)      │
└──────┬──────┘                    └────────┬─────────┘
       │ câmera virtual / áudio              │ WebRTC
       ▼                                     ▼
   fonte PGM  ───────────────────────►  convidados
```

- O plugin nativo inicia o servidor do CastDeck **sem abrir janela**.
- O servidor roda em porta e dados próprios (`%APPDATA%\CastCall\CastDeckData`),
  sem alterar o app CastDeck instalado.
- A ponte OBS ↔ CastDeck usa o **obs-websocket** para listar cenas/fontes,
  montar o PGM e isolar o áudio.
- O servidor e os filhos são encerrados junto com o OBS (Job Object).

---

## Estrutura do repositório

```
obs-plugin/
  native/        plugin nativo em C (castcall-output.dll)
  server/        servidor/painel do plugin
  public/        UI web usada pelo dock
  installer/     Inno Setup + LEIA-ME
  scripts/       postinstall, launcher, atalhos
  build.mjs      gera servidor + instalador
docs/            imagens do README
LICENSE          AGPL-3.0
```

---

## Compilar

O plugin usa o servidor do CastDeck empacotado. Para gerar o instalador local:

```powershell
# a partir do repositório CastDeck (com build/tmp/castdeck-server.exe gerado)
node build/build-exe.mjs --targets win-x64
node obs-plugin/build.mjs
```

O resultado fica em `obs-plugin/dist/CastDeck-for-OBS-Setup-<versao>.exe`.

Dependências de build:

- Node.js 20+
- Inno Setup 6
- MSVC (Build Tools) para o plugin nativo
- OBS Studio headers (para `obs-module.h`)

---

## Licença

Distribuído sob a **GNU Affero General Public License v3.0 (AGPL-3.0-only)**.
Veja [LICENSE](LICENSE).

Copyright (C) 2026 Miguel Kallemback / [flue.live](https://flue.live).
