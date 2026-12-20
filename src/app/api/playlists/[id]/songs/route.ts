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
      hidden: false,
      manuallyAdded: true,
      name: body.name,
      artists: body.artists || "",
      album: body.album || "",
      cover: body.cover || "",
      duration: Number(body.duration || 0),
    },
    create: {
      manuallyAdded: true,
      playlistId,
      songId,
      name: body.name,
      artists: body.artists || "",
      album: body.album || "",
      cover: body.cover || "",
      duration: Number(body.duration || 0),
    },
  });

  // 仅在新曲目有封面时更新歌单封面。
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
  return changeSongVisibility(request, context, false);
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return changeSongVisibility(request, context, true);
}

async function changeSongVisibility(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
  restore: boolean,
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });

  const { id } = await context.params;
  const playlistId = Number(id);
  const songId = (request.nextUrl.searchParams.get("songId") || "").trim();
  const restoreAll = restore && request.nextUrl.searchParams.get("restoreAll") === "true";
  if (!Number.isInteger(playlistId) || (restoreAll ? request.nextUrl.searchParams.has("songId") : !songId)) {
    return NextResponse.json({ message: "无效的歌单或歌曲" }, { status: 400 });
  }

  const result = await prisma.$transaction(async tx => {
    const playlist = await tx.playlist.findFirst({
      where: { id: playlistId, userId: user.id },
      select: { origin: { select: { platform: true, orderSynced: true } } },
    });
    if (!playlist) return null;
    if (restoreAll) {
      const { count } = await tx.playlistSong.updateMany({
        where: { playlistId, hidden: true },
        data: { hidden: false },
      });
      return { message: `已恢复 ${count} 首歌曲` };
    }
    const song = await tx.playlistSong.findUnique({ where: { playlistId_songId: { playlistId, songId } } });
    if (!song) return restore ? null : { hidden: false };
    const fromPlatform = playlist.origin?.platform === "netease" || playlist.origin?.platform === "qq";
    // 平台曲目只在本地隐藏。旧歌单尚无完整排序时，用手动添加标记区分本地曲目。
    const hide = fromPlatform && (song.hidden || song.platformPosition !== null ||
      (!playlist.origin?.orderSynced && !song.manuallyAdded));
    if (restore || hide) {
      await tx.playlistSong.update({ where: { id: song.id }, data: { hidden: !restore } });
    } else {
      await tx.playlistSong.delete({ where: { id: song.id } });
    }
    return { hidden: !restore && hide };
  });
  if (!result) return NextResponse.json({ message: "歌单或歌曲不存在" }, { status: 404 });
  libraryChanged(user.id);
  return NextResponse.json({ ok: true, ...result });
}
