import { libraryChanged } from "@/lib/library-updates";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { importPlaylist } from "@/lib/import-playlist";
import { providers } from "@/lib/providers";
import { prisma } from "@/lib/prisma";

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

    const remotePlaylists = await providers[platform].playlists(account.externalUid, account.cookie, 8);
    if (!remotePlaylists.length) return NextResponse.json({message:"未读取到歌单，请检查平台授权"}, {status:422});
    const incomplete = remotePlaylists.filter(list => list.incomplete).length;
    let syncedCount = 0;
    let totalSongs = 0;

    for (const rpl of remotePlaylists) {
      if (!rpl.id || (rpl.incomplete && !rpl.songs.length)) continue;
      totalSongs += await importPlaylist(
        prisma, { userId: user.id, platform, accountId: account.externalUid },
        rpl, `同步自${platformLabel} (${account.nickname})`,
      );
      syncedCount++;
    }

    console.log("[Platform:Sync] 同步完成", { platform, syncedCount, totalSongs });
    libraryChanged(user.id);
    return NextResponse.json({
      ok: true, incomplete,
      syncedPlaylists: syncedCount,
      syncedSongs: totalSongs,
      message: `已同步 ${syncedCount} 个${platformLabel}歌单（共 ${totalSongs} 首曲目）` +
        (incomplete ? `，${incomplete} 个歌单未完整获取，请稍后重试` : ""),
    });
  } catch (err) {
    console.error("[POST /api/platforms/sync] error:", err);
    return NextResponse.json({ message: "歌单同步失败，请检查登录状态是否仍在有效期内" }, { status: 500 });
  }
}
