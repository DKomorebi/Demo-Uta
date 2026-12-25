const http = require("node:http");
const { Readable } = require("node:stream");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { route } = require("./http.cjs");

process.chdir(__dirname);
globalThis.crypto ??= crypto.webcrypto;
const home = process.env.UTA_HOME = path.resolve(process.argv[2]);
fs.mkdirSync(home, { recursive: true, mode: 0o700 });
const key = path.join(home, "session.key");
if (!fs.existsSync(key)) fs.writeFileSync(key, crypto.randomBytes(32).toString("hex"), { flag: "wx", mode: 0o600 });
process.env.JWT_SECRET = fs.readFileSync(key, "utf8").trim();
process.env.DATABASE_URL = "file:library.sqlite";
delete process.env.NETEASE_COOKIE;
const routes = require("../../build/app/routes.cjs");
const assets = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/favicon.ico", ["favicon.ico", "image/x-icon"]],
  ["/favicon.svg", ["favicon.svg", "image/svg+xml"]],
  ["/brand/logo.png", ["brand/logo.png", "image/png"]],
  ["/brand/vinyl.png", ["brand/vinyl.png", "image/png"]],
  ["/brand/netease.png", ["brand/netease.png", "image/png"]],
  ["/brand/qq.png", ["brand/qq.png", "image/png"]],
  ["/app.css", ["app.css", "text/css"]],
  ["/app.js", ["app.js", "application/javascript"]],
  ["/vocal-reduction.js", ["vocal-reduction.js", "application/javascript"]],
  ["/lyric-fonts.css", ["lyric-fonts.css", "text/css"]],
  ["/NOTICES.txt", ["NOTICES.txt", "text/plain; charset=utf-8"]],
  ["/about.json", ["about.json", "application/json; charset=utf-8"]],
]);
const lyricFontPath = /^\/lyric-fonts\/noto-sans-[a-z0-9-]+-[A-Z0-9]{8}\.woff2$/;
const hosted = UTA_HOSTED;
if (hosted) assets.set("/version.json", ["version.json", "application/json; charset=utf-8"]);
const ticket = crypto.randomBytes(32).toString("hex");
let opened = false;
let origin;
const server = http.createServer(async (req, res) => {
  const fail = code => { res.writeHead(code); res.end(); };
  try {
    if (req.headers.host !== new URL(origin).host || (req.headers.origin && req.headers.origin !== origin)) return fail(403);
    if (hosted && !["GET","HEAD"].includes(req.method) && req.headers.origin !== origin) return fail(403);
    const url = new URL(req.url, origin);
    if (url.origin !== origin) return fail(403);
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'");
    // 本机启动链接只能使用一次，后续请求通过当前进程签发的 Cookie 识别。
    if (!hosted && !opened && url.pathname === "/open/" + ticket) {
      opened = true;
      res.writeHead(302, { Location: "/", "Set-Cookie": "uta_boot=" + ticket + "; Path=/; HttpOnly; SameSite=Strict" });
      return res.end();
    }
    if (!hosted && !(req.headers.cookie || "").split(/;\s*/).includes("uta_boot=" + ticket)) return fail(403);
    if (assets.has(url.pathname)) {
      const [file, type] = assets.get(url.pathname);
      res.setHeader("Content-Type", type);
      return res.end(fs.readFileSync(file));
    }
    if (lyricFontPath.test(url.pathname)) {
      const font = await fs.promises.readFile(url.pathname.slice(1)).catch(error => {
        if (error.code !== "ENOENT") throw error;
      });
      if (!font) return fail(404);
      res.setHeader("Content-Type", "font/woff2");
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      return res.end(font);
    }

    for (const [pattern, actions] of routes) {
      const match = pattern.exec(url.pathname);
      if (!match) continue;
      const action = actions[req.method];
      if (!action) return fail(405);
      const controller = new AbortController();
      // 客户端提前断开时中止上游请求，避免长轮询继续占用连接。
      res.once("close", () => { if (!res.writableFinished) controller.abort(); });
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        if ((size += chunk.length) > 1024 * 1024) return fail(413);
        chunks.push(chunk);
      }
      const request = new Request(url, { method: req.method, headers: req.headers, signal: controller.signal,
        body: size ? Buffer.concat(chunks) : undefined });
      request.nextUrl = url;
      const local = () => route(request, action, { id: match[1] && decodeURIComponent(match[1]) });
      const result = UTA_HOSTED ? await local() : await require("./cloud.cjs").cloud(request, local);
      if (res.destroyed) { await result.body?.cancel(); return; }
      res.writeHead(result.status, Object.fromEntries(result.headers));
      if (!result.body) return res.end();
      const body = Readable.fromWeb(result.body);
      res.on("close", () => body.destroy());
      return body.on("error", () => res.destroy()).pipe(res);
    }
    fail(404);
  } catch (err) {
    if (!res.headersSent) fail(500);
    else res.destroy();
  }
});
server.listen(hosted ? 34187 : 0, "127.0.0.1", () => {
  if (hosted) { origin = "https://uta.anistart.cn"; return; }
  origin = "http://127.0.0.1:" + server.address().port;
  const address = origin + "/open/" + ticket;
  if (process.argv[3]) {
    const target = path.join(home, path.basename(process.argv[3]));
    fs.writeFileSync(target + ".tmp", address, { mode: 0o600 });
    fs.renameSync(target + ".tmp", target);
  } else {
    process.stdout.write(address + "\n");
    process.stdin.resume();
    process.stdin.on("end", () => process.exit(0));
  }
});
