import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import gsap from "gsap";
import { timedFill, lineIndexAt, type PreparedLyricLine } from "@/lib/lyric-timeline";
import type { AudioPlayer } from "./useAudioPlayer";

export function useLyricTimeline(
  preparedLyrics: PreparedLyricLine[], player: AudioPlayer, visible: boolean,
  reduceMotionRef: RefObject<boolean>, setProgressVisual: (sec: number) => void,
) {
  const { getCurrentSec, durationRef, isPlaying, isDraggingRef, audioUnavailableMsg: audioUnavailable } = player;
  const { latencyRef } = player.pitch;
  const { audioRef } = player;
  const lyricsViewportRef = useRef<HTMLElement | null>(null);
  const lyricsReelRef = useRef<HTMLDivElement | null>(null);
  const reelLineRefs = useRef<Array<HTMLElement | null>>([]);
  const unitSpanRefs = useRef<Array<Array<HTMLSpanElement | null>>>([]);
  // 播放页滚轮自由浏览歌词状态（3.5s 无操作自动回到当前歌词）
  const manualBrowseRef = useRef<{ active: boolean; currentY: number; timer: number | null }>({
    active: false,
    currentY: 0,
    timer: null,
  });
  const [isBrowsingLyrics, setIsBrowsingLyrics] = useState(false);
  const lyricsRef = useRef<PreparedLyricLine[]>([]);
  const activeLyricIdxRef = useRef(-1);
  const [activeLyricIdx, setActiveLyricIdx] = useState(-1);
  useEffect(() => {
    lyricsRef.current = preparedLyrics;
    reelLineRefs.current.length = preparedLyrics.length;
    unitSpanRefs.current.length = preparedLyrics.length;
  }, [preparedLyrics]);
  // ==================== GSAP 连续垂直平滑滚动歌词与 Mora KTV 逐字扫光 ====================
  const resetLineSweep = useCallback((lineIdx: number, fillPct: string) => {
    const units = unitSpanRefs.current[lineIdx];
    if (!units) return;
    for (const span of units) {
      if (!span) continue;
      span.style.setProperty("--fill", fillPct);
      span.classList.remove("is-singing");
    }
  }, []);

  const scrollReelTo = useCallback(
    (nextIdx: number, animate = true) => {
      const reel = lyricsReelRef.current;
      const viewport = lyricsViewportRef.current;
      const lines = reelLineRefs.current;
      if (!reel || !viewport || !lines.length || nextIdx < 0 || nextIdx >= lines.length) return;

      const prevIdx = activeLyricIdxRef.current;
      activeLyricIdxRef.current = nextIdx;
      setActiveLyricIdx(nextIdx);

      lines.forEach((_, i) => {
        if (i < nextIdx) resetLineSweep(i, "100%");
        else if (i > nextIdx) resetLineSweep(i, "0%");
      });

      const activeEl = lines[nextIdx];
      if (!activeEl) return;
      const vpH = viewport.clientHeight || window.innerHeight * 0.68;
      const targetCenterY = vpH * 0.41;
      const lineCenterY = activeEl.offsetTop + activeEl.offsetHeight * 0.5;
      const targetReelY = targetCenterY - lineCenterY;

      const dur = animate && !reduceMotionRef.current ? 0.66 : 0;

      // 若用户正在用滚轮自由浏览其他歌词，不强行抢回滚动位置
      if (!manualBrowseRef.current.active) {
        manualBrowseRef.current.currentY = targetReelY;
        gsap.to(reel, { y: targetReelY, duration: dur, ease: "power3.out", overwrite: "auto" });

        lines.forEach((el, i) => {
          if (!el) return;
          if (i === nextIdx) {
            gsap.to(el, { scale: 1, autoAlpha: 1, duration: dur ? 0.6 : 0, ease: "power3.out", overwrite: "auto" });
          } else if (i === nextIdx + 1) {
            gsap.to(el, { scale: 0.68, autoAlpha: 0.56, duration: dur ? 0.62 : 0, ease: "power3.out", overwrite: "auto" });
          } else if (i === prevIdx || i === nextIdx - 1) {
            gsap.to(el, { scale: 0.84, autoAlpha: 0, duration: dur ? 0.44 : 0, ease: "power2.out", overwrite: "auto" });
          } else {
            gsap.set(el, { scale: 0.72, autoAlpha: 0 });
          }
        });
      }
    },
    [resetLineSweep]
  );

  const exitManualBrowse = useCallback(
    (animate = true) => {
      if (manualBrowseRef.current.timer !== null) {
        window.clearTimeout(manualBrowseRef.current.timer);
        manualBrowseRef.current.timer = null;
      }
      if (!manualBrowseRef.current.active) return;
      manualBrowseRef.current.active = false;
      setIsBrowsingLyrics(false);
      if (activeLyricIdxRef.current >= 0) {
        scrollReelTo(activeLyricIdxRef.current, animate);
      }
    },
    [scrollReelTo]
  );

  const browseBy = useCallback(
    (deltaY: number) => {
      const reel = lyricsReelRef.current;
      const viewport = lyricsViewportRef.current;
      const lines = reelLineRefs.current;
      if (!reel || !viewport || !lines.length || audioUnavailable) return;

      const vpH = viewport.clientHeight || window.innerHeight * 0.68;
      const maxScrollY = vpH * 0.42;
      const lastEl = lines[lines.length - 1];
      const minScrollY = lastEl ? vpH * 0.42 - (lastEl.offsetTop + lastEl.offsetHeight * 0.5) : -vpH;

      const wasActive = manualBrowseRef.current.active;
      manualBrowseRef.current.active = true;
      if (!wasActive) {
        setIsBrowsingLyrics(true);
        // 展开所有歌词以便上下自由浏览
        lines.forEach((el, i) => {
          if (!el) return;
          const isCur = i === activeLyricIdxRef.current;
          gsap.to(el, {
            scale: isCur ? 1 : 0.84,
            autoAlpha: isCur ? 1 : 0.62,
            duration: 0.34,
            ease: "power2.out",
            overwrite: "auto",
          });
        });
      }

      const nextY = Math.max(minScrollY, Math.min(maxScrollY, manualBrowseRef.current.currentY - deltaY * 0.92));
      manualBrowseRef.current.currentY = nextY;
      gsap.to(reel, { y: nextY, duration: 0.28, ease: "power2.out", overwrite: "auto" });

      if (manualBrowseRef.current.timer !== null) {
        window.clearTimeout(manualBrowseRef.current.timer);
      }
      manualBrowseRef.current.timer = window.setTimeout(() => {
        exitManualBrowse(true);
      }, 3500);
    },
    [audioUnavailable, exitManualBrowse]
  );

  function handleLyricsWheel(e: React.WheelEvent<HTMLElement>) {
    e.stopPropagation();
    browseBy(e.deltaY);
  }

  const updateKtvSweep = useCallback((curSec: number, lineIdx: number) => {
    const lines = lyricsRef.current;
    const item = lines[lineIdx];
    const spans = unitSpanRefs.current[lineIdx];
    if (!item || !spans) return;

    // 1. 若有官方 YRC 逐字精确时间戳，按每字真实起止时间驱动（句中停顿与长音零偏移）
    if (item.hasWordTiming) {
      item.units.forEach((u, idx) => {
        const span = spans[idx];
        if (!span) return;
        const s = u.s ?? item.time;
        const e = u.e ?? s + 0.25;
        const localP = timedFill(curSec, s, e, u.beats);
        span.style.setProperty("--fill", `${(localP * 100).toFixed(1)}%`);
        const singing = u.type !== "space" && localP > 0.02 && localP < 0.98 &&
          (!u.beats || u.beats.some(([start, end]) => curSec >= start && curSec < end));
        if (singing !== span.classList.contains("is-singing")) {
          span.classList.toggle("is-singing", singing);
        }
      });
      return;
    }

    // 逐行歌词的收尾速度与间奏长度无关。
    const remaining = durationRef.current - item.time;
    const vocalSpan = remaining > 0 ? Math.min(item.sweepSeconds, remaining) : item.sweepSeconds;
    const lineProgress = Math.min(1, Math.max(0, (curSec - item.time) / vocalSpan));

    item.units.forEach((u, idx) => {
      const span = spans[idx];
      if (!span) return;
      const spanW = Math.max(0.0001, u.pEnd - u.pStart);
      const localP = Math.min(1, Math.max(0, (lineProgress - u.pStart) / spanW));
      span.style.setProperty("--fill", `${(localP * 100).toFixed(1)}%`);
      const singing = u.type !== "space" && localP > 0.02 && localP < 0.98;
      if (singing !== span.classList.contains("is-singing")) {
        span.classList.toggle("is-singing", singing);
      }
    });
  }, []);

  const syncLyricsFrame = useCallback(
    (curSec: number, forceJump = false) => {
      setProgressVisual(curSec);
      const lines = lyricsRef.current;
      if (!visible || !lines.length) return;
      // Only compensate the audible lyrics. Seeking, progress and loops use media time.
      const audio = audioRef.current;
      if (audio && !audio.paused && !forceJump && !isDraggingRef.current) {
        curSec = Math.max(0, curSec - latencyRef.current * audio.playbackRate);
      }
      const nextIdx = lineIndexAt(lines, curSec);

      if (nextIdx !== activeLyricIdxRef.current || forceJump) {
        scrollReelTo(nextIdx, !forceJump);
      }

      if (curSec >= lines[nextIdx].time) {
        updateKtvSweep(curSec, nextIdx);
      } else {
        resetLineSweep(nextIdx, "0%");
      }
    },
    [visible, audioRef, latencyRef, isDraggingRef, resetLineSweep, scrollReelTo, setProgressVisual, updateKtvSweep]
  );
  useEffect(() => {
    if (!visible || !preparedLyrics.length) return;
    const raf = requestAnimationFrame(() => {
      const els = reelLineRefs.current.filter(Boolean) as HTMLElement[];
      if (els.length) gsap.set(els, { scale: 0.72, autoAlpha: 0 });
      syncLyricsFrame(getCurrentSec(), true);
    });
    return () => cancelAnimationFrame(raf);
  }, [visible, preparedLyrics, getCurrentSec, syncLyricsFrame]);
  useEffect(() => {
    if (!visible || !preparedLyrics.length) return;
    // 字体替换可能改变换行与行高，按新的尺寸重新对齐当前句。
    const recenter = () => {
      if (!manualBrowseRef.current.active) scrollReelTo(activeLyricIdxRef.current, false);
    };
    document.fonts.addEventListener("loadingdone", recenter);
    return () => document.fonts.removeEventListener("loadingdone", recenter);
  }, [visible, preparedLyrics.length, scrollReelTo]);
  useEffect(() => {
    const browse = manualBrowseRef.current;
    activeLyricIdxRef.current = -1;
    setActiveLyricIdx(-1);
    browse.active = false;
    setIsBrowsingLyrics(false);
    return () => { if (browse.timer !== null) window.clearTimeout(browse.timer); };
  }, [preparedLyrics]);
  useEffect(() => {
    if (!isPlaying) return;
    let frame: number;
    const update = () => {
      if (!isDraggingRef.current) syncLyricsFrame(getCurrentSec());
      frame = requestAnimationFrame(update);
    };
    frame = requestAnimationFrame(update);
    return () => cancelAnimationFrame(frame);
  }, [isPlaying, getCurrentSec, syncLyricsFrame, isDraggingRef]);
  return { lyricsViewportRef, lyricsReelRef, reelLineRefs, unitSpanRefs, activeLyricIdx,
    activeLyricIdxRef, scrollReelTo, syncLyricsFrame, browseBy, handleLyricsWheel, exitManualBrowse, isBrowsingLyrics };
}
