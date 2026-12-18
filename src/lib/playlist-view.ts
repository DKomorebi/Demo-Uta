import type { Prisma } from "@prisma/client";

export const libraryPlaylistInclude = {
  origin: { select: { platform: true, orderSynced: true } },
  songs: { orderBy: [{ addedAt: "desc" }, { id: "desc" }] },
} satisfies Prisma.PlaylistInclude;

type Playlist = Prisma.PlaylistGetPayload<{ include: typeof libraryPlaylistInclude }>;

export function playlistView(playlist: Playlist) {
  const songs = playlist.songs.filter(song => !song.hidden);
  if (playlist.origin?.orderSynced) {
    songs.sort((left, right) =>
      (left.platformPosition ?? Infinity) - (right.platformPosition ?? Infinity) || left.id - right.id,
    );
  }
  return { ...playlist, songs, hiddenSongs: playlist.songs.filter(song => song.hidden) };
}
