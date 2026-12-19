## Windows 和 Android 客户端

两个应用在设备内启动仅监听回环地址的音乐服务。应用界面和 API 分别由原项目的 React 组件和路由打包生成。两端通过 HTTPS 连接 uta.anistart.cn，使用网站的账号、收藏、歌单、播放历史和新绑定的音乐平台账号。客户端分别保存自己的登录会话。搜索、播放、歌词和曲库同步需要联网，手机无需连接电脑。

- Windows x64 解压整个 `dist/Demo-Uta-Windows-x64.zip`，运行 `Demo-Uta.exe`。需要系统安装 Edge WebView2 运行时，数据保存在 `%LOCALAPPDATA%\Demo-Uta`。直接删除解压目录不会清除曲库。
- 安卓安装 `dist/Demo-Uta-Android.apk`，支持 Android 9 以上的 ARM64 和 x86_64 设备，建议更新系统 WebView。内置 Node.js Mobile 运行库按 4 KB 分页构建，16 KB 分页设备可能需要兼容模式。卸载应用会移除本机数据。暂未提供 Android 后台前台服务，系统可能在后台暂停播放。
- 线上网页使用 [uta.anistart.cn](https://uta.anistart.cn)，不提供客户端安装包下载。

### 升级与合并旧曲库

1. 电脑上先关闭旧应用，将新版 ZIP 解压到新目录后运行。安卓直接覆盖安装新版 APK，不要卸载旧版或清除应用数据。
2. 已有网页版账号可直接登录。仅有旧版客户端账号时，用原邮箱注册一次云端账号。随后在三端分别登录同一账号。
3. 在每台保存了旧数据的设备上打开曲库，选择“合并旧版曲库”。旧密码只在本机验证，邮箱需与当前账号一致。原数据仍保存在本机，旧版音乐平台登录凭据不会上传。如有需要，请在新版重新绑定。
4. 合并按歌曲编号去重收藏，保留较新的播放时间。不同设备的同名歌单分别保留，同一设备重复合并时跳过已导入的歌单。单次导入最多 1 MB、3000 首收藏、200 个歌单、每单 3000 首、最近 50 条历史。

在线修改会同步到其他前台设备，包括取消收藏、删除歌单或歌曲、清空历史。切回应用、恢复联网、打开曲库或点击同步状态时会重新获取云端数据。离线修改不会排队上传，保存失败时请联网后核对并重试。

### 从源代码构建

Windows x64 下准备 Node 24、PowerShell 7、Python 3 和 JDK 17 或更高版本，让 java、javac、jar、keytool 位于同一个 JDK 的 PATH 内。安装项目依赖后运行以下命令。构建会在 `build/tooling` 下载并校验工具，不修改全局 SDK。客户端打包使用 esbuild、Tailwind、Prisma JS 客户端与 SQL.js，保持原有 Next.js 开发流程。

```powershell
./native/prepare.ps1
node native/bundle.mjs
node native/bundle.mjs --web
node native/smoke.mjs
./native/windows/build.ps1
./native/android/bridge.ps1
./native/android/build.ps1
```

Android 首次构建会在 `native/android/.signing` 生成签名密钥和随机密码。请单独安全备份并限制访问，切勿提交、上传或打入安装包。后续覆盖安装需要原密钥，并应提高清单中的版本号。Windows ZIP 是便携版，没有代码签名。

同步测试使用临时数据库，在本机 34187 端口模拟网站，不访问生产账号。可在 smoke.mjs 后传入 Node 18.20.4 可执行文件的路径来模拟安卓运行时。

### 网页部署

原有 Next.js 网站仍可独立运行。当前子域名采用轻量打包版本，`node native/bundle.mjs --web` 生成 `build/web`，`node native/smoke-web.mjs` 用临时数据库验证账号和歌单。服务端使用 Node 24 内置 SQLite，通过 Nginx 提供 HTTPS。当前采用单进程，按用户在内存中通知长轮询请求。扩展到多实例前需改用共享的版本号和通知服务。配置见 `native/deploy`。部署时只更新 `/opt/demo-uta/web`，保留 `/var/lib/demo-uta` 中的数据库与会话密钥。升级表结构前应先备份和迁移已有数据库。证书由独立的 `demo-uta-cert.timer` 检查续期。

### 推送自动部署（GitHub Actions）

> 推送到 `main` 时自动部署的功能目前已关闭，需要手动触发：运行 `gh workflow run deploy.yml --ref main`，或在「Actions → Deploy → Run workflow」中触发。

`.github/workflows/deploy.yml` 被触发后依次执行：`npm ci` → `npm test` → 下载并校验 Linux 版 esbuild → `node native/bundle.mjs --web` → `node native/smoke-web.mjs` → 打包 `build/web` 上传到服务器 `/tmp` → 调用 `demo-uta-deploy` 原子替换 `/opt/demo-uta/web` 并重启服务。健康检查 30 秒内未通过会自动回滚到 `/opt/demo-uta/web.prev`。部署串行执行，不会互相打断。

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
