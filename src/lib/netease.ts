import type { RemotePlaylist } from "./import-playlist";
import { detectNeteaseRestriction } from "./playback-restriction.ts";
import { findEdition } from "./recording.ts";
import crypto from "crypto";
import type {
  AlbumDetailPayload,
  AlbumMeta,
  ArtistDetailPayload,
  ArtistMeta,
  AudioResolution,
  SongMeta,
} from "@/types/music";

const CLOUDSEARCH_URL = "https://music.163.com/api/cloudsearch/pc";
const SONG_DETAIL_URL = "https://music.163.com/api/song/detail";
const LYRIC_URL = "https://music.163.com/api/song/lyric";
const PLAY_URL = "https://music.163.com/weapi/song/enhance/player/url/v1";

const NONCE = Buffer.from("0CoJUm6Qyw8W8jud", "utf-8");
const IV = Buffer.from("0102030405060708", "utf-8");
const PUBKEY_EXP = BigInt("0x010001");
const PUBKEY_MOD = BigInt(
  "0x00e0b509f6259df8642dbc35662901477df22677ec152b5ff68ace615bb7b725" +
    "152b3ab17a876aea8a5aa76d2e417629ec4ee341f56135fccf695280104e0312" +
    "ecbda92557c93870114af6c9d05c4f7f0c3685b7a46bee255932575cce10b424" +
    "d813cfe4875d3e82047b97ddef52741d546b8e289dc6935b3ece0462db0a22b8e7"
);

export const NETEASE_HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  Referer: "https://music.163.com/",
  "X-Real-IP": "116.25.146.177",
  "X-Forwarded-For": "116.25.146.177",
};

export const FEATURED_JP_SONGS: SongMeta[] = [
  { id: "496869422", name: "打上花火", artists: "Daoko / 米津玄師", album: "打上花火", cover: "", duration: 289000, fee: 0, playableHint: true },
  { id: "1459710910", name: "紅蓮華 (THE FIRST TAKE Studio Ver.)", artists: "LiSA", album: "紅蓮華 - From THE FIRST TAKE", cover: "", duration: 238000, fee: 0, playableHint: true },
  { id: "22817150", name: "secret base 〜君がくれたもの〜 (10 years after Ver.)", artists: "茅野愛衣 / 戸松遥 / 早見沙織", album: "ZONEトリビュート〜君がくれたもの〜", cover: "", duration: 352000, fee: 0, playableHint: true },
  { id: "3453847201", name: "群青 (5th ANNIVERSARY DOME LIVE)", artists: "YOASOBI", album: "YOASOBI DOME LIVE", cover: "", duration: 265000, fee: 8, playableHint: true },
  { id: "22781103", name: "小さな恋のうた", artists: "MONGOL800", album: "MESSAGE", cover: "", duration: 222000, fee: 0, playableHint: true },
  { id: "30569513", name: "オレンジ (Acoustic Ver.)", artists: "7!!", album: "オレンジ", cover: "", duration: 352000, fee: 0, playableHint: true },
  { id: "642186", name: "プラチナ", artists: "坂本真綾", album: "シングルコレクション+ ニコパチ", cover: "", duration: 250000, fee: 8, playableHint: true },
  { id: "1853505908", name: "unravel (TV Edit)", artists: "TK from 凛として時雨", album: "unravel", cover: "", duration: 90000, fee: 0, playableHint: true },
  { id: "426881506", name: "なんでもないや (movie ver.)", artists: "RADWIMPS", album: "君の名は。", cover: "", duration: 341891, fee: 1, playableHint: false },
  { id: "4940920", name: "Butter-Fly", artists: "和田光司", album: "DIGIMON HISTORY 1999-2006 All The Best", cover: "", duration: 258000, fee: 8, playableHint: true },
  { id: "657666", name: "残酷な天使のテーゼ", artists: "高橋洋子", album: "残酷な天使のテーゼ/FLY ME TO THE MOON", cover: "", duration: 245866, fee: 1, playableHint: false },
  { id: "29732992", name: "光るなら", artists: "Goose house", album: "光るなら", cover: "", duration: 254188, fee: 1, playableHint: false },
  { id: "426881487", name: "前前前世 (movie ver.)", artists: "RADWIMPS", album: "君の名は。", cover: "", duration: 284405, fee: 1, playableHint: false },
  { id: "1500151583", name: "夜に駆ける", artists: "YOASOBI", album: "THE BOOK", cover: "", duration: 258840, fee: 1, playableHint: false },
  { id: "22826401", name: "God knows...", artists: "平野綾", album: "Imaginary ENOZ featuring HARUHI", cover: "", duration: 279040, fee: 8, playableHint: true },
  { id: "718657", name: "青鳥 (ブルーバード)", artists: "いきものがかり", album: "My song Your song", cover: "", duration: 218453, fee: 1, playableHint: false },
];

