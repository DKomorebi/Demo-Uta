import { NextRequest, NextResponse } from "next/server";
import { getAlbumDetail } from "@/lib/netease";
import { getQqAlbumDetail } from "@/lib/qqmusic";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!id) return NextResponse.json({ message: "缺少专辑 ID" }, { status: 400 });

  const detail = id.startsWith("qq:") ? await getQqAlbumDetail(id) : await getAlbumDetail(id);
  if (!detail) {
    return NextResponse.json({ message: "未找到该专辑信息" }, { status: 404 });
  }
  return NextResponse.json({ code: 0, ...detail });
}
