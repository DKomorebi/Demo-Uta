import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getFeaturedSongs } from "@/lib/netease";
import { prisma } from "@/lib/prisma";
import type { SongMeta } from "@/types/music";

/**
 * 首页精选补位池：
 * - 未登录：随机展示 8 首热门日语歌曲
 * - 已登录：优先展示用户喜爱歌曲，其次展示用户同步/自建歌单中的歌曲，不足 8 首以随机热门日语曲补齐
 * 首页最终 8 首由前端按“播放历史优先、本接口补位”的顺序组装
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
          take: 8,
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
        if (collected.length >= 8 || seen.has(r.songId)) return;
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

      // 1. 优先展示喜爱歌曲
      for (const fav of favorites) pushSong(fav);

      // 2. 其次展示同步歌单 / 自建歌单中的歌曲（优先同步歌单）
      const sortedPlaylists = [...playlists].sort((a, b) => {
        const aSync = a.origin ? 1 : 0;
        const bSync = b.origin ? 1 : 0;
        return bSync - aSync;
      });
      for (const pl of sortedPlaylists) {
        for (const s of pl.songs) pushSong(s);
        if (collected.length >= 8) break;
      }
    }

    // 不足 8 首时以随机热门日语歌曲补齐
    if (collected.length < 8) {
      const randomHot = await getFeaturedSongs(16);
      for (const item of randomHot) {
        if (collected.length >= 8) break;
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        collected.push(item);
      }
    }

    return NextResponse.json({ code: 0, items: collected.slice(0, 8) });
  } catch (err) {
    console.error("[/api/featured] error:", err);
    return NextResponse.json({ code: 500, items: [], message: "获取精选曲单失败" }, { status: 500 });
  }
}
