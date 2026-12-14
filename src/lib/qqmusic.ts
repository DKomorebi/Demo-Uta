import { isQqAudioHost, mediaUrl } from "./media-proxy.ts";
import type { RemotePlaylist } from "./import-playlist";
import type { AudioResolution, SongMeta } from "@/types/music";

const QQ_MUSICU_URL = "https://u.y.qq.com/cgi-bin/musicu.fcg";
const QQ_HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  Referer: "https://y.qq.com/",
  Origin: "https://y.qq.com",
};

function extractQqUin(cookie: string): string {
  const musicId = cookie.match(/(?:^|;\s*)qqmusic_uin=o?0*(\d+)/);
  if (musicId) return musicId[1];
  const m = cookie.match(/(?:^|;\s*)(?:uin|p_uin)=o?0*(\d+)/);
  return m?.[1] || "0";
}

export async function searchQqSongs(keyword: string, limit = 10, page = 1, cookie?: string): Promise<SongMeta[]> {
  try {
    // QQ 桌面搜索按固定页长请求，前端的聚合搜索只显示其中一部分。
    const size = 20;
    const start = (page - 1) * limit;
    const first = Math.floor(start / size);
    const count = Math.ceil((start % size + limit) / size);
    const pages = await Promise.all(Array.from({length: count}, async (_, i) => {
      const data = await musicRpc<{body?:{song?:{list?:QqListSong[]}}}>(
        "music.search.SearchCgiService", "DoSearchForQQMusicDesktop",
        { query: keyword, search_type: 0, num_per_page: size, page_num: first + i + 1 }, cookie
      );
      return data.body?.song?.list ?? [];
    }));
    const rows = pages.flat().slice(start % size, start % size + limit);
    const songs = qqSongs(rows);
    if (songs.length) return songs;
  } catch {
    // 桌面搜索可能拒绝匿名请求，继续尝试 QQ 的公开网页搜索。
  }
  try {
    const params = new URLSearchParams({
      w:keyword, format:"json", p:String(page), n:String(limit), platform:"yqq.json",
    });
    const response = await fetch("https://c.y.qq.com/soso/fcgi-bin/client_search_cp?" + params, {
      headers:QQ_HEADERS, cache:"no-store", signal:AbortSignal.timeout(4500),
    });
    const result = await response.json() as {data?:{song?:{list?:QqListSong[]}}};
    return qqSongs(result.data?.song?.list ?? []).slice(0,limit);
  } catch {
    return [];
  }
}

export async function getQqLyrics(songMid: string): Promise<{ lrc: string; tlyric: string }> {
  try {
    const url = `https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg?songmid=${encodeURIComponent(
      songMid
    )}&format=json&nobase64=1`;
    const resp = await fetch(url, { headers: QQ_HEADERS, cache: "no-store" });
    const data = (await resp.json()) as { lyric?: string; trans?: string };
    return {
      lrc: data.lyric || "",
      tlyric: data.trans || "",
    };
  } catch {
    return { lrc: "", tlyric: "" };
  }
}

function musicSession(cookie = "") {
  const uin = extractQqUin(cookie);
  const key = cookie.match(/(?:^|;\s*)(?:qqmusic_key|qm_keyst)=([^;\s]+)/)?.[1];
  if (!key || uin === "0") return;
  return { uin, key };
}

async function musicRpc<T>(module: string, method: string, param: object, cookie?: string, timeout = 5000) {
  const session = musicSession(cookie);
  const comm = module === "music.search.SearchCgiService" ? { ct:11, cv:0, uin:session?.uin || "0", format:"json" } : session ? {
    ct: 11, cv: 14090008, v: 14090008, chid: "10003505", tmeAppID: "qqmusic",
    qq: session.uin, authst: session.key, tmeLoginType: 2,
  } : { ct: 24, cv: 0 };
  const headers: Record<string,string> = { ...QQ_HEADERS, "Content-Type":"application/json" };
  if (session) headers.Cookie = "uin=" + session.uin + "; qqmusic_uin=" + session.uin +
    "; qm_keyst=" + session.key + "; qqmusic_key=" + session.key;
  const response = await fetch(QQ_MUSICU_URL, {
    method: "POST", headers, body: JSON.stringify({ comm, req_0: { module, method, param } }),
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(timeout),
  });
  const result = await response.json() as { code?:number; req_0?:{ code?:number; subcode?:number; data?:T } };
  const reply = result.req_0;
  if (!response.ok || result.code || reply?.code || reply?.subcode || !reply?.data) throw Error("QQ 音乐请求失败");
  return reply.data;
}

