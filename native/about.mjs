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

// 构建时缓存小尺寸头像，打开关于页时无需连接 GitHub。
async function getContributors() {
  const owner = "DKomorebi";
  const avatarLimit = 8;
  const signal = AbortSignal.timeout(5000);
  const users = [];
  for (let page = 1; ; page++) {
    const response = await fetch(
      `https://api.github.com/repos/${owner}/Demo-Uta/contributors?per_page=100&page=${page}`,
      { signal }
    );
    if (!response.ok) throw Error(`GitHub HTTP ${response.status}`);
    const batch = await response.json();
    users.push(...batch.filter(user => user.type === "User"));
    if (batch.length < 100) break;
  }
  // 仓库主置首，其余贡献者保留 GitHub 的返回顺序。
  const ownerIndex = users.findIndex(user => user.login === owner);
  if (ownerIndex > 0) users.unshift(...users.splice(ownerIndex, 1));
  const avatars = await Promise.all(users.slice(0, avatarLimit).map(async ({ id, login }) => {
    try {
      const response = await fetch(`https://avatars.githubusercontent.com/u/${id}?s=48`, { signal });
      const type = response.headers.get("content-type");
      if (!response.ok || !["image/jpeg", "image/png", "image/webp"].includes(type)) return null;
      const data = Buffer.from(await response.arrayBuffer()).toString("base64");
      return { login, avatar: `data:${type};base64,${data}` };
    } catch {
      return null;
    }
  }));
  return { total: users.length, avatars: avatars.filter(Boolean) };
}

const contributors = await getContributors().catch(error => {
  console.warn("跳过贡献者头像，保留文字入口", error.message);
});

let commit = process.env.GITHUB_SHA?.trim();
try {
  // 手动部署历史标签时，工作区 HEAD 与触发工作流的 GITHUB_SHA 不同。
  commit = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
} catch {
  // 源码压缩包可能没有 .git。
}
if (commit && !/^[a-f0-9]{40}$/.test(commit)) throw Error("无效的 commit: " + commit);
const output = process.argv[2] || "public";
const info = { version: pkg.version, commit };
if (output === "public" || output === "build/web") {
  info.buildTime = new Date().toISOString();
  info.channel = pkg.version.split("-")[1]?.split(".")[0] || "stable";
  writeFileSync(join(output, "version.json"), JSON.stringify(info));
}
writeFileSync(join(output, "about.json"), JSON.stringify({ ...info, packages, contributors }));
