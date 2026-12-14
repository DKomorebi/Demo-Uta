import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { findNeteaseEdition, getSongDetail } from "@/lib/netease";
import { providers, parseTrackId } from "@/lib/providers";

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const key = parseTrackId(id);
  if (!key) return Response.json({ message: "无效曲目" }, { status: 400 });
  const params = request.nextUrl.searchParams;
  const fallback = {
    id, name: params.get("name") || "未知曲目", artists: params.get("artists") || "",
    album: params.get("album") || "", cover: params.get("cover") || "",
    duration: Number(params.get("duration")) || 0, source: key.platform,
  };
  try {
    const user = await getCurrentUser();
    const accounts = user ? await prisma.platformAccount.findMany({
      where: { userId: user.id }, select: { platform: true, cookie: true },
    }) : [];
    const cookie = (platform: string) => accounts.find(a => a.platform === platform)?.cookie;
    const standard = key.platform === "netease" && params.get("quality") === "standard";
    const [audio, detail] = await Promise.all([
      providers[key.platform].audio(key.id, cookie(key.platform), standard ? "standard" : "auto"),
      key.platform === "netease" && !standard ? getSongDetail(key.id, AbortSignal.timeout(3500)).catch(() => null) : null,
    ]);
    const qqFallback = key.platform === "qq" && !audio.playable && params.has("name");
    if (!standard && (qqFallback || audio.previewSeconds)) {
      const alt = await findNeteaseEdition(detail || fallback, cookie("netease"),
        AbortSignal.any([request.signal, AbortSignal.timeout(4000)])).catch(() => null);
      if (alt && (!alt.audio.previewSeconds || !audio.playable)) {
        return Response.json({
          track: detail || (qqFallback ? { ...alt.song, id } : fallback), lyricsId: alt.song.id,
          audio: { ...alt.audio, isFallback: true, message: "播放网易云版本 · " + (alt.song.album || alt.song.name) },
        });
      }
    }
    return Response.json({ track: detail || fallback, audio, lyricsId: id });
  } catch {
    return Response.json({ message: "曲目解析失败" }, { status: 502 });
  }
}
