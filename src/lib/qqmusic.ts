import { findEdition } from "./recording.ts";
import { parseLrc } from "./lyrics-text.ts";
import { isQqAudioHost, mediaUrl } from "./media-proxy.ts";
import { detectQqRestriction } from "./playback-restriction.ts";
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
  const musicId = cookie.match(/(?:^|;\s*)qqmusic_uin=o?0*(\d+)/);
  if (musicId) return musicId[1];
  const m = cookie.match(/(?:^|;\s*)(?:uin|p_uin)=o?0*(\d+)/);
  return m?.[1] || "0";
}

// 公开联想接口不带用户凭据，只提供首屏。批量补全封面、时长和歌手编号。
async function suggestedSongs(keyword: string, limit: number, catalog: QqSearchBody, signal?: AbortSignal) {
  const params = new URLSearchParams({ key: keyword, format: "json", platform: "yqq.json" });
  const response = await fetch("https://c.y.qq.com/splcloud/fcgi-bin/smartbox_new.fcg?" + params, {
    headers: QQ_HEADERS, cache: "no-store", redirect: "error",
    signal: AbortSignal.any([AbortSignal.timeout(2500), ...(signal ? [signal] : [])]),
  });
  if (!response.ok) return [];
  type Suggestion = { mid: string; name: string; singer?: string; pic?: string };
  type Group = { itemlist?: Suggestion[] };
  const data = await response.json() as { data?: { song?: Group; singer?: Group; album?: Group } };
  const valid = (row: Suggestion) => row.name && row.mid && /^[a-z0-9]+$/i.test(row.mid);
  catalog.singer = { list: data.data?.singer?.itemlist?.filter(valid).map(row => ({
    singerMID: row.mid, singerName: row.name, singerPic: row.pic,
  })) };
  catalog.album = { list: data.data?.album?.itemlist?.filter(valid).map(row => ({
    albumMID: row.mid, albumName: row.name, singerName: row.singer,
  })) };
  const rows = (data.data?.song?.itemlist ?? []).filter(valid).slice(0, Math.min(limit, 8));
  if (!rows.length) return [];
  const requests = Object.fromEntries(rows.map(({mid}, i) => ["req_" + i, {
    module: "music.pf_song_detail_svr", method: "get_song_detail_yqq",
    param: { song_type: 0, song_mid: mid, song_id: "0" },
  }]));
  const details = await qqMusicPost({ comm: { ct: 24, cv: 0 }, ...requests },
    AbortSignal.any([AbortSignal.timeout(1800), ...(signal ? [signal] : [])])).catch(() => null);
  signal?.throwIfAborted();
  return rows.map((row, i) => {
    const track = details?.["req_" + i]?.data?.track_info;
    return parseQqSong(track?.mid === row.mid ? track : {
      mid: row.mid, name: row.name, singer: [{ name: row.singer }],
    });
  });
}

async function fallbackSongs(keyword: string, limit: number, page: number, catalog: QqSearchBody, cookie?: string, signal?: AbortSignal): Promise<SongMeta[]> {
  try {
    // QQ 桌面搜索按固定页长请求，前端的聚合搜索只显示其中一部分。
    const size = 20;
    const start = (page - 1) * limit;
    const first = Math.floor(start / size);
    const count = Math.ceil((start % size + limit) / size);
    const pages = await Promise.all(Array.from({length: count}, async (_, i) => {
      const data = await musicRpc<{body?:{song?:{list?:QqListSong[]}}}>(
        "music.search.SearchCgiService", "DoSearchForQQMusicDesktop",
        { query: keyword, search_type: 0, num_per_page: size, page_num: first + i + 1 }, cookie, 5000, signal
      );
      return data.body?.song?.list ?? [];
    }));
    const rows = pages.flat().slice(start % size, start % size + limit);
    const songs = qqSongs(rows);
    if (songs.length) return songs;
  } catch {
    // 桌面搜索可能拒绝匿名请求，继续尝试 QQ 的公开网页搜索。
  }
  signal?.throwIfAborted();
  if (page === 1) {
    const suggestions = await suggestedSongs(keyword, limit, catalog, signal).catch(() => []);
    signal?.throwIfAborted();
    if (suggestions.length) return suggestions;
  }
  const params = new URLSearchParams({
    w:keyword, format:"json", p:String(page), n:String(limit), platform:"yqq.json",
  });
  const response = await fetch("https://c.y.qq.com/soso/fcgi-bin/client_search_cp?" + params, {
    headers:QQ_HEADERS, cache:"no-store", signal:signal ? AbortSignal.any([signal, AbortSignal.timeout(4500)]) : AbortSignal.timeout(4500),
  });
  const result = await response.json() as {data?:{song?:{list?:QqListSong[]}}};
  if (!response.ok || !result.data?.song?.list) throw Error("QQ 搜索不可用");
  return qqSongs(result.data.song.list).slice(0,limit);
}