type PlaybackReply = { midurlinfo?: { songmid?: string; purl?: string }[]; sip?: string[] };

export async function resolveQqAudioUrl(songMid: string, userCookie?: string): Promise<AudioResolution> {
  try {
    const detail = await musicRpc<{track_info?: { mid?:string; songmid?:string; file?:{media_mid?:string}; strMediaMid?:string; media_mid?:string }}>(
      "music.pf_song_detail_svr", "get_song_detail_yqq", { song_type:0, song_mid:songMid, song_id:"0" }, userCookie, 3000
    ).catch(() => null);
    const track = detail?.track_info;
    const media = (track?.mid || track?.songmid) === songMid
      ? track?.file?.media_mid || track?.strMediaMid || track?.media_mid || songMid : songMid;
    const session = musicSession(userCookie);
    const guid = String(Math.floor(1e9 + Math.random() * 9e9));
    const common = { guid, songmid:[songMid], songtype:[0], uin:session?.uin || "0" };
    const filename = ["M500" + songMid + media + ".mp3"];
    const urls = new Set<string>();
    // 先请求带媒体编号的标准 MP3，平台未提供时再请求默认格式。
    for (const explicit of [true, false]) {
      const data = await musicRpc<PlaybackReply>(
        session ? "music.vkey.GetVkey" : "vkey.GetVkeyServer",
        session ? "UrlGetVkey" : "CgiGetVkey",
        { ...common, ...(session ? {ctx:0} : {loginflag:1, platform:"20"}), ...(explicit ? {filename} : {}) },
        userCookie
      ).catch(() => null);
      const purl = data?.midurlinfo?.find(entry => entry.purl && (!entry.songmid || entry.songmid === songMid))?.purl;
      const sip = data?.sip;
      if (!purl) continue;
      for (const server of sip?.length ? sip : ["https://dl.stream.qqmusic.qq.com/"]) {
        const base = mediaUrl(server, "audio");
        if (!base || !isQqAudioHost(base.hostname) || !URL.canParse(purl, base)) continue;
        const url = mediaUrl(new URL(purl, base).href, "audio");
        if (url && isQqAudioHost(url.hostname)) urls.add(url.href);
        if (urls.size === 2) break;
      }
      if (urls.size) break;
    }
    const [fullUrl, backup] = urls;
    if (fullUrl) {
      return {
        playable: true,
        audioUrl: `/api/audio-proxy?url=${encodeURIComponent(fullUrl)}`,
        backupAudioUrl: backup ? `/api/audio-proxy?url=${encodeURIComponent(backup)}` : undefined,
        rawCdnUrl: fullUrl,
        isFallback: false,
        message: "QQ 音乐直连音源",
      };
    }
  } catch {
    // 忽略异常走兜底提示
  }
  return {
    playable: false,
    audioUrl: "",
    rawCdnUrl: "",
    isFallback: false,
    message: musicSession(userCookie) ? "QQ 音乐未提供可用音源，请检查授权和播放权限" : "QQ 音乐未提供可用音源，请重新扫码绑定音乐账号",
  };
}

export function verifyQqCookie(cookie: string): { uid: string; nickname: string } | null {
  const uin = extractQqUin(cookie);
  if (!musicSession(cookie)) return null;
  return { uid: uin, nickname: `QQ音乐_${uin}` };
}

function hash33(str: string): number {
  let e = 0;
  for (let i = 0; i < str.length; i++) {
    e += (e << 5) + str.charCodeAt(i);
  }
  return 2147483647 & e;
}

function getGtk(pSkey: string): number {
  let hash = 5381;
  for (let i = 0; i < pSkey.length; i++) {
    hash += (hash << 5) + pSkey.charCodeAt(i);
  }
  return hash & 0x7fffffff;
}

function parseSetCookies(resp: Response): Record<string, string> {
  const map: Record<string, string> = {};
  const list = typeof resp.headers.getSetCookie === "function" ? resp.headers.getSetCookie() : [];
  for (const raw of list) {
    const pair = raw.split(";")[0]?.trim();
    if (!pair) continue;
    const idx = pair.indexOf("=");
    if (idx > 0) {
      const k = pair.slice(0, idx).trim();
      const v = pair.slice(idx + 1).trim();
      if (v) map[k] = v;
    }
  }
  return map;
}

function formatCookieMap(map: Record<string, string>): string {
  return Object.entries(map)
    .filter(([, v]) => Boolean(v))
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
}

