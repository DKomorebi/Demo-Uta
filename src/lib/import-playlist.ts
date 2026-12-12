import type { PrismaClient } from "@prisma/client";
import type { SongMeta } from "@/types/music";

export interface RemotePlaylist {
  id: string;
  name: string;
  cover: string;
  songs: SongMeta[];
}

export async function importPlaylist(
  prisma: PrismaClient,
  owner: { userId: number; platform: string; accountId: string },
  rpl: RemotePlaylist,
  description: string,
) {
  const identity = { ...owner, remoteId: rpl.id };
  const songs = rpl.songs.filter(s => s.id && s.name);
  await prisma.$transaction(async tx => {
    const { playlistId } = await tx.playlistOrigin.upsert({
      where: { userId_platform_accountId_remoteId: identity },
      create: {
        ...identity,
        playlist: { create: {
          userId: owner.userId, name: rpl.name.slice(0, 40), cover: rpl.cover,
          description,
        } },
      },
      update: { playlist: { update: {
        name: rpl.name.slice(0, 40), cover: rpl.cover || undefined,
      } } },
      select: { playlistId: true },
    });
    // 平台仅返回部分歌曲，保留未返回的曲目和本地添加的歌曲。
    for (const song of songs) {
      const { name, artists, album, cover, duration } = song;
      const fields = { name, artists, album, cover, duration };
      await tx.playlistSong.upsert({
        where: { playlistId_songId: { playlistId, songId: song.id } },
        create: { ...fields, playlistId, songId: song.id },
        update: fields,
      });
    }
  });
  return songs.length;
}