let featuredHydrated = false;

function modPow(base: bigint, exp: bigint, mod: bigint): bigint {
  let result = 1n;
  let b = base % mod;
  let e = exp;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % mod;
    e >>= 1n;
    b = (b * b) % mod;
  }
  return result;
}

function aesEncrypt(text: string, key: Buffer): string {
  const cipher = crypto.createCipheriv("aes-128-cbc", key, IV);
  let enc = cipher.update(text, "utf-8", "base64");
  enc += cipher.final("base64");
  return enc;
}

function rsaEncrypt(secretKey: string): string {
  const revHex = Buffer.from(secretKey, "utf-8").reverse().toString("hex");
  const num = BigInt("0x" + revHex);
  const enc = modPow(num, PUBKEY_EXP, PUBKEY_MOD);
  return enc.toString(16).padStart(256, "0");
}

function buildWeapiPayload(payload: Record<string, unknown>): URLSearchParams {
  const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let secretKey = "";
  for (let i = 0; i < 16; i++) {
    secretKey += chars[crypto.randomInt(chars.length)];
  }
  const first = aesEncrypt(JSON.stringify(payload), NONCE);
  const params = aesEncrypt(first, Buffer.from(secretKey, "utf-8"));
  const encSecKey = rsaEncrypt(secretKey);
  return new URLSearchParams({ params, encSecKey });
}

