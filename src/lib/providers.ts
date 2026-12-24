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
  audio(id: string, cookie?: string, quality?: "auto" | "standard", durationMs?: number, signal?: AbortSignal): Promise<AudioResolution>;
  lyrics(id: string): Promise<{ lrc: string; tlyric: string; yrc?: string; roma?: string; yroma?: string }>;
  search(keyword: string, page: number, limit: number): Promise<SongMeta[]>;
  searchArtists(keyword: string, page: number, limit: number): Promise<ArtistMeta[]>;
  searchAlbums(keyword: string, page: number, limit: number): Promise<AlbumMeta[]>;
  playlists(uid: string, cookie: string, limit: number): Promise<RemotePlaylist[]>;
}

export const providers: Record<Platform, Provider> = {
  netease: {
    audio: (id, cookie, quality, durationMs, signal) => resolveAudioUrl(id, "", "", cookie, quality, signal, durationMs),
    search: searchSongs,
    searchArtists: (keyword, _page, limit) => searchNeteaseArtists(keyword, limit),
    searchAlbums: (keyword, _page, limit) => searchNeteaseAlbums(keyword, limit),
    lyrics: getRawLyrics,
    playlists: fetchNeteaseUserPlaylistsWithSongs,
  },
  qq: {
    audio: (id, cookie, _quality, _durationMs, signal) => resolveQqAudioUrl(id, cookie, signal),
    search: (keyword, page, limit) => searchQqSongs(keyword, limit, page),
    searchArtists: (keyword, page, limit) => searchQqArtists(keyword, limit, page),
    searchAlbums: (keyword, page, limit) => searchQqAlbums(keyword, limit, page),
    lyrics: getQqLyrics,
    playlists: fetchQqUserPlaylistsWithSongs,
  },
};

// 保留旧曲库的纯数字网易云 ID，QQ 音乐用 qq: 前缀区分。
export function parseTrackId(raw: string) {
  if (/^qq:[a-z0-9]+$/i.test(raw)) return { platform: "qq" as const, id: raw.slice(3) };
  if (/^\d+$/.test(raw)) return { platform: "netease" as const, id: raw };
  return null;
}
