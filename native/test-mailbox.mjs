import assert from "node:assert/strict";
import tls from "node:tls";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { once } from "node:events";

// 仅供本地集成测试使用。测试证书只被子进程信任。
export async function testMailbox(dir) {
  const openssl = process.platform === "win32" && fs.existsSync("C:/Program Files/Git/usr/bin/openssl.exe")
    ? "C:/Program Files/Git/usr/bin/openssl.exe" : "openssl";
  const key = path.join(dir, "key.pem"), cert = path.join(dir, "cert.pem");
  execFileSync(openssl, ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
    "-subj", "/CN=localhost", "-addext", "subjectAltName=IP:127.0.0.1,DNS:localhost",
    "-keyout", key, "-out", cert], {stdio:"pipe"});
  const messages = [];
  const server = tls.createServer({key:fs.readFileSync(key), cert:fs.readFileSync(cert)}, socket => {
    let buffer = "", data = null;
    socket.write("220 localhost ESMTP\r\n");
    socket.on("data", chunk => {
      buffer += chunk;
      const lines = buffer.split("\r\n");
      buffer = lines.pop();
      for (const line of lines) {
        if (data !== null) {
          if (line !== ".") { data += line + "\n"; continue; }
          messages.push(data);
          data = null;
        } else if (/^EHLO/i.test(line)) {
          socket.write("250-localhost\r\n250 AUTH PLAIN\r\n"); continue;
        } else if (/^AUTH/i.test(line)) {
          socket.write("235 ok\r\n"); continue;
        } else if (line === "DATA") {
          data = ""; socket.write("354 send\r\n"); continue;
        } else if (line === "QUIT") { socket.end("221 bye\r\n"); continue; }
        socket.write("250 ok\r\n");
      }
    });
  });
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  return {
    env: { SMTP_HOST:"127.0.0.1", SMTP_PORT:String(server.address().port), SMTP_SECURE:"true",
      SMTP_FROM_NAME:"Demo-Uta", SMTP_FROM:"test@example.org", SMTP_USER:"demo", SMTP_PASS:"test", NODE_EXTRA_CA_CERTS:cert },
    next() {
      const raw = messages.shift() || "";
      assert.match(raw.match(/^From:.*$/mi)?.[0] || "", /^From: "?Demo-Uta"? <test@example\.org>$/i);
      assert.ok(/Content-Type: image\/gif/i.test(raw));
      assert.ok(raw.includes("Content-ID: <vinyl@uta.anistart.cn>"));
      const parts = raw.split(/^--[^\n]+$/m);
      function decode(type) {
        const part = parts.find(p => p.includes("Content-Type: text/" + type + ";"));
        assert.ok(part, "Missing " + type + " alternative");
        const body = part.slice(part.indexOf("\n\n") + 2);
        return /encoding: base64/i.test(part) ? Buffer.from(body, "base64").toString() : body.replace(/=\n/g, "").replace(/=([A-F0-9]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
      }
      const code = decode("plain").match(/\b\d{6}\b/)?.[0];
      const html = decode("html");
      assert.ok(code && html.includes(">" + code + "<"));
      assert.ok(html.includes("cid:vinyl@uta.anistart.cn"));
      return code;
    },
    close: () => server.close(),
  };
}
