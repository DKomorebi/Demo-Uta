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

test("搜索返回的 image/jpg 封面以标准 JPEG 类型送给浏览器", async t => {
  const jpeg = Uint8Array.of(0xff, 0xd8, 0xff, 0xe0);
  t.mock.method(global, "fetch", async () => new Response(jpeg, {
    headers: { "Content-Type": "image/jpg; charset=UTF-8" },
  }));
  const res = await proxyMedia(new Request("https://example.org"), "cover", "https://p1.music.126.net/cover.jpg");
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "image/jpeg");
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.deepEqual(new Uint8Array(await res.arrayBuffer()), jpeg);
});

test("QQ 只使用平台的音频节点，保留签名并提供一条不同的备用线路", async t => {
  const { resolveQqAudioUrl } = await import("../src/lib/qqmusic.ts");
  const path = "C400test.m4a?vkey=sample%2Btoken&fromtag=66";
  const sip = ["https://example.org/", "http://aqqmusic.tc.qq.com/", "http://aqqmusic.tc.qq.com/", "http://sjy6.stream.qqmusic.qq.com/"];
  t.mock.method(global, "fetch", async () => Response.json({
    req_0: { data: { midurlinfo: [{ purl: path }], sip } },
  }));
  const resolved = await resolveQqAudioUrl("002QqxkZ0jxxPZ");
  const target = url => new URL(url, "https://example.org").searchParams.get("url");
  assert.equal(target(resolved.audioUrl), "https://aqqmusic.tc.qq.com/" + path);
  assert.equal(target(resolved.backupAudioUrl), "https://sjy6.stream.qqmusic.qq.com/" + path);
  assert.ok(mediaUrl(target(resolved.audioUrl), "audio"));
  assert.equal(mediaUrl(target(resolved.audioUrl), "cover"), null);
  for (const host of ["else.tc.qq.com", "fake.aqqmusic.tc.qq.com", "aqqmusic.tc.qq.com.example.org"]) {
    assert.equal(mediaUrl("https://" + host + "/file", "audio"), null);
  }
  sip.splice(0, sip.length, "https://example.org/", "https://p1.music.126.net/");
  assert.equal((await resolveQqAudioUrl("002QqxkZ0jxxPZ")).playable, false);
});

test("网易云首条音频不可用时可以单独请求标准音质，不重复请求高音质", async t => {
  const { fetchDirectPlayUrl } = await import("../src/lib/netease.ts");
  const calls = t.mock.method(global, "fetch", async () => Response.json({data: [{ url: null }]}));
  await fetchDirectPlayUrl("1467909544", "os=pc", "standard");
  assert.equal(calls.mock.callCount(), 1);
});

test("QQ 的 M4A 分段响应兼容非标准类型，重定向仍限制到音频域名", async t => {
  const req = new Request("https://example.org", { headers: { Range: "bytes=0-2" } });
  const raw = "https://aqqmusic.tc.qq.com/test.m4a";
  const upstream = t.mock.method(global, "fetch", async () => new Response("abc", {
    status: 206, headers: { "Content-Type": "audio/m4a", "Content-Range": "bytes 0-2/12" },
  }));
  const res = await proxyMedia(req, "audio", raw);
  assert.equal(res.status, 206);
  assert.equal(res.headers.get("content-type"), "audio/mp4");
  assert.equal(res.headers.get("content-range"), "bytes 0-2/12");
  assert.equal(await res.text(), "abc");
  upstream.mock.mockImplementation(async () => Response.redirect("https://other.tc.qq.com/file"));
  assert.equal((await proxyMedia(req, "audio", raw)).status, 502);
  assert.equal(upstream.mock.callCount(), 2);
});

test("网易云高音质试听时优先使用标准音质完整版本，保留绑定状态", async t => {
  const { resolveAudioUrl } = await import("../src/lib/netease.ts");
  const replies = [
    {url:"preview",freeTrialInfo:{start:0,end:30}},
    {url:"complete",freeTrialInfo:null},
  ];
  t.mock.method(global, "fetch", async (_,options) => {
    assert.match(options.headers.Cookie,/MUSIC_U=test/);
    return Response.json({data:[replies.shift()]});
  });
  const result = await resolveAudioUrl("1","","","MUSIC_U=test");
  assert.equal(result.rawCdnUrl, "complete");
  assert.equal(result.previewSeconds, undefined);
});

test("标准音质只给试听时标记实际片段时长，不重复请求", async t => {
  const { resolveAudioUrl } = await import("../src/lib/netease.ts");
  const mock = t.mock.method(global,"fetch", async () => Response.json({
    data:[{url:"sample",level:"standard",freeTrialInfo:{start:15,end:60}}]
  }));
  assert.equal((await resolveAudioUrl("1")).previewSeconds,45);
  assert.equal(mock.mock.callCount(),1);
});

test("选择同歌手同录音的完整专辑版，排除原曲、现场版、其他歌手及不同时长", async t => {
  const { findNeteaseEdition } = await import("../src/lib/netease.ts");
  const song = {id:"1",name:"愛錠",ar:[{name:"LiSA"}],dt:245667};
  const songs = [song,{...song,id:"2",name:"愛錠 (Live)"},{...song,id:"3",dt:228649},
    {...song,id:"4",ar:[{name:"LiSA2"}]},{...song,id:"5"},{...song,id:"6",dt:245611}];
  let calls=0;
  t.mock.method(global,"fetch", async url => url.includes("cloudsearch")
    ? Response.json({result:{songs}})
    : Response.json({data:[{url:"test",level:"standard",freeTrialInfo:++calls===1?{start:0,end:30}:null}]}));
  const best = await findNeteaseEdition({id:"1",name:song.name,artists:"LiSA (织部里沙)",duration:song.dt});
  assert.equal(best.song.id,"6");
  assert.equal(calls,2);
});
