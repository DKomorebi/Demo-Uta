import { libraryChanged } from "@/lib/library-updates";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });

  const { id } = await context.params;
  const playlistId = Number(id);
  if (!Number.isInteger(playlistId)) {
    return NextResponse.json({ message: "无效歌单 ID" }, { status: 400 });
  }

  const deleted = await prisma.$transaction(async tx => {
    const playlist = await tx.playlist.findFirst({
      where: { id: playlistId, userId: user.id },
      include: { origin: true },
    });
    if (!playlist) return false;
    const origin = playlist.origin;
    // 移除平台歌单时记录来源，后续同步默认跳过，平台上的原歌单保持不变。
    if (origin?.platform === "netease" || origin?.platform === "qq") {
      const { userId, platform, accountId, remoteId } = origin;
      const identity = { userId, platform, accountId, remoteId };
      const { name, cover } = playlist;
      await tx.skippedPlaylist.upsert({
        where: { userId_platform_accountId_remoteId: identity },
        create: { ...identity, name, cover },
        update: { name, cover },
      });
    }
    await tx.playlist.delete({ where: { id: playlistId } });
    return true;
  });
  if (!deleted) {
    return NextResponse.json({ message: "歌单不存在" }, { status: 404 });
  }
  libraryChanged(user.id);
  return NextResponse.json({ ok: true });
}
