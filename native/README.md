## Windows 和 Android 客户端

两个应用在设备内启动仅监听回环地址的音乐服务。应用界面和 API 分别由原项目的 React 组件和路由打包生成。两端通过 HTTPS 连接 uta.anistart.cn，使用网站的账号、收藏、歌单、播放历史和新绑定的音乐平台账号。客户端分别保存自己的登录会话。搜索、播放、歌词和曲库同步需要联网，手机无需连接电脑。

- Windows x64 运行 `*-Setup.exe` 安装到当前用户，或将 `*-Portable.zip` 完整解压后运行 `Demo-Uta.exe`。两种方式都需要系统安装 Edge WebView2 运行时，共用 `%LOCALAPPDATA%\Demo-Uta`。便携版免安装，数据仍保存在本机。
- 安卓安装 `dist/Demo-Uta-Android.apk`，支持 Android 9 以上的 ARM64 和 x86_64 设备，建议更新系统 WebView。内置 Node.js Mobile 运行库按 4 KB 分页构建，16 KB 分页设备可能需要兼容模式。卸载应用会移除本机数据。暂未提供 Android 后台前台服务，系统可能在后台暂停播放。
- 线上网页使用 [uta.anistart.cn](https://uta.anistart.cn)，不提供客户端安装包下载。

### Windows 下载与检查更新

在 [Windows 发布列表](https://github.com/DKomorebi/Demo-Uta/releases?q=windows-v) 选择 Windows x64 版本。Windows 10 1809 或更高版本需要安装 Microsoft Edge WebView2 运行时。日常使用建议选择 `Setup.exe`，免安装使用请选择 `Portable.zip`。安装包暂未签名，Windows 可能提示未知发布者。请从项目发布页下载，在下载目录运行 `Get-FileHash .\Demo-Uta-Windows-x64-*`，将结果和该版本的 `SHA256SUMS.txt` 逐项核对。校验值只能帮助检查文件完整性，不能代替签名。

标题栏齿轮和「关于 Demo-Uta」均可检查更新。应用启动约 10 秒后向 GitHub 查询公开发布列表，成功后 24 小时内不再自动查询。检查不发送曲库或账号信息。正式版只提示正式版，Beta 也能收到新版 Beta。播放中暂缓提醒，点击「稍后提醒」会将同一版本的提示推迟 24 小时。点击「查看更新」在默认浏览器打开该版本页面，由你选择下载和安装。网络失败时可以手动重试。

若检查失败，可点击「重试」或「查看发布页」手动核对版本。GitHub 接口限流时也可直接浏览发布页。

### 托盘与媒体按键

默认点击关闭按钮或按 Alt+F4 会隐藏到系统托盘，播放、倍速及练唱循环继续运行。单击托盘图标或再次启动应用即可恢复。右键菜单可切换歌曲、播放、暂停或选择“退出 Demo-Uta”彻底退出。希望关闭窗口时直接退出，可在标题栏齿轮 → 应用设置中关闭“关闭窗口时最小化到托盘”。该选项保存在本机 `settings.json`，无需登录。

点击标题栏齿轮可切换背景、全屏、关闭行为和开机自启动。按 F11 切换全屏，按 Esc 或将鼠标移到屏幕顶部中央点击退出。开机自启动默认关闭，仅为当前 Windows 用户注册当前程序路径。移动便携版之前请先关闭自启动，卸载安装版时只清理指向该安装目录的自启动项。

安装器会检查 WebView2 运行时。缺失时请安装 [Microsoft Edge WebView2 Evergreen](https://developer.microsoft.com/microsoft-edge/webview2/) 后重试。设置保存失败时会显示提示，请检查本机用户目录的写入权限和可用空间。

运行期间本机服务或浏览器进程异常退出时，Windows 宿主会尝试重新启动界面和服务。两分钟内再次发生故障时会提示手动重启。恢复会中断播放，未保存的编辑和播放位置可能丢失。

播放时 Windows 系统媒体控件显示曲名、歌手、专辑和进度，支持播放、暂停、上一曲、下一曲和定位。媒体按键由 Windows 路由给当前媒体会话，其他播放器正在使用时可能需要先切换会话。所有命令都由主窗口已有的播放器执行。

### 升级与合并旧曲库

1. Windows 先从托盘选择“退出 Demo-Uta”，再运行新版安装器覆盖升级，或将新版 ZIP 解压到新目录后运行。安装器沿用上次安装路径，拒绝用低版本覆盖高版本。卸载安装版或删除便携版目录都会保留用户数据。安卓直接覆盖安装新版 APK，不要卸载旧版或清除应用数据。
2. 已有网页版账号可直接登录。仅有旧版客户端账号时，用原邮箱注册一次云端账号。随后在三端分别登录同一账号。
3. 在每台保存了旧数据的设备上打开曲库，选择“合并旧版曲库”。旧密码只在本机验证，邮箱需与当前账号一致。原数据仍保存在本机，旧版音乐平台登录凭据不会上传。如有需要，请在新版重新绑定。
4. 合并按歌曲编号去重收藏，保留较新的播放时间。不同设备的同名歌单分别保留，同一设备重复合并时跳过已导入的歌单。单次导入最多 1 MB、3000 首收藏、200 个歌单、每单 3000 首、最近 50 条历史。

在线修改会同步到其他前台设备，包括取消收藏、删除歌单或歌曲、清空历史。切回应用、恢复联网、打开曲库或点击同步状态时会重新获取云端数据。离线修改不会排队上传，保存失败时请联网后核对并重试。

### 从源代码构建

#### Windows x64 安装包与便携版

编译时使用 Windows 10/11 自带的 WinRT 元数据，不需要另装 Windows SDK。

使用 PowerShell 7、Node.js 24.24.0 x64（与随包许可对应）及系统 .NET Framework 4.8 编译器。安装项目依赖后在仓库根目录运行：

```powershell
./native/windows/build.ps1
./native/windows/verify-packages.ps1
```

脚本自动调用 `native/prepare.ps1 -WindowsOnly`，在 `build/windows/tooling` 缓存并校验 Windows 工具。完整构建还会以便携模式准备 Inno Setup 6.7.4 和中文语言文件。每次在新临时目录运行共享打包脚本，无需 Android SDK、Python、JDK 或预先生成的 `build/runtime`。解压后运行 `Demo-Uta.exe --smoke` 可用临时配置检查播放器、搜索框和桌面偏好接口。

完整产物在 `dist/windows/<版本>/`，包含安装版、便携版和 `SHA256SUMS.txt`。两种包都未进行代码签名。安装版默认路径为 `%LOCALAPPDATA%\Programs\Demo-Uta`，不需要管理员权限。日常只需 ZIP 时运行 `./native/windows/build.ps1 -PortableOnly`，输出在版本目录的 `portable/` 下，不改完整发布清单。

#### Windows 版本与发布

按[版本同步规则](../docs/versioning.md#版本同步规则)确定目标版本。Windows 与 Web 共用主、次版本号，补丁号独立递增。日常在 [windows/unreleased.json](windows/unreleased.json) 记录变化并提交。运行 `npm run release -- windows patch --dry-run` 预览，去掉 `--dry-run` 后自动更新 [版本](windows/version.json)、归档到 [发布记录](windows/releases.json)、构建并执行 `verify-packages.ps1 -Smoke`。共同发布用 `npm run release -- all minor`。正式推送前还要检查安装、升级和卸载。不要直接发布本地验证包。

运行 `./native/windows/version.ps1` 查看标签及文件版本。支持 `X.Y.Z-beta.N` 和 `X.Y.Z`。前三段范围为 0–65534，Beta 序号为 1–65533，正式版文件版本第四段固定为 65534。升级时递增版本，保持安装器 AppId 不变。单端发版不会修改 Web 版本。

[Windows Desktop 工作流](../.github/workflows/windows.yml) 在相关 PR 和手动触发时只构建并保存产物。发布须在合入 main 后推送匹配的独立标签，例如 `windows-v2.2.0-beta.1`。只有该标签推送能触发发布，工作流检查提交来源、版本、文件及 SHA-256，使用同一套构建产物创建 GitHub Release。正式版设置为仓库 Latest，Beta 标记为预发布且不占用 Latest。两者都不会触发 Web 部署。客户端独立筛选 Windows 标签及可下载的安装包和便携包。

再次启动会唤醒现有窗口。Windows 将背景模式、搜索历史和按账号区分的歌单排序与置顶写入 `%LOCALAPPDATA%\Demo-Uta\settings.json`。旧版分散在各随机端口下的浏览器偏好不会自动导入。账号会话、旧曲库和本地密钥仍使用原位置。

拖动标题栏空白处移动窗口，双击切换最大化与还原，也可使用 Windows 贴靠快捷键。正常退出时，客户端将显示器、相对工作区的位置、窗口尺寸、DPI 和最大化状态写入同目录的 `window.json`。重启时按目标显示器缩放并限制在可用区域内。原显示器断开后会在主屏居中。关闭应用后移走该文件即可重置窗口布局。

#### Android WebView 版与共享同步检查

Windows x64 下准备 Node 24、PowerShell 7、Python 3 和 JDK 17 或更高版本，让 java、javac、jar、keytool 位于同一个 JDK 的 PATH 内。安装项目依赖后运行以下命令。构建会在 `build/tooling` 下载并校验工具，不修改全局 SDK。客户端打包使用 esbuild、Tailwind、Prisma JS 客户端与 SQL.js，保持原有 Next.js 开发流程。

```powershell
./native/prepare.ps1
node native/bundle.mjs
node native/bundle.mjs --web
node native/smoke.mjs
./native/android/bridge.ps1
./native/android/build.ps1
```

Android 首次构建会在 `native/android/.signing` 生成签名密钥和随机密码。请单独安全备份并限制访问，切勿提交、上传或打入安装包。后续覆盖安装需要原密钥，并应提高清单中的版本号。

同步测试使用临时数据库，在本机 34187 端口模拟网站，不访问生产账号。可在 smoke.mjs 后传入 Node 18.20.4 可执行文件的路径来模拟安卓运行时。

### 网页部署

原有 Next.js 网站仍可独立运行。当前子域名采用轻量打包版本，`node native/bundle.mjs --web` 生成 `build/web`，`node native/smoke-web.mjs` 用临时数据库验证账号和歌单。服务端使用 Node 24 内置 SQLite，通过 Nginx 提供 HTTPS。当前采用单进程，按用户在内存中通知长轮询请求。扩展到多实例前需改用共享的版本号和通知服务。配置见 `native/deploy`。部署时只更新 `/opt/demo-uta/web`，保留 `/var/lib/demo-uta` 中的数据库与会话密钥。升级表结构前应先备份和迁移已有数据库。证书由独立的 `demo-uta-cert.timer` 检查续期。

### 手动部署 Web（GitHub Actions）

在「Actions → Deploy → Run workflow」中选择 `main`。留空 `version` 部署当前 main，填写 Web 标签则优先复用成功发布的校验归档，缺失或过期时从标签重建。**勾选「仅验证」才会跳过生产部署。** 详见 [部署与回滚流程](../docs/versioning.md#从提交到上线)。

下方的安装命令适用于首次配置服务器。已有服务器更新部署脚本时，只需由管理员执行对应的 `install` 命令，无需重新创建用户或密钥。工作流不会更新服务器上的特权脚本。安装本仓库脚本后，重启或本机健康检查失败时会尝试恢复上一版。公网核验失败只报告错误。

**服务器一次性配置**（以 root 执行）：

```bash
useradd -m -s /bin/bash deploy                       # 专用部署用户，无其他权限
install -m 0755 -o root -g root native/deploy/demo-uta-deploy.sh /usr/local/bin/demo-uta-deploy
install -m 0440 -o root -g root native/deploy/demo-uta-deploy.sudoers /etc/sudoers.d/demo-uta-deploy
visudo -cf /etc/sudoers.d/demo-uta-deploy
# 本地生成部署密钥：ssh-keygen -t ed25519 -f demo-uta-deploy -N ""
# 将 demo-uta-deploy.pub 追加到 /home/deploy/.ssh/authorized_keys（权限 600，属主 deploy）
```

**仓库 Secrets**（仓库页面 Settings → Secrets and variables → Actions → New repository secret）：

| 名称 | 说明 |
| --- | --- |
| `DEPLOY_HOST` | 服务器地址 |
| `DEPLOY_USER` | 部署用户，如 `deploy` |
| `DEPLOY_PORT` | SSH 端口，可省略（默认 22） |
| `DEPLOY_SSH_KEY` | 部署私钥全文 |
| `DEPLOY_KNOWN_HOSTS` | 本地执行 `ssh-keyscan -p <端口> <地址>` 的输出，用于校验主机指纹 |

部署脚本只接受 `/tmp/demo-uta-web-<sha>.tgz` 形式的普通文件，sudo 仅放行该脚本。私钥只保存在 GitHub Secrets 中，切勿提交到仓库。
