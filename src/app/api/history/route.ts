import { libraryChanged } from "@/lib/library-updates";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });

  const items = await prisma.playHistory.findMany({
    where: { userId: user.id },
    orderBy: { playedAt: "desc" },
    take: 50,
  });
  return NextResponse.json({ items });
}

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });

  try {
    const body = (await request.json()) as {
      songId?: string;
      name?: string;
      artists?: string;
      album?: string;
      cover?: string;
      duration?: number;
    };
    const songId = String(body.songId || "").trim();
    if (!songId || !body.name) {
      return NextResponse.json({ message: "歌曲信息不完整" }, { status: 400 });
    }

    // 同一首歌最近重复播放时更新置顶，避免历史列表被同一首歌刷屏
    const item = await prisma.$transaction(async tx => {
      await tx.playHistory.deleteMany({ where: { userId: user.id, songId } });
      return tx.playHistory.create({ data: {
        userId: user.id, songId, name: body.name!, artists: body.artists || "",
        album: body.album || "", cover: body.cover || "", duration: Number(body.duration || 0),
        playedAt: new Date(),
      } });
    });
    libraryChanged(user.id);
    return NextResponse.json({ item }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/history] error:", err);
    return NextResponse.json({ message: "记录历史失败" }, { status: 500 });
  }
}

export async function DELETE() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });

  await prisma.playHistory.deleteMany({
    where: { userId: user.id },
  });
  libraryChanged(user.id);
  return NextResponse.json({ ok: true });
}
