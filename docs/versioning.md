# Web 与 Windows 版本管理

## 版本同步规则

从下次发版开始，Web 与 Windows 统一主版本号和次版本号（`X.Y`），各自维护补丁号（`Z`）。已发布的 Web `2.1.0` 和 Windows `0.1.0` 保留原版本号和标签。Android 版本规则不变。

- **首次对齐**时，若 Windows 先单独发版，直接采用当时 Web 的 `X.Y`，从该系列的 `X.Y.0` 开始。若先发布共同功能，两端直接采用新的 `X.Y.0`。
- **共同功能升级**时，两端约定同一个目标版本。兼容的新功能递增次版本号，不兼容变更递增主版本号并将次版本号归零。进入新系列时两端补丁号都归零，可分别构建和发布。
- **单端修复**只递增该端的补丁号，另一端无需改号或发版。两端补丁号可以不同。两端都需要修复时，分别在各自上次发布的补丁号上递增。

以下示例假设下一次发布是共同功能升级，实际版本按改动确定。

| 发布场景 | Web 标签 | Windows 标签 |
| --- | --- | --- |
| 首次共同升级 | `v2.2.0` | `windows-v2.2.0` |
| Windows 修复托盘问题 | 保持 `v2.2.0` | `windows-v2.2.1` |
| Web 修复网页问题 | `v2.2.1` | 保持 `windows-v2.2.1` |
| 下一次共同升级 | `v2.3.0` | `windows-v2.3.0` |