/** 创建 QQ 音乐官方扫码会话（返回 Base64 二维码图片与 qrsig） */
export async function createQqQrSession(): Promise<{ qrsig: string; qrImage: string } | null> {
  try {
    const url = `https://ssl.ptlogin2.qq.com/ptqrshow?appid=716027609&e=2&l=M&s=3&d=72&v=4&t=${Math.random()}&daid=383&pt_3rd_aid=100497308`;
    const resp = await fetch(url, {
      headers: {
        "User-Agent": QQ_HEADERS["User-Agent"],
        Referer: "https://xui.ptlogin2.qq.com/",
      },
      cache: "no-store",
    });
    const cookies = parseSetCookies(resp);
    const qrsig = cookies.qrsig || "";
    if (!qrsig) return null;
    const buf = Buffer.from(await resp.arrayBuffer());
    const qrImage = `data:image/png;base64,${buf.toString("base64")}`;
    return { qrsig, qrImage };
  } catch {
    return null;
  }
}

/** 轮询 QQ 音乐官方扫码状态，扫码成功后自动完成 OAuth 回调提取 Cookie */
export async function checkQqQrStatus(qrsig: string): Promise<{
  code: number;
  message: string;
  cookie?: string;
  nickname?: string;
  uid?: string;
}> {
  try {
    const ptqrtoken = hash33(qrsig);
    const url = `https://ssl.ptlogin2.qq.com/ptqrlogin?u1=https%3A%2F%2Fgraph.qq.com%2Foauth2.0%2Flogin_jump&ptqrtoken=${ptqrtoken}&ptredirect=0&h=1&t=1&g=1&from_ui=1&ptlang=2052&action=0-0-${Date.now()}&js_ver=20102616&js_type=1&login_sig=&pt_uistyle=40&aid=716027609&daid=383&pt_3rd_aid=100497308&`;
    const resp = await fetch(url, {
      headers: {
        "User-Agent": QQ_HEADERS["User-Agent"],
        Referer: "https://xui.ptlogin2.qq.com/",
        Cookie: `qrsig=${qrsig}`,
      },
      cache: "no-store",
    });
    const text = await resp.text();
    const cbMatch = text.match(/ptuiCB\(([\s\S]*?)\)/);
    const args: string[] = [];
    if (cbMatch?.[1]) {
      const argRe = /'((?:\\.|[^'\\])*)'/g;
      let hit: RegExpExecArray | null;
      while ((hit = argRe.exec(cbMatch[1])) !== null) {
        args.push(hit[1]);
      }
    }
    if (args.length < 5) {
      console.warn("[QQ:QrLogin] ptqrlogin 格式未匹配，参数数:", args.length);
      return { code: -1, message: "等待扫码" };
    }

    const status = args[0] || "";
    const checkSigUrl = args[2] || "";
    const msg = args[4] || "";
    const nickname = args[5] || "";
    console.log("[QQ:QrLogin] ptuiCB 解析结果", {
      status,
      msg,
      argCount: args.length,
      hasCheckSig: Boolean(checkSigUrl),
    });

    if (status === "66") return { code: 801, message: "请使用手机 QQ 扫码" };
    if (status === "67") return { code: 802, message: "已扫码，请在手机 QQ 确认" };
    if (status === "65") return { code: 800, message: "二维码已过期，请刷新" };

    if (status === "0" && checkSigUrl) {
      const jar: Record<string, string> = { ...parseSetCookies(resp) };

      // 1. 跟随 check_sig 获取 p_skey / uin / p_uin
      const check = new URL(checkSigUrl);
      if (check.origin !== "https://ssl.ptlogin2.graph.qq.com" || check.pathname !== "/check_sig") {
        return {code:804, message:"QQ 登录回调异常，请重新扫码"};
      }
      const sigResp = await fetch(check.href, {
        headers: {
          "User-Agent": QQ_HEADERS["User-Agent"],
          Cookie: formatCookieMap(jar),
        },
        redirect: "manual",
        cache: "no-store",
      });
      Object.assign(jar, parseSetCookies(sigResp));
      console.log("[QQ:QrLogin] check_sig 完成", {
        hasPSkey: Boolean(jar.p_skey),
        hasUin: Boolean(jar.uin || jar.p_uin),
      });

      // 2. 通过 QQ 互联标准授权换取 QQ 音乐专属 qqmusic_key / qm_keyst
      if (jar.p_skey) {
        try {
          const gTk = getGtk(jar.p_skey);
          const form = new URLSearchParams({
            response_type: "code",
            client_id: "100497308",
            redirect_uri: "https://y.qq.com/portal/wx_redirect.html?login_type=1&surl=https://y.qq.com/",
            scope: "get_user_info,get_app_friends",
            state: crypto.randomUUID(),
            switch: "",
            from_ptlogin: "1",
            src: "1",
            update_auth: "1",
            openapi: "1010_1030",
            g_tk: String(gTk),
            auth_time: String(Date.now()),
            ui: crypto.randomUUID(),
          });
          const authResp = await fetch("https://graph.qq.com/oauth2.0/authorize", {
            method: "POST",
            headers: {
              "User-Agent": QQ_HEADERS["User-Agent"],
              "Content-Type": "application/x-www-form-urlencoded",
              Referer: "https://graph.qq.com/oauth2.0/show?which=Login&display=pc&response_type=code&client_id=100497308",
              Cookie: formatCookieMap(jar),
            },
            body: form.toString(),
            redirect: "manual",
            cache: "no-store",
          });
          const loc = authResp.headers.get("location") || "";
          const callback = new URL(loc, "https://graph.qq.com");
          const code = callback.origin === "https://y.qq.com" && callback.searchParams.get("state") === form.get("state")
            ? callback.searchParams.get("code") : null;
          console.log("[QQ:QrLogin] OAuth authorize 完成", { hasCode: Boolean(code) });
          if (code) {
            const loginResp = await fetch(QQ_MUSICU_URL, {
              method: "POST",
              headers: {
                ...QQ_HEADERS,
                "Content-Type": "application/json",
                Cookie: formatCookieMap(jar),
              },
              body: JSON.stringify({
                comm: { g_tk: gTk, platform: "yqq", format: "json", ct: 24, cv: 0 },
                req: {
                  module: "QQConnectLogin.LoginServer",
                  method: "QQLogin",
                  param: { code },
                },
              }),
              cache: "no-store",
            });
            Object.assign(jar, parseSetCookies(loginResp));
            const login = await loginResp.json().catch(() => null);
            const session = login?.req?.data;
            if (session?.musickey && !login.code && !login.req.code && /^\d+$/.test(String(session.musicid))) {
              jar.qqmusic_uin = String(session.musicid);
              jar.qqmusic_key = session.musickey;
              jar.qm_keyst = session.musickey;
            }
            console.log("[QQ:QrLogin] QQMusic LoginServer 完成", {
              hasMusicKey: Boolean(jar.qqmusic_key || jar.qm_keyst),
            });
          }
        } catch (err) {
          console.warn("[QQ:QrLogin] OAuth 二次换票异常，保留基础 QQ 会话 Cookie", err);
        }
      }

      const finalCookie = formatCookieMap(jar);
      const authorized = musicSession(finalCookie);
      if (authorized) {
        const { uin: uid, key } = authorized;
        return {
          code: 803,
          message: "授权成功",
          cookie: formatCookieMap({ qqmusic_uin: uid, uin:uid, qqmusic_key:key, qm_keyst:key }),
          uid,
          nickname: nickname || `QQ音乐_${uid}`,
        };
      }
      return { code: 804, message: "QQ 音乐授权未完成，请重新扫码并确认授权" };
    }

    return { code: -1, message: msg || "等待扫码" };
  } catch {
    return { code: -1, message: "轮询异常" };
  }
}

