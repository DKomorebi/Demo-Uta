import test from "node:test";
import assert from "node:assert/strict";
import { fetchNeteaseUserPlaylistsWithSongs } from "../src/lib/netease.ts";
import { fetchQqUserPlaylistsWithSongs, resolveQqAudioUrl, verifyQqCookie, searchQqSongs } from "../src/lib/qqmusic.ts";

test("网易云歌单补齐首批之外的歌曲并还原曲序", async t => {
  const ids = Array.from({length:245},(_,i)=>({id:i+1}));
  const batches = [];
  t.mock.method(global, "fetch", async url => {
    const u = new URL(url);
    if (u.pathname.includes("user/playlist")) return Response.json({playlist:[{id:42,name:"歌单"}]});
    if (u.pathname.includes("playlist/detail")) return Response.json({playlist:{tracks:ids.slice(0,40),trackIds:ids}});
    const batch = JSON.parse(u.searchParams.get("ids"));
    batches.push(batch.length);
    return Response.json({songs:batch.reverse().map(id=>({id}))});
  });
  const [list] = await fetchNeteaseUserPlaylistsWithSongs("1","fixture");
  assert.deepEqual(list.songs.map(s=>s.id),ids.map(s=>String(s.id)));
  assert.deepEqual(batches,[100,100,5]);
  assert.equal(list.incomplete,false);
});

const cookie = "qqmusic_uin=123; qqmusic_key=fixture";
test("QQ 歌单根据 hasmore 翻页，第二页去重", async t => {
  const offsets=[];
  t.mock.method(global,"fetch",async (url,opts)=>{
    if(url.includes("homepage"))return Response.json({data:{mymusic:[{id:99}]}});
    const {method,param} = JSON.parse(opts.body).req_0;
    if(method==="GetPlaylistByUin") return Response.json({req_0:{data:{v_playlist:[]}}});
    offsets.push(param.song_begin);
    const songlist=Array.from({length:501},(_,i)=>({mid:"s"+(param.song_begin+i),name:"song"}));
    return Response.json({req_0:{data:{songlist,hasmore:param.song_begin===0}}});
  });
  const [list] = await fetchQqUserPlaylistsWithSongs("123",cookie);
  assert.deepEqual(offsets,[0,500]);
  assert.equal(list.songs.length,1001);
  assert.equal(list.songs[1000].id,"qq:s1000");
});

test("QQ 登录态请求使用媒体文件编号，过滤错误歌曲，不把基础 QQ 会话当作音乐授权", async t=>{
  assert.equal(verifyQqCookie("uin=123; p_skey=example"),null);
  const calls=[];
  t.mock.method(global,"fetch",async(_,opts)=>{
    const {comm,req_0:req}=JSON.parse(opts.body);
    calls.push([comm,req]);
    return Response.json({req_0:{code:0,data:req.method==="get_song_detail_yqq"
      ? {track_info:{mid:"song",file:{media_mid:"media"}}}
      : {midurlinfo:[{songmid:"other",purl:"wrong"},{songmid:"song",purl:"right.mp3"}]}}});
  });
  const result=await resolveQqAudioUrl("song",cookie);
  assert.match(result.rawCdnUrl,/right\.mp3$/);
  const [comm,req]=calls[1];
  assert.equal(req.method,"UrlGetVkey");
  assert.equal(comm.authst,"fixture");
  assert.deepEqual(req.param.filename,["M500songmedia.mp3"]);
});

test("QQ 桌面搜索的小页不会漏掉跨页歌曲", async t=>{
  t.mock.method(global,"fetch",async(_,opts)=>{
    const payload = JSON.parse(opts.body);
    if (payload.req_1) return Response.json({req_1:{code:2001}});
    const {page_num,num_per_page}=payload.req_0.param;
    const list=Array.from({length:num_per_page},(_,i)=>({mid:String((page_num-1)*20+i+1)}));
    return Response.json({req_0:{data:{body:{song:{list}}}}});
  });
  const rows=await searchQqSongs("曲目",6,4);
  assert.deepEqual(rows.map(row=>row.id),[19,20,21,22,23,24].map(n=>"qq:"+n));
});

test("扫码只保存音乐授权，支持仅在登录响应正文中返回的音乐凭据", async t=>{
  const {checkQqQrStatus} = await import("../src/lib/qqmusic.ts");
  const steps=[];
  t.mock.method(global,"fetch",async(url, options)=>{
    steps.push(new URL(url).hostname);
    if (steps.length===1) return new Response("ptuiCB('0','0','https://ssl.ptlogin2.graph.qq.com/check_sig','0','ok','test')");
    if (steps.length===2) return new Response(null,{headers:{"set-cookie":"p_skey=example; Path=/"}});
    if (steps.length===3) {
      const state=new URLSearchParams(options.body).get("state");
      return new Response(null,{status:302,headers:{location:"https://y.qq.com/portal/wx_redirect.html?code=demo&state="+state}});
    }
    return Response.json({code:0,req:{code:0,data:{musicid:123,musickey:"fixture",loginType:2}}});
  });
  const login=await checkQqQrStatus("test");
  assert.equal(login.code,803);
  assert.equal(login.uid,"123");
  assert.equal(verifyQqCookie(login.cookie).uid,"123");
  assert.ok(!login.cookie.includes("p_skey"));
});

