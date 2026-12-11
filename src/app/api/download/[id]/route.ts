import { NextRequest, NextResponse } from "next/server";
import { NETEASE_HEADERS, resolveAudioUrl } from "@/lib/netease";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id: songId } = await context.params;
  const name = request.nextUrl.searchParams.get("name") || songId;
  const artists = request.nextUrl.searchParams.get("artists") || "";

  try {
    const resolved = await resolveAudioUrl(songId, name, artists);
    if (!resolved.rawCdnUrl) {
      return NextResponse.json({ message: "该曲目暂不支持导出" }, { status: 404 });
    }
    const upstream = await fetch(resolved.rawCdnUrl, { headers: NETEASE_HEADERS, cache: "no-store" });
    if (!upstream.ok) {
      return NextResponse.json({ message: "音频抓取失败" }, { status: 502 });
    }

    const safeFile = name.replace(/[\\/:*?"<>|]/g, "").trim() || songId;
    return new NextResponse(upstream.body, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(safeFile)}.mp3`,
      },
    });
  } catch {
    return NextResponse.json({ message: "导出异常" }, { status: 500 });
  }
}
