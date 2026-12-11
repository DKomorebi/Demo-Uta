import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { buildBilingualLyrics } from "@/lib/furigana";
import { getRawLyrics, getSongDetail, resolveAudioUrl } from "@/lib/netease";
import { prisma } from "@/lib/prisma";
import { getQqLyrics, resolveQqAudioUrl } from "@/lib/qqmusic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id: rawSongId } = await context.params;
  const fallbackName = request.nextUrl.searchParams.get("name") || "";
  const fallbackArtists = request.nextUrl.searchParams.get("artists") || "";
  const fallbackAlbum = request.nextUrl.searchParams.get("album") || "";
  const fallbackCover = request.nextUrl.searchParams.get("cover") || "";

  try {
    // 若用户已登录，尝试读取该用户在 Prisma 中绑定的个人平台 Cookie 解锁 VIP 会员曲
    const user = await getCurrentUser();
    const isQq = rawSongId.startsWith("qq:");
    const platform = isQq ? "qq" : "netease";
    let userCookie = "";
    if (user) {
      const acc = await prisma.platformAccount.findUnique({
        where: { userId_platform: { userId: user.id, platform } },
      });
      userCookie = acc?.cookie || "";
    }

    if (isQq) {
      const songMid = rawSongId.slice(3);
      const [audio, rawLyrics] = await Promise.all([
        resolveQqAudioUrl(songMid, userCookie),
        getQqLyrics(songMid),
      ]);
      const lyrics = await buildBilingualLyrics(rawLyrics.lrc, rawLyrics.tlyric);
      return NextResponse.json({
        code: 0,
        track: {
          id: rawSongId,
          name: fallbackName || "未知曲目",
          artists: fallbackArtists,
          album: fallbackAlbum,
          cover: fallbackCover,
          coverProxy: fallbackCover ? `/api/cover-proxy?url=${encodeURIComponent(fallbackCover)}` : "",
          duration: 0,
          source: "qq",
        },
        audio,
        lyrics,
      });
    }

    const [detailRaw, rawLyricsInitial] = await Promise.all([
      getSongDetail(rawSongId),
      getRawLyrics(rawSongId),
    ]);

    const track = detailRaw || {
      id: rawSongId,
      name: fallbackName || "未知曲目",
      artists: fallbackArtists,
      album: fallbackAlbum,
      cover: fallbackCover,
      coverProxy: fallbackCover ? `/api/cover-proxy?url=${encodeURIComponent(fallbackCover)}` : "",
      duration: 0,
      fee: 0,
      source: "netease" as const,
    };

    const audio = await resolveAudioUrl(
      rawSongId,
      track.name || fallbackName,
      track.artists || fallbackArtists,
      userCookie
    );

    let rawLyrics = rawLyricsInitial;
    if (!rawLyrics.lrc && audio.fallbackId) {
      rawLyrics = await getRawLyrics(audio.fallbackId);
    }

    const lyrics = await buildBilingualLyrics(rawLyrics.lrc, rawLyrics.tlyric);

    return NextResponse.json({
      code: 0,
      track,
      audio,
      lyrics,
    });
  } catch (err) {
    console.error("[/api/track] error:", err);
    return NextResponse.json({ code: 500, message: "曲目解析失败" }, { status: 500 });
  }
}
