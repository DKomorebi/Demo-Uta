import type { PrismaClient } from "@prisma/client";
import type { SongMeta } from "@/types/music";

export interface RemotePlaylist {
  id: string;
  name: string;
  cover: string;
  songs: SongMeta[];
  incomplete?: boolean;
}

export async function importPlaylist(
  prisma: PrismaClient,
  owner: { userId: number; platform: string; accountId: string },
  rpl: RemotePlaylist,
  description: string,
) {
  const identity = { ...owner, remoteId: rpl.id };
  const songs = [...new Map(rpl.songs.filter(s => s.id && s.name).map(s => [s.id, s])).values()];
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
    const old = await tx.playlistSong.findMany({ where: {playlistId} });
    const byId = new Map(old.map(s => [s.songId, s]));
    const added = [];
    for (const song of songs) {
      const { name, artists, album, cover, duration } = song;
      const fields = { name, artists, album, cover, duration };
      const row = byId.get(song.id);
      if (!row) added.push({ ...fields, playlistId, songId: song.id });
      else if (row.name !== name || row.artists !== artists || row.album !== album ||
        row.cover !== cover || row.duration !== duration) {
        await tx.playlistSong.update({ where:{id:row.id}, data:fields });
      }
    }
    // 曲库按添加时间和行号降序读取，同批次按倒序写入。保留手动添加和平台暂不可见的曲目。
    added.reverse();
    for (let i = 0; i < added.length; i += 100) {
      await tx.playlistSong.createMany({data:added.slice(i,i+100)});
    }
  }, { timeout: 20000 });
  return songs.length;
}
