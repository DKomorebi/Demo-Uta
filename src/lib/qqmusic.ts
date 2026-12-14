import { isQqAudioHost, mediaUrl } from "./media-proxy.ts";
import type { RemotePlaylist } from "./import-playlist";
import type {
  AlbumDetailPayload,
  AlbumMeta,
  ArtistDetailPayload,
  ArtistMeta,
  AudioResolution,
  SongMeta,
} from "@/types/music";

const QQ_MUSICU_URL = "https://u.y.qq.com/cgi-bin/musicu.fcg";
const QQ_HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  Referer: "https://y.qq.com/",
  Origin: "https://y.qq.com",
};

function extractQqUin(cookie: string): string {
  const m = cookie.match(/(?:^|;\s*)(?:uin|p_uin)=o?0*(\d+)/);
  return m?.[1] || "0";
}

function parseQqSong(s: Record<string, unknown>): SongMeta {
  const singers = (s.singer || s.singers || []) as Array<{ name?: string }>;
  const album = (s.album || {}) as { mid?: string; name?: string };
  const albumMid = album.mid || String(s.albummid || s.albumMid || "");
  const cover = albumMid
    ? `https://y.gtimg.cn/music/photo_new/T002R500x500M000${albumMid}.jpg`
    : "";
  return {
    id: `qq:${String(s.mid)}`,
    name: String(s.name || s.title || s.songname || ""),
    artists: singers.map((a) => a.name || "").filter(Boolean).join(" / "),
    album: String(album.name || s.albumname || ""),
    cover,
    coverProxy: cover ? `/api/cover-proxy?url=${encodeURIComponent(cover)}` : "",
    duration: Number(s.interval || 0) * 1000,
    source: "qq" as const,
    playableHint: true,
  };
}

type QqSearchBody = {
  song?: { list?: Array<Record<string, unknown>> };
  singer?: { list?: Array<Record<string, unknown>> };
  album?: { list?: Array<Record<string, unknown>> };
};

const QQ_SEARCH_INTERVAL = 150;
const QQ_SEARCH_TIMEOUT = 5000;
let qqSearchQueue: Promise<unknown> = Promise.resolve();
let lastQqSearchAt = 0;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function scheduleQqSearch<T>(task: () => Promise<T>): Promise<T> {
  const run = qqSearchQueue.then(async () => {
    const wait = lastQqSearchAt + QQ_SEARCH_INTERVAL - Date.now();
    if (wait > 0) await sleep(wait);
    try {
      return await task();
    } finally {
      lastQqSearchAt = Date.now();
    }
  });
  qqSearchQueue = run.catch(() => undefined);
  return run;
}

type QqSearchPart = { key: string; searchType: number; limit: number };
type QqPartResponse = { code: number; body?: QqSearchBody };

