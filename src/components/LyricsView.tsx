import { AlertCircle } from "lucide-react";
import type { useLyrics } from "@/hooks/useLyrics";
import type { useLyricTimeline } from "@/hooks/useLyricTimeline";

interface Props {
  lyrics: ReturnType<typeof useLyrics>;
  timeline: ReturnType<typeof useLyricTimeline>;
  audioUnavailableMsg: string;
  onRetry: () => void;
  onBack: () => void;
  onBind: () => void;
  onSeek: (index: number) => void;
}

export function LyricsView({ lyrics, timeline, audioUnavailableMsg, onRetry, onBack, onBind, onSeek }: Props) {
  const { preparedLyrics, hint } = lyrics;
  const { lyricsViewportRef, lyricsReelRef, reelLineRefs, unitSpanRefs, activeLyricIdx,
    handleLyricsWheel, exitManualBrowse, isBrowsingLyrics } = timeline;
  return (
    <section
      ref={lyricsViewportRef}
      onWheel={handleLyricsWheel}
      className="lyrics-reel-mask relative z-[3] min-h-0 flex-1 overflow-hidden px-2 pb-14 md:px-20"
      aria-live="polite"
    >
      {audioUnavailableMsg ? (
        <div
          data-stop-stage-click
          className="flex h-full w-full flex-col items-center justify-center gap-4 text-center cursor-default"
        >
          <div className="flex h-16 w-16 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-white/75 backdrop-blur-xl">
            <AlertCircle className="h-7 w-7" strokeWidth={1.6} />
          </div>
          <div className="text-2xl font-bold tracking-wide text-white md:text-3xl">
            {audioUnavailableMsg || "找不到对应音源"}
          </div>
          <p className="max-w-md text-sm text-white/55">
            请检查网络或平台账号，或尝试其他歌曲
          </p>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
            <button type="button" onClick={onRetry}
              className="rounded-full bg-white/90 px-5 py-2 text-xs font-bold text-[#0c101a] transition hover:bg-white"
            >
              重新播放
            </button>
            <button
              type="button"
              onClick={onBack}
              className="rounded-full bg-white/10 px-5 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
            >
              返回选歌
            </button>
            <button type="button" onClick={onBind}
              className="rounded-full bg-white/10 px-5 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
            >
              绑定平台会员音源
            </button>
          </div>
        </div>
      ) : (
        <div ref={lyricsReelRef} className="relative flex w-full flex-col items-center gap-3 will-change-transform md:gap-4">
          {preparedLyrics.length === 0 ? (
            <div className="pt-[30vh] text-2xl font-semibold text-white/55">{hint}</div>
          ) : (
            preparedLyrics.map((line, lineIdx) => {
              const isActive = lineIdx === activeLyricIdx;
              const isNeighbor = activeLyricIdx >= 0 && Math.abs(lineIdx - activeLyricIdx) === 1;
              const canSeek = isActive || isNeighbor || isBrowsingLyrics || (lineIdx > activeLyricIdx && lineIdx <= activeLyricIdx + 3);
              const length = Array.from(line.text).reduce((n, c) => n + (/^[\x00-\x7F]$/.test(c) ? .55 : 1), 0);
              return (
                <button type="button"
                  key={`${line.time}-${lineIdx}`}
                  data-length={length > 24 ? "long" : length > 12 ? "medium" : "short"}
                  ref={(el) => {
                    reelLineRefs.current[lineIdx] = el;
                  }}
                  onClick={(ev) => {
                    ev.stopPropagation();
                    exitManualBrowse(false);
                    onSeek(lineIdx);
                  }}
                  aria-current={isActive || undefined}
                  tabIndex={canSeek ? 0 : -1}
                  className={`reel-line flex w-full max-w-[min(1160px,88vw)] flex-col items-center text-center origin-center will-change-transform cursor-pointer ${
                    isActive ? "is-active" : isNeighbor && !isBrowsingLyrics ? "is-neighbor" : ""
                  } ${canSeek ? "pointer-events-auto" : "pointer-events-none"} ${isBrowsingLyrics ? "hover:!opacity-95" : ""}`}
                >
                  <div lang={line.language} className="lyric-text text-[clamp(1.7rem,7.2vw,2.55rem)] font-extrabold leading-[1.56] tracking-[0.035em] [word-break:keep-all] drop-shadow-[0_8px_28px_rgba(0,0,0,0.44)] md:text-[clamp(2.2rem,4.6vw,4.1rem)]">
                    {line.units.map((u, uIdx) =>
                      u.type === "space" ? (
                        <span
                          key={uIdx}
                          ref={(sp) => {
                            if (!unitSpanRefs.current[lineIdx]) unitSpanRefs.current[lineIdx] = [];
                            unitSpanRefs.current[lineIdx][uIdx] = sp;
                          }}
                          className="kara-space"
                          aria-hidden="true"
                        >
                          {" "}
                        </span>
                      ) : (
                        <span
                          key={uIdx}
                          ref={(sp) => {
                            if (!unitSpanRefs.current[lineIdx]) unitSpanRefs.current[lineIdx] = [];
                            unitSpanRefs.current[lineIdx][uIdx] = sp;
                          }}
                          className={`kara-unit ${u.type === "word" ? "is-latin" : ""}`}
                          style={{ ["--fill" as string]: "0%" }}
                        >
                          {u.reading ? (
                            <ruby lang="ja">
                              <span className="kara-text">{u.text}</span>
                              <rt>{u.reading}</rt>
                            </ruby>
                          ) : (
                            <span className="kara-text">{u.text}</span>
                          )}
                        </span>
                      )
                    )}
                  </div>
                  {line.trans && (
                    <div lang={line.translationLanguage} className="lyric-text reel-trans" aria-hidden={!isActive}>
                      {line.trans}
                    </div>
                  )}
                </button>
              );
            })
          )}
        </div>
      )}
    </section>
  );
}
