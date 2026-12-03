@echo off
rem CastDeck para OBS — inicia o servidor do CastDeck numa porta dedicada,
rem sem mexer nos dados do app CastDeck instalado.
setlocal
set "PORT=3200"
set "HTTPS_PORT=3445"
set "CASTDECK_DATA=%APPDATA%\CastCall\CastDeckData"
rem Nunca abre a janela/app do CastDeck: ele é usado só dentro do dock do OBS.
set "NO_OPEN=1"
if not exist "%CASTDECK_DATA%" mkdir "%CASTDECK_DATA%"
start "" /b "%~dp0CastDeck\castdeck-server.exe"
endlocal
