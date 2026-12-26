import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import semver from "semver";
import ts from "typescript";
import { releases } from "../src/content/changelog.ts";
import {
  check, checkDesktopVersion, count, desktop, firstAlignment, git, history, lock, pending, pkg, series, versions,
} from "./version.mjs";

const args = process.argv.slice(2);
const scope = ["web", "windows", "all"].includes(args[0]) ? args.shift() : "web";
const [request, ...flags] = args;
const dry = flags.includes("--dry-run");
const web = scope !== "windows";
const windows = scope !== "web";
if (!request || flags.some(flag => flag !== "--dry-run" && !flag.startsWith("--title="))) {
  throw Error("npm run release -- [web|windows|all] <patch|minor|major|版本号> [--dry-run] [--title=标题]");
}
check();
const title = flags.find(flag => flag.startsWith("--title="))?.slice(8).trim() || "Web 更新";
if (/[\r\n]/.test(title)) throw Error("标题必须是单行文本");
const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" }).format(new Date());

function nextVersion() {
  if (scope === "all" && request === "patch") throw Error("请分别发布两端补丁");
  const current = scope === "windows" ? desktop.version : pkg.version;
  if (scope === "windows" && firstAlignment() && request === "patch") {
    return series(pkg.version) + ".0";
  }
  const base = scope === "all" && semver.gt(desktop.version, current) ? desktop.version : current;
  return ["patch", "minor", "major"].includes(request) ? semver.inc(base, request) : request;
}

const target = nextVersion();
if (!target || target !== semver.valid(target)) throw Error("无效的目标版本");
if (windows) checkDesktopVersion(target);
if (scope === "windows" && firstAlignment() && target.split("-")[0] !== series(pkg.version) + ".0") {
  throw Error("Windows 首次单独发布应对齐 Web " + series(pkg.version) + ".0");
}
if (scope === "all" && semver.patch(target) !== 0) throw Error("共同发版的补丁号必须为零");
const plan = [];
if (web) plan.push({ name: "Web", current: pkg.version, prefix: "v", size: count });
if (windows) plan.push({ name: "Windows", current: desktop.version, prefix: "windows-v", size: pending.length });

function validateTags(tags) {
  for (const item of plan) {
    const latest = versions(tags, item.prefix)[0];
    if (latest && !semver.gt(target, latest)) throw Error("目标版本必须高于已有标签 " + item.prefix + latest);
  }
}

validateTags(git("tag", "--list").split("\n"));
for (const item of plan) {
  if (!semver.gt(target, item.current)) throw Error(item.name + " 目标版本必须高于 " + item.current);
  const promote = semver.prerelease(item.current) && target === item.current.split("-")[0];
  if (!item.size && !promote) {
    if (!dry) throw Error(item.name + " 没有可归档的更新");
    console.warn(item.name + " 缺少更新记录，实际发布前需要补齐");
  }
  console.log(`${item.name} ${item.current} → ${item.prefix}${target} · 归档 ${item.size} 项`);
}
if (web) console.log(date, title);
if (series(web ? target : pkg.version) !== series(windows ? target : desktop.version)) {
  console.warn("两端主次版本待同步，允许单端独立发布");
}
const dirty = git("status", "--porcelain");
if (dry) {
  if (dirty) console.warn("工作区有改动，实际发版前需先提交");
  console.log("仅预览，未写入文件或检查远程标签");
  process.exit(0);
}
if (dirty) throw Error("请先提交工作区改动");
if (windows && process.platform !== "win32") throw Error("Windows 发版需要在 Windows 上构建和验证");
const branch = git("branch", "--show-current");
if (!branch) throw Error("请在分支上准备发布");
const upstream = git("for-each-ref", "--format=%(upstream:remotename)", "refs/heads/" + branch);
for (const remote of upstream ? [upstream] : git("remote").split("\n").filter(Boolean)) {
  const refs = git("ls-remote", "--tags", "--refs", remote, "v*", "windows-v*");
  validateTags(refs.split("\n").map(line => line.split("refs/tags/")[1]).filter(Boolean));
}

const changelog = "src/content/changelog.ts";
function archiveWeb() {
  // 只替换两个导出变量的初始值，保留接口、注释和历史版本原文。
  const source = readFileSync(changelog, "utf8");
  const tree = ts.createSourceFile(changelog, source, ts.ScriptTarget.Latest, true);
  const declarations = tree.statements.filter(ts.isVariableStatement).flatMap(item => item.declarationList.declarations);
  const initializer = name => declarations.find(item => item.name.getText() === name)?.initializer;
  const changes = initializer("unreleased");
  const past = initializer("releases");
  if (!changes || !ts.isObjectLiteralExpression(changes) || !past || !ts.isArrayLiteralExpression(past) ||
      changes.end >= past.getStart()) throw Error("无法安全归档更新记录");
  const text = count ? changes.getText() : JSON.stringify(releases[0].changes, null, 2);
  const entry = `
  {
    version: "${target}",
    date: "${date}",
    title: ${JSON.stringify(title)},
    changes: ${text.replace(/\n/g, "\n    ")},
  },`;
  const start = past.getStart() + 1;
  const updated = source.slice(0, changes.getStart()) + "{}" + source.slice(changes.end, start) + entry + source.slice(start);
  writeFileSync(changelog, updated);
  pkg.version = lock.version = lock.packages[""].version = target;
  writeJson("package.json", pkg);
  writeJson("package-lock.json", lock);
  node("native/changelog.mjs");
}

function writeJson(file, value) {
  writeFileSync(file, JSON.stringify(value, null, 2) + "\n");
}

const files = [];
if (web) files.push("package.json", "package-lock.json", changelog, "CHANGELOG.md");
if (windows) files.push("native/windows/version.json", "native/windows/releases.json", "native/windows/unreleased.json");
const originals = files.map(file => readFileSync(file));
const node = (...args) => execFileSync(process.execPath, args, { stdio: "inherit" });
try {
  if (web) archiveWeb();
  if (windows) {
    writeJson("native/windows/version.json", { version: target });
    history.unshift({ version: target, changes: pending.length ? pending : history[0].changes });
    writeJson("native/windows/releases.json", history);
    writeJson("native/windows/unreleased.json", []);
  }
  if (scope === "all") node("native/version.mjs", "check", "--aligned");
  for (const item of plan) node("native/version.mjs", "check", item.prefix + target);
  if (web) node("native/verify-web.mjs");
  if (windows) {
    if (!web) {
      node("--test", "tests/*.test.mjs");
      node("node_modules/typescript/bin/tsc", "--noEmit");
    }
    const shell = ["-NoProfile", "-File"];
    execFileSync("pwsh", [...shell, "native/windows/build.ps1"], { stdio: "inherit" });
    execFileSync("pwsh", [...shell, "native/windows/verify-packages.ps1", "-Smoke"], { stdio: "inherit" });
  }
} catch (error) {
  files.forEach((file, index) => writeFileSync(file, originals[index]));
  throw error;
}

git("add", "--", ...files);
git("commit", "-m", "chore(release): " + scope + " " + target, "--", ...files);
for (const item of plan) {
  const tag = item.prefix + target;
  git("tag", "-a", tag, "-m", "Demo-Uta " + item.name + " " + tag);
  console.log("已创建本地标签", tag);
}
console.log("未推送、未部署。");
