import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import semver from "semver";
import { releases, unreleased } from "../src/content/changelog.ts";

export const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const json = path => JSON.parse(readFileSync(path, "utf8"));
export const pkg = json("package.json");
export const lock = json("package-lock.json");
export const count = Object.values(unreleased).flat().length;
export const desktop = json("native/windows/version.json");
export const history = json("native/windows/releases.json");
export const pending = json("native/windows/unreleased.json");

export function series(version) {
  return semver.major(version) + "." + semver.minor(version);
}

export function firstAlignment() {
  return desktop.version === "0.1.0" && semver.major(pkg.version) > 0;
}

function alignment() {
  if (firstAlignment()) return "等待首次对齐";
  return series(pkg.version) === series(desktop.version) ? "主次版本一致" : "主次版本待同步";
}

export function checkDesktopVersion(version) {
  const parsed = semver.parse(version);
  if (!parsed || parsed.version !== version || !/^\d+\.\d+\.\d+(-beta\.[1-9]\d*)?$/.test(version) ||
      Math.max(parsed.major, parsed.minor, parsed.patch) > 65534 || Number(parsed.prerelease[1]) > 65533) {
    throw Error("Windows 版本应为 X.Y.Z 或 X.Y.Z-beta.N，前三段最大 65534，Beta 序号最大 65533");
  }
}

function checkHistory(items, version, label) {
  if (!Array.isArray(items) || !version || items[0]?.version !== version) {
    throw Error(label + " 版本与更新记录首项不一致");
  }
  for (const [index, item] of items.entries()) {
    if (!item.version || semver.valid(item.version) !== item.version ||
        (index > 0 && !semver.lt(item.version, items[index - 1].version))) {
      throw Error(label + " 更新记录必须按有效版本号降序排列，不能重复");
    }
  }
}

function checkNotes(items, allowEmpty) {
  if (!Array.isArray(items) || (!allowEmpty && !items.length) ||
      items.some(item => typeof item !== "string" || !item.trim())) {
    throw Error("Windows 更新记录应为非空文本组成的数组");
  }
}

export function check(targetTag) {
  if (lock.version !== pkg.version || lock.packages[""].version !== pkg.version) {
    throw Error("package.json 和 package-lock.json 的版本不一致");
  }
  checkHistory(releases, pkg.version, "Web");
  checkHistory(history, desktop.version, "Windows");
  for (const item of history) {
    checkDesktopVersion(item.version);
    checkNotes(item.changes, false);
  }
  checkNotes(pending, true);
  if (targetTag === "--aligned") {
    if (series(pkg.version) !== series(desktop.version)) throw Error("共同发布需要主次版本一致");
  } else if (targetTag !== undefined) {
    const windows = targetTag.startsWith("windows-v");
    const expected = windows ? "windows-v" + desktop.version : "v" + pkg.version;
    if (targetTag !== expected || (windows ? pending.length : count)) {
      throw Error("标签应为 " + expected + " 且该平台不能有未归档的更新");
    }
  }
  execFileSync(process.execPath, ["native/changelog.mjs", "--check"], { stdio: "inherit" });
}

export function versions(tags, prefix) {
  return tags.filter(tag => tag.startsWith(prefix)).map(tag => tag.slice(prefix.length))
    .filter(version => version && semver.valid(version) === version).sort(semver.rcompare);
}

if (import.meta.main) {
  const [, , command, tag] = process.argv;
  if (command === "check") {
    check(tag);
    console.log("版本与日志校验通过 · Web " + pkg.version + " · Windows " + desktop.version + " · " + alignment());
  } else if (command === "info") {
    const tags = git("tag", "--merged", "HEAD").split("\n");
    for (const [name, prefix, version, size] of [
      ["Web", "v", pkg.version, count],
      ["Windows", "windows-v", desktop.version, pending.length],
    ]) {
      const stable = versions(tags, prefix).find(value => !semver.prerelease(value));
      console.log(name, version, "· 最近正式标签", stable ? prefix + stable : "无", "· 待归档", size, "项");
    }
    console.log("同步状态", alignment());
    console.log("当前提交", git("rev-parse", "--short=7", "HEAD"));
    console.log("工作区", git("status", "--porcelain") ? "有更改" : "干净");
    try {
      const response = await fetch("https://uta.anistart.cn/version.json", { signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw Error();
      const live = await response.json();
      console.log("线上 Web", live.version, live.commit?.slice(0, 7));
    } catch {
      console.log("暂时无法读取线上版本");
    }
  } else {
    throw Error("请使用 info 或 check");
  }
}