function parseQqSong(s: Record<string, unknown>): SongMeta {
  const singers = (s.singer || s.singers || []) as Array<{ mid?: string; name?: string }>;
  const album = (s.album || {}) as { mid?: string; name?: string };
  const albumMid = album.mid || String(s.albummid || s.albumMid || "");
  const cover = albumMid
    ? `https://y.gtimg.cn/music/photo_new/T002R500x500M000${albumMid}.jpg`
    : "";
  return {
    id: `qq:${String(s.mid)}`,
    name: String(s.name || s.title || s.songname || ""),
    artistLinks: singers.filter(a => a.name).map(a => ({ id: a.mid ? "qq:" + a.mid : "", name: a.name! })),
    albumId: albumMid ? "qq:" + albumMid : undefined,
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

// 将多种搜索合并到一次 musicu.fcg 请求中，减少串行等待。
async function qqSearchParts(
  keyword: string,
  page: number,
  parts: QqSearchPart[],
  signal?: AbortSignal, cookie?: string
): Promise<Record<string, QqPartResponse>> {
  return scheduleQqSearch(async () => {
    if (signal?.aborted) throw new DOMException("搜索已取消", "AbortError");
    const session = musicSession(cookie);
    const payload: Record<string, unknown> = { comm: { ct: 19, cv: 1859, uin: session?.uin ?? "0" } };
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
      headers: { ...QQ_HEADERS, "Content-Type": "application/json", ...(session ? {Cookie: musicCookie(session)} : {}) },
      redirect: "error",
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
  return qqSongs(body?.song?.list || []);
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
  signal?: AbortSignal, cookie?: string
): Promise<QqSearchBatch> {
  const parts: QqSearchPart[] = [];
  if (limits.songs > 0) parts.push({ key: "songs", searchType: 0, limit: limits.songs });
  if (limits.artists > 0) parts.push({ key: "artists", searchType: 1, limit: limits.artists });
  if (limits.albums > 0) parts.push({ key: "albums", searchType: 2, limit: limits.albums });
  if (parts.length === 0) return { songs: [], artists: [], albums: [], failed: [] };

  let results: Record<string, QqPartResponse>;
  try {
    results = await qqSearchParts(keyword, page, parts, signal, cookie);
  } catch (error) {
    if ((!limits.songs && page !== 1) || signal?.aborted) throw error;
    results = Object.fromEntries(parts.map(part => [part.key, { code: -1 }]));
  }
  const failed: QqSearchBatch["failed"] = [];
  const songs: SongMeta[] = [];
  const artists: ArtistMeta[] = [];
  const albums: AlbumMeta[] = [];
  const catalog: QqSearchBody = {};
  const songRes = results.songs;
  if (songRes) {
    if (songRes.code === 0) songs.push(...parseQqSongs(songRes.body));
    if (!songs.length) {
      try {
        songs.push(...await fallbackSongs(keyword, limits.songs, page, catalog, cookie, signal));
      } catch (error) {
        if (signal?.aborted || (!Object.values(results).some(r => r.code === 0) &&
          !catalog.singer?.list?.length && !catalog.album?.list?.length)) throw error;
        if (songRes.code !== 0) failed.push("songs");
      }
    }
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
  if (page === 1 && !songRes && ((artistRes && !artists.length) || (albumRes && !albums.length))) {
    await suggestedSongs(keyword, 0, catalog, signal).catch(() => undefined);
    signal?.throwIfAborted();
  }
  if (!artists.length && results.artists) artists.push(...parseQqArtists(catalog).slice(0, limits.artists));
  if (!albums.length && results.albums) albums.push(...parseQqAlbums(catalog).slice(0, limits.albums));
  return { songs, artists, albums, failed: failed.filter(key => !({songs, artists, albums})[key].length) };
}

export async function searchQqSongs(keyword: string, limit = 10, page = 1): Promise<SongMeta[]> {
  if (limit <= 0) return [];
  return (await searchQq(keyword, page, {songs:limit, artists:0, albums:0})).songs;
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

function qqMusicPost(payload: Record<string, unknown>, signal?: AbortSignal) {
  return fetch(QQ_MUSICU_URL, {
    method: "POST",
    headers: { ...QQ_HEADERS, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
    cache: "no-store",
  }).then((resp) => {
    if (!resp.ok) throw new Error(`QQ 接口请求失败: ${resp.status}`);
    return resp.json();
  });
}

function stripQqPrefix(raw: string): string {
  return raw.startsWith("qq:") ? raw.slice(3) : raw;
}

export async function getQqArtistAlbums(artistId: string, offset = 0, limit = 12) {
  const mid = stripQqPrefix(artistId);
  const response = await fetch(
    `https://c.y.qq.com/v8/fcg-bin/fcg_v8_singer_album.fcg?singermid=${encodeURIComponent(
      mid
    )}&format=json&inCharset=utf8&outCharset=utf-8&notice=0&platform=h5&needNewCode=1&order=time&begin=${offset}&num=${limit}`,
    { headers: { "User-Agent": QQ_HEADERS["User-Agent"], Referer: QQ_HEADERS.Referer }, cache: "no-store" }
  );
  if (!response.ok) throw new Error("Album request failed");
  const data = await response.json();
  const rows: Record<string, unknown>[] = data.data?.list;
  if (!Array.isArray(rows)) throw new Error("Invalid album response");
  const albums: AlbumMeta[] = rows
    .filter((al) => Boolean(al.albumMID))
    .map((al) => {
      const albumMid = String(al.albumMID);
      const cover = `https://y.gtimg.cn/music/photo_new/T002R500x500M000${albumMid}.jpg`;
      const publishTime = Date.parse(String(al.pubTime || ""));
      const latest = (al.latest_song || {}) as { song_count?: number };
      return {
        id: `qq:${albumMid}`,
        name: String(al.albumName || ""),
        artistName: String(al.singerName || ""),
        artistId: al.singerMID ? `qq:${String(al.singerMID)}` : `qq:${String(mid)}`,
        cover,
        coverProxy: `/api/cover-proxy?url=${encodeURIComponent(cover)}`,
        publishTime: Number.isFinite(publishTime) ? publishTime : 0,
        size: Number(latest.song_count || 0),
        source: "qq" as const,
      };
    });
  const next = offset + rows.length;
  const more = data.data.total != null ? next < Number(data.data.total) : rows.length === limit;
  return { albums, nextAlbumOffset: rows.length && more ? next : null };
}

export async function getQqArtistDetail(rawId: string): Promise<ArtistDetailPayload | null> {
  const mid = stripQqPrefix(rawId);
  if (!mid) return null;
  try {
    const [detail, page] = await Promise.all([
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
      getQqArtistAlbums(rawId).catch(() => ({ albums: [], nextAlbumOffset: 0 })),
    ]);
    const req = detail.req_1;
    if (req?.code !== 0 || !req.data?.singer_info) return null;
    const info = req.data.singer_info;
    const avatar = `https://y.gtimg.cn/music/photo_new/T001R300x300M000${String(info.mid || mid)}.jpg`;
    const hotSongs = (req.data.songlist || []).slice(0, 30).map(parseQqSong).filter((song) => song.id !== "qq:");
    const { albums, nextAlbumOffset } = page;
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
      nextAlbumOffset,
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
      .map(item => {
        const song = parseQqSong(item);
        song.albumId ||= "qq:" + (basic.albumMid || mid);
        song.album ||= basic.albumName || "";
        return song;
      });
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

export async function getQqLyrics(songMid: string): Promise<{ lrc: string; tlyric: string; roma?: string }> {
  // 播放页接口同时提供原文和译文，非加密 LRC 仍使用 Base64 编码。
  try {
    const data = await musicRpc<{ lyric?: string; trans?: string; roma?: string }>(
      "music.musichallSong.PlayLyricInfo",
      "GetPlayLyricInfo",
      { songMID: songMid, songID: 0, crypt: 0, qrc: 0, trans: 1, roma: 1, type: 0 }
    );
    const lrc = Buffer.from(data.lyric || "", "base64").toString("utf8");
    if (parseLrc(lrc).length) {
      const tlyric = Buffer.from(data.trans || "", "base64").toString("utf8");
      const raw = typeof data.roma === "string" ? data.roma : "";
      const roma = raw.trimStart().startsWith("[") ? raw : Buffer.from(raw, "base64").toString("utf8");
      return { lrc, tlyric, roma };
    }
  } catch {
    // 新接口不可用时继续尝试旧版歌词接口。
  }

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

function musicCookie({uin,key}: {uin:string;key:string}) {
  return formatCookieMap({ uin, qqmusic_uin:uin, qm_keyst:key, qqmusic_key:key });
}

class QqRpcError extends Error {
  readonly code: number;
  readonly fileResult?: number;

  constructor(code: number, fileResult?: number) {
    super("QQ 音乐请求失败");
    this.code = code;
    this.fileResult = fileResult;
  }
}

async function musicRpc<T>(module: string, method: string, param: object, cookie?: string, timeout = 5000, signal?: AbortSignal) {
  const session = musicSession(cookie);
  const comm = module === "music.search.SearchCgiService" ? { ct:19, cv:1859, uin:session?.uin || "0", format:"json" } : session ? {
    ct: 11, cv: 14090008, v: 14090008, chid: "10003505", tmeAppID: "qqmusic",
    qq: session.uin, authst: session.key, tmeLoginType: 2,
  } : { ct: 24, cv: 0 };
  const headers: Record<string,string> = { ...QQ_HEADERS, "Content-Type":"application/json" };
  if (session) headers.Cookie = musicCookie(session);
  const response = await fetch(QQ_MUSICU_URL, {
    method: "POST", headers, body: JSON.stringify({ comm, req_0: { module, method, param } }),
    cache: "no-store", redirect: "error", signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeout)]) : AbortSignal.timeout(timeout),
  });
  const result = await response.json() as { code?:number; req_0?:{ code?:number; subcode?:number; data?:T & { retcode?: number } } };
  const reply = result.req_0;
  if (!response.ok) throw Error("QQ 音乐请求失败");
  if (result.code || reply?.code || reply?.subcode || !reply?.data) {
    const file = (reply?.data as PlaybackReply | undefined)?.midurlinfo?.[0];
    throw new QqRpcError(result.code || reply?.code || reply?.subcode || 0, file?.result || reply?.data?.retcode);
  }
  return reply.data;
}

type PlaybackReply = { midurlinfo?: { songmid?: string; purl?: string; result?: number }[]; sip?: string[] };

// 授权状态只由登录接口确认，播放接口的 104003 本身不能证明会员或登录状态。
export async function checkQqSession(cookie: string, signal?: AbortSignal) {
  if (!musicSession(cookie)) return "invalid";
  try {
    const data = await musicRpc<{ code?: number }>(
      "music.UserInfo.userInfoServer", "GetLoginUserInfo", {}, cookie, 2500, signal
    );
    if (!data.code) return "valid";
    return [1000, 104400, 104401].includes(data.code) ? "invalid" : "unknown";
  } catch (error) {
    if (error instanceof QqRpcError && [1000, 104400, 104401].includes(error.code)) return "invalid";
    return "unknown";
  }
}

export function findQqEdition(track: Pick<SongMeta, "id" | "name" | "artists" | "duration">, cookie: string, signal: AbortSignal) {
  return findEdition(track,
    async query => (await searchQq(query, 1, { songs: 20, artists: 0, albums: 0 }, signal, cookie)).songs,
    song => resolveQqAudioUrl(stripQqPrefix(song.id), cookie, signal),
    signal);
}

type QqTrackDetailInfo = {
  mid?: string;
  songmid?: string;
  file?: { media_mid?: string };
  strMediaMid?: string;
  media_mid?: string;
  pay?: { pay_play?: number; pay_month?: number; pay_album?: number };
  action?: { switch?: number };
};

export async function resolveQqAudioUrl(songMid: string, userCookie?: string, signal?: AbortSignal): Promise<AudioResolution> {
  let catalog: AudioResolution["catalog"];
  let track: QqTrackDetailInfo | undefined;
  let upstreamCode: number | undefined;
  let requestFailed = false;
  try {
    const detail = await musicRpc<{ track_info?: QqTrackDetailInfo }>(
      "music.pf_song_detail_svr", "get_song_detail_yqq", { song_type:0, song_mid:songMid, song_id:"0" }, userCookie, 3000, signal
    ).catch(() => null);
    track = detail?.track_info;
    const meta = track && (track.mid || track.songmid) === songMid ? parseQqSong(track) : null;
    if (meta) catalog = { artistLinks: meta.artistLinks, albumId: meta.albumId };
    const media = (track?.mid || track?.songmid) === songMid
      ? track?.file?.media_mid || track?.strMediaMid || track?.media_mid || songMid : songMid;
    const session = musicSession(userCookie);
    const guid = String(Math.floor(1e9 + Math.random() * 9e9));
    const common = { guid, songmid:[songMid], songtype:[0], uin:session?.uin || "0" };
    const filename = ["M500" + songMid + media + ".mp3"];
    const urls = new Set<string>();
    // 先请求带媒体编号的标准 MP3，平台未提供时再请求默认格式。
    for (const explicit of [true, false]) {
      if (signal?.aborted) break;
      const data = await musicRpc<PlaybackReply>(
        session ? "music.vkey.GetVkey" : "vkey.GetVkeyServer",
        session ? "UrlGetVkey" : "CgiGetVkey",
        { ...common, ...(session ? {ctx:0} : {loginflag:1, platform:"20"}), ...(explicit ? {filename} : {}) },
        userCookie, 5000, signal
      ).catch(error => {
        requestFailed = true;
        if (error instanceof QqRpcError) upstreamCode ||= error.fileResult || error.code;
        return null;
      });
      const entries = data?.midurlinfo?.filter(item => !item.songmid || item.songmid === songMid);
      upstreamCode ||= entries?.find(item => item.result)?.result;
      const purl = entries?.find(item => item.purl)?.purl;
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
        catalog,
        audioUrl: `/api/audio-proxy?url=${encodeURIComponent(fullUrl)}`,
        backupAudioUrl: backup ? `/api/audio-proxy?url=${encodeURIComponent(backup)}` : undefined,
        rawCdnUrl: fullUrl,
        isFallback: false,
        message: "QQ 音乐直连音源",
      };
    }
  } catch {
    requestFailed = true;
  }
  const hasSession = Boolean(musicSession(userCookie));
  const sessionState = userCookie ? await checkQqSession(userCookie, signal) : undefined;
  const diagnosed = detectQqRestriction({
    pay: track?.pay,
    action: track?.action,
    hasSession,
    sessionState,
    requestFailed,
    upstreamCode,
    status: "unavailable",
  });
  return {
    playable: false,
    catalog,
    audioUrl: "",
    rawCdnUrl: "",
    isFallback: false,
    restriction: diagnosed.restriction,
    message: diagnosed.message,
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

/** 创建 QQ 音乐扫码会话，返回二维码图片和 qrsig。 */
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

/** 轮询扫码状态，授权成功后通过 OAuth 回调获取 Cookie。 */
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

      // 跟随 check_sig 获取 QQ 登录会话。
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

      // 通过 QQ 互联授权换取 QQ 音乐会话。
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
    return [{ ...parseQqSong({ ...row, mid }), playableHint: true }];
  });
}

async function qqListPages(id: string, cookie: string) {
  const size = 500;
  const songs = new Map<string,QqListSong>();
  let total = 0;
  let hasTotal = false;
  for (let offset = 0; ; offset += size) {
    const page = await musicRpc<{ songlist?: QqListSong[]; hasmore?: boolean | number; total_song_num?: number }>(
      "music.srfDissInfo.DissInfo", "CgiGetDiss",
      { disstid: id, dirid: 0, song_begin: offset, song_num: size, tag:true, userinfo:true, orderlist:true }, cookie
    );
    if (!Array.isArray(page.songlist)) throw Error("QQ 歌单不可用");
    hasTotal ||= page.total_song_num != null && Number.isFinite(Number(page.total_song_num));
    total = Math.max(total, Number(page.total_song_num || 0));
    const before = songs.size;
    for (const row of page.songlist) {
      const mid = row.mid || row.songmid;
      if (mid) songs.set(mid, row);
    }
    const more = page.hasmore == null ? offset + page.songlist.length < total : Number(page.hasmore) === 1;
    if (!more) return { songlist: [...songs.values()], total_song_num: total, complete: page.hasmore != null || hasTotal };
    if (songs.size === before) throw Error("QQ 歌单分页未推进");
  }
}

/** 读取 QQ 音乐自建歌单和「我喜欢」的曲目，供本地同步使用。 */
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
    results.push(await fetchQqPlaylist(pl, cookie));
  }

  return results;
}

export async function fetchQqPlaylist(playlist: Pick<RemotePlaylist, "id" | "name" | "cover">, cookie: string): Promise<RemotePlaylist> {
  try {
    const cd = await qqListPages(playlist.id, cookie).catch(async () => {
      const headers = { ...QQ_HEADERS, Cookie: cookie };
      const url = "https://c.y.qq.com/qzone/fcg-bin/fcg_ucc_getcdinfo_byids_cp.fcg?type=1&json=1&utf8=1&onlysong=0&format=json&platform=yqq.json&disstid=" + encodeURIComponent(playlist.id);
      const response = await fetch(url, { headers, cache: "no-store" });
      const data = await response.json() as { cdlist?: { songlist: QqListSong[]; total_song_num?: number; songnum?: number }[] };
      const list = data.cdlist?.[0];
      if (!response.ok || !Array.isArray(list?.songlist)) throw Error("QQ 歌单读取失败");
      return {
        songlist: list.songlist,
        total_song_num: Number(list.total_song_num ?? list.songnum ?? 0),
        complete: list.total_song_num != null && Number.isFinite(Number(list.total_song_num)),
      };
    });
    const songs = qqSongs(cd.songlist);
    return { ...playlist, songs, incomplete: !cd.complete || songs.length < cd.total_song_num };
  } catch {
    return { ...playlist, songs: [], incomplete: true };
  }
}
