import type { Prisma } from "@prisma/client";

export const libraryPlaylistInclude = {
  origin: { select: { platform: true, orderSynced: true } },
  songs: { orderBy: [{ addedAt: "desc" }, { id: "desc" }] },
} satisfies Prisma.PlaylistInclude;

type Playlist = Prisma.PlaylistGetPayload<{ include: typeof libraryPlaylistInclude }>;

export function playlistView(playlist: Playlist) {
  const songs = playlist.songs.filter(song => !song.hidden);
  // 首次完整同步前沿用添加时间倒序。同步后按平台顺序排列，无平台位置的歌曲按 ID 排在末尾。
  if (playlist.origin?.orderSynced) {
    songs.sort((left, right) =>
      (left.platformPosition ?? Infinity) - (right.platformPosition ?? Infinity) || left.id - right.id,
    );
  }
  return { ...playlist, songs, hiddenSongs: playlist.songs.filter(song => song.hidden) };
}