interface QqListSong {
  songmid?: string; mid?: string; songname?: string; name?: string; title?: string;
  albummid?: string; albumname?: string; album?: { mid?:string; name?:string };
  interval?: number; singer?: {name?: string}[];
}

function qqSongs(rows: QqListSong[]): SongMeta[] {
  return rows.flatMap(row => {
    const mid = row.songmid || row.mid;
    if (!mid) return [];
    const albumMid = row.albummid || row.album?.mid;
    const cover = albumMid ? "https://y.gtimg.cn/music/photo_new/T002R500x500M000" + albumMid + ".jpg" : "";
    return [{
      id: "qq:" + mid,
      name: row.songname || row.name || row.title || "",
      artists: (row.singer || []).map(s => s.name).filter(Boolean).join(" / "),
      album: row.albumname || row.album?.name || "",
      cover, coverProxy: cover ? "/api/cover-proxy?url=" + encodeURIComponent(cover) : "",
      duration: Number(row.interval || 0) * 1000,
      source: "qq" as const, playableHint: true,
    }];
  });
}

async function qqListPages(id: string, cookie: string) {
  const size = 500;
  const songs = new Map<string,QqListSong>();
  let total = 0;
  for (let offset = 0; ; offset += size) {
    const page = await musicRpc<{ songlist?: QqListSong[]; hasmore?: boolean | number; total_song_num?: number }>(
      "music.srfDissInfo.DissInfo", "CgiGetDiss",
      { disstid: id, dirid: 0, song_begin: offset, song_num: size, tag:true, userinfo:true, orderlist:true }, cookie
    );
    if (!Array.isArray(page.songlist)) throw Error("QQ 歌单不可用");
    total = Math.max(total, Number(page.total_song_num || 0));
    const before = songs.size;
    for (const row of page.songlist) {
      const mid = row.mid || row.songmid;
      if (mid) songs.set(mid, row);
    }
    const more = page.hasmore == null ? offset + page.songlist.length < total : Number(page.hasmore) === 1;
    if (!more) return { songlist: [...songs.values()], total_song_num: total };
    if (songs.size === before) throw Error("QQ 歌单分页未推进");
  }
}

