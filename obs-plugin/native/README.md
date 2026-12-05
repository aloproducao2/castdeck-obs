# CastCall — plugin nativo OBS (em construção)

Este diretório contém o início do **plugin nativo (libobs)** para o retorno do PGM do OBS
aos convidados, com áudio do programa e mix-minus.

## Estado atual

- `castcall-output.c` registra o output OBS `castcall_output`.
- Em `start`, configura áudio FLOAT/48000/stereo e abre um socket UDP local.
- `raw_audio` envia o PGM em f32le para **127.0.0.1:4391**; `raw_video` não é usado.
- O vídeo do PGM sai pela **câmera virtual do OBS**; o servidor CastCall captura a câmera
  via dshow e junta com o áudio UDP para publicar no MediaMTX.
- `obs.lib` foi gerado a partir de `obs.dll` (OBS 32.2.1) via `obs.def` + `lib.exe`.
- `build.cmd` compila o `.dll` com o MSVC BuildTools (usa `vcvars64.bat`) e liga `ws2_32.lib`.
- `castcall-output.dll` está compilado (0.2.8).

### Pendente

- **Mix-minus por convidado** (retorno = PGM menos a própria voz).
- Instalar/validar em máquina limpa e testar desinstalação/atualização.

## Build

```cmd
cd obs-plugin\native
build.cmd
```

Requisitos: Visual Studio 2022 BuildTools (C++), Windows SDK 10.0.26100, e o
cabeçalho `libobs` em `obs-studio/libobs` (clonado com sparse-checkout do OBS 32.2.1).

## Instalar (requer elevação)

```powershell
Copy-Item castcall-output.dll "C:\Program Files\obs-studio\obs-plugins\64bit\" -Force
```

## Próximos passos

1. Publicar o retorno (vídeo+áudio) do `raw_video`/`raw_audio` para o MediaMTX local
   (ou WebRTC), para o convidado ver o PGM.
2. Receber o áudio de cada convidado como fonte separada no OBS e fazer **mix-minus**
   (retorno = programa menos a própria voz).
3. Colocar os convidados como fontes nativas (ou manter Browser Source + retorno nativo).
4. Empacotar `.dll` + dados + servidor no instalador.
