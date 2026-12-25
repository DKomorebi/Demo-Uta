# Demo-Uta 开发指南

Web 界面使用 Next.js 15、React 19、TypeScript 和 Tailwind CSS。Prisma 管理 SQLite 数据库。日语注音使用 Sudachi，实时变调使用 signalsmith-stretch。

## 本地启动

安装依赖时会下载并校验 Sudachi Core 20250129 词典（约 72 MB，解压后约 207 MiB），无需 Python。跳过安装脚本后请执行 `npm run postinstall`。

建议使用 Node.js 24。首次运行时将 `.env.example` 复制为 `.env`，保留已有配置。先用下面第一条命令生成随机密钥，写入 `.env` 中的 `JWT_SECRET`；缺少密钥时无法签发会话，生产环境请单独生成并通过环境变量配置。然后依次运行其余命令。

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
npm install
npx prisma db push
npm run dev
```

访问 `http://127.0.0.1:3000/`。

| 环境变量 | 说明 |
| --- | --- |
| `DATABASE_URL` | 数据库连接，默认 `file:./dev.db` |
| `JWT_SECRET` | 会话签名密钥，同时用于邮箱验证码摘要，必填 |
| `NETEASE_COOKIE` | 可选，网易云 Cookie；留空也能播放公开曲目 |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` / `SMTP_FROM_NAME` | 发送注册与找回密码验证码。465 端口使用 TLS，587 端口使用 STARTTLS |

`npm test` 运行 `tests/` 下的全部测试，覆盖歌词、练习控制、手势判定、播放受限识别、首页选曲、邮箱验证码、媒体代理、搜索和歌单同步。歌单测试会创建临时 SQLite 数据库。`npm run build` 用于 Next.js 生产构建。线上轻量版使用 `node native/bundle.mjs --web` 打包。

## 维护「关于」页面

- 在 [changelog.ts](../src/content/changelog.ts) 的 `unreleased` 中记录用户能感受到的变化。发版时将这些条目移入 `releases` 顶部，核对日期和 `package.json` 版本。运行 `npm run changelog` 刷新 [CHANGELOG.md](../CHANGELOG.md)，不要手改生成文件。
- 操作入口、手势或练唱行为变化时，更新 [help.ts](../src/content/help.ts) 和对应的演示。涉及账号、存储、平台授权的调整也要核对隐私说明。
- `npm run dev`、`npm run build` 和轻量打包会生成 `about.json`。它包含构建时的 Git 提交标识、直接运行时依赖和 Tailwind 的许可信息。新增依赖时检查包内的 LICENSE、NOTICE 和 [许可链接](../native/about.mjs)。这份列表不涵盖所有传递依赖。

## 部署

网页版通过 GitHub Actions 部署，流程为：测试 → 打包 → 冒烟测试 → 原子替换，失败时自动回滚。**推送到 `main` 不再自动部署**，需要手动触发，可以运行 `gh workflow run deploy.yml --ref main`，或在仓库网页「Actions → Deploy → Run workflow」中触发。服务器配置见 [native/README.md](../native/README.md#网页部署)。

## 客户端

- [Windows 与 Android WebView 版](../native/README.md)
- [Android 原生版](../native/mobile/README.md)
