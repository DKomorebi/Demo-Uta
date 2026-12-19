import { libraryChanged } from "@/lib/library-updates";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { importPlaylist } from "@/lib/import-playlist";
import { providers } from "@/lib/providers";
import { prisma } from "@/lib/prisma";
import { fetchNeteasePlaylist } from "@/lib/netease";
import { fetchQqPlaylist } from "@/lib/qqmusic";

/** 将指定平台的歌单导入本地音乐库。传入 restoreId 时恢复已移除的歌单。 */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });

  let changed = false;
  try {
    const body = (await request.json().catch(() => ({}))) as { platform?: string; restoreId?: number };
    if (body.platform !== undefined && body.platform !== "qq" && body.platform !== "netease") {
      return NextResponse.json({ message: "无效音乐平台" }, { status: 400 });
    }
    const platform = body.platform === "qq" ? "qq" : "netease";
    const { restoreId } = body;
    if (restoreId !== undefined && (!Number.isSafeInteger(restoreId) || restoreId < 1)) {
      return NextResponse.json({ message: "无效歌单" }, { status: 400 });
    }

    const account = await prisma.platformAccount.findUnique({
      where: { userId_platform: { userId: user.id, platform } },
    });
    if (!account) {
      return NextResponse.json({ message: "尚未绑定该音乐平台账号" }, { status: 404 });
    }

    const platformLabel = platform === "qq" ? "QQ 音乐" : "网易云音乐";
    console.log("[Platform:Sync] 开始同步歌单", { userId: user.id, platform, uid: account.externalUid });
    const owner = { userId: user.id, platform, accountId: account.externalUid };
    const description = `同步自${platformLabel} (${account.nickname})`;
    if (restoreId !== undefined) {
      const skipped = await prisma.skippedPlaylist.findFirst({ where: { ...owner, id: restoreId } });
      if (!skipped) return NextResponse.json({ message: "待重新导入的歌单已变更" }, { status: 404 });
      const readPlaylist = platform === "qq" ? fetchQqPlaylist : fetchNeteasePlaylist;
      const playlist = await readPlaylist({ id: skipped.remoteId, name: skipped.name, cover: skipped.cover }, account.cookie);
      // 重新导入必须拿到完整歌单，否则保留跳过记录，避免后续同步意外恢复部分曲目。
      if (playlist.incomplete) {
        return NextResponse.json({ message: "未完整读取原平台歌单，仍会跳过该歌单，请稍后重试" }, { status: 422 });
      }
      const count = await importPlaylist(prisma, owner, playlist, description, restoreId);
      if (count === null) return NextResponse.json({ message: "待重新导入的歌单已变更" }, { status: 409 });
      changed = true;
      return NextResponse.json({ ok: true, message: `已重新导入「${playlist.name}」` });
    }

    const remotePlaylists = await providers[platform].playlists(account.externalUid, account.cookie, 8);
    if (!remotePlaylists.length) return NextResponse.json({message:"未读取到歌单，请检查平台授权"}, {status:422});
    const incomplete = remotePlaylists.filter(list => list.incomplete).length;
    let syncedCount = 0;
    let totalSongs = 0;
    let skippedCount = 0;

    for (const rpl of remotePlaylists) {
      if (!rpl.id || (rpl.incomplete && !rpl.songs.length)) continue;
      const imported = await importPlaylist(prisma, owner, rpl, description);
      if (imported === null) {
        skippedCount++;
        continue;
      }
      changed = true;
      totalSongs += imported;
      syncedCount++;
    }

    console.log("[Platform:Sync] 同步完成", { platform, syncedCount, totalSongs });
    return NextResponse.json({
      ok: true, incomplete,
      syncedPlaylists: syncedCount,
      syncedSongs: totalSongs,
      message: `已同步 ${syncedCount} 个${platformLabel}歌单（共 ${totalSongs} 首曲目）` +
        (skippedCount ? `，跳过 ${skippedCount} 个已删除歌单` : "") +
        (incomplete ? `，${incomplete} 个歌单未完整获取，请稍后重试` : ""),
    });
  } catch (err) {
    console.error("[POST /api/platforms/sync] error:", err);
    return NextResponse.json({ message: "歌单同步失败，请检查登录状态是否仍在有效期内" }, { status: 500 });
  } finally {
    if (changed) libraryChanged(user.id);
  }
}
