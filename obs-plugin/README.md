# CastCall for OBS

Chamada de vÃ­deo com convidados para o **OBS Studio**, extraÃ­da do sistema de convidados/gestÃ£o de salas do CastDeck.

## O que Ã©

- **Servidor local CastCall**: salas, links de convidados, sinalizaÃ§Ã£o WebRTC (estrela host â†” convidados), tÃºnel pÃºblico automÃ¡tico (Cloudflare) e integraÃ§Ã£o com o OBS.
- **Dock CastCall no OBS**: o instalador adiciona um dock de navegador no OBS. Nele vocÃª cria salas, copia o link do convidado e clica em **Adicionar ao OBS**.
- **Browser Source automÃ¡tica**: a chamada entra na cena atual do OBS como uma fonte `browser_source`; o host compÃµe os convidados em um quadro 16:9.
- **Convidado**: abre o link, autoriza cÃ¢mera/microfone e entra na sala. Funciona no navegador, com link local ou Internet.

## InstalaÃ§Ã£o

1. Feche o OBS.
2. Execute **`CastCall-for-OBS-Setup-0.2.8.exe`**.
3. Abra o OBS. O dock **CastCall** aparece na lateral (se nÃ£o aparecer, feche e reabra o OBS).
4. No dock: crie a sala, copie o **link do convidado** e envie. Se o dock estiver estreito, clique em **Abrir painel grande** para gerenciar tudo numa janela normal.
5. Clique em **Adicionar ao OBS** para criar/atualizar a Browser Source na cena atual.
6. Abra o link do convidado, permita cÃ¢mera/microfone e entre.

Se o OBS ainda nÃ£o tinha o WebSocket configurado, abra o OBS uma vez, feche e rode
`postinstall.ps1` na pasta de instalaÃ§Ã£o (ou desligue/live o WebSocket em
Ferramentas â†’ ConfiguraÃ§Ãµes do WebSocket; o CastCall usa a porta 4455).

## Requisitos

- Windows 10/11 64 bits.
- OBS Studio 28+ (testado no 32.2.1), com **Browser Source** (obs-browser) e **WebSocket** embutidos.
- CÃ¢mera e microfone no computador do convidado; navegador atualizado.
- Para convidados fora da rede: tÃºnel Cloudflare incluÃ­do (`cloudflared.exe`).

## Estrutura

```
CastCall-Server.exe       servidor local (HTTP + WebSocket + salas)
public/                   manager, convidado e pÃ¡gina de chamada
cloudflared.exe           tÃºnel pÃºblico
start-hidden.vbs          inicia o servidor em segundo plano
postinstall.ps1           adiciona dock/WebSocket ao OBS
```

- Porta local: **4390**.
- Dados das salas: `%APPDATA%\CastCall\rooms.json`.
- O host da chamada (Browser Source) precisa rodar em `127.0.0.1`; convidados usam o link pÃºblico/LAN.

## O que jÃ¡ foi validado

- Dock carregando no OBS.
- CriaÃ§Ã£o automÃ¡tica da Browser Source via OBS WebSocket.
- Convidado entrando na sala com cÃ¢mera/microfone.
- VÃ­deo do convidado chegando ao quadro da chamada no OBS.
- Programa de volta ao convidado (vÃ­deo do host composto) por WebRTC.

## LimitaÃ§Ãµes desta primeira versÃ£o

- A chamada entra no OBS pela **Browser Source**; nÃ£o Ã© um plugin C++ nativo.
- O host pode enviar cÃ¢mera/microfone aos convidados apenas se o CEF do OBS permitir `getUserMedia`;
  caso contrÃ¡rio, os convidados aparecem no OBS e o Ã¡udio do host deve entrar pelo microfone normal do OBS.
- O Ã¡udio dos convidados Ã© capturado pelo OBS via Browser Source (marque â€œControlar Ã¡udio pelo OBSâ€ na fonte).
- A interface do convidado Ã© intencionalmente mÃ­nima (entrar, mudo, cÃ¢mera, sair).

## Desenvolvimento

Servidor sem empacotar:

```powershell
node obs-plugin/server/index.js
```

Build do servidor e instalador:

```powershell
node obs-plugin/build.mjs
```



## Controle da chamada (miniaturas e layout)

Abra **Controle** no card da sala (ou `/control/<sala>`) para:

- ver miniaturas dos convidados e a prévia do programa;
- escolher **Grade**, **Destaque** ou **Solo**;
- dar destaque/solo clicando numa miniatura;
- mutar/desmutar microfone, desligar/ligar câmera ou remover o convidado;
- aplicar o layout na hora no quadro enviado ao OBS/retorno.

O painel de controle funciona melhor numa janela normal do navegador; no dock do OBS use
**Abrir painel grande**.
