import { NextRequest, NextResponse } from "next/server";
import { NETEASE_HEADERS } from "@/lib/netease";

export async function GET(request: NextRequest) {
  const rawUrl = request.nextUrl.searchParams.get("url") || "";
  if (!rawUrl.startsWith("http://") && !rawUrl.startsWith("https://")) {
    return NextResponse.json({ message: "非法封面链接" }, { status: 400 });
  }

  const targetUrl =
    rawUrl.includes("music.126.net") && !rawUrl.includes("?") ? `${rawUrl}?param=600y600` : rawUrl;

  try {
    const upstream = await fetch(targetUrl, { headers: NETEASE_HEADERS });
    if (!upstream.ok) {
      return NextResponse.json({ message: "封面拉取失败" }, { status: 502 });
    }
    const buf = await upstream.arrayBuffer();
    return new NextResponse(buf, {
      status: 200,
      headers: {
        "Content-Type": upstream.headers.get("content-type") || "image/jpeg",
        "Cache-Control": "public, max-age=86400",
        "Access-Control-Allow-Origin": "*",
      },
    });
  } catch {
    return NextResponse.json({ message: "封面代理异常" }, { status: 502 });
  }
}