/** 拉取 QQ 音乐用户自建歌单与「我喜欢」歌单及其曲目，用于一键同步到本地 Prisma */
export async function fetchQqUserPlaylistsWithSongs(
  uid: string,
  cookie: string,
  maxPlaylists = 8
): Promise<RemotePlaylist[]> {
  const safeUid = uid || extractQqUin(cookie);
  if (!safeUid || safeUid === "0") return [];

  const headers: Record<string, string> = {
    ...QQ_HEADERS,
    Cookie: cookie,
  };

  const dissList: Array<{ id: string; name: string; cover: string }> = [];
  const seenIds = new Set<string>();

  try {
    const homeUrl = `https://c.y.qq.com/rsc/fcgi-bin/fcg_get_profile_homepage.fcg?format=json&inCharset=utf-8&outCharset=utf-8&notice=0&platform=yqq.json&needNewCode=0&cid=205360838&ct=20&userid=${encodeURIComponent(
      safeUid
    )}&reqfrom=1&reqtype=0`;
    const homeResp = await fetch(homeUrl, { headers, cache: "no-store" });
    const homeData = (await homeResp.json()) as {
      data?: {
        mymusic?: Array<{ id?: string | number; title?: string; laypic?: string }>;
        mydiss?: {
          list?: Array<{ dissid?: string | number; title?: string; picurl?: string }>;
        };
      };
    };

    const fav = homeData.data?.mymusic?.[0];
    if (fav?.id && String(fav.id) !== "0") {
      const id = String(fav.id);
      seenIds.add(id);
      dissList.push({
        id,
        name: fav.title || "QQ音乐 · 我喜欢",
        cover: (fav.laypic || "").replace(/^http:\/\//i, "https://"),
      });
    }

    for (const item of homeData.data?.mydiss?.list || []) {
      const id = String(item.dissid || "");
      if (!id || id === "0" || seenIds.has(id)) continue;
      seenIds.add(id);
      dissList.push({
        id,
        name: item.title || `QQ歌单_${id}`,
        cover: (item.picurl || "").replace(/^http:\/\//i, "https://"),
      });
    }
  } catch (err) {
    console.warn("[QQ:Sync] 获取用户主页歌单列表失败:", err);
  }

  if (musicSession(cookie) && dissList.length < maxPlaylists) {
    const owned = await musicRpc<{ v_playlist?: { tid: number|string; dirName?:string; picUrl?:string }[] }>(
      "music.musicasset.PlaylistBaseRead", "GetPlaylistByUin", {uin:safeUid}, cookie
    ).catch(() => null);
    for (const list of owned?.v_playlist ?? []) {
      const id = String(list.tid || "");
      if (!id || id === "0" || seenIds.has(id)) continue;
      seenIds.add(id);
      dissList.push({id, name:list.dirName || "QQ 歌单", cover:list.picUrl || ""});
    }
  }
  const results: RemotePlaylist[] = [];

  for (const pl of dissList.slice(0, maxPlaylists)) {
    try {
      const cd = await qqListPages(pl.id, cookie).catch(async () => {
        const url = "https://c.y.qq.com/qzone/fcg-bin/fcg_ucc_getcdinfo_byids_cp.fcg?type=1&json=1&utf8=1&onlysong=0&format=json&platform=yqq.json&disstid=" + encodeURIComponent(pl.id);
        const response = await fetch(url, { headers, cache: "no-store" });
        const data = await response.json() as { cdlist?: {songlist:QqListSong[]; total_song_num?:number; songnum?:number}[] };
        const list = data.cdlist?.[0];
        if (!response.ok || !Array.isArray(list?.songlist)) throw Error("QQ 歌单读取失败");
        return { songlist:list.songlist, total_song_num:Number(list.total_song_num || list.songnum || 0) };
      });
      const songs = qqSongs(cd.songlist);
      results.push({
        id: String(pl.id),
        name: pl.name, cover: pl.cover, songs,
        incomplete: songs.length < cd.total_song_num,
      });
    } catch {
      results.push({ ...pl, songs: [], incomplete: true });
    }
  }

  return results;
}
