import { NextRequest, NextResponse } from "next/server";
import { NETEASE_HEADERS } from "@/lib/netease";

export async function GET(request: NextRequest) {
  const rawUrl = request.nextUrl.searchParams.get("url") || "";
  if (!rawUrl.startsWith("http://") && !rawUrl.startsWith("https://")) {
    return NextResponse.json({ message: "非法音频链接" }, { status: 400 });
  }

  const isQqAudio = /qqmusic|qq\.com|gtimg\.cn/i.test(rawUrl);
  const upstreamHeaders: Record<string, string> = isQqAudio
    ? {
        "User-Agent": NETEASE_HEADERS["User-Agent"],
        Referer: "https://y.qq.com/",
      }
    : { ...NETEASE_HEADERS };
  const range = request.headers.get("range");
  if (range) upstreamHeaders.Range = range;

  try {
    const upstream = await fetch(rawUrl, { headers: upstreamHeaders, cache: "no-store" });
    if (upstream.status !== 200 && upstream.status !== 206) {
      return NextResponse.json({ message: `上游音频异常 (${upstream.status})` }, { status: 502 });
    }

    const resHeaders = new Headers({
      "Content-Type": upstream.headers.get("content-type") || "audio/mpeg",
      "Accept-Ranges": "bytes",
      "Cache-Control": "public, max-age=1800",
      "Access-Control-Allow-Origin": "*",
    });
    const contentLength = upstream.headers.get("content-length");
    if (contentLength) resHeaders.set("Content-Length", contentLength);
    const contentRange = upstream.headers.get("content-range");
    if (contentRange) resHeaders.set("Content-Range", contentRange);

    return new NextResponse(upstream.body, {
      status: upstream.status,
      headers: resHeaders,
    });
  } catch (err) {
    console.error("[/api/audio-proxy] error:", err);
    return NextResponse.json({ message: "音频流代理失败" }, { status: 502 });
  }
}
