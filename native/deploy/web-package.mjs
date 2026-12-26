import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

const [mode, sha, tag] = process.argv.slice(2);
const read = file => readFileSync(file, "utf8");
const head = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
if (!/^[a-f0-9]{40}$/.test(sha) || head !== sha) throw Error("检出提交与部署目标不一致");
const version = JSON.parse(read("package.json")).version;
if (tag && tag !== "v" + version) throw Error("标签与 Web 版本不一致");

if (mode === "prepare") {
  // 旧标签在 about.mjs 中截短提交号。只修改 CI 临时检出的文件，在 esbuild 内嵌之前补全。
  const file = "native/about.mjs";
  const source = read(file);
  if (source.includes(".slice(0, 8)") && source.includes("const info = { version: pkg.version, commit };")) {
    const marker = "const info = { version: pkg.version, commit };";
    const patch = `if (commit !== "${sha.slice(0, 8)}") throw Error("旧构建提交不匹配");
commit = "${sha}";`;
    writeFileSync(file, source.replace(marker, patch + "\n" + marker));
    console.log("已为旧版 Web 构建补全提交号");
  }
  process.exit(0);
}

const archive = "demo-uta-web-" + sha + ".tgz";
const manifest = "SHA256SUMS.txt";
function checksum() {
  const hash = createHash("sha256").update(readFileSync(archive)).digest("hex");
  return hash + "  " + archive;
}

const root = "build/web";
if (mode === "restore") {
  if (read(manifest).trim() !== checksum()) throw Error("归档校验失败");
  mkdirSync(root, { recursive: true });
  execFileSync("tar", ["-xzf", archive, "-C", root]);
} else if (mode !== "pack") {
  throw Error("未知打包操作");
}

for (const file of ["version.json", "about.json"]) {
  const meta = JSON.parse(read(root + "/" + file));
  if (meta.version !== version || meta.commit !== sha) throw Error(file + " 与部署目标不匹配");
}
if (!read(root + "/app.js").includes(sha)) throw Error("前端缺少目标提交号");
for (const file of readdirSync(root, { recursive: true })) {
  if (/(^|[/\\])(\.env($|\.)|\.git([/\\]|$)|session\.key$)|\.(pem|key|sqlite|db)(-|$)/i.test(file)) {
    throw Error("部署目录包含不应归档的文件 " + file);
  }
}
if (mode === "pack") {
  execFileSync("tar", ["-czf", archive, "-C", root, "."]);
  writeFileSync(manifest, checksum() + "\n");
}
console.log("Web v" + version, checksum());
