import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkNeteaseSession, findNeteaseEdition, getSongDetail } from "@/lib/netease";
import { detectNeteaseRestriction, refineQqRestrictionForUser } from "@/lib/playback-restriction";
import { findQqEdition } from "@/lib/qqmusic";
import { providers, parseTrackId } from "@/lib/providers";
import type { AudioResolution } from "@/types/music";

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
    async function applyRestriction(
      target: AudioResolution,
      platform: "netease" | "qq",
      detailFee?: number
    ): Promise<AudioResolution> {
      if (target.playable && !target.previewSeconds) return target;
      if (platform === "netease") {
        const account = accounts.find(a => a.platform === "netease");
        const session = account?.cookie
          ? await checkNeteaseSession(account.cookie, AbortSignal.any([request.signal, AbortSignal.timeout(2000)]))
          : null;
        const diagnosed = detectNeteaseRestriction({
          fee: target.restriction?.fee,
          detailFee,
          status: target.previewSeconds ? "preview" : "unavailable",
          loggedIn: Boolean(user),
          hasAccount: Boolean(account?.cookie),
          session,
          expectedUid: account?.externalUid,
          hintVipRestricted: target.restriction?.isVipRestricted,
        });
        return { ...target, restriction: diagnosed.restriction, message: diagnosed.message };
      }
      const qqAccount = accounts.find(a => a.platform === "qq");
      const diagnosed = refineQqRestrictionForUser(
        target.restriction,
        target.message,
        Boolean(user),
        Boolean(qqAccount?.cookie)
      );
      return { ...target, restriction: diagnosed.restriction, message: diagnosed.message };
    }
    const standard = key.platform === "netease" && params.get("quality") === "standard";
    const [audio, detail] = await Promise.all([
      providers[key.platform].audio(key.id, cookie(key.platform), standard ? "standard" : "auto", fallback.duration,
        AbortSignal.any([request.signal, AbortSignal.timeout(14000)])),
      key.platform === "netease" && !standard ? getSongDetail(key.id, AbortSignal.timeout(3500)).catch(() => null) : null,
    ]);
    const track = detail || fallback;
    // QQ 接口报错时保留原平台提示，避免换源掩盖故障。
    if (!standard && audio.restriction?.reason !== "provider_error" &&
        (!audio.playable || audio.previewSeconds) && track.name && track.artists) {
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
        if (!match?.audio.playable || match.audio.previewSeconds) throw new Error("No full recording");
        return match;
      })).catch(() => null);
      stop.abort();
      // 跨平台只接受完整版，不能用网易云试听覆盖 QQ 的错误原因。
      const alt = complete ?? (key.platform === "netease" && !audio.playable ? await netease : null);
      if (alt) {
        const altPlatform = alt.song.source === "qq" ? "qq" : "netease";
        const platformLabel = altPlatform === "qq" ? "QQ 音乐" : "网易云";
        const resolvedAlt = alt.audio.previewSeconds || !alt.audio.playable
          ? await applyRestriction(alt.audio, altPlatform, alt.song.fee)
          : { ...alt.audio, message: "播放" + platformLabel + "版本 · " + (alt.song.album || alt.song.name) };
        return Response.json({
          // 曲库仍按原曲 ID 记录，歌词另取实际播放版本的时间轴。
          track, lyricsId: alt.song.id,
          audio: { ...resolvedAlt, isFallback: true },
        });
      }
    }
    const finalAudio = !audio.playable || audio.previewSeconds
      ? await applyRestriction(audio, key.platform, detail?.fee)
      : audio;
    return Response.json({ track, audio: finalAudio, lyricsId: id });
  } catch {
    return Response.json({ message: "曲目解析失败" }, { status: 502 });
  }
}
