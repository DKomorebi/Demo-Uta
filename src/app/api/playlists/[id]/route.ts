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

  const deleted = await prisma.playlist.deleteMany({
    where: { id: playlistId, userId: user.id },
  });
  if (deleted.count === 0) {
    return NextResponse.json({ message: "歌单不存在" }, { status: 404 });
  }
  libraryChanged(user.id);
  return NextResponse.json({ ok: true });
}
