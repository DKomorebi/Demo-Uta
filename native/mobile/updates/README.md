# Android 私有更新

版本号由 `native/mobile/build.gradle.kts` 的 versionCode 控制。首次从本地手动覆盖安装 20016，后续客户端在登录后检查，账号面板可手动检查。自动下载默认关闭，开启后只在 Wi-Fi 下预取。安装须由用户确认。

## 发布

在 Windows 项目根目录运行，使用现有构建工具、原签名和已验证的 SSH 主机。首次安装差分依赖用 `python -m pip install --target build/update-tools bsdiff4==1.4.4`。

1. 增加 versionCode，保留上次发布的 `build/uta-update/published.json` 和对应签名 APK。
2. 运行 `pwsh -NoProfile -File native/mobile/updates/publish.ps1 -Notes "本次改动"`。附加 `-PrepareOnly` 只打包及验证，不上传。
3. 在旧客户端登录后检查更新，并在安装后核对版本。只生成从上一个版本到当前版本的差分，其他版本下载完整包。

构建脚本检查包名、版本递增和签名，生成流式差分并用 Android 客户端同一份 Kotlin 算法还原、核对 SHA-256。上传至独立暂存区后由 activate.py 校验并最后替换版本清单。不要并行发布。保留的旧包仍受鉴权保护，可按需清理过期版本。

## 服务器

HTTPS 站点通过 private.conf 引入两个精确路径，借助 Nginx auth_request 转发登录 Cookie 到内部 /api/platforms。该接口须对未登录返回 401，对已登录返回 200。更新文件位于 /opt/demo-uta/updates，禁止映射目录或放进网站静态资源。configure.py 仅在初次配置或更新 Nginx 片段时运行。私钥、密码及用户 Cookie 不随包上传。
