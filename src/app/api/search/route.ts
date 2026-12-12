import { NextRequest, NextResponse } from "next/server";
import { searchAlbums, searchArtists } from "@/lib/netease";
import { providers } from "@/lib/providers";

export async function GET(request: NextRequest) {
  const keyword = (request.nextUrl.searchParams.get("keyword") || "").trim();
  const page = Math.max(1, Number(request.nextUrl.searchParams.get("page") || 1));
  const limit = Math.min(30, Math.max(1, Number(request.nextUrl.searchParams.get("limit") || 18)));
  const source = request.nextUrl.searchParams.get("source") || "all";

  if (!keyword) {
    return NextResponse.json({ code: 400, items: [], artists: [], albums: [], message: "请输入关键词" }, { status: 400 });
  }

  try {
    if (source === "qq") {
      const qqItems = await providers.qq.search(keyword, page, limit);
      return NextResponse.json({ code: 0, items: qqItems, artists: [], albums: [], keyword });
    }
    if (source === "netease") {
      const [neItems, artists, albums] = await Promise.all([
        providers.netease.search(keyword, page, limit),
        page === 1 ? searchArtists(keyword, 3) : Promise.resolve([]),
        page === 1 ? searchAlbums(keyword, 4) : Promise.resolve([]),
      ]);
      return NextResponse.json({ code: 0, items: neItems, artists, albums, keyword });
    }

    // 默认多维聚合：优先并发搜索歌手、专辑 + 网易云/QQ 单曲
    const [artists, albums, neItems, qqItems] = await Promise.all([
      page === 1 ? searchArtists(keyword, 3) : Promise.resolve([]),
      page === 1 ? searchAlbums(keyword, 4) : Promise.resolve([]),
      providers.netease.search(keyword, page, Math.min(limit, 14)),
      providers.qq.search(keyword, page, 6),
    ]);
    return NextResponse.json({
      code: 0,
      artists,
      albums,
      items: [...neItems, ...qqItems],
      keyword,
    });
  } catch (err) {
    console.error("[/api/search] error:", err);
    return NextResponse.json({ code: 500, items: [], artists: [], albums: [], message: "在线搜索失败" }, { status: 500 });
  }
}
