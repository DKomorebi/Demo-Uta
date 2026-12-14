import { NextRequest, NextResponse } from "next/server";
import { getArtistDetail } from "@/lib/netease";
import { getQqArtistDetail } from "@/lib/qqmusic";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!id) return NextResponse.json({ message: "缺少歌手 ID" }, { status: 400 });

  const detail = id.startsWith("qq:") ? await getQqArtistDetail(id) : await getArtistDetail(id);
  if (!detail) {
    return NextResponse.json({ message: "未找到该歌手信息" }, { status: 404 });
  }
  return NextResponse.json({ code: 0, ...detail });
}
