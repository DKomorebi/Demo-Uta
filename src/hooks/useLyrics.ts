import { useEffect, useMemo, useState } from "react";
import { prepareLyrics } from "@/lib/lyric-timeline";
import type { LyricLine } from "@/types/music";

export function useLyrics(lyricsId: string) {
  const [loaded, setLoaded] = useState<{ id: string; lines: LyricLine[]; error?: boolean }>();
  useEffect(() => {
    if (!lyricsId) return;
    const controller = new AbortController();
    setLoaded(undefined);
    async function load(): Promise<LyricLine[]> {
      const response = await fetch("/api/lyrics/" + encodeURIComponent(lyricsId), {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
      });
      if (!response.ok) throw new Error("歌词请求失败");
      return (await response.json()).lyrics;
    }
    load().then(lines => {
      if (!controller.signal.aborted) setLoaded({ id: lyricsId, lines });
    }).catch(() => {
      if (!controller.signal.aborted) setLoaded({ id: lyricsId, lines: [], error: true });
    });
    return () => controller.abort();
  }, [lyricsId]);

  const lines = loaded?.id === lyricsId ? loaded.lines : undefined;
  const preparedLyrics = useMemo(() => prepareLyrics(lines ?? []), [lines]);
  const hint = !lines ? "正在加载歌词…" : loaded?.error ? "歌词暂时无法加载" : "暂无歌词";
  return { preparedLyrics, hint };
}
