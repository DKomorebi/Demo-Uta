import type { RemotePlaylist } from "./import-playlist";
import type { AlbumMeta, ArtistMeta, AudioResolution, SongMeta } from "@/types/music";
import {
  fetchNeteaseUserPlaylistsWithSongs,
  getRawLyrics,
  resolveAudioUrl,
  searchAlbums as searchNeteaseAlbums,
  searchArtists as searchNeteaseArtists,
  searchSongs,
} from "./netease";
import {
  fetchQqUserPlaylistsWithSongs,
  getQqLyrics,
  resolveQqAudioUrl,
  searchQqAlbums,
  searchQqArtists,
  searchQqSongs,
} from "./qqmusic";

type Platform = "netease" | "qq";
interface Provider {
  audio(id: string, cookie?: string, quality?: "auto" | "standard"): Promise<AudioResolution>;
  lyrics(id: string): Promise<{ lrc: string; tlyric: string; yrc?: string }>;
  search(keyword: string, page: number, limit: number): Promise<SongMeta[]>;
  searchArtists(keyword: string, page: number, limit: number): Promise<ArtistMeta[]>;
  searchAlbums(keyword: string, page: number, limit: number): Promise<AlbumMeta[]>;
  playlists(uid: string, cookie: string, limit: number): Promise<RemotePlaylist[]>;
}

export const providers: Record<Platform, Provider> = {
  netease: {
    audio: (id, cookie, quality) => resolveAudioUrl(id, "", "", cookie, quality),
    search: searchSongs,
    searchArtists: (keyword, _page, limit) => searchNeteaseArtists(keyword, limit),
    searchAlbums: (keyword, _page, limit) => searchNeteaseAlbums(keyword, limit),
    lyrics: getRawLyrics,
    playlists: fetchNeteaseUserPlaylistsWithSongs,
  },
  qq: {
    audio: resolveQqAudioUrl,
    search: (keyword, page, limit) => searchQqSongs(keyword, limit, page),
    searchArtists: (keyword, page, limit) => searchQqArtists(keyword, limit, page),
    searchAlbums: (keyword, page, limit) => searchQqAlbums(keyword, limit, page),
    lyrics: getQqLyrics,
    playlists: fetchQqUserPlaylistsWithSongs,
  },
};

export function parseTrackId(raw: string) {
  if (/^qq:[a-z0-9]+$/i.test(raw)) return { platform: "qq" as const, id: raw.slice(3) };
  if (/^\d+$/.test(raw)) return { platform: "netease" as const, id: raw };
  return null;
}
