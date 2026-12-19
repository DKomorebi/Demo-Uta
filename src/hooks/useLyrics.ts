import { useEffect, useMemo, useState } from "react";
import { prepareLyrics } from "@/lib/lyric-timeline";
import { reconcileLyrics } from "@/lib/lyric-source";
import type { LyricLine } from "@/types/music";

function useSource(id: string) {
  const [loaded, setLoaded] = useState<{ id: string; lines: LyricLine[]; error?: boolean }>();
  useEffect(() => {
    setLoaded(undefined);
    if (!id) return;
    const controller = new AbortController();
    async function load() {
      const response = await fetch("/api/lyrics/" + encodeURIComponent(id), {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
      });
      if (!response.ok) throw new Error("歌词请求失败");
      const { lyrics } = await response.json();
      if (!Array.isArray(lyrics)) throw new Error("歌词格式错误");
      return lyrics as LyricLine[];
    }
    load().then(lines => {
      if (!controller.signal.aborted) setLoaded({ id, lines });
    }).catch(() => {
      if (!controller.signal.aborted) setLoaded({ id, lines: [], error: true });
    });
    return () => controller.abort();
  }, [id]);
  return loaded?.id === id ? loaded : undefined;
}

export function useLyrics(songId: string, lyricsId: string) {
  const original = useSource(songId);
  const alternate = useSource(lyricsId !== songId ? lyricsId : "");
  // 先显示已返回的歌词，两个音源都就绪后再合并译文。
  const lines = useMemo(() => original && alternate
    ? reconcileLyrics(original.lines, alternate.lines)
    : (original ?? alternate)?.lines, [original, alternate]);
  const preparedLyrics = useMemo(() => prepareLyrics(lines ?? []), [lines]);
  const pending = !original || (lyricsId !== songId && !alternate);
  const hint = original?.error || alternate?.error ? "歌词暂时无法加载" : "暂无歌词";
  return { preparedLyrics, hint, pending, songId };
}
