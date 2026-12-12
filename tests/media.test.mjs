import test from "node:test";
import assert from "node:assert/strict";
import { mediaUrl, proxyMedia } from "../src/lib/media-proxy.ts";

test("只接受对应平台媒体域名，统一用 HTTPS", () => {
  assert.equal(mediaUrl("http://p1.music.126.net/a", "cover").protocol, "https:");
  assert.ok(mediaUrl("https://ws.stream.qqmusic.qq.com/a", "audio"));
  for (const url of ["https://example.org/music.126.net", "https://music.126.net.example.org/a",
    "https://music.126.net:9000/a", "file:///a", "https://user@p1.music.126.net/a"]) {
    assert.equal(mediaUrl(url, "audio"), null);
  }
});

test("重定向会重新校验，保留音频范围，拒绝非图片内容", async t => {
  const req = new Request("https://example.org", { headers: { range: "bytes=0-2" } });
  const raw = "https://p1.music.126.net/a";
  const mock = t.mock.method(global, "fetch", async () => Response.redirect("https://example.org/"));
  assert.equal((await proxyMedia(req, "cover", raw)).status, 502);
  assert.equal(mock.mock.callCount(), 1);
  mock.mock.mockImplementation(async () => new Response("html", { headers: { "Content-Type": "text/html" } }));
  assert.equal((await proxyMedia(req,"cover",raw)).status, 502);
  mock.mock.mockImplementation(async (_, opts) => {
    assert.equal(opts.headers.get("range"), "bytes=0-2");
    return new Response("123", { status: 206, headers: { "Content-Type": "audio/mpeg", "Content-Range": "bytes 0-2/12" } });
  });
  const res = await proxyMedia(req, "audio", raw);
  assert.equal(res.status, 206);
  assert.equal(res.headers.get("content-range"), "bytes 0-2/12");
  assert.equal(await res.text(), "123");
});
