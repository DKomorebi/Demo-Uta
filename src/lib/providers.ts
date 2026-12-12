import type { RemotePlaylist } from "./import-playlist";
import type { AudioResolution, SongMeta } from "@/types/music";
import { fetchNeteaseUserPlaylistsWithSongs, getRawLyrics, resolveAudioUrl, searchSongs } from "./netease";
import { fetchQqUserPlaylistsWithSongs, getQqLyrics, resolveQqAudioUrl, searchQqSongs } from "./qqmusic";

type Platform = "netease" | "qq";
interface Provider {
  audio(id: string, cookie?: string): Promise<AudioResolution>;
  lyrics(id: string): Promise<{ lrc: string; yrc?: string }>;
  search(keyword: string, page: number, limit: number): Promise<SongMeta[]>;
  playlists(uid: string, cookie: string, limit: number): Promise<RemotePlaylist[]>;
}

export const providers: Record<Platform, Provider> = {
  netease: {
    audio: (id, cookie) => resolveAudioUrl(id, "", "", cookie),
    search: searchSongs,
    lyrics: getRawLyrics,
    playlists: fetchNeteaseUserPlaylistsWithSongs,
  },
  qq: {
    audio: resolveQqAudioUrl,
    search: (keyword, page, limit) => searchQqSongs(keyword, limit, page),
    lyrics: getQqLyrics,
    playlists: fetchQqUserPlaylistsWithSongs,
  },
};

export function parseTrackId(raw: string) {
  if (/^qq:[a-z0-9]+$/i.test(raw)) return { platform: "qq" as const, id: raw.slice(3) };
  if (/^\d+$/.test(raw)) return { platform: "netease" as const, id: raw };
  return null;
}