发版前分别核对两端最近的正式标签、目标版本和更新记录。Web 使用根目录 `package.json` 和 `vX.Y.Z`，Windows 使用 [version.json](../native/windows/version.json) 和 `windows-vX.Y.Z`。两端独立打标签，预发布在目标版本后追加 `-beta.N`。Windows 构建、校验与发布步骤见 [Windows 版本与发布](../native/README.md#windows-版本与发布)。

## Web 发布工具

Web 使用根目录 `package.json` 的版本号。补丁修复用 `patch`，兼容的新功能用 `minor`，不兼容变更用 `major`。预发布可指定 `2.1.0-beta.1`。这些命令不生成 Android 或 Windows 安装包。

## 日常开发

使用 Node.js 24.2 或更高的 24.x 和 npm。运行 `npm ci` 安装项目依赖。Windows 的 Web 生产打包复用 `native/prepare.ps1` 准备的 esbuild，也可通过 `UTA_ESBUILD` 指定可执行文件。冒烟测试需要本机 34187 端口空闲。

1. 将用户能感受到的改动写入 [unreleased](../src/content/changelog.ts)，执行 `npm run changelog` 并一起提交生成的 Markdown。
2. 用 `npm run version:info` 查看本地版本、最近标签、提交、未发布条数和线上版本。线上查询失败不影响本地验证。
3. `npm run version:check` 只读检查 npm 锁文件、发布记录和 Markdown。`npm run verify:web` 还会执行现有测试、类型检查、Web 生产打包和冒烟测试。PR 和 main 推送使用相同检查。

## 准备发布

预览参数 `--dry-run` 不会写入文件、提交或打标签。

正式准备时才去掉 `--dry-run`。脚本要求工作区干净、目标版本更高、标签未被占用。它按北京时间归档记录、清空 unreleased 并运行完整验证。验证失败会还原四个版本文件。没有待归档条目时，仅允许同版本预发布转正式版，此时沿用上一次预发布的说明。

验证成功后只创建本地提交和附注标签。Git 钩子或签名失败时先查看 `git status`、`git log -1` 和本地标签，再处理未完成的提交或标签。验证包生成于提交之前，仅供检查，部署时会重新构建。

## 从提交到上线

以下用已经发布的 `v2.1.0` 演示从 `2.0.0` 升级的流程。下次发布请替换标题、升版参数和目标标签。已发布版本只需执行部署与核验，跳过升版和推送。

### 1. 创建本地发布提交

在最新 main 上完成日常开发步骤，确认 `git status --short` 没有输出。检查预览中的目标版本和条数，再执行第二条命令。

```sh
npm run release -- minor --dry-run --title="练唱工具与日语注音"
npm run release -- minor --title="练唱工具与日语注音"
```

确认以下两个 Git 命令返回同一提交，且版本检查通过。

```sh
git rev-parse HEAD
git rev-parse "v2.1.0^{commit}"
npm run version:check -- v2.1.0
```

### 2. 推送并核验 GitHub Release

本仓库远程名为 `upstream`。先推送 main，在 [Web CI](https://github.com/DKomorebi/Demo-Uta/actions/workflows/ci.yml) 核对提交并等待成功。

```sh
git push upstream main
```

只推送本次标签，等待 [Web Release](https://github.com/DKomorebi/Demo-Uta/actions/workflows/release.yml) 成功，再检查发布页、版本类型和说明。

```sh
git push upstream refs/tags/v2.1.0
gh release view v2.1.0 --json url,isDraft,isPrerelease,body
```

正式版的两个布尔值都应为 false。失败时先在 Actions 查看日志，修复临时故障后重跑失败任务，避免重复升版。

### 3. 手动部署指定标签

确认服务器配置和数据库兼容性后，在 [Deploy](https://github.com/DKomorebi/Demo-Uta/actions/workflows/deploy.yml) 选择 Run workflow、main 和目标标签，或执行以下命令。两种方式只需选一种。

```sh
gh workflow run deploy.yml --ref main -f version=v2.1.0
gh run list --workflow deploy.yml --limit 3
```

用本次运行的数字 ID 执行 `gh run watch <ID> --exit-status`。工作流使用 main 的部署逻辑，构建内容来自指定标签。仅修改文档后，main 与标签的提交可能不同。

### 4. 核验上线结果

```sh
npm run version:info
git rev-parse "v2.1.0^{commit}"
```

核对 [线上构建](https://uta.anistart.cn/version.json) 与 [关于信息](https://uta.anistart.cn/about.json) 的版本和完整提交号，打开首页及「音乐库 → 设置 → 关于 Demo-Uta」复核。版本文件保存 40 位完整提交号，页面显示前 7 位。以标签提交为准，v2.1.0 对应 `f930300`。首次从没有更新检测的旧页面升级时需手动刷新。

## 发布约束与回滚

- 版本提交要先进入 main，再推送对应的 `vX.Y.Z` 标签。通过 PR 时保留标签指向的提交历史。若使用 squash，请在推送标签前核对最终合入提交并让本地标签指向它。不要改写已发布标签。
- 推送标签后 Web Release 校验 main 祖先关系、标签与版本、未归档记录及完整构建。它只把本版说明写入 GitHub Release，带预发布后缀的版本会标记为预发布。发布任务需有仓库内容写权限。
- Deploy 仅手动触发，工作流分支选 main。留空 version 部署触发时的 main，填写标签则从对应提交重新构建。命令示例为 `gh workflow run deploy.yml --ref main -f version=v2.1.0`。发布 GitHub Release 不会触发部署。
- 原部署脚本兼容相同的 SHA 压缩包格式，健康检查只验证首页。要启用下述重启失败回滚和本机版本核验，由服务器管理员按 [服务器配置](../native/README.md#网页部署) 更新 `/usr/local/bin/demo-uta-deploy`。工作流不会替换服务器上的特权脚本。保留既有 SSH 密钥和 sudoers 配置。
- 服务器核验包名和完整提交号，重启后检查首页及版本文件。切换、重启或本机健康检查失败时尝试恢复 web.prev。工作流另行核对公网版本并写入摘要。公网检查失败只报告错误，不自动回滚。
- 主动回滚时，确认数据库兼容并备份，再用 Deploy 选择较早的兼容标签。只支持包含本套构建脚本和版本文件的标签，原有 v1.0.0 和 v2.0.0 不能直接使用此流程。程序回滚不会还原数据库或会话密钥。

## 页面更新

Web 在打包时嵌入构建信息，同时生成 `/version.json` 和带许可证的 `/about.json`。页面启动、重新可见、获得焦点和每 15 分钟检查一次轻量文件，两次检查至少间隔一分钟。版本号或提交变化时提示刷新，同一提交重新构建不提示。选择稍后仅忽略本页的这次更新，点击刷新会中断播放。
