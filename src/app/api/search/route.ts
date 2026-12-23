import { NextRequest, NextResponse } from "next/server";
import { searchAlbums, searchArtists } from "@/lib/netease";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { providers } from "@/lib/providers";
import { searchQq } from "@/lib/qqmusic";
import { parseSearchOptions, splitSearchLimit } from "@/lib/search-utils";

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
  const cacheKey = `${scope}:${source}:${page}:${limit}:${keyword.toLowerCase()}`;
  const cached = getCached(cacheKey);
  if (cached) return NextResponse.json(cached);

  const artistLimit = Math.min(3, limit);
  const albumLimit = Math.min(4, limit);

  try {
    if (source === "qq") {
      const qq = await searchQq(keyword, page, { songs: limit, artists: artistLimit, albums: albumLimit }, request.signal, account?.cookie);
      const items = qq.songs;
      const payload = {
        code: 0,
        items,
        artists: qq.artists,
        albums: qq.albums,
        keyword,
        hasMore: items.length >= limit,
        partial: qq.failed.length > 0,
      };
      if (qq.failed.length === 0) setCached(cacheKey, payload);
      return NextResponse.json(payload);
    }

    if (source === "netease") {
      const [neResult, artistsResult, albumsResult] = await Promise.allSettled([
        providers.netease.search(keyword, page, limit),
        page === 1 ? searchArtists(keyword, artistLimit) : Promise.resolve([]),
        page === 1 ? searchAlbums(keyword, albumLimit) : Promise.resolve([]),
      ]);
      if (neResult.status === "rejected" && artistsResult.status === "rejected" && albumsResult.status === "rejected") {
        throw new Error("网易云搜索不可用");
      }
      const items = fulfilled(neResult);
      const payload = {
        code: 0,
        items,
        artists: fulfilled(artistsResult),
        albums: fulfilled(albumsResult),
        keyword,
        hasMore: items.length >= limit,
        partial: [neResult, artistsResult, albumsResult].some((r) => r.status === "rejected"),
      };
      if ([neResult, artistsResult, albumsResult].every((r) => r.status === "fulfilled")) {
        setCached(cacheKey, payload);
      }
      return NextResponse.json(payload);
    }

    // 歌手和专辑只在首页查询，单个平台失败时仍可返回其他结果。
    const split = splitSearchLimit(limit);
    const qqLimits = {
      songs: split.qq,
      artists: page === 1 ? artistLimit : 0,
      albums: page === 1 ? albumLimit : 0,
    };
    const results = await Promise.allSettled([
      page === 1 ? searchArtists(keyword, artistLimit) : Promise.resolve([]),
      page === 1 ? searchAlbums(keyword, albumLimit) : Promise.resolve([]),
      split.netease > 0 ? providers.netease.search(keyword, page, split.netease) : Promise.resolve([]),
      searchQq(keyword, page, qqLimits, request.signal, account?.cookie),
    ]);
    if (results.every((r) => r.status === "rejected")) {
      throw new Error("全部音源搜索不可用");
    }
    const [neArtistsResult, neAlbumsResult, neResult, qqResult] = results;
    const qq = qqResult.status === "fulfilled" ? qqResult.value : null;
    const items = [...fulfilled(neResult), ...(qq?.songs ?? [])];
    const payload = {
      code: 0,
      artists: [...fulfilled(neArtistsResult), ...(qq?.artists ?? [])],
      albums: [...fulfilled(neAlbumsResult), ...(qq?.albums ?? [])],
      items,
      keyword,
      hasMore: (split.netease > 0 && fulfilled(neResult).length >= split.netease) ||
        (split.qq > 0 && (qq?.songs.length ?? 0) >= split.qq),
      partial: results.some((r) => r.status === "rejected") || Boolean(qq?.failed.length),
    };
    if (results.every((r) => r.status === "fulfilled") && qq?.failed.length === 0) {
      setCached(cacheKey, payload);
    }
    return NextResponse.json(payload);
  } catch (err) {
    if (request.signal.aborted) {
      return NextResponse.json({ code: 499, items: [], artists: [], albums: [], message: "请求已取消" }, { status: 499 });
    }
    console.error("[/api/search] error:", err);
    return NextResponse.json({ code: 500, items: [], artists: [], albums: [], message: "在线搜索失败" }, { status: 500 });
  }
}
