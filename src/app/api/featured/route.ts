import { HOME_SONG_SLOTS } from "@/config/layout";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getFeaturedSongs } from "@/lib/netease";
import { prisma } from "@/lib/prisma";
import type { SongMeta } from "@/types/music";

/**
 * 首页候选歌曲依次取自喜爱歌曲、歌单和热门歌曲。
 * 前端先展示播放历史，再用这些候选歌曲补齐剩余位置。
 */
export async function GET() {
  try {
    const user = await getCurrentUser();
    const collected: SongMeta[] = [];
    const seen = new Set<string>();

    if (user) {
      const [favorites, playlists] = await Promise.all([
        prisma.favorite.findMany({
          where: { userId: user.id },
          orderBy: { createdAt: "desc" },
          take: HOME_SONG_SLOTS,
        }),
        prisma.playlist.findMany({
          where: { userId: user.id },
          orderBy: { updatedAt: "desc" },
          include: {
            origin: { select: { remoteId: true } },
            songs: { where: { hidden: false }, orderBy: { addedAt: "desc" }, take: 12 },
          },
          take: 6,
        }),
      ]);

      const pushSong = (r: {
        songId: string;
        name: string;
        artists: string;
        album: string;
        cover: string;
        duration: number;
      }) => {
        if (collected.length >= HOME_SONG_SLOTS || seen.has(r.songId)) return;
        seen.add(r.songId);
        collected.push({
          id: r.songId,
          name: r.name,
          artists: r.artists,
          album: r.album,
          cover: r.cover,
          coverProxy: r.cover ? `/api/cover-proxy?url=${encodeURIComponent(r.cover)}` : "",
          duration: r.duration,
          source: r.songId.startsWith("qq:") ? "qq" : "netease",
          playableHint: true,
        });
      };

      for (const fav of favorites) pushSong(fav);

      // 有平台来源的歌单优先于本地歌单。
      const sortedPlaylists = [...playlists].sort((a, b) => {
        const aSync = a.origin ? 1 : 0;
        const bSync = b.origin ? 1 : 0;
        return bSync - aSync;
      });
      for (const pl of sortedPlaylists) {
        for (const s of pl.songs) pushSong(s);
        if (collected.length >= HOME_SONG_SLOTS) break;
      }
    }

    if (collected.length < HOME_SONG_SLOTS) {
      const randomHot = await getFeaturedSongs(HOME_SONG_SLOTS * 2);
      for (const item of randomHot) {
        if (collected.length >= HOME_SONG_SLOTS) break;
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        collected.push(item);
      }
    }

    return NextResponse.json({ code: 0, items: collected.slice(0, HOME_SONG_SLOTS) });
  } catch (err) {
    console.error("[/api/featured] error:", err);
    return NextResponse.json({ code: 500, items: [], message: "获取精选曲单失败" }, { status: 500 });
  }
}
