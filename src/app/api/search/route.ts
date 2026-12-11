import { NextRequest, NextResponse } from "next/server";
import { searchSongs } from "@/lib/netease";
import { searchQqSongs } from "@/lib/qqmusic";

export async function GET(request: NextRequest) {
  const keyword = (request.nextUrl.searchParams.get("keyword") || "").trim();
  const page = Math.max(1, Number(request.nextUrl.searchParams.get("page") || 1));
  const limit = Math.min(30, Math.max(1, Number(request.nextUrl.searchParams.get("limit") || 18)));
  const source = request.nextUrl.searchParams.get("source") || "all";

  if (!keyword) {
    return NextResponse.json({ code: 400, items: [], message: "请输入关键词" }, { status: 400 });
  }

  try {
    if (source === "qq") {
      const qqItems = await searchQqSongs(keyword, limit);
      return NextResponse.json({ code: 0, items: qqItems, keyword });
    }
    if (source === "netease") {
      const neItems = await searchSongs(keyword, page, limit);
      return NextResponse.json({ code: 0, items: neItems, keyword });
    }

    // 默认多源聚合：网易云为主，同步补充 QQ 音乐候选源
    const [neItems, qqItems] = await Promise.all([
      searchSongs(keyword, page, Math.min(limit, 14)),
      searchQqSongs(keyword, 6),
    ]);
    return NextResponse.json({
      code: 0,
      items: [...neItems, ...qqItems],
      keyword,
    });
  } catch (err) {
    console.error("[/api/search] error:", err);
    return NextResponse.json({ code: 500, items: [], message: "在线搜索失败" }, { status: 500 });
  }
}