function parseSongItem(s: Record<string, unknown>): SongMeta {
  const arList = (s.ar || s.artists || []) as Array<{ id?: number; name?: string }>;
  const artists = arList.map((a) => a.name || "").filter(Boolean).join(" / ");
  const al = (s.al || s.album || {}) as { id?: number; name?: string; picUrl?: string };
  const rawPic = String(al.picUrl || s.picUrl || "").replace(/^http:\/\//i, "https://");
  const tnsArr = Array.isArray(s.tns) ? (s.tns as string[]) : [];
  const fee = Number(s.fee ?? 0);
  return {
    id: String(s.id ?? ""),
    name: String(s.name ?? ""),
    tns: tnsArr[0] || "",
    artists,
    artistLinks: arList.filter(a => a.name).map(a => ({ id: a.id ? String(a.id) : "", name: a.name! })),
    albumId: al.id ? String(al.id) : undefined,
    album: String(al.name ?? ""),
    cover: rawPic,
    coverProxy: rawPic ? `/api/cover-proxy?url=${encodeURIComponent(rawPic)}` : "",
    duration: Number(s.dt || s.duration || 0),
    fee,
    playableHint: fee === 0 || fee === 8,
    source: "netease" as const,
  };
}

export async function getFeaturedSongs(count = 8): Promise<SongMeta[]> {
  if (!featuredHydrated) {
    await Promise.all(
      FEATURED_JP_SONGS.map(async (item) => {
        if (item.cover) return;
        try {
          const detail = await getSongDetail(item.id);
          if (detail?.cover) {
            item.cover = detail.cover;
            item.coverProxy = detail.coverProxy;
            if (detail.duration) item.duration = detail.duration;
            if (detail.album) item.album = detail.album;
          }
        } catch {
          // 单张封面加载失败不影响其余歌曲。
        }
      })
    );
    featuredHydrated = true;
  }
  const pool = FEATURED_JP_SONGS.map((s) => ({ ...s }));
  for (let i = pool.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.min(count, pool.length));
}

export async function searchArtists(keyword: string, limit = 4, page = 1): Promise<ArtistMeta[]> {
  const body = new URLSearchParams({ s: keyword, type: "100", limit: String(limit), offset: String((page - 1) * limit) });
  const resp = await fetch(CLOUDSEARCH_URL, {
    method: "POST",
    headers: { ...NETEASE_HEADERS, "Content-Type": "application/x-www-form-urlencoded" },
    body,
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!resp.ok) throw new Error(`网易云歌手搜索失败: ${resp.status}`);
  const data = (await resp.json()) as { result?: { artists?: Array<Record<string, unknown>> } };
  return (data.result?.artists || []).map((a) => {
    const pic = String(a.img1v1Url || a.picUrl || "").replace(/^http:\/\//i, "https://");
    const aliases = [...new Set([a.alias, a.alia, a.transNames, a.trans].flat()
      .filter((value): value is string => typeof value === "string" && !!value.trim()))];
    return {
      id: String(a.id ?? ""),
      name: String(a.name ?? ""),
      alias: aliases[0] || "",
      aliases,
      avatar: pic,
      avatarProxy: pic ? `/api/cover-proxy?url=${encodeURIComponent(pic)}` : "",
      albumSize: Number(a.albumSize || 0),
      musicSize: Number(a.musicSize || 0),
      source: "netease" as const,
    };
  });
}

export async function searchAlbums(keyword: string, limit = 5, page = 1): Promise<AlbumMeta[]> {
  const body = new URLSearchParams({ s: keyword, type: "10", limit: String(limit), offset: String((page - 1) * limit) });
  const resp = await fetch(CLOUDSEARCH_URL, {
    method: "POST",
    headers: { ...NETEASE_HEADERS, "Content-Type": "application/x-www-form-urlencoded" },
    body,
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!resp.ok) throw new Error(`网易云专辑搜索失败: ${resp.status}`);
  const data = (await resp.json()) as { result?: { albums?: Array<Record<string, unknown>> } };
  return (data.result?.albums || []).map((al) => {
    const pic = String(al.picUrl || "").replace(/^http:\/\//i, "https://");
    const artist = (al.artist || {}) as { id?: number; name?: string };
    return {
      id: String(al.id ?? ""),
      name: String(al.name ?? ""),
      artistName: String(artist.name || ""),
      artistId: artist.id ? String(artist.id) : "",
      cover: pic,
      coverProxy: pic ? `/api/cover-proxy?url=${encodeURIComponent(pic)}` : "",
      publishTime: Number(al.publishTime || 0),
      size: Number(al.size || 0),
      source: "netease" as const,
    };
  });
}

export async function getArtistAlbums(artistId: string, offset = 0, limit = 12) {
  const response = await fetch(`https://music.163.com/api/artist/albums/${encodeURIComponent(artistId)}?limit=${limit}&offset=${offset}`, {
    headers: NETEASE_HEADERS,
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Album request failed");
  const data = await response.json();
  const rows: Record<string, unknown>[] = data.hotAlbums;
  if (!Array.isArray(rows)) throw new Error("Invalid album response");
  const albums: AlbumMeta[] = rows.map((al) => {
    const pic = String(al.picUrl || "").replace(/^http:\/\//i, "https://");
    return {
      id: String(al.id ?? ""),
      name: String(al.name ?? ""),
      artistName: String((al.artist as { name?: string })?.name ?? ""),
      artistId: String(artistId),
      cover: pic,
      coverProxy: pic ? `/api/cover-proxy?url=${encodeURIComponent(pic)}` : "",
      publishTime: Number(al.publishTime || 0),
      size: Number(al.size || 0),
    };
  });
  const next = offset + rows.length;
  const more = data.more ?? (rows.length === limit);
  return { albums, nextAlbumOffset: rows.length && more ? next : null };
}

export async function getArtistDetail(artistId: string): Promise<ArtistDetailPayload | null> {
  try {
    const [artistResp, page] = await Promise.all([
      fetch(`https://music.163.com/api/v1/artist/${encodeURIComponent(artistId)}`, {
        headers: NETEASE_HEADERS,
        cache: "no-store",
      }),
      getArtistAlbums(artistId).catch(() => ({ albums: [], nextAlbumOffset: 0 })),
    ]);
    const artistData = (await artistResp.json()) as {
      artist?: Record<string, unknown>;
      hotSongs?: Array<Record<string, unknown>>;
    };
    const a = artistData.artist;
    if (!a) return null;
    const avatar = String(a.picUrl || a.img1v1Url || "").replace(/^http:\/\//i, "https://");
    const aliasArr = Array.isArray(a.alias) ? (a.alias as string[]) : [];
    const hotSongs = (artistData.hotSongs || []).slice(0, 30).map(parseSongItem);
    const { albums, nextAlbumOffset } = page;
    return {
      artist: {
        id: String(a.id ?? artistId),
        name: String(a.name ?? ""),
        alias: aliasArr[0] || "",
        avatar,
        avatarProxy: avatar ? `/api/cover-proxy?url=${encodeURIComponent(avatar)}` : "",
        albumSize: Number(a.albumSize || albums.length),
        musicSize: Number(a.musicSize || hotSongs.length),
        briefDesc: String(a.briefDesc || ""),
        source: "netease" as const,
      },
      hotSongs,
      albums,
      nextAlbumOffset,
    };
  } catch {
    return null;
  }
}

export async function getAlbumDetail(albumId: string): Promise<AlbumDetailPayload | null> {
  try {
    const resp = await fetch(`https://music.163.com/api/v1/album/${encodeURIComponent(albumId)}`, {
      headers: NETEASE_HEADERS,
      cache: "no-store",
    });
    const data = (await resp.json()) as {
      album?: Record<string, unknown>;
      songs?: Array<Record<string, unknown>>;
    };
    const al = data.album;
    if (!al) return null;
    const pic = String(al.picUrl || "").replace(/^http:\/\//i, "https://");
    const artist = (al.artist || {}) as { id?: number; name?: string };
    const songs = (data.songs || []).map((s) => {
      const parsed = parseSongItem(s);
      if (!parsed.cover && pic) {
        parsed.cover = pic;
        parsed.coverProxy = `/api/cover-proxy?url=${encodeURIComponent(pic)}`;
      }
      parsed.albumId ||= String(al.id ?? albumId);
      if (!parsed.album) parsed.album = String(al.name || "");
      return parsed;
    });
    return {
      album: {
        id: String(al.id ?? albumId),
        name: String(al.name ?? ""),
        artistName: String(artist.name || ""),
        artistId: artist.id ? String(artist.id) : "",
        cover: pic,
        coverProxy: pic ? `/api/cover-proxy?url=${encodeURIComponent(pic)}` : "",
        publishTime: Number(al.publishTime || 0),
        size: Number(al.size || songs.length),
        description: String(al.description || ""),
      },
      songs,
    };
  } catch {
    return null;
  }
}

export async function searchSongs(keyword: string, page = 1, limit = 20, signal?: AbortSignal): Promise<SongMeta[]> {
  if (limit <= 0) return [];
  const offset = Math.max(0, (page - 1) * limit);
  const body = new URLSearchParams({
    s: keyword,
    type: "1",
    limit: String(limit),
    offset: String(offset),
  });
  const resp = await fetch(CLOUDSEARCH_URL, {
    method: "POST",
    headers: { ...NETEASE_HEADERS, "Content-Type": "application/x-www-form-urlencoded" },
    body,
    cache: "no-store",
    signal: signal ?? AbortSignal.timeout(8000),
  });
  if (!resp.ok) throw new Error(`网易云歌曲搜索失败: ${resp.status}`);
  const data = (await resp.json()) as { result?: { songs?: Array<Record<string, unknown>> } };
  const songs = data.result?.songs || [];
  return songs.map(parseSongItem);
}

export async function getSongDetail(songId: string, signal?: AbortSignal): Promise<SongMeta | null> {
  const url = `${SONG_DETAIL_URL}?id=${encodeURIComponent(songId)}&ids=[${encodeURIComponent(songId)}]`;
  const resp = await fetch(url, { headers: NETEASE_HEADERS, cache: "no-store", signal });
  const data = (await resp.json()) as { songs?: Array<Record<string, unknown>> };
  if (!data.songs?.length) return null;
  return parseSongItem(data.songs[0]);
}

export async function getRawLyrics(
  songId: string
): Promise<{ lrc: string; tlyric: string; yrc: string; roma: string; yroma: string }> {
  const url = `${LYRIC_URL}/v1?id=${encodeURIComponent(
    songId
  )}&cp=false&tv=1&lv=1&rv=-1&kv=0&yv=1&ytv=1&yrv=-1`;
  const resp = await fetch(url, { headers: NETEASE_HEADERS, cache: "no-store" });
  const data = (await resp.json()) as {
    lrc?: { lyric?: string };
    tlyric?: { lyric?: string };
    yrc?: { lyric?: string };
    romalrc?: { lyric?: string };
    yromalrc?: { lyric?: string };
    ytlrc?: { lyric?: string };
  };
  return {
    lrc: data.lrc?.lyric || "",
    tlyric: data.ytlrc?.lyric || data.tlyric?.lyric || "",
    roma: data.romalrc?.lyric || "",
    yroma: data.yromalrc?.lyric || "",
    yrc: data.yrc?.lyric || "",
  };
}

export async function fetchDirectPlayUrl(
  songId: string,
  userCookie?: string,
  quality: "auto" | "standard" = "auto",
  signal?: AbortSignal,
  durationMs = 0
): Promise<{
  url: string | null;
  fee: number;
  code?: number;
  cannotListenReason?: number | null;
  previewSeconds?: number;
}> {
  const cookie = (userCookie || process.env.NETEASE_COOKIE || "").trim();
  const mergedCookie = cookie ? mergeCookieStrings(NETEASE_CLIENT_COOKIE, cookie) : NETEASE_CLIENT_COOKIE;
  let endpoint = PLAY_URL;
  const csrfMatch = mergedCookie.match(/__csrf=([^;]+)/);
  if (csrfMatch?.[1]) {
    endpoint = `${PLAY_URL}?csrf_token=${encodeURIComponent(csrfMatch[1])}`;
  }

  let preview:
    | { url: string; fee: number; code?: number; cannotListenReason?: number | null; previewSeconds: number }
    | undefined;
  for (const level of quality === "standard" ? ["standard"] : ["exhigh", "standard"]) {
    const body = buildWeapiPayload({
      ids: `[${Number(songId)}]`,
      level,
      encodeType: "mp3",
      csrf_token: csrfMatch?.[1] || "",
    });
    const headers: Record<string, string> = {
      ...NETEASE_HEADERS,
      "Content-Type": "application/x-www-form-urlencoded",
      Cookie: mergedCookie,
    };

    try {
      const resp = await fetch(endpoint, { method: "POST", headers, body, cache: "no-store", signal });
      const data = await resp.json() as { data?: Array<{
        url?: string; fee?: number; code?: number; time?: number; level?: string;
        freeTrialInfo?: { start: number; end: number } | null;
        freeTrialPrivilege?: { cannotListenReason?: number | null } | null;
      }> };
      const first = data.data?.[0];
      const fee = Number(first?.fee ?? -1);
      const code = typeof first?.code === "number" ? first.code : undefined;
      const cannotListenReason = first?.freeTrialPrivilege?.cannotListenReason ?? null;
      if (first?.url) {
        const trial = first.freeTrialInfo;
        // 部分返回只带实际媒体时长。必须结合曲目时长，避免把短曲误判为试听。
        const mediaMs = Number(first.time);
        const clipped = mediaMs > 0 && mediaMs <= 61000 && durationMs > mediaMs + 15000;
        if (!trial && !clipped) return { url: first.url, fee, code, cannotListenReason };
        const seconds = (trial && trial.end - trial.start) || Math.round(mediaMs / 1000);
        preview ??= {
          url: first.url,
          fee,
          code,
          cannotListenReason,
          previewSeconds: seconds > 0 ? seconds : -1,
        };
        // 登录后再显式请求一次标准音质，避免自动降级时遗漏账号可用的音源。
        if (first.level === "standard" && !cookie) return preview;
      }
      if (level === "standard") return preview ?? { url: null, fee, code, cannotListenReason };
    } catch (error) {
      if (signal?.aborted && preview) return preview;
      if (signal?.aborted || (level === "standard" && !preview)) throw error;
    }
  }
  return preview ?? { url: null, fee: -1 };
}

export async function resolveAudioUrl(
  songId: string,
  _songName = "",
  _artists = "",
  userCookie?: string,
  quality: "auto" | "standard" = "auto",
  signal?: AbortSignal,
  durationMs = 0
): Promise<AudioResolution> {
  const direct = await fetchDirectPlayUrl(songId, userCookie, quality, signal, durationMs);
  const hasAccount = Boolean((userCookie || process.env.NETEASE_COOKIE || "").trim());
  if (direct.url) {
    if (direct.previewSeconds) {
      const diagnosed = detectNeteaseRestriction({
        fee: direct.fee,
        code: direct.code,
        cannotListenReason: direct.cannotListenReason,
        status: "preview",
        hasAccount,
      });
      return {
        playable: true,
        audioUrl: `/api/audio-proxy?url=${encodeURIComponent(direct.url)}`,
        previewSeconds: direct.previewSeconds,
        rawCdnUrl: direct.url,
        isFallback: false,
        restriction: diagnosed.restriction,
        message: diagnosed.message,
      };
    }
    return {
      playable: true,
      audioUrl: `/api/audio-proxy?url=${encodeURIComponent(direct.url)}`,
      standardTrackId: quality === "auto" ? songId : undefined,
      rawCdnUrl: direct.url,
      isFallback: false,
      message: "",
    };
  }

  // 在此返回当前音源的受限原因，由调用方决定是否查找其他发行版。
  const diagnosed = detectNeteaseRestriction({
    fee: direct.fee,
    code: direct.code,
    cannotListenReason: direct.cannotListenReason,
    status: "unavailable",
    hasAccount,
  });
  return {
    playable: false,
    audioUrl: "",
    rawCdnUrl: "",
    isFallback: false,
    restriction: diagnosed.restriction,
    message: diagnosed.message,
  };
}

// 只在原曲受限时查找同一录音的其他发行版，不放宽现场版、翻唱或混音的匹配。
export async function findNeteaseEdition(track: Pick<SongMeta, "id" | "name" | "artists" | "duration">,
  cookie?: string, signal = AbortSignal.timeout(4000)) {
  return findEdition(track,
    query => searchSongs(query, 1, 30, signal),
    song => resolveAudioUrl(song.id, "", "", cookie, "auto", signal, song.duration),
    signal);
}

/** 发送网易云 weapi 请求，分别返回响应数据和会话 Cookie。 */
export async function postNeteaseWeapi(
  endpoint: string,
  payload: Record<string, unknown>,
  extraCookie = ""
): Promise<{ json: Record<string, unknown>; cookies: string }> {
  const body = buildWeapiPayload(payload);
  const headers: Record<string, string> = {
    ...NETEASE_HEADERS,
    "Content-Type": "application/x-www-form-urlencoded",
  };
  if (extraCookie) headers.Cookie = extraCookie;

  const resp = await fetch(endpoint, { method: "POST", headers, body, cache: "no-store" });
  const json = (await resp.json()) as Record<string, unknown>;

  // 保留多条 Set-Cookie 响应头。
  const rawSetCookies =
    typeof resp.headers.getSetCookie === "function"
      ? resp.headers.getSetCookie()
      : [resp.headers.get("set-cookie") || ""].filter(Boolean);

  const cookiePairs = rawSetCookies
    .map((c) => c.split(";")[0]?.trim())
    .filter(Boolean);

  return { json, cookies: cookiePairs.join("; ") };
}

/** 按平台要求提交密码的 MD5 摘要，登录成功后提取会话 Cookie。 */
export async function loginNeteaseByCellphone(
  phone: string,
  password: string,
  countrycode = "86"
): Promise<{ ok: boolean; cookie?: string; message?: string }> {
  const md5Pass = crypto.createHash("md5").update(password).digest("hex");
  const { json, cookies } = await postNeteaseWeapi(
    "https://music.163.com/weapi/login/cellphone",
    {
      phone: phone.trim(),
      countrycode,
      password: md5Pass,
      rememberLogin: "true",
    }
  );
  const code = Number(json.code ?? -1);
  if (code === 200 && cookies.includes("MUSIC_U=")) {
    return { ok: true, cookie: cookies };
  }
  const msg = String(json.message || json.msg || "");
  if (code === 8821 || code === 400 || msg.includes("验证")) {
    return {
      ok: false,
      message: "网易云风控触发了安全验证，建议直接使用「扫码登录」一键自动获取授权",
    };
  }
  return {
    ok: false,
    message: msg || `登录未通过（状态码 ${code}），建议使用「扫码登录」`,
  };
}

const NETEASE_CLIENT_COOKIE = "os=pc; appver=3.0.18.203152; channel=netease";

function mergeCookieStrings(base: string, incoming: string): string {
  const map = new Map<string, string>();
  for (const src of [base, incoming]) {
    for (const part of src.split(";")) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const idx = trimmed.indexOf("=");
      if (idx > 0) {
        map.set(trimmed.slice(0, idx).trim(), trimmed.slice(idx + 1).trim());
      }
    }
  }
  return Array.from(map.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
}

/** 获取二维码标识 unikey，并保留扫码会话的 Cookie。 */
export async function createNeteaseQrKey(): Promise<{ unikey: string; sessionCookie: string } | null> {
  const { json, cookies } = await postNeteaseWeapi(
    "https://music.163.com/weapi/login/qrcode/unikey",
    { type: 3 },
    NETEASE_CLIENT_COOKIE
  );
  if (typeof json.unikey !== "string") return null;
  return {
    unikey: json.unikey,
    sessionCookie: mergeCookieStrings(NETEASE_CLIENT_COOKIE, cookies),
  };
}

/** 扫码状态码 800 表示过期，801 等待扫码，802 等待确认，803 授权成功。 */
export async function checkNeteaseQrStatus(
  key: string,
  sessionCookie = ""
): Promise<{ code: number; message: string; cookie: string; sessionCookie: string }> {
  const reqCookie = mergeCookieStrings(NETEASE_CLIENT_COOKIE, sessionCookie);
  const { json, cookies } = await postNeteaseWeapi(
    "https://music.163.com/weapi/login/qrcode/client/login",
    { key, type: 3, noCheckToken: true },
    reqCookie
  );
  const nextSession = mergeCookieStrings(reqCookie, cookies);
  return {
    code: Number(json.code ?? 800),
    message: String(json.message || ""),
    cookie: nextSession,
    sessionCookie: nextSession,
  };
}

/** 校验网易云 Cookie 并获取账号昵称和 UID。 */
export async function checkNeteaseSession(cookie: string, signal = AbortSignal.timeout(3500)) {
  if (!/(?:^|;\s*)MUSIC_U=[^;\s]+/.test(cookie)) return "expired" as const;
  try {
    const resp = await fetch("https://music.163.com/api/nuser/account/get", {
      headers: { ...NETEASE_HEADERS, Cookie: cookie },
      cache: "no-store", signal, redirect: "error",
    });
    if (!resp.ok) return "unknown" as const;
    const data = (await resp.json()) as {
      code?: number;
      profile?: { userId?: number; nickname?: string; vipType?: number };
      account?: { id?: number; vipType?: number };
    };
    const uid = data.profile?.userId || data.account?.id;
    if (!uid) {
      if (data.code === 301 || (data.code === 200 && data.account === null && !data.profile)) return "expired" as const;
      return "unknown" as const;
    }
    return {
      uid: String(uid),
      nickname: data.profile?.nickname || `网易云用户_${uid}`,
      vipType: data.profile?.vipType ?? data.account?.vipType,
    };
  } catch {
    return "unknown" as const;
  }
}

export async function verifyNeteaseCookie(cookie: string) {
  const session = await checkNeteaseSession(cookie);
  return typeof session === "object" ? session : null;
}

/** 读取网易云歌单及曲目，供本地同步使用。 */
export async function fetchNeteaseUserPlaylistsWithSongs(
  uid: string,
  cookie: string,
  maxPlaylists = 8
): Promise<RemotePlaylist[]> {
  const listResp = await fetch(
    `https://music.163.com/api/user/playlist?uid=${encodeURIComponent(uid)}&limit=${maxPlaylists}&offset=0`,
    { headers: { ...NETEASE_HEADERS, Cookie: cookie }, cache: "no-store" }
  );
  const listData = (await listResp.json()) as {
    playlist?: Array<{ id: number; name: string; coverImgUrl?: string }>;
  };
  if (!listResp.ok || !Array.isArray(listData.playlist)) throw new Error("无法获取平台歌单");
  const playlists = listData.playlist;

  const results: RemotePlaylist[] = [];
  for (const pl of playlists.slice(0, maxPlaylists)) {
    if (!pl.id) continue;
    results.push(await fetchNeteasePlaylist({ id: String(pl.id), name: pl.name, cover: pl.coverImgUrl || "" }, cookie));
  }
  return results;
}

export async function fetchNeteasePlaylist(playlist: Pick<RemotePlaylist, "id" | "name" | "cover">, cookie: string): Promise<RemotePlaylist> {
  try {
    const headers = { ...NETEASE_HEADERS, Cookie: cookie };
    const detailResp = await fetch(
      `https://music.163.com/api/v6/playlist/detail?id=${encodeURIComponent(playlist.id)}&n=1000`,
      { headers, cache: "no-store" },
    );
    const detailData = (await detailResp.json()) as {
      playlist?: { name?: string; coverImgUrl?: string; tracks?: Record<string, unknown>[]; trackIds?: { id: number }[]; trackCount?: number };
    };
    const detail = detailData.playlist;
    if (!detailResp.ok || !detail || (!detail.tracks && !detail.trackIds)) throw Error("无法读取网易云歌单");
    const byId = new Map((detail.tracks ?? []).map(song => [String(song.id), parseSongItem(song)]));
    const ids = [...new Set(detail.trackIds?.length ? detail.trackIds.map(track => String(track.id)) : byId.keys())];
    const missing = ids.filter(id => !byId.has(id));
    // 详情接口可能只带部分元数据。按曲目编号补齐，再按原歌单顺序合并。
    for (let i = 0; i < missing.length; i += 100) {
      const batch = missing.slice(i, i + 100);
      const url = SONG_DETAIL_URL + "?ids=" + encodeURIComponent("[" + batch.join(",") + "]");
      const response = await fetch(url, { headers, cache: "no-store" });
      const data = await response.json() as { songs?: Record<string, unknown>[] };
      if (!response.ok || !data.songs) throw Error("无法获取歌曲详情");
      for (const song of data.songs) byId.set(String(song.id), parseSongItem(song));
    }
    const songs = ids.flatMap(id => byId.get(id) ?? []);
    const hasTotal = typeof detail.trackCount === "number" || Array.isArray(detail.trackIds);
    return {
      id: playlist.id,
      name: detail.name || playlist.name,
      cover: (detail.coverImgUrl || playlist.cover).replace(/^http:\/\//i, "https://"),
      songs,
      incomplete: !hasTotal || songs.length < Math.max(ids.length, detail.trackCount ?? 0),
    };
  } catch {
    return { ...playlist, songs: [], incomplete: true };
  }
}