test("QQ 桌面搜索不可用时用公开网页搜索，保留曲目和专辑编号", async t=>{
  t.mock.method(global,"fetch",async url=>url.includes("musicu.fcg")
    ? Response.json({req_0:{code:2001}})
    : Response.json({data:{song:{list:[{songmid:"song",songname:"title",albummid:"album",interval:180}]}}}));
  const [song]=await searchQqSongs("title");
  assert.equal(song.id,"qq:song");
  assert.equal(song.duration,180000);
  assert.match(song.cover,/album.jpg/);
});

test("QQ 批量搜索保留授权和歌手结果，歌曲失败时补用备用搜索", async t => {
  const { searchQq } = await import("../src/lib/qqmusic.ts");
  const calls = [];
  t.mock.method(global,"fetch",async (url,opts)=>{
    const body = JSON.parse(opts.body);
    calls.push([body.comm.uin, opts.headers.Cookie]);
    if (body.req_1) return Response.json({
      req_1:{code:2001}, req_2:{code:0,data:{body:{singer:{list:[{singerMID:"artist",singerName:"LiSA"}]}}}}
    });
    return Response.json({req_0:{code:0,data:{body:{song:{list:[{mid:"track",name:"愛錠"}]}}}}});
  });
  const result = await searchQq("LiSA",1,{songs:6,artists:3,albums:0},undefined,cookie);
  assert.equal(result.artists[0].id,"qq:artist");
  assert.equal(result.songs[0].id,"qq:track");
  assert.equal(calls.length,2);
  assert.ok(calls.every(([id,header])=>id==="123" && header.includes("qm_keyst=fixture")));
});

test("QQ 搜索异常时首屏用公开联想并批量补全曲目，不转发账号信息", async t => {
  const { searchQq } = await import("../src/lib/qqmusic.ts");
  let suggestions = 0;
  t.mock.method(global, "fetch", async (url, opts) => {
    if (url.includes("smartbox_new")) {
      suggestions++;
      assert.equal(opts.headers.Cookie, undefined);
      return Response.json({ data: { song: { itemlist: [
        { mid: "one", name: "老人と海", singer: "ヨルシカ" },
        { mid: "two", name: "B", singer: "C" },
      ] } } });
    }
    if (url.includes("client_search_cp")) return Response.json({data:{song:{list:[]}}});
    const b = JSON.parse(opts.body);
    if (b.req_0?.method !== "get_song_detail_yqq") return Response.json({
      req_1:{code:2001},req_0:{code:2001}
    });
    assert.equal(opts.headers.Cookie, undefined);
    assert.equal(b.req_1.param.song_mid, "two");
    return Response.json({req_0:{data:{track_info:{mid:"one",name:"老人と海",interval:255,album:{mid:"album"}}}},
      req_1:{data:{track_info:{mid:"wrong"}}}});
  });
  const limits = {songs:6,artists:0,albums:0};
  const result = await searchQq("老人と海",1,limits,undefined,cookie);
  assert.deepEqual(result.songs.map(s=>s.id),["qq:one","qq:two"]);
  assert.equal(result.songs[0].duration,255000);
  assert.match(result.songs[0].cover,/album.jpg/);
  assert.equal(result.songs[1].artists,"C");
  await searchQq("老人と海",2,limits,undefined,cookie);
  assert.equal(suggestions,1);
});

test("QQ 指定格式失败后仍尝试平台默认格式，使用原曲完整播放地址", async t => {
  t.mock.method(global, "fetch", async (_, opts) => {
    const { req_0: req } = JSON.parse(opts.body);
    if (req.method === "get_song_detail_yqq") return Response.json({req_0:{data:{track_info:{mid:"song"}}}});
    if (req.param.filename) return Response.json({req_0:{code:104009}});
    return Response.json({req_0:{code:0,data:{sip:[],midurlinfo:[{songmid:"song",purl:"C400song.m4a"}]}}});
  });
  const a = await resolveQqAudioUrl("song", cookie);
  assert.equal(a.playable, true);
  assert.equal(a.isFallback, false);
  assert.equal(a.rawCdnUrl,"https://dl.stream.qqmusic.qq.com/C400song.m4a");
});

test("QQ 备用搜索同时保留歌手和专辑的平台与详情编号", async t => {
  const { searchQq } = await import("../src/lib/qqmusic.ts");
  t.mock.method(global, "fetch", async url => url.includes("smartbox_new")
    ? Response.json({ data: {
        singer: { itemlist: [{mid:"artist",name:"LiSA"}] },
        album: { itemlist: [{mid:"album",name:"紅蓮華",singer:"LiSA"}] }
      } })
    : Response.json({code:2001}));
  const data = await searchQq("LiSA", 1, {songs:6,artists:3,albums:3});
  assert.equal(data.artists[0].id, "qq:artist");
  assert.equal(data.albums[0].id, "qq:album");
  assert.equal(data.albums[0].artistName, "LiSA");
});
