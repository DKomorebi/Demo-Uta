[Setup]
AppId={{D4D368A5-1B76-47F1-8953-A000EDB54197}
AppName=Demo-Uta
AppVersion={#DesktopVersion}
AppPublisher=Demo-Uta
AppPublisherURL=https://github.com/DKomorebi/Demo-Uta
VersionInfoVersion={#FileVersion}
VersionInfoProductTextVersion={#DesktopVersion}
DefaultDirName={localappdata}\Programs\Demo-Uta
DisableDirPage=yes
UsePreviousAppDir=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
AppMutex=DemoUtaApp
CloseApplications=no
RestartApplications=no
UninstallDisplayIcon={app}\Demo-Uta.exe
SetupIconFile={#SourceRoot}\runtime\favicon.ico
OutputDir={#OutputRoot}
OutputBaseFilename={#PackageName}-Setup
Compression=lzma2/fast
SolidCompression=yes
WizardStyle=modern
DisableProgramGroupPage=yes
DisableWelcomePage=no
SetupLogging=no

[Languages]
Name: "zhCN"; MessagesFile: "{#ChineseLanguage}"
Name: "en"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; Flags: unchecked

[Files]
Source: "{#SourceRoot}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{userprograms}\Demo-Uta"; Filename: "{app}\Demo-Uta.exe"; WorkingDir: "{app}"
Name: "{userdesktop}\Demo-Uta"; Filename: "{app}\Demo-Uta.exe"; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{app}\Demo-Uta.exe"; Description: "{cm:LaunchProgram,Demo-Uta}"; Flags: nowait postinstall skipifsilent

[CustomMessages]
zhCN.NewerInstalled=已安装更新版本的 Demo-Uta，请使用相同或更高版本的安装包。
en.NewerInstalled=A newer version of Demo-Uta is installed. Use the same or a newer installer.
zhCN.DataDirectory=不能将程序安装到用户数据目录。
en.DataDirectory=The application cannot be installed in its user data directory.

[Code]
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Installed, Incoming: Int64;
  Target, DataDir: String;
begin
  Target := AddBackslash(ExpandFileName(ExpandConstant('{app}')));
  DataDir := AddBackslash(ExpandFileName(ExpandConstant('{localappdata}\Demo-Uta')));
  if Pos(Uppercase(DataDir), Uppercase(Target)) = 1 then
    Result := CustomMessage('DataDirectory')
  else if GetPackedVersion(Target + 'Demo-Uta.exe', Installed) and
    StrToVersion('{#FileVersion}', Incoming) and (ComparePackedVersion(Installed, Incoming) > 0) then
    Result := CustomMessage('NewerInstalled');
end;
