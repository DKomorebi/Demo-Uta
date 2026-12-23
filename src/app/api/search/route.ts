import { NextRequest, NextResponse } from "next/server";
import { searchAlbums, searchArtists } from "@/lib/netease";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { providers } from "@/lib/providers";
import { searchQq } from "@/lib/qqmusic";
import { parseSearchOptions, searchTypes, splitSearchLimit, MAX_SEARCH_PAGE } from "@/lib/search-utils";

const CACHE_TTL = 60_000;
const MAX_CACHE_ENTRIES = 100;
const cache = new Map<string, { expiresAt: number; payload: Record<string, unknown> }>();

function getCached(key: string) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    cache.delete(key);
    return null;
  }
  return entry.payload;
}

function setCached(key: string, payload: Record<string, unknown>) {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { expiresAt: Date.now() + CACHE_TTL, payload });
}

function fulfilled<T>(result: PromiseSettledResult<T>): T | never[] {
  return result.status === "fulfilled" ? result.value : [];
}

function alternate<T>(left: T[], right: T[]) {
  const rows: T[] = [];
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    if (i < left.length) rows.push(left[i]);
    if (i < right.length) rows.push(right[i]);
  }
  return rows;
}

export async function GET(request: NextRequest) {
  const { keyword, page, limit, source } = parseSearchOptions(request.nextUrl.searchParams);

  if (!keyword) {
    return NextResponse.json({ code: 400, items: [], artists: [], albums: [], message: "请输入关键词" }, { status: 400 });
  }

  const user = source === "netease" ? null : await getCurrentUser();
  const account = user && await prisma.platformAccount.findUnique({
    where: { userId_platform: { userId:user.id, platform:"qq" } }, select: {cookie:true, updatedAt:true},
  });
  const scope = account ? user!.id + "-" + account.updatedAt.getTime() : "public";
  const type = searchTypes.find(key => key === request.nextUrl.searchParams.get("type"));
  const cacheKey = `${type ?? "legacy"}:${scope}:${source}:${page}:${limit}:${keyword.toLowerCase()}`;
  const cached = getCached(cacheKey);
  if (cached) return NextResponse.json(cached);

  // 旧客户端未指定分类，保留其单曲配额。分类分页使用固定步长，避免换页时重复或漏项。
  const combined = source === "all";
  const split = type ? { netease: Math.ceil(limit / 2), qq: Math.floor(limit / 2) } : splitSearchLimit(limit);
  function limits(platform: "netease" | "qq") {
    const size = combined ? split[platform] : source === platform ? limit : 0;
    const overview = size && (!type || type === "all") && page === 1;
    return {
      songs: !type || type === "all" || type === "song" ? size : 0,
      artists: type === "artist" ? size : overview ? Math.min(limit, type ? 6 : 3) : 0,
      albums: type === "album" ? size : overview ? Math.min(limit, type ? 6 : 4) : 0,
    };
  }
  const ne = limits("netease");
  const qq = limits("qq");
  const qqCount = Object.values(qq).filter(Boolean).length;
  try {
    const [songs, artists, albums, batch] = await Promise.allSettled([
      ne.songs ? providers.netease.search(keyword, page, ne.songs) : Promise.resolve([]),
      ne.artists ? searchArtists(keyword, ne.artists, page) : Promise.resolve([]),
      ne.albums ? searchAlbums(keyword, ne.albums, page) : Promise.resolve([]),
      qqCount ? searchQq(keyword, page, qq, request.signal, account?.cookie) : Promise.resolve(null),
    ]);
    const music = batch.status === "fulfilled" ? batch.value : null;
    const failed = [songs, artists, albums].filter(row => row.status === "rejected").length
      + (music?.failed.length ?? qqCount);
    if (failed === Object.values(ne).filter(Boolean).length + qqCount) throw new Error("搜索不可用");

    const left = { songs: fulfilled(songs), artists: fulfilled(artists), albums: fulfilled(albums) };
    const category = type === "album" ? "albums" : type === "artist" ? "artists" : "songs";
    const more = (ne[category] > 0 && left[category].length >= ne[category])
      || (qq[category] > 0 && (music?.[category].length ?? 0) >= qq[category]);
    const merge = <T>(a: T[], b: T[] = []) => type ? alternate(a, b) : a.concat(b);
    const payload = {
      code: 0, keyword,
      items: merge(left.songs, music?.songs),
      artists: merge(left.artists, music?.artists),
      albums: merge(left.albums, music?.albums),
      hasMore: more && page < MAX_SEARCH_PAGE && type !== "all",
      partial: failed > 0,
    };
    if (!failed) setCached(cacheKey, payload);
    return NextResponse.json(payload);
  } catch (err) {
    if (request.signal.aborted) {
      return NextResponse.json({ code: 499, items: [], artists: [], albums: [], message: "请求已取消" }, { status: 499 });
    }
    console.error("[/api/search] error:", err);
    return NextResponse.json({ code: 500, items: [], artists: [], albums: [], message: "在线搜索失败" }, { status: 500 });
  }
}
