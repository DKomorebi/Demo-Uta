import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkNeteaseSession, findNeteaseEdition, getSongDetail } from "@/lib/netease";
import { findQqEdition } from "@/lib/qqmusic";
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
      where: { userId: user.id }, select: { platform: true, cookie: true, externalUid: true },
    }) : [];
    const cookie = (platform: string) => accounts.find(a => a.platform === platform)?.cookie;
    async function previewHint() {
      if (!user) return "请登录并绑定音乐平台";
      const account = accounts.find(a => a.platform === "netease");
      if (!account?.cookie) return "请绑定网易云账号";
      const session = await checkNeteaseSession(account.cookie,
        AbortSignal.any([request.signal, AbortSignal.timeout(2000)]));
      if (session === "expired") return "网易云登录失效，请重新扫码绑定";
      if (session === "unknown") return "暂时无法验证网易云登录，请稍后重试";
      if (account.externalUid && account.externalUid !== session.uid) return "网易云账号不匹配，请重新绑定";
      return "网易云登录有效，当前曲目仅返回试听";
    }
    const standard = key.platform === "netease" && params.get("quality") === "standard";
    const [audio, detail] = await Promise.all([
      providers[key.platform].audio(key.id, cookie(key.platform), standard ? "standard" : "auto", fallback.duration,
        AbortSignal.any([request.signal, AbortSignal.timeout(14000)])),
      key.platform === "netease" && !standard ? getSongDetail(key.id, AbortSignal.timeout(3500)).catch(() => null) : null,
    ]);
    const track = detail || fallback;
    if (!standard && (!audio.playable || audio.previewSeconds) && track.name && track.artists) {
      const stop = new AbortController();
      const signal = AbortSignal.any([request.signal, stop.signal, AbortSignal.timeout(5000)]);
      const qqCookie = cookie("qq");
      const netease = findNeteaseEdition(track, cookie("netease"), signal).catch(() => null);
      const candidates = [netease];
      if (qqCookie && track.duration > 0) {
        candidates.push(findQqEdition(track, qqCookie, signal).catch(() => null));
      }
      // 有完整音源就停止其他查询，慢平台不阻塞播放。
      const complete = await Promise.any(candidates.map(async task => {
        const match = await task;
        if (!match || match.audio.previewSeconds) throw new Error("No full recording");
        return match;
      })).catch(() => null);
      stop.abort();
      const alt = complete ?? (!audio.playable ? await netease : null);
      if (alt) {
        const platform = alt.song.source === "qq" ? "QQ 音乐" : "网易云";
        return Response.json({
          track: detail || { ...alt.song, id }, lyricsId: alt.song.id,
          audio: { ...alt.audio, isFallback: true, message: alt.audio.previewSeconds ? await previewHint() : "播放" + platform + "版本 · " + (alt.song.album || alt.song.name) },
        });
      }
    }
    if (audio.previewSeconds) audio.message = await previewHint();
    return Response.json({ track, audio, lyricsId: id });
  } catch {
    return Response.json({ message: "曲目解析失败" }, { status: 502 });
  }
}
