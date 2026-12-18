import type { HistoryRecord, SongMeta } from "@/types/music";
import { getProxiedCoverUrl } from "./client-utils.ts";

export const HOME_SONG_SLOTS = 8;

export function historyToSongMeta(
  record: Pick<HistoryRecord, "songId" | "name" | "artists" | "album" | "cover" | "duration">,
): SongMeta {
  return {
    id: record.songId,
    name: record.name,
    artists: record.artists,
    album: record.album,
    cover: record.cover,
    coverProxy: getProxiedCoverUrl(record.cover),
    duration: record.duration,
    source: record.songId.startsWith("qq:") ? "qq" : "netease",
    playableHint: true,
  };
}

/** 首页固定位置：播放历史优先，不足时以精选补位，按歌曲 id 去重。 */
export function buildHomeSongs(
  historySongs: readonly SongMeta[],
  featuredSongs: readonly SongMeta[],
  limit = HOME_SONG_SLOTS,
): SongMeta[] {
  if (limit <= 0) return [];
  const seen = new Set<string>();
  const result: SongMeta[] = [];
  for (const list of [historySongs, featuredSongs]) {
    for (const song of list) {
      if (seen.has(song.id)) continue;
      seen.add(song.id);
      result.push(song);
      if (result.length >= limit) return result;
    }
  }
  return result;
}
