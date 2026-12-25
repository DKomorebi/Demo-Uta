import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import semver from "semver";
import { releases, unreleased } from "../src/content/changelog.ts";

export const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
export const pkg = JSON.parse(readFileSync("package.json", "utf8"));
export const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
export const count = Object.values(unreleased).flat().length;

export function check(targetTag) {
  const version = pkg.version;
  if (lock.version !== version || lock.packages[""].version !== version || releases[0]?.version !== version) {
    throw Error("package.json、package-lock.json 和更新记录的版本不一致");
  }
  for (const [index, release] of releases.entries()) {
    if (semver.valid(release.version) !== release.version ||
        (index && !semver.lt(release.version, releases[index - 1].version))) {
      throw Error("更新记录必须按有效版本号降序排列，不能重复");
    }
  }
  if (targetTag !== undefined && (targetTag !== "v" + version || count)) {
    throw Error("标签必须与当前版本一致，且不能有未归档的更新");
  }
  execFileSync(process.execPath, ["native/changelog.mjs", "--check"], { stdio: "inherit" });
}

if (import.meta.main) {
  const [, , command, tag] = process.argv;
  if (command === "check") {
    check(tag);
    console.log("Web 版本和更新日志一致 · v" + pkg.version);
  } else if (command === "info") {
    console.log("Demo-Uta Web v" + pkg.version);
    console.log("当前提交", git("rev-parse", "--short=7", "HEAD"));
    console.log("最近标签", git("tag", "--merged", "HEAD", "--sort=-version:refname", "-l", "v[0-9]*").split("\n")[0] || "无");
    console.log("未发布更新", count, "项");
    console.log("工作区", git("status", "--porcelain") ? "有更改" : "干净");
    try {
      const response = await fetch("https://uta.anistart.cn/about.json", { signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw Error();
      const live = await response.json();
      console.log("线上版本", live.version, live.commit?.slice(0, 7));
    } catch {
      console.log("暂时无法读取线上版本");
    }
  } else {
    throw Error("请使用 info 或 check");
  }
}