// 将多个搜索类型合并到同一次 musicu.fcg 请求，避免串行排队拖慢搜索
async function qqSearchParts(
  keyword: string,
  page: number,
  parts: QqSearchPart[],
  signal?: AbortSignal
): Promise<Record<string, QqPartResponse>> {
  return scheduleQqSearch(async () => {
    if (signal?.aborted) throw new DOMException("搜索已取消", "AbortError");
    const payload: Record<string, unknown> = { comm: { ct: 19, cv: 1859, uin: "0" } };
    parts.forEach((part, index) => {
      payload[`req_${index + 1}`] = {
        method: "DoSearchForQQMusicDesktop",
        module: "music.search.SearchCgiService",
        param: {
          num_per_page: part.limit,
          page_num: page,
          query: keyword,
          search_type: part.searchType,
        },
      };
    });
    const timeoutSignal = AbortSignal.timeout(QQ_SEARCH_TIMEOUT);
    const fetchSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
    const resp = await fetch(QQ_MUSICU_URL, {
      method: "POST",
      headers: { ...QQ_HEADERS, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      cache: "no-store",
      signal: fetchSignal,
    });
    if (!resp.ok) throw new Error(`QQ 搜索请求失败: ${resp.status}`);
    const data = (await resp.json()) as Record<
      string,
      { code?: number; data?: { body?: QqSearchBody } } | undefined
    >;
    const results: Record<string, QqPartResponse> = {};
    const codes = parts.map((part, index) => {
      const node = data[`req_${index + 1}`];
      const code = node?.code ?? -1;
      results[part.key] = { code, body: node?.data?.body };
      return code;
    });
    if (!codes.some((code) => code === 0)) {
      throw new Error(`QQ 搜索返回异常: ${codes.join(",") || "unknown"}`);
    }
    return results;
  });
}

function parseQqSongs(body?: QqSearchBody): SongMeta[] {
  return (body?.song?.list || []).filter((s) => Boolean(s.mid)).map(parseQqSong);
}

function parseQqArtists(body?: QqSearchBody): ArtistMeta[] {
  return (body?.singer?.list || [])
    .filter((a) => Boolean(a.singerMID))
    .map((a) => {
      const mid = String(a.singerMID);
      const avatar = String(a.singerPic || "").replace(/^http:\/\//i, "https://");
      return {
        id: `qq:${mid}`,
        name: String(a.singerName || ""),
        avatar,
        avatarProxy: avatar ? `/api/cover-proxy?url=${encodeURIComponent(avatar)}` : "",
        albumSize: Number(a.albumNum || 0),
        musicSize: Number(a.songNum || 0),
        source: "qq" as const,
      };
    });
}

function parseQqAlbums(body?: QqSearchBody): AlbumMeta[] {
  return (body?.album?.list || [])
    .filter((a) => Boolean(a.albumMID))
    .map((a) => {
      const mid = String(a.albumMID);
      const cover = `https://y.gtimg.cn/music/photo_new/T002R500x500M000${mid}.jpg`;
      const publishTime = Date.parse(String(a.publicTime || ""));
      return {
        id: `qq:${mid}`,
        name: String(a.albumName || ""),
        artistName: String(a.singerName || ""),
        artistId: a.singerMID ? `qq:${String(a.singerMID)}` : "",
        cover,
        coverProxy: `/api/cover-proxy?url=${encodeURIComponent(cover)}`,
        publishTime: Number.isFinite(publishTime) ? publishTime : 0,
        size: Number(a.song_count || 0),
        source: "qq" as const,
      };
    });
}

export interface QqSearchBatch {
  songs: SongMeta[];
  artists: ArtistMeta[];
  albums: AlbumMeta[];
  failed: Array<"songs" | "artists" | "albums">;
}

export async function searchQq(
  keyword: string,
  page: number,
  limits: { songs: number; artists: number; albums: number },
  signal?: AbortSignal
): Promise<QqSearchBatch> {
  const parts: QqSearchPart[] = [];
  if (limits.songs > 0) parts.push({ key: "songs", searchType: 0, limit: limits.songs });
  if (page === 1 && limits.artists > 0) parts.push({ key: "artists", searchType: 1, limit: limits.artists });
  if (page === 1 && limits.albums > 0) parts.push({ key: "albums", searchType: 2, limit: limits.albums });
  if (parts.length === 0) return { songs: [], artists: [], albums: [], failed: [] };

  const results = await qqSearchParts(keyword, page, parts, signal);
  const failed: QqSearchBatch["failed"] = [];
  const songs: SongMeta[] = [];
  const artists: ArtistMeta[] = [];
  const albums: AlbumMeta[] = [];
  const songRes = results.songs;
  if (songRes) {
    if (songRes.code === 0) songs.push(...parseQqSongs(songRes.body));
    else failed.push("songs");
  }
  const artistRes = results.artists;
  if (artistRes) {
    if (artistRes.code === 0) artists.push(...parseQqArtists(artistRes.body));
    else failed.push("artists");
  }
  const albumRes = results.albums;
  if (albumRes) {
    if (albumRes.code === 0) albums.push(...parseQqAlbums(albumRes.body));
    else failed.push("albums");
  }
  return { songs, artists, albums, failed };
}

export async function searchQqSongs(keyword: string, limit = 10, page = 1): Promise<SongMeta[]> {
  if (limit <= 0) return [];
  const res = await qqSearchParts(keyword, page, [{ key: "songs", searchType: 0, limit }]);
  return parseQqSongs(res.songs?.body);
}

export async function searchQqArtists(keyword: string, limit = 3, page = 1): Promise<ArtistMeta[]> {
  if (limit <= 0) return [];
  const res = await qqSearchParts(keyword, page, [{ key: "artists", searchType: 1, limit }]);
  return parseQqArtists(res.artists?.body);
}

export async function searchQqAlbums(keyword: string, limit = 4, page = 1): Promise<AlbumMeta[]> {
  if (limit <= 0) return [];
  const res = await qqSearchParts(keyword, page, [{ key: "albums", searchType: 2, limit }]);
  return parseQqAlbums(res.albums?.body);
}

function qqMusicPost(payload: Record<string, unknown>) {
  return fetch(QQ_MUSICU_URL, {
    method: "POST",
    headers: { ...QQ_HEADERS, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    cache: "no-store",
  }).then((resp) => {
    if (!resp.ok) throw new Error(`QQ 接口请求失败: ${resp.status}`);
    return resp.json();
  });
}

function stripQqPrefix(raw: string): string {
  return raw.startsWith("qq:") ? raw.slice(3) : raw;
}

export async function getQqArtistDetail(rawId: string): Promise<ArtistDetailPayload | null> {
  const mid = stripQqPrefix(rawId);
  if (!mid) return null;
  try {
    const [detail, albumsResp] = await Promise.all([
      qqMusicPost({
        comm: { ct: 24, cv: 0 },
        req_1: {
          module: "music.web_singer_info_svr",
          method: "get_singer_detail_info",
          param: { singermid: mid, number: 30, sin: 0 },
        },
      }) as Promise<{
        req_1?: {
          code?: number;
          data?: {
            songlist?: Array<Record<string, unknown>>;
            singer_info?: { id?: number; mid?: string; name?: string };
            total_album?: number;
            total_song?: number;
          };
        };
      }>,
      fetch(
        `https://c.y.qq.com/v8/fcg-bin/fcg_v8_singer_album.fcg?singermid=${encodeURIComponent(
          mid
        )}&format=json&inCharset=utf8&outCharset=utf-8&notice=0&platform=h5&needNewCode=1&order=time&begin=0&num=12`,
        { headers: { "User-Agent": QQ_HEADERS["User-Agent"], Referer: QQ_HEADERS.Referer }, cache: "no-store" }
      )
        .then((resp) => (resp.ok ? resp.json() : null))
        .catch(() => null) as Promise<{
        data?: { list?: Array<Record<string, unknown>> };
      } | null>,
    ]);
    const req = detail.req_1;
    if (req?.code !== 0 || !req.data?.singer_info) return null;
    const info = req.data.singer_info;
    const avatar = `https://y.gtimg.cn/music/photo_new/T001R300x300M000${String(info.mid || mid)}.jpg`;
    const hotSongs = (req.data.songlist || []).slice(0, 30).map(parseQqSong).filter((song) => song.id !== "qq:");
    const albums: AlbumMeta[] = (albumsResp?.data?.list || [])
      .filter((al) => Boolean(al.albumMID))
      .map((al) => {
        const albumMid = String(al.albumMID);
        const cover = `https://y.gtimg.cn/music/photo_new/T002R500x500M000${albumMid}.jpg`;
        const publishTime = Date.parse(String(al.pubTime || ""));
        const latest = (al.latest_song || {}) as { song_count?: number };
        return {
          id: `qq:${albumMid}`,
          name: String(al.albumName || ""),
          artistName: String(al.singerName || info.name || ""),
          artistId: al.singerMID ? `qq:${String(al.singerMID)}` : `qq:${String(info.mid || mid)}`,
          cover,
          coverProxy: `/api/cover-proxy?url=${encodeURIComponent(cover)}`,
          publishTime: Number.isFinite(publishTime) ? publishTime : 0,
          size: Number(latest.song_count || 0),
          source: "qq" as const,
        };
      });
    return {
      artist: {
        id: `qq:${String(info.mid || mid)}`,
        name: String(info.name || ""),
        avatar,
        avatarProxy: `/api/cover-proxy?url=${encodeURIComponent(avatar)}`,
        albumSize: Number(req.data.total_album || albums.length),
        musicSize: Number(req.data.total_song || hotSongs.length),
        source: "qq",
      },
      hotSongs,
      albums,
    };
  } catch {
    return null;
  }
}

export async function getQqAlbumDetail(rawId: string): Promise<AlbumDetailPayload | null> {
  const mid = stripQqPrefix(rawId);
  if (!mid) return null;
  try {
    const [infoResp, songsResp] = await Promise.all([
      qqMusicPost({
        comm: { ct: 24, cv: 0 },
        req_1: {
          module: "music.musichallAlbum.AlbumInfoServer",
          method: "GetAlbumDetail",
          param: { albummid: mid },
        },
      }) as Promise<{
        req_1?: {
          code?: number;
          data?: {
            basicInfo?: {
              albumMid?: string;
              albumName?: string;
              publishDate?: string;
              desc?: string;
            };
            singer?: { singerList?: Array<{ mid?: string; name?: string }> };
          };
        };
      }>,
      qqMusicPost({
        comm: { ct: 24, cv: 0 },
        req_1: {
          module: "music.musichallAlbum.AlbumSongList",
          method: "GetAlbumSongList",
          param: { albummid: mid, begin: 0, num: 100 },
        },
      }) as Promise<{
        req_1?: {
          code?: number;
          data?: { songList?: Array<{ songInfo?: Record<string, unknown> }> };
        };
      }>,
    ]);
    const info = infoResp.req_1;
    const basic = info?.data?.basicInfo;
    if (info?.code !== 0 || !basic) return null;
    const singers = info.data?.singer?.singerList || [];
    const artistName = singers.map((s) => s.name || "").filter(Boolean).join(" / ");
    const artistMid = singers[0]?.mid || "";
    const cover = `https://y.gtimg.cn/music/photo_new/T002R500x500M000${String(basic.albumMid || mid)}.jpg`;
    const publishTime = Date.parse(String(basic.publishDate || ""));
    const songs = (songsResp.req_1?.data?.songList || [])
      .map((item) => item.songInfo)
      .filter((song): song is Record<string, unknown> => Boolean(song?.mid))
      .map(parseQqSong);
    return {
      album: {
        id: `qq:${String(basic.albumMid || mid)}`,
        name: String(basic.albumName || ""),
        artistName,
        artistId: artistMid ? `qq:${artistMid}` : "",
        cover,
        coverProxy: `/api/cover-proxy?url=${encodeURIComponent(cover)}`,
        publishTime: Number.isFinite(publishTime) ? publishTime : 0,
        size: songs.length,
        description: String(basic.desc || ""),
        source: "qq",
      },
      songs,
    };
  } catch {
    return null;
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

export async function resolveQqAudioUrl(songMid: string, userCookie?: string): Promise<AudioResolution> {
  try {
    const uin = userCookie ? extractQqUin(userCookie) : "0";
    const payload = {
      req_0: {
        module: "vkey.GetVkeyServer",
        method: "CgiGetVkey",
        param: {
          guid: "10000",
          songmid: [songMid],
          songtype: [0],
          uin,
          loginflag: 1,
          platform: "20",
        },
      },
    };
    const headers: Record<string, string> = {
      ...QQ_HEADERS,
      "Content-Type": "application/json",
    };
    if (userCookie) headers.Cookie = userCookie;

    const resp = await fetch(QQ_MUSICU_URL, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      cache: "no-store",
    });
    const data = (await resp.json()) as {
      req_0?: { data?: { midurlinfo?: Array<{ purl?: string }>; sip?: string[] } };
    };
    const purl = data.req_0?.data?.midurlinfo?.[0]?.purl || "";
    const sip = data.req_0?.data?.sip;
    const urls = new Set<string>();
    if (purl) {
      for (const server of sip?.length ? sip : ["https://ws.stream.qqmusic.qq.com/"]) {
        const base = mediaUrl(server, "audio");
        if (!base || !isQqAudioHost(base.hostname) || !URL.canParse(purl, base)) continue;
        const url = mediaUrl(new URL(purl, base).href, "audio");
        if (url && isQqAudioHost(url.hostname)) urls.add(url.href);
        if (urls.size === 2) break;
      }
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
    message: "找不到对应音源",
  };
}

export function verifyQqCookie(cookie: string): { uid: string; nickname: string } | null {
  const uin = extractQqUin(cookie);
  const hasKey = /(?:qqmusic_key|qm_keyst|p_skey)=[^;\s]+/.test(cookie);
  if (!uin || uin === "0" || !hasKey) return null;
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
      const sigResp = await fetch(checkSigUrl, {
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
            state: "state",
            switch: "",
            from_ptlogin: "1",
            src: "1",
            update_auth: "1",
            openapi: "80901010_1030",
            g_tk: String(gTk),
            auth_time: String(Date.now()),
            ui: "979D48F3-6CE2-4E9B-9E3A-000000000000",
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
          const codeMatch = loc.match(/[?&]code=([^&]+)/);
          console.log("[QQ:QrLogin] OAuth authorize 完成", { hasCode: Boolean(codeMatch?.[1]) });
          if (codeMatch?.[1]) {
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
                  param: { code: codeMatch[1] },
                },
              }),
              cache: "no-store",
            });
            Object.assign(jar, parseSetCookies(loginResp));
            console.log("[QQ:QrLogin] QQMusic LoginServer 完成", {
              hasMusicKey: Boolean(jar.qqmusic_key || jar.qm_keyst),
            });
          }
        } catch (err) {
          console.warn("[QQ:QrLogin] OAuth 二次换票异常，保留基础 QQ 会话 Cookie", err);
        }
      }

      const finalCookie = formatCookieMap(jar);
      const uid = extractQqUin(finalCookie);
      if (finalCookie && uid !== "0") {
        return {
          code: 803,
          message: "授权成功",
          cookie: finalCookie,
          uid,
          nickname: nickname || `QQ音乐_${uid}`,
        };
      }
      return { code: -1, message: "未获取到有效 QQ 会话 Cookie" };
    }

    return { code: -1, message: msg || "等待扫码" };
  } catch {
    return { code: -1, message: "轮询异常" };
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

  console.log("[QQ:Sync] 发现歌单数:", dissList.length);
  const results: RemotePlaylist[] = [];

  for (const pl of dissList.slice(0, maxPlaylists)) {
    try {
      const detailUrl = `https://c.y.qq.com/qzone/fcg-bin/fcg_ucc_getcdinfo_byids_cp.fcg?type=1&json=1&utf8=1&onlysong=0&disstid=${encodeURIComponent(
        pl.id
      )}&format=json&inCharset=utf8&outCharset=utf-8&platform=yqq.json&needNewCode=0`;
      const detailResp = await fetch(detailUrl, { headers, cache: "no-store" });
      const detailData = (await detailResp.json()) as {
        cdlist?: Array<{
          dissname?: string;
          logo?: string;
          songlist?: Array<{
            songmid?: string;
            mid?: string;
            songname?: string;
            name?: string;
            albummid?: string;
            albumname?: string;
            interval?: number;
            singer?: Array<{ name?: string }>;
          }>;
        }>;
      };

      const cd = detailData.cdlist?.[0];
      const rawSongs = (cd?.songlist || []).slice(0, 40);
      const songs: SongMeta[] = rawSongs
        .filter((s) => Boolean(s.songmid || s.mid))
        .map((s) => {
          const mid = String(s.songmid || s.mid);
          const albumMid = s.albummid || "";
          const cover = albumMid
            ? `https://y.gtimg.cn/music/photo_new/T002R500x500M000${albumMid}.jpg`
            : "";
          return {
            id: `qq:${mid}`,
            name: String(s.songname || s.name || ""),
            artists: (s.singer || []).map((a) => a.name || "").filter(Boolean).join(" / "),
            album: String(s.albumname || ""),
            cover,
            coverProxy: cover ? `/api/cover-proxy?url=${encodeURIComponent(cover)}` : "",
            duration: Number(s.interval || 0) * 1000,
            source: "qq" as const,
            playableHint: true,
          };
        });

      results.push({
        id: String(pl.id),
        name: cd?.dissname || pl.name,
        cover: ((cd?.logo || pl.cover || "").replace(/^http:\/\//i, "https://")),
        songs,
      });
    } catch (err) {
      console.warn("[QQ:Sync] 拉取歌单详情失败:", pl.id, err);
    }
  }

  return results;
}
