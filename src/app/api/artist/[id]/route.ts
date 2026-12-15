import { NextRequest, NextResponse } from "next/server";
import { getArtistDetail, getArtistAlbums } from "@/lib/netease";
import { getQqArtistDetail, getQqArtistAlbums } from "@/lib/qqmusic";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!id) return NextResponse.json({ message: "缺少歌手 ID" }, { status: 400 });

  const cursor = _request.nextUrl.searchParams.get("offset");
  if (cursor !== null) {
    const offset = Number(cursor);
    if (!Number.isSafeInteger(offset) || offset < 0) {
      return NextResponse.json({ message: "专辑分页参数无效" }, { status: 400 });
    }
    try {
      const fetchPage = id.startsWith("qq:") ? getQqArtistAlbums : getArtistAlbums;
      return NextResponse.json(await fetchPage(id, offset, 30));
    } catch {
      return NextResponse.json({ message: "专辑加载失败" }, { status: 502 });
    }
  }

  const detail = id.startsWith("qq:") ? await getQqArtistDetail(id) : await getArtistDetail(id);
  if (!detail) {
    return NextResponse.json({ message: "未找到该歌手信息" }, { status: 404 });
  }
  return NextResponse.json({ code: 0, ...detail });
}
