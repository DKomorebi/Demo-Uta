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
  restoreId?: number,
) {
  const identity = { ...owner, remoteId: rpl.id };
  const key = { userId_platform_accountId_remoteId: identity };
  const songs = [...new Map(rpl.songs.filter(s => s.id && s.name).map(s => [s.id, s])).values()];
  return prisma.$transaction(async tx => {
    const skipped = await tx.skippedPlaylist.findUnique({ where: key, select: { id: true } });
    // 已移除的歌单只接受指定记录的恢复请求，普通同步不能将其重新导入。
    if (skipped?.id !== restoreId) return null;

    const { playlistId } = await tx.playlistOrigin.upsert({
      where: key,
      create: {
        ...identity,
        orderSynced: !rpl.incomplete,
        playlist: { create: {
          userId: owner.userId, name: rpl.name.slice(0, 40), cover: rpl.cover,
          description,
        } },
      },
      update: {
        orderSynced: rpl.incomplete ? undefined : true,
        playlist: { update: { name: rpl.name.slice(0, 40), cover: rpl.cover || undefined } },
      },
      select: { playlistId: true },
    });
    const old = await tx.playlistSong.findMany({ where: {playlistId} });
    const byId = new Map(old.map(s => [s.songId, s]));
    let nextPosition = old.reduce((next, song) => Math.max(next, (song.platformPosition ?? -1) + 1), 0);
    const added = [];
    for (const [index, song] of songs.entries()) {
      const { name, artists, album, cover, duration } = song;
      const fields = { name, artists, album, cover, duration };
      const row = byId.get(song.id);
      byId.delete(song.id);
      const platformPosition = rpl.incomplete ? (row ? row.platformPosition : nextPosition++) : index;
      if (!row) added.push({ ...fields, playlistId, songId: song.id, platformPosition });
      else if (row.name !== name || row.artists !== artists || row.album !== album ||
        row.cover !== cover || row.duration !== duration || row.platformPosition !== platformPosition) {
        await tx.playlistSong.update({ where:{id:row.id}, data:{...fields, platformPosition} });
      }
    }
    // 仅在平台返回完整列表时清理缺失曲目，保留用户隐藏和手动添加的记录。
    if (!rpl.incomplete) {
      const missing = [...byId.values()].filter(song => song.platformPosition !== null);
      for (let i = 0; i < missing.length; i += 100) {
        const batch = missing.slice(i, i + 100);
        const prune = batch.filter(song => !song.hidden && !song.manuallyAdded).map(song => song.id);
        const retain = batch.filter(song => song.hidden || song.manuallyAdded).map(song => song.id);
        if (prune.length) await tx.playlistSong.deleteMany({ where: { id: { in: prune } } });
        if (retain.length) await tx.playlistSong.updateMany({ where: { id: { in: retain } }, data: { platformPosition: null } });
      }
    }
    // 旧歌单在首次完整同步前按添加时间倒序展示，因此同批歌曲倒序写入。
    added.reverse();
    for (let i = 0; i < added.length; i += 100) {
      await tx.playlistSong.createMany({data:added.slice(i,i+100)});
    }
    if (restoreId !== undefined) await tx.skippedPlaylist.delete({ where: { id: restoreId } });
    return songs.length;
  }, { timeout: 20000 });
}
