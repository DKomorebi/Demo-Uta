import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import semver from "semver";
import ts from "typescript";
import { releases } from "../src/content/changelog.ts";
import { check, count, git, lock, pkg } from "./version.mjs";

const [request, ...flags] = process.argv.slice(2);
const dry = flags.includes("--dry-run");
if (!request || flags.some(flag => flag !== "--dry-run" && !flag.startsWith("--title="))) {
  throw Error("npm run release -- <patch|minor|major|版本号> [--dry-run] [--title=标题]");
}
check();
const target = ["patch", "minor", "major"].includes(request) ? semver.inc(pkg.version, request) : request;
if (!target || semver.valid(target) !== target || !semver.gt(target, pkg.version)) {
  throw Error("目标版本必须是更高的语义化版本号");
}
const tag = "v" + target;
const promote = semver.prerelease(pkg.version) && target === pkg.version.split("-")[0];
if (!count && !promote) throw Error("没有可归档的更新");
if (git("tag", "--list", tag)) throw Error("本地已存在 " + tag);
const dirty = git("status", "--porcelain");
const title = flags.find(flag => flag.startsWith("--title="))?.slice(8).trim() || "Web 更新";
if (/[\r\n]/.test(title)) throw Error("标题必须是单行文本");
const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" }).format(new Date());
console.log(`Web v${pkg.version} → ${tag} · ${date} · ${title} · 归档 ${count} 项`);
console.log("同步版本和日志 → 校验、测试、类型检查、Web 打包及冒烟测试 → 本地提交和标签");
if (dry) {
  if (dirty) console.warn("工作区有改动，实际发版前需先提交");
  console.log("仅预览，未写入文件或检查远程标签");
  process.exit(0);
}
if (dirty) throw Error("请先提交工作区改动");
const remote = git("remote").split("\n").filter(Boolean);
const upstream = git("for-each-ref", "--format=%(upstream:remotename)", "refs/heads/" + git("branch", "--show-current"));
for (const name of upstream ? [upstream] : remote) {
  if (git("ls-remote", "--tags", name, "refs/tags/" + tag)) throw Error(name + " 已存在 " + tag);
}

// 只替换两个导出变量的初始值，保留接口、注释和历史版本原文。
const path = "src/content/changelog.ts";
const source = readFileSync(path, "utf8");
const tree = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
const declarations = tree.statements.filter(ts.isVariableStatement).flatMap(item => item.declarationList.declarations);
const initializer = name => declarations.find(item => item.name.getText() === name)?.initializer;
const pending = initializer("unreleased");
const history = initializer("releases");
if (!pending || !ts.isObjectLiteralExpression(pending) || !history || !ts.isArrayLiteralExpression(history) ||
    pending.end >= history.getStart()) throw Error("无法安全归档更新记录");
const changeText = count ? pending.getText() : JSON.stringify(releases[0].changes, null, 2);
const changes = changeText.replace(/\n/g, "\n    ");
const entry = `
  {
    version: "${target}",
    date: "${date}",
    title: ${JSON.stringify(title)},
    changes: ${changes},
  },`;
const start = history.getStart() + 1;
const updated = source.slice(0, pending.getStart()) + "{}" + source.slice(pending.end, start) + entry + source.slice(start);
const files = ["package.json", "package-lock.json", path, "CHANGELOG.md"];
const originals = files.map(file => readFileSync(file));
const node = (...args) => execFileSync(process.execPath, args, { stdio: "inherit" });
pkg.version = lock.version = lock.packages[""].version = target;
try {
  writeFileSync("package.json", JSON.stringify(pkg, null, 2) + "\n");
  writeFileSync("package-lock.json", JSON.stringify(lock, null, 2) + "\n");
  writeFileSync(path, updated);
  node("native/changelog.mjs");
  node("native/verify-web.mjs");
} catch (error) {
  files.forEach((file, index) => writeFileSync(file, originals[index]));
  throw error;
}
git("add", "--", ...files);
git("commit", "-m", "chore(release): " + target, "--", ...files);
git("tag", "-a", tag, "-m", "Demo-Uta Web " + tag);
console.log("已创建本地提交和标签，未推送、未部署。");
