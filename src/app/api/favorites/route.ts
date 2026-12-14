import { libraryChanged } from "@/lib/library-updates";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });

  const items = await prisma.favorite.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ items });
}

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "请先登录后收藏歌曲" }, { status: 401 });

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

    const item = await prisma.favorite.upsert({
      where: { userId_songId: { userId: user.id, songId } },
      update: {
        name: body.name,
        artists: body.artists || "",
        album: body.album || "",
        cover: body.cover || "",
        duration: Number(body.duration || 0),
      },
      create: {
        userId: user.id,
        songId,
        name: body.name,
        artists: body.artists || "",
        album: body.album || "",
        cover: body.cover || "",
        duration: Number(body.duration || 0),
      },
    });
    libraryChanged(user.id);
    return NextResponse.json({ item }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/favorites] error:", err);
    return NextResponse.json({ message: "收藏失败" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });

  const songId = (request.nextUrl.searchParams.get("songId") || "").trim();
  if (!songId) return NextResponse.json({ message: "缺少 songId" }, { status: 400 });

  await prisma.favorite.deleteMany({
    where: { userId: user.id, songId },
  });
  libraryChanged(user.id);
  return NextResponse.json({ ok: true });
}
