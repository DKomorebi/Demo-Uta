import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const stage = "build/app";
const hosted = process.argv.includes("--web");
const out = hosted ? "build/web" : "build/runtime";
const tools = "build/tooling";
const node = (script, ...args) => execFileSync(process.execPath, [script, ...args], { encoding: "utf8", env: { DATABASE_URL: "file:./dev.db", ...process.env, PRISMA_HIDE_UPDATE_MESSAGE:"1" } });
// Linux 等环境可通过 UTA_ESBUILD 指定可执行文件，默认使用 prepare.ps1 下载的 Windows 版本。
const esbuild = (...args) => execFileSync(process.env.UTA_ESBUILD || tools + "/esbuild/package/esbuild.exe", args, { stdio: "inherit" });
for (const folder of [stage, out]) fs.mkdirSync(folder, { recursive: true });
fs.cpSync("assets/mail-vinyl.gif", out + "/assets/mail-vinyl.gif");
node("native/icon.mjs");
node("native/about.mjs", out);
node("native/setup-sudachi.mjs");
fs.copyFileSync("src/app/icon.svg", out + "/favicon.svg");
fs.copyFileSync("public/vocal-reduction.js", out + "/vocal-reduction.js");
fs.cpSync("public/brand", out + "/brand", { recursive: true });
fs.copyFileSync("build/icon.ico", out + "/favicon.ico");
const schema = fs.readFileSync("prisma/schema.prisma", "utf8").replace('provider = "prisma-client-js"', 'provider = "prisma-client-js"\n  output = "./orm"\n  engineType = "client"');
fs.writeFileSync(stage + "/schema.prisma", schema);
const prisma = (...args) => node("node_modules/prisma/build/index.js", ...args);
prisma("generate", "--schema", stage + "/schema.prisma");
fs.writeFileSync(out + "/schema.sql", prisma("migrate", "diff", "--from-empty", "--to-schema-datamodel", stage + "/schema.prisma", "--script"));
const orm = stage + "/orm/index.js";
fs.writeFileSync(orm, fs.readFileSync(orm,"utf8").replaceAll(JSON.stringify(path.resolve(stage)).slice(1,-1), ".").replace(/"relativeEnvPaths": \{[^}]*\}/, '"relativeEnvPaths": {}'));
const files = fs.readdirSync("src/app/api", { recursive: true }).map(s => s.replaceAll("\\", "/")).filter(p => p.endsWith("/route.ts"));
const endpoints = files.map(file => {
  const route = file.slice(0,-9).replace("[id]", "([^/]+)");
  return "[new RegExp(" + JSON.stringify("^/api/" + route + "$") + "), require('../../src/app/api/" + file + "')]";
});
fs.writeFileSync(stage + "/routes.cjs", "module.exports = [" + endpoints.join(",\n") + "];");
esbuild("native/runtime/server.cjs","--bundle","--platform=node","--external:@nikkei/napi-sudachi","--target=node18","--outfile=" + out + "/server.cjs",
  "--alias:next/server=./native/runtime/http.cjs","--alias:next/headers=./native/runtime/http.cjs",
  "--define:UTA_HOSTED=" + hosted,"--alias:@prisma/client=./native/runtime/prisma-factory.cjs",
  "--define:process.env.NODE_ENV=\"production\"",...(process.env.UTA_DEBUG ? [] : ["--drop:console","--minify"]),"--legal-comments=eof");
const webBuild = hosted ? fs.readFileSync(out + "/version.json", "utf8") : "";
esbuild("native/client.jsx","--bundle","--jsx=automatic","--target=chrome100","--outfile=" + out + "/app.js",
  "--define:process.env.NEXT_PUBLIC_WEB_BUILD=" + JSON.stringify(webBuild),
  "--define:process.env.NODE_ENV=\"production\"","--minify","--legal-comments=eof");
node("node_modules/tailwindcss/lib/cli.js","-c","tailwind.config.ts","-i","src/app/globals.css","-o",out + "/app.css","--minify");
esbuild("src/app/lyric-fonts.css", "--bundle", "--outfile=" + out + "/lyric-fonts.css",
  "--loader:.woff2=file", "--asset-names=lyric-fonts/[name]-[hash]", "--minify", "--log-limit=5");
for (const file of [stage + "/orm/query_compiler_bg.wasm",stage + "/schema.prisma",...(hosted ? [] : [tools + "/sqljs/package/dist/sql-wasm.wasm"]),"native/index.html"])
  fs.copyFileSync(file, out + "/" + path.basename(file));
fs.cpSync("node_modules/@nikkei", out + "/node_modules/@nikkei", {recursive:true,dereference:true});
const pitchWorklet = "node_modules/signalsmith-stretch/SignalsmithStretch.mjs";
fs.mkdirSync(path.join(out, path.dirname(pitchWorklet)), { recursive: true });
fs.copyFileSync(pitchWorklet, path.join(out, pitchWorklet));
console.log("Bundled", files.length, "API endpoints.");

// 保留随运行时依赖一同分发的许可声明。
const notices = ["noto-sans", "noto-sans-jp", "noto-sans-sc", "noto-sans-kr"]
  .map(font => `node_modules/@fontsource-variable/${font}/LICENSE`);
notices.push("node_modules/@nikkei/napi-sudachi/LICENSE", "node_modules/@nikkei/napi-sudachi/NOTICE");
if (!hosted) {
  notices.push(tools + "/sqljs/package/LICENSE", "node_modules/@winkfold/avatars/NOTICE");
  for (const pkg of ["wanakana","@prisma/client","react","react-dom","lucide-react","@gsap/react","gsap","bcryptjs","nodemailer","qrcode","jose","tailwindcss","@winkfold/avatars"]) {
    const dir = "node_modules/" + pkg;
    const license = fs.readdirSync(dir).find(f => /^license(\.|-|$)/i.test(f));
    if (license) notices.push(dir + "/" + license);
  }
}
fs.writeFileSync(out + "/NOTICES.txt", notices.map(f => f + "\n" + fs.readFileSync(f,"utf8")).join("\n\n"));
