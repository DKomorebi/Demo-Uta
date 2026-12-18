import { libraryChanged } from "@/lib/library-updates";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { libraryPlaylistInclude, playlistView } from "@/lib/playlist-view";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });

  const items = await prisma.playlist.findMany({
    where: { userId: user.id },
    include: libraryPlaylistInclude,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  return NextResponse.json({ items: items.map(playlistView) });
}

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });

  try {
    const body = (await request.json()) as { name?: string; description?: string };
    const name = (body.name || "").trim();
    if (!name || name.length > 40) {
      return NextResponse.json({ message: "歌单名称需为 1 至 40 字" }, { status: 400 });
    }

    const item = await prisma.playlist.create({
      data: {
        userId: user.id,
        name,
        description: (body.description || "").trim().slice(0, 120),
      },
      include: { songs: true },
    });
    libraryChanged(user.id);
    return NextResponse.json({ item }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/playlists] error:", err);
    return NextResponse.json({ message: "创建歌单失败" }, { status: 500 });
  }
}
