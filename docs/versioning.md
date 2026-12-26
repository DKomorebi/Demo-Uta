# Web 与 Windows 版本管理

## 先选流程

| 这次要做什么 | 如何操作 | 完成标志 |
| --- | --- | --- |
| 只改文档 | 提交并推送，等待 CI | 无需升版或部署 |
| Web 小改立即上线 | 合入 main，等待 Web CI 通过，再[手动部署 main](#部署日常改动) | 线上提交号更新，版本号不变 |
| Windows 只需要试用包 | 在 [Windows Desktop](https://github.com/DKomorebi/Demo-Uta/actions/workflows/windows.yml) 手动运行，下载本次运行的 `windows-x64` 产物 | 构建成功，发布任务跳过 |
| Web 或 Windows 正式发版 | [准备发布提交](#从提交到上线)，只推送对应端的标签 | GitHub Release 可见。Web 另需手动部署 |
| 两端发布同一批新功能 | 先分别记录更新，再使用 `all minor` | 同一提交上有两个标签，可分别发布 |
| 验证或回滚 Web | [指定旧标签预演](#预演指定标签)，确认后再执行部署 | 预演时生产任务跳过，回滚后线上提交匹配旧标签 |

**三个动作分开执行。** `npm run release` 只在本地创建提交和标签。推送标签触发 GitHub Release。运行 Deploy 才会更新网站，除非勾选了「仅验证」。

## 版本同步规则

Web 与 Windows 共享主次版本 `X.Y`，独立维护补丁号 `Z`、日志和标签。Android 继续使用原流程。日常小改只需提交代码，Web 需要上线时可手动部署 main。纯文档修改无需部署。

| 场景 | 命令参数 | Web 标签 | Windows 标签 |
| --- | --- | --- | --- |
| 从现有正式版本开始 | — | v2.1.0 | windows-v0.1.0 |
| Windows 先单独发布，首次对齐 | windows patch | 保持 | windows-v2.1.0 |
| 共同新增兼容功能 | all minor | v2.2.0 | windows-v2.2.0 |
| Windows 修复托盘问题 | windows patch | 保持 | windows-v2.2.1 |
| Web 修复网页问题 | web patch | v2.2.1 | 保持 |
| 共同引入不兼容改动 | all major | v3.0.0 | windows-v3.0.0 |

如果先共同发布，可直接从 Web 2.1.0 和 Windows 0.1.0 进入 2.2.0。Windows 首次单独发布使用当时 Web 的 X.Y.0。单端发版允许暂时错开系列，工具会提示。共同发布以较高版本计算下一系列，补丁号必须为零。两端各自补丁应分别发布。已发布标签不移动。

## 日常开发

使用 Node.js 24.x（至少 24.2）及 npm，首次运行 `npm ci`。Web 打包在 Windows 下复用 `native/prepare.ps1` 准备的 esbuild，也可通过 `UTA_ESBUILD` 指定可执行文件。Web 冒烟测试需要本机 34187 端口空闲。包含 Windows 发布时使用 Windows x64、PowerShell 7 和 Node.js 24.24.0 x64，详见 [Windows 构建与发布](../native/README.md#windows-版本与发布)。

1. Web 在 [changelog.ts](../src/content/changelog.ts) 的 `unreleased` 中记录用户可感知的变化，运行 `npm run changelog`，一并提交 Markdown。
2. Windows 在 [unreleased.json](../native/windows/unreleased.json) 中填写字符串数组，如 `["修复托盘菜单位置。"]`。共同功能分别填写两端说明。
3. 运行 `npm run version:info` 查看本地已合入的正式标签、待归档条数、同步状态和线上 Web 提交。必要时先用 `git fetch upstream --tags` 同步本地标签。
4. `npm run version:check` 核对两端日志、版本格式、npm 锁文件和 Markdown。`npm run version:check -- --aligned` 严格要求两端 X.Y 一致。首次对齐前只有严格模式会因系列不同而失败。
5. PR 与 main 推送执行 Web CI，对应本地 `npm run verify:web`。Windows Desktop 在相关 PR 或手动触发时构建、校验及启动便携版，不发 Release。

## 从提交到上线

### 1. 预览并创建本地发布提交

先运行 `git status -sb` 和 `npm run version:info`，确认所在分支、待归档条数和两端版本。以下命令任选其一预览。省略平台时默认仅处理 Web。预览不会修改文件、查询远程标签或运行构建。看到缺少更新记录的警告时，先补齐对应端的记录并提交。

```sh
npm run release -- web patch --dry-run
npm run release -- windows patch --dry-run
npm run release -- all minor --dry-run --title="练唱体验升级"
npm run release -- all 2.2.0-beta.1 --dry-run
```

确认目标后，在工作区干净时去掉 `--dry-run`。`--title` 填写 Web 更新日志的标题，Windows 使用自己的更新条目。例如共同发布时执行以下命令。

```sh
npm run release -- all minor --title="练唱体验升级"
```

- 脚本检查本地与跟踪远程标签、目标递增和更新记录。Windows 支持 X.Y.Z 和 X.Y.Z-beta.N。两端均为 `2.2.0-beta.1` 时，可用 `npm run release -- all 2.2.0 --dry-run` 预览转正。仅同版本预发布转正式版允许没有新条目，此时沿用该端上次说明。
- Web 同步根目录版本与锁文件，按北京时间归档说明并生成 Markdown。Windows 同步 [版本](../native/windows/version.json) 和 [历史记录](../native/windows/releases.json)。每端仅清空自身已归档的待发布内容。
- 运行单元测试、类型检查及所选端的完整构建和冒烟检查。共同发布只创建一个提交，两个附注标签指向该提交。验证失败时还原所改版本文件。提交或标签操作失败时先检查工作区、提交和本地标签，避免重复升版。
- 脚本不会推送、创建远程 Release 或部署。提交前产生的本地包仅供验证。Windows 发版前还需检查实际安装、升级与卸载。

### 2. 推送并验证 GitHub Release

以下示例假设共同目标为 2.2.0。单端只执行对应标签的检查和推送。

```sh
git rev-parse HEAD
git rev-parse "v2.2.0^{commit}"
git rev-parse "windows-v2.2.0^{commit}"
npm run version:check -- v2.2.0
npm run version:check -- windows-v2.2.0
```

核对提交一致。先让发布提交进入 main，直接发布时用 `git push upstream main`。使用 PR 时保留发布提交历史，如 squash 导致提交变化，须先核对并调整尚未推送的本地标签。等待 [Web CI](https://github.com/DKomorebi/Demo-Uta/actions/workflows/ci.yml) 成功后，分别推送目标标签。两端可以分日发布。

```sh
git push upstream refs/tags/v2.2.0
git push upstream refs/tags/windows-v2.2.0
```

[Web Release](../.github/workflows/release.yml) 和 [Windows Desktop](../.github/workflows/windows.yml) 分别校验来源、版本和构建。成功后用 `gh release view <标签>` 核对说明、类型及下载文件。临时失败先查看 Actions 日志，修复后重跑失败任务。

只有 Windows 正式版申请 GitHub Latest。Web 及所有预发布都显式关闭 Latest。可用 `gh api repos/DKomorebi/Demo-Uta/releases/latest --jq .tag_name` 核对。Windows 客户端按 windows-v 标签、版本顺序和安装包筛选更新，正式版忽略 Beta，Beta 也可接收更新的正式版。Web 单独检查线上版本文件。

### 3. Web 部署与回滚预演

[Deploy](https://github.com/DKomorebi/Demo-Uta/actions/workflows/deploy.yml) 的工作流分支选择 `main`。网页操作和下面的 CLI 命令任选一种。CLI 示例使用本仓库的远程名 `upstream`，需先登录有相应权限的 GitHub CLI 账号。

#### 部署日常改动

确认 main 上的所有变更都适合上线，再留空 `version` 运行。以下命令会直接部署触发时的 main。无需打标签，待发布记录继续保留，用户仍会因提交号变化收到刷新提示。

```sh
gh workflow run deploy.yml --ref main
```

#### 预演指定标签

**仅验证必须显式设置 `verify_only=true`，默认值为 false。** 下面沿用共同发布示例的 `v2.2.0`。实际操作时请替换为已推送的 Web 标签。预演回滚可使用历史标签 `v2.1.0`。Windows 标签不能用于 Web 部署。

```sh
# 仅验证指定版本，不进入生产环境，不配置 SSH，不重启服务
gh workflow run deploy.yml --ref main -f version=v2.2.0 -f verify_only=true
gh run list --workflow deploy.yml --limit 3
```

用 `gh run watch <运行ID> --exit-status` 查看进度。预演应显示 `build` 成功、`deploy` 跳过。预演可验证部署包，不能验证服务器能否重启或数据库能否降级。

#### 正式部署指定标签

确认目标、数据库兼容性和备份后，再用同一个标签执行正式部署。以下示例会将网站切换到 **v2.2.0**，仅在该版本已经发布且确为目标时执行。主动回滚时填写预演通过的旧标签。

```sh
gh workflow run deploy.yml --ref main -f version=v2.2.0
```

### 4. 核验上线结果

确认本次运行的 `build` 和 `deploy` 都成功。运行 `npm run version:info`，核对 [线上构建](https://uta.anistart.cn/version.json) 与 [关于信息](https://uta.anistart.cn/about.json) 的版本及完整提交号。

- 部署 main 时，对照本次 Deploy 运行的触发提交。部署后 main 可能已有更新。
- 部署标签时，对照 `git rev-parse "v2.2.0^{commit}"` 的输出，替换为实际标签。此时工作流的触发提交可能与部署目标不同。
- 打开首页和「音乐库 → 设置 → 关于 Demo-Uta」复核。页面和查询命令只显示提交号前 7 位，完整的 40 位提交号在两个 JSON 文件中。

## 归档与故障恢复

- Web Release 将验证过的部署包与 SHA256SUMS.txt 作为 Actions 产物保存 90 天，名称为 `web-release-<完整提交号>`。归档只包含构建输出，禁止加入密钥、用户数据或环境文件。公开仓库的 Actions 产物不适合保密资料。
- 指定标签优先使用该提交成功发布任务的可用归档，校验摘要和构建元数据。归档缺失或过期时从标签重建。下载、权限或校验失败时停止。旧版 v2.1.0 会在临时构建目录核对短哈希并在前端打包前补全，保留原标签。v1.0.0 和 v2.0.0 缺少构建机制，不支持直接回滚。
- 服务器管理员按 [服务器配置](../native/README.md#网页部署) 安装仓库中的 `native/deploy/demo-uta-deploy.sh` 后，服务器核验包名和完整提交号，重启后检查首页和两个版本文件。切换、重启或本机健康检查失败时尝试恢复 web.prev。工作流不替换服务器上的特权脚本。旧脚本可能只检查首页。
- 公网检查失败只报告错误。先核对实际运行版本，再决定是否重试或回滚。主动回滚按第 3 步选择较早的兼容标签。程序回滚不还原数据库和会话密钥。

## 页面更新

Web 在打包时嵌入构建信息，同时生成 `/version.json` 和带许可证的 `/about.json`。页面启动、重新可见、获得焦点和每 15 分钟检查一次轻量文件，两次检查至少间隔一分钟。版本或提交变化时提示刷新，同一提交重新构建不提示。选择稍后仅忽略本页的这次更新，点击刷新会中断播放。
