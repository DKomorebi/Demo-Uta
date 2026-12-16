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

test("已绑定时自动降为标准试听仍显式检查该账号的标准音质", async t => {
  const { resolveAudioUrl } = await import("../src/lib/netease.ts");
  const replies = [{url:"sample", level:"standard", freeTrialInfo:{start:0,end:30}}, {url:"full", time:240000}];
  t.mock.method(global, "fetch", async (_, options) => {
    assert.match(options.headers.Cookie, /MUSIC_U=bound/);
    return Response.json({data:[replies.shift()]});
  });
  const audio = await resolveAudioUrl("1","","","MUSIC_U=bound","auto",undefined,240000);
  assert.equal(audio.rawCdnUrl, "full");
  assert.equal(audio.previewSeconds, undefined);
});

test("没有试听标记时比较实际时长，避免把完整短曲识别为片段", async t => {
  const { resolveAudioUrl } = await import("../src/lib/netease.ts");
  t.mock.method(global, "fetch", async () => Response.json({data:[{url:"sample", time:30040,level:"standard"}]}));
  const get = ms => resolveAudioUrl("1","","",undefined,"auto",undefined,ms);
  assert.equal((await get(240000)).previewSeconds,30);
  assert.equal((await get(30000)).previewSeconds,undefined);
});

test("同录音候选去重，不因前三个发行版均为试听而遗漏完整版本", async () => {
  const { findEdition } = await import("../src/lib/recording.ts");
  const track = {id:"1",name:"LOSER",artists:"米津玄師",duration:240000};
  const calls = [];
  const result = await findEdition(track, async () => ["1","2","2","3","4","5"].map(id=>({...track,id})),
    async song => {
      calls.push(song.id);
      return {playable:true,previewSeconds:song.id==="5"?undefined:30};
    }, new AbortController().signal);
  assert.deepEqual(calls, ["2","3","4","5"]);
  assert.equal(result.song.id, "5");
});

test("QQ 绑定账号查找同录音，忽略现场版，保留平台标识", async t => {
  const { findQqEdition } = await import("../src/lib/qqmusic.ts");
  t.mock.method(global,"fetch",async (_,options) => {
    assert.match(options.headers.Cookie,/test-key/);
    const body = JSON.parse(options.body);
    if(body.req_1) return Response.json({req_1:{code:0,data:{body:{song:{list:[
      {mid:"live",name:"死神 (Live)",singer:[{name:"米津玄師"}],interval:180},
      {mid:"orig",name:"死神",singer:[{name:"米津玄師"}],interval:180},
    ]}}}}});
    return Response.json({req_0:{data:{midurlinfo:[{purl:"M500orig.mp3",songmid:"orig"}]}}});
  });
  const item = await findQqEdition({id:"1",name:"死神",artists:"米津玄師",duration:180000},
    "uin=123; qqmusic_key=test-key",new AbortController().signal);
  assert.equal(item?.song.id,"qq:orig");
  assert.equal(item?.audio.playable,true);
});

test("网易云扫码跨轮询保留完整会话，最终响应只有补充字段也能验证", async t => {
  const {checkNeteaseQrStatus,checkNeteaseSession} = await import("../src/lib/netease.ts");
  t.mock.method(global,"fetch",async (url,options) => {
    if (url.includes("qrcode")) return Response.json({code:803},{headers:{"Set-Cookie":"__csrf=next; Path=/"}});
    assert.match(options.headers.Cookie,/MUSIC_U=bound/);
    assert.match(options.headers.Cookie,/__csrf=next/);
    return Response.json({code:200,account:{id:123}});
  });
  const login = await checkNeteaseQrStatus("key","MUSIC_U=bound; __csrf=old");
  assert.equal((await checkNeteaseSession(login.cookie)).uid,"123");
});

test("网易云校验区分缺失、过期和上游暂时失败", async t => {
  const {checkNeteaseSession,verifyNeteaseCookie} = await import("../src/lib/netease.ts");
  const fetchMock = t.mock.method(global,"fetch", async () => Response.json({code:200,account:null,profile:null}));
  assert.equal(await checkNeteaseSession("os=pc"),"expired");
  assert.equal(fetchMock.mock.callCount(),0);
  assert.equal(await checkNeteaseSession("MUSIC_U=old"),"expired");
  fetchMock.mock.mockImplementation(async () => Response.json({code:-460}));
  assert.equal(await checkNeteaseSession("MUSIC_U=bound"),"unknown");
  assert.equal(await verifyNeteaseCookie("MUSIC_U=bound"),null);
});
