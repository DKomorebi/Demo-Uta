import type { AudioResolution, SongMeta } from "@/types/music";

type Recording = Pick<SongMeta, "id" | "name" | "artists" | "duration">;
const normalize = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
// QQ 有时在歌手名后附加本地化姓名。曲名保留现场、翻唱、混音等版本信息。
const artistName = (name: string) => name.normalize("NFKC")
  .replace(/\s*\([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}·・ ]+\)(?=\s*(?:\/|$))/gu, "");

export async function findEdition(
  track: Recording,
  search: (query: string) => Promise<SongMeta[]>,
  resolve: (song: SongMeta) => Promise<AudioResolution>,
  signal: AbortSignal
) {
  const artists = artistName(track.artists);
  if (!track.name.trim() || !artists.trim() || signal.aborted) return;
  const list = await search(track.name + " " + artists);
  const seen = new Set([track.id]);
  const candidates = list.filter(song => {
    if (seen.has(song.id) || normalize(song.name) !== normalize(track.name) ||
        normalize(artistName(song.artists)) !== normalize(artists) ||
        (track.duration && Math.abs(song.duration - track.duration) > 2500)) return false;
    seen.add(song.id);
    return true;
  }).sort((a,b) => Number(!!b.playableHint) - Number(!!a.playableHint) ||
    Math.abs(a.duration - track.duration) - Math.abs(b.duration - track.duration));

  // 保留首个试听结果，继续查找完整版，避免试听片段提前结束匹配。
  let preview;
  for (const song of candidates.slice(0, 6)) {
    if (signal.aborted) break;
    const audio = await resolve(song).catch(() => null);
    if (!audio?.playable) continue;
    if (!audio.previewSeconds) return { song, audio };
    preview ??= { song, audio };
  }
  return preview;
}
