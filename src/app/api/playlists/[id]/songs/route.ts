import { libraryChanged } from "@/lib/library-updates";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });

  const { id } = await context.params;
  const playlistId = Number(id);
  const playlist = await prisma.playlist.findFirst({
    where: { id: playlistId, userId: user.id },
  });
  if (!playlist) return NextResponse.json({ message: "歌单不存在" }, { status: 404 });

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

  const song = await prisma.playlistSong.upsert({
    where: { playlistId_songId: { playlistId, songId } },
    update: {
      name: body.name,
      artists: body.artists || "",
      album: body.album || "",
      cover: body.cover || "",
      duration: Number(body.duration || 0),
    },
    create: {
      playlistId,
      songId,
      name: body.name,
      artists: body.artists || "",
      album: body.album || "",
      cover: body.cover || "",
      duration: Number(body.duration || 0),
    },
  });

  // 自动将最新添加的歌曲封面同步为歌单封面
  if (body.cover) {
    await prisma.playlist.update({
      where: { id: playlistId },
      data: { cover: body.cover },
    });
  }

  libraryChanged(user.id);
  return NextResponse.json({ item: song }, { status: 201 });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });

  const { id } = await context.params;
  const playlistId = Number(id);
  const playlist = await prisma.playlist.findFirst({
    where: { id: playlistId, userId: user.id },
  });
  if (!playlist) return NextResponse.json({ message: "歌单不存在" }, { status: 404 });

  const songId = (request.nextUrl.searchParams.get("songId") || "").trim();
  if (!songId) return NextResponse.json({ message: "缺少 songId" }, { status: 400 });

  await prisma.playlistSong.deleteMany({
    where: { playlistId, songId },
  });
  libraryChanged(user.id);
  return NextResponse.json({ ok: true });
}
