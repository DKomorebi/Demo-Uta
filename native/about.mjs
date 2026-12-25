import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

const read = file => readFileSync(file, "utf8");
const pkg = JSON.parse(read("package.json"));
const links = {
  gsap: "https://gsap.com/standard-license",
  "@gsap/react": "https://gsap.com/standard-license",
  "signalsmith-stretch": "https://www.npmjs.com/package/signalsmith-stretch",
};
const packages = [...Object.keys(pkg.dependencies), "tailwindcss"]
  .filter(name => !name.startsWith("@types/"))
  .sort()
  .map(name => {
    const dir = join("node_modules", name);
    const { version, license } = JSON.parse(read(join(dir, "package.json")));
    const files = readdirSync(dir).filter(file => /^(license|notice)(\.|$)/i.test(file));
    return {
      name, version, license: name.includes("gsap") ? "GSAP Standard License" : license,
      text: files.map(file => read(join(dir, file)).trim()).join("\n\n"),
      url: links[name] ?? "https://www.npmjs.com/package/" + name,
    };
  });

let commit = process.env.GITHUB_SHA?.slice(0, 8);
try {
  // 手动部署历史标签时，工作区 HEAD 与触发工作流的 GITHUB_SHA 不同。
  commit = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).slice(0, 8);
} catch {
  // 源码压缩包可能没有 .git。
}
const output = process.argv[2] || "public";
const info = { version: pkg.version, commit };
if (output === "public" || output === "build/web") {
  info.buildTime = new Date().toISOString();
  info.channel = pkg.version.split("-")[1]?.split(".")[0] || "stable";
  writeFileSync(join(output, "version.json"), JSON.stringify(info));
}
writeFileSync(join(output, "about.json"), JSON.stringify({ ...info, packages }));
