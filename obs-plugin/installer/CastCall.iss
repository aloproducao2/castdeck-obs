; CastDeck para OBS - instalador (Inno Setup 6)
; Gera: dist/CastDeck-for-OBS-Setup-<versao>.exe
#define MyAppName "CastDeck para OBS"
#define MyAppVersion "0.2.44"
#define MyAppPublisher "flue.live"
#define MyAppURL "https://flue.live"

[Setup]
AppId={{C6A2E8D1-6E1B-4A0B-9A5C-7D1E2F3A4B5C}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}
AppCopyright=Copyright (C) 2026 Miguel Kallemback / flue.live
DefaultDirName={autopf}\CastCall
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
OutputDir=..\dist
OutputBaseFilename=CastDeck-for-OBS-Setup-{#MyAppVersion}
SetupIconFile=..\..\build\assets\castdeck.ico
UninstallDisplayIcon={app}\CastDeck\castdeck-server.exe
UninstallDisplayName={#MyAppName}
LicenseFile=..\..\LICENSE
InfoBeforeFile=LEIA-ME.txt
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
CloseApplications=yes
RestartApplications=no
SetupLogging=yes
DisableWelcomePage=no
VersionInfoProductName={#MyAppName}
VersionInfoCompany={#MyAppPublisher}
VersionInfoDescription=Instalador do CastDeck para OBS
VersionInfoCopyright=Copyright (C) 2026 Miguel Kallemback / flue.live

[Languages]
Name: "brazilianportuguese"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "..\dist\CastCall-Server.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\dist\public\*"; DestDir: "{app}\public"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\cloudflared.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\dist\ffmpeg.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\dist\mediamtx.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\mediamtx.yml"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\native\castcall-output.dll"; DestDir: "{code:GetObsPlugins}"; Flags: ignoreversion
Source: "..\dist\CastDeck\castdeck-server.exe"; DestDir: "{app}\CastDeck"; Flags: ignoreversion
Source: "castdeck-obs.cmd"; DestDir: "{app}"; Flags: ignoreversion
Source: "postinstall.ps1"; DestDir: "{app}"; Flags: ignoreversion
Source: "start-hidden.vbs"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\LICENSE"; DestDir: "{app}"; DestName: "LICENSE.txt"; Flags: ignoreversion
Source: "..\..\licenses\*"; DestDir: "{app}\licenses"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\CastDeck para OBS"; Filename: "http://127.0.0.1:3200/obs-studio"
Name: "{group}\{cm:UninstallProgram,{#MyAppName}}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\CastDeck para OBS"; Filename: "http://127.0.0.1:3200/obs-studio"; Tasks: desktopicon

[Run]
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\postinstall.ps1"""; Flags: runhidden waituntilterminated; StatusMsg: "Configurando o dock e o WebSocket do OBS..."
Filename: "netsh.exe"; Parameters: "advfirewall firewall add rule name=""CastDeck OBS"" dir=in action=allow protocol=TCP localport=3200,3445,1935 profile=private"; Flags: runhidden
Filename: "{autopf}\obs-studio\bin\64bit\obs64.exe"; Parameters: "--enable-media-stream --disable-shutdown-check"; Description: "Abrir o OBS com CastDeck"; Flags: postinstall nowait skipifsilent

[UninstallRun]
Filename: "taskkill.exe"; Parameters: "/IM castdeck-server.exe /F"; Flags: runhidden; RunOnceId: "KillCastDeckServer"
Filename: "taskkill.exe"; Parameters: "/IM CastCall-Server.exe /F"; Flags: runhidden; RunOnceId: "KillCastCallServer"
Filename: "taskkill.exe"; Parameters: "/IM mediamtx.exe /F"; Flags: runhidden; RunOnceId: "KillMediaMTX"
Filename: "taskkill.exe"; Parameters: "/IM cloudflared.exe /F"; Flags: runhidden; RunOnceId: "KillCloudflared"
Filename: "netsh.exe"; Parameters: "advfirewall firewall delete rule name=""CastDeck OBS"""; Flags: runhidden; RunOnceId: "RemoveFirewallRule"

[Code]
function GetObsPlugins(Param: string): string;
begin
  if DirExists(ExpandConstant('{autopf}\obs-studio\obs-plugins\64bit')) then
    Result := ExpandConstant('{autopf}\obs-studio\obs-plugins\64bit')
  else
    Result := ExpandConstant('{app}\obs-plugins');
end;

function InitializeSetup(): Boolean;
begin
  Result := True;
  if (not FileExists(ExpandConstant('{autopf}\obs-studio\bin\64bit\obs64.exe'))) and
     (not FileExists(ExpandConstant('{commonpf}\obs-studio\bin\64bit\obs64.exe'))) then
  begin
    if MsgBox('OBS Studio 64 bits nao foi encontrado neste computador.' + #13#10 +
      'Instale o OBS 28 ou superior antes de usar o CastDeck.' + #13#10#13#10 +
      'Continuar a instalacao mesmo assim?', mbConfirmation, MB_YESNO) = IDNO then
      Result := False;
  end;
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssPostInstall then
  begin
    // Versao instalada: lida pelo atualizador semiautomatico (/api/obs/update).
    SaveStringToFile(ExpandConstant('{app}\version.txt'), '{#MyAppVersion}', False);
  end;
  if (CurStep = ssPostInstall) and not WizardSilent then
  begin
    MsgBox('CastDeck para OBS instalado com sucesso.' + #13#10#13#10 +
      '1) Abra o OBS pelo atalho "OBS Studio (CastDeck)".' + #13#10 +
      '2) O painel CastDeck aparece no OBS (menu Exibir > Docks).' + #13#10#13#10 +
      'O CastDeck nao abre janela separada: ele roda dentro do OBS.',
      mbInformation, MB_OK);
  end;
end;
