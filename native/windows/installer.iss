[Setup]
AppId={{D4D368A5-1B76-47F1-8953-A000EDB54197}
AppName=Demo-Uta
AppVersion={#DesktopVersion}
AppPublisher=Demo-Uta
AppPublisherURL=https://github.com/DKomorebi/Demo-Uta
VersionInfoVersion={#FileVersion}
VersionInfoProductTextVersion={#DesktopVersion}
DefaultDirName={localappdata}\Programs\Demo-Uta
DisableDirPage=auto
ShowLanguageDialog=no
DisableReadyPage=yes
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
WizardImageFile={#SourceRoot}\..\build\welcome.png
WizardSmallImageFile={#SourceRoot}\..\build\icon.png
DisableProgramGroupPage=yes
DisableWelcomePage=no
SetupLogging=no

[Languages]
Name: "zhCN"; MessagesFile: "{#ChineseLanguage}"
Name: "en"; MessagesFile: "compiler:Default.isl"

[LangOptions]
zhCN.DialogFontName=Microsoft YaHei UI
zhCN.WelcomeFontName=Microsoft YaHei UI

[Messages]
zhCN.WelcomeLabel1=安装 Demo-Uta
zhCN.WelcomeLabel2=Windows 版 {#DesktopVersion} · x64%n%n听歌、看假名标音，或选一句反复练唱。%n%n仅为当前用户安装。已有的登录信息、曲库和设置将保留。
zhCN.WizardSelectDir=安装位置
zhCN.SelectDirDesc=选择 Demo-Uta 的安装文件夹
zhCN.SelectDirLabel3=可以直接输入路径，也可以点击“浏览”选择其他位置。
zhCN.SelectDirBrowseLabel=建议使用单独的文件夹。用户数据将保存在个人资料目录中。
zhCN.WizardSelectTasks=快捷方式
zhCN.SelectTasksDesc=Demo-Uta 会自动添加到开始菜单。
zhCN.SelectTasksLabel2=还可以在桌面创建快捷方式。

zhCN.FinishedHeadingLabel=Demo-Uta 已安装
zhCN.FinishedLabel=默认情况下，关闭窗口后音乐会继续播放。%n%n右键点击托盘图标，选择“退出 Demo-Uta”即可完全退出。
zhCN.ClickFinish=
zhCN.SetupAppRunningError=Demo-Uta 正在运行。%n%n请右键点击系统托盘中的 Demo-Uta 图标，选择“退出 Demo-Uta”，然后点击“确定”继续安装。
zhCN.UninstallAppRunningError=请先在系统托盘中右键点击 Demo-Uta，选择“退出 Demo-Uta”，然后点击“确定”继续卸载。
en.SetupAppRunningError=Quit Demo-Uta from the system tray, then click OK to continue setup.
en.UninstallAppRunningError=Quit Demo-Uta from the system tray, then click OK to continue uninstalling.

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
zhCN.WebViewMissing=未检测到 Microsoft Edge WebView2 运行时。请从 Microsoft 官网安装后重试。%nhttps://developer.microsoft.com/microsoft-edge/webview2/
en.WebViewMissing=Install the Microsoft Edge WebView2 Runtime and retry.%nhttps://developer.microsoft.com/microsoft-edge/webview2/
zhCN.Upgrade=将更新到 Windows 版 {#DesktopVersion}，保留登录信息、曲库和设置。%n%n安装位置%n%1%n%n如需更换位置，请先卸载原版本。卸载会保留用户数据。
en.Upgrade=Setup will install {#DesktopVersion} and keep your sign-in, library and preferences.%n%nLocation%n%1%n%nTo change locations, uninstall the existing copy first. Your data will be kept.
zhCN.NewerInstalled=已安装更新版本的 Demo-Uta，请使用相同或更高版本的安装包。
en.NewerInstalled=A newer version of Demo-Uta is installed. Use the same or a newer installer.
zhCN.DataDirectory=不能将程序安装到用户数据目录。
en.DataDirectory=The application cannot be installed in its user data directory.

[Code]
procedure CurUninstallStepChanged(Step: TUninstallStep);
var
  Command: String;
  Key: String;
begin
  Key := 'Software\Microsoft\Windows\CurrentVersion\Run';
  if (Step = usUninstall) and RegQueryStringValue(HKCU, Key, 'Demo-Uta', Command)
    and (CompareText(Command, '"' + ExpandConstant('{app}\Demo-Uta.exe') + '"') = 0) then
    RegDeleteValue(HKCU, Key, 'Demo-Uta');
end;

procedure InitializeWizard;
begin
  if WizardForm.PrevAppDir <> '' then
    WizardForm.WelcomeLabel2.Caption := FmtMessage(CustomMessage('Upgrade'), [WizardDirValue]);
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  if CurPageID = wpSelectTasks then
    WizardForm.NextButton.Caption := SetupMessage(msgButtonInstall);
end;

function HasWebView2(Root: Integer): Boolean;
var
  Version: String;
begin
  Result := RegQueryStringValue(Root,
    'Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', Version)
    and (Version <> '') and (Version <> '0.0.0.0');
end;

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
    Result := CustomMessage('NewerInstalled')
  else if not (HasWebView2(HKLM32) or HasWebView2(HKCU32) or HasWebView2(HKCU64)) then
    Result := CustomMessage('WebViewMissing');
end;
