import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { buildBilingualLyrics } from "@/lib/furigana";
import { getRawLyrics, getSongDetail, resolveAudioUrl, searchSongs } from "@/lib/netease";
import { prisma } from "@/lib/prisma";
import { getQqLyrics, resolveQqAudioUrl } from "@/lib/qqmusic";

function normalizeName(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\(（\[【][^\)）\]】]*[\)）\]】]/g, "")
    .replace(/[\s\-_·・/／,，、.。!！?？~～]/g, "")
    .trim();
}

function isStrictSameSong(
  targetName: string,
  targetArtists: string,
  candName: string,
  candArtists: string
): boolean {
  const tn = normalizeName(targetName);
  const cn = normalizeName(candName);
  if (!tn || !cn || tn !== cn) return false;
  const ta = normalizeName(targetArtists);
  const ca = normalizeName(candArtists);
  if (!ta || !ca) return true;
  return ta.includes(ca) || ca.includes(ta);
}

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
    const user = await getCurrentUser();
    const isQq = rawSongId.startsWith("qq:");

    let qqCookie = "";
    let neteaseCookie = "";
    if (user) {
      const accounts = await prisma.platformAccount.findMany({
        where: { userId: user.id },
      });
      qqCookie = accounts.find((a) => a.platform === "qq")?.cookie || "";
      neteaseCookie = accounts.find((a) => a.platform === "netease")?.cookie || "";
    }

    if (isQq) {
      const songMid = rawSongId.slice(3);
      const [qqAudio, qqRawLyrics] = await Promise.all([
        resolveQqAudioUrl(songMid, qqCookie),
        getQqLyrics(songMid),
      ]);

      // 若 QQ 音乐无可用合法直链（如受会员限制），严格按同名同歌手尝试切换到网易云合法音源与对应歌词
      if (!qqAudio.playable && fallbackName) {
        const candidates = await searchSongs(`${fallbackName} ${fallbackArtists}`.trim(), 1, 6);
        for (const cand of candidates) {
          if (!isStrictSameSong(fallbackName, fallbackArtists, cand.name, cand.artists)) continue;
          const neAudio = await resolveAudioUrl(cand.id, cand.name, cand.artists, neteaseCookie);
          if (neAudio.playable) {
            const neRawLyrics = await getRawLyrics(cand.id);
            const lyrics = await buildBilingualLyrics(
              neRawLyrics.lrc || qqRawLyrics.lrc,
              neRawLyrics.tlyric || qqRawLyrics.tlyric,
              neRawLyrics.yrc
            );
            return NextResponse.json({
              code: 0,
              track: {
                id: rawSongId,
                name: fallbackName || cand.name,
                artists: fallbackArtists || cand.artists,
                album: fallbackAlbum || cand.album,
                cover: fallbackCover || cand.cover,
                coverProxy: (fallbackCover || cand.cover)
                  ? `/api/cover-proxy?url=${encodeURIComponent(fallbackCover || cand.cover)}`
                  : "",
                duration: cand.duration || 0,
                source: "netease",
              },
              audio: { ...neAudio, message: "已自动切换至网易云同名音源" },
              lyrics,
            });
          }
        }
      }

      const lyrics = await buildBilingualLyrics(qqRawLyrics.lrc, qqRawLyrics.tlyric);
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
        audio: qqAudio,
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
      neteaseCookie
    );

    // 严格保证歌词源与当前歌曲源完全一致，优先消费官方 YRC 逐字时间戳
    const lyrics = await buildBilingualLyrics(
      rawLyricsInitial.lrc,
      rawLyricsInitial.tlyric,
      rawLyricsInitial.yrc
    );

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
