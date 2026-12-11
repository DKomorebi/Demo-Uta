import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { fetchNeteaseUserPlaylistsWithSongs } from "@/lib/netease";
import { prisma } from "@/lib/prisma";
import { fetchQqUserPlaylistsWithSongs } from "@/lib/qqmusic";

/** 一键将用户已绑定音乐平台的歌单同步至 Prisma 本地歌单库（支持网易云与 QQ 音乐） */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });

  try {
    const body = (await request.json().catch(() => ({}))) as { platform?: string };
    const platform = body.platform === "qq" ? "qq" : "netease";

    const account = await prisma.platformAccount.findUnique({
      where: { userId_platform: { userId: user.id, platform } },
    });
    if (!account) {
      return NextResponse.json({ message: "尚未绑定该音乐平台账号" }, { status: 404 });
    }

    const platformLabel = platform === "qq" ? "QQ 音乐" : "网易云音乐";
    console.log("[Platform:Sync] 开始同步歌单", { userId: user.id, platform, uid: account.externalUid });

    const remotePlaylists =
      platform === "qq"
        ? await fetchQqUserPlaylistsWithSongs(account.externalUid, account.cookie, 8)
        : await fetchNeteaseUserPlaylistsWithSongs(account.externalUid, account.cookie, 8);

    let syncedCount = 0;
    let totalSongs = 0;

    for (const rpl of remotePlaylists) {
      const targetName = rpl.name.slice(0, 40);
      let localPl = await prisma.playlist.findFirst({
        where: { userId: user.id, name: targetName },
      });

      if (!localPl) {
        localPl = await prisma.playlist.create({
          data: {
            userId: user.id,
            name: targetName,
            description: `同步自${platformLabel} (${account.nickname})`,
            cover: rpl.cover,
          },
        });
      } else if (rpl.cover) {
        await prisma.playlist.update({
          where: { id: localPl.id },
          data: { cover: rpl.cover },
        });
      }

      for (const s of rpl.songs) {
        if (!s.id || !s.name) continue;
        await prisma.playlistSong.upsert({
          where: { playlistId_songId: { playlistId: localPl.id, songId: s.id } },
          update: {
            name: s.name,
            artists: s.artists,
            album: s.album,
            cover: s.cover,
            duration: s.duration,
          },
          create: {
            playlistId: localPl.id,
            songId: s.id,
            name: s.name,
            artists: s.artists,
            album: s.album,
            cover: s.cover,
            duration: s.duration,
          },
        });
        totalSongs++;
      }
      syncedCount++;
    }

    console.log("[Platform:Sync] 同步完成", { platform, syncedCount, totalSongs });
    return NextResponse.json({
      ok: true,
      syncedPlaylists: syncedCount,
      syncedSongs: totalSongs,
      message: `已同步 ${syncedCount} 个${platformLabel}歌单（共 ${totalSongs} 首曲目）`,
    });
  } catch (err) {
    console.error("[POST /api/platforms/sync] error:", err);
    return NextResponse.json({ message: "歌单同步失败，请检查登录状态是否仍在有效期内" }, { status: 500 });
  }
}
