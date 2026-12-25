import { MOTION } from "@/config/motion";
import { LYRIC_LAYOUT } from "@/config/layout";
import { LYRIC_RESUME_MS } from "@/config/interaction";
import { phoneQuery } from "@/lib/mobile";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import gsap from "gsap";
import { timedFill, lineIndexAt, type PreparedLyricLine } from "@/lib/lyric-timeline";
import type { AudioPlayer } from "./useAudioPlayer";

const { anchor: lyricAnchor, neighborScale, phoneAnchor } = LYRIC_LAYOUT;
const timing = MOTION.lyrics;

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
  // 手动浏览停止 3.5 秒后恢复跟随播放。
  const manualBrowseRef = useRef<{ active: boolean; currentY: number; timer: number | null }>({
    active: false,
    currentY: 0,
    timer: null,
  });
  const [isBrowsingLyrics, setIsBrowsingLyrics] = useState(false);
  const lyricsRef = useRef<PreparedLyricLine[]>([]);
  const activeLyricIdxRef = useRef(-1);
  const [activeLyricIdx, setActiveLyricIdx] = useState(-1);
  const scrollDurationRef = useRef(0);
  const previousLineOffsetRef = useRef<{ line: HTMLElement; top: number } | null>(null);
  useLayoutEffect(() => {
    lyricsRef.current = preparedLyrics;
    reelLineRefs.current.length = preparedLyrics.length;
    unitSpanRefs.current.length = preparedLyrics.length;
    const browse = manualBrowseRef.current;
    activeLyricIdxRef.current = -1;
    setActiveLyricIdx(-1);
    browse.active = false;
    setIsBrowsingLyrics(false);
    return () => { if (browse.timer !== null) window.clearTimeout(browse.timer); };
  }, [preparedLyrics]);
  // 歌词定位与逐字高亮
  const resetLineSweep = useCallback((lineIdx: number, fillPct: string) => {
    const units = unitSpanRefs.current[lineIdx];
    if (!units) return;
    for (const span of units) {
      if (!span) continue;
      span.style.setProperty("--fill", fillPct);
      span.classList.remove("is-singing");
    }
  }, []);

  const positionReel = useCallback((index: number, duration: number) => {
    const reel = lyricsReelRef.current;
    const viewport = lyricsViewportRef.current;
    const active = reelLineRefs.current[index];
    const browse = manualBrowseRef.current;
    if (!reel || !viewport || !active || browse.active) return;

    const height = viewport.clientHeight || window.innerHeight * 0.68;
    const center = active.offsetTop + active.offsetHeight / 2;
    const phone = window.matchMedia(phoneQuery).matches;
    const prev = reelLineRefs.current[index - 1];
    const rows = reelLineRefs.current;
    const next = phone ? [rows[index + 3], rows[index + 2], rows[index + 1]].find(row =>
      row && row.offsetTop + row.offsetHeight - (prev ?? active).offsetTop <= height * .88) ?? rows[index+1] : rows[index+1];
    const scale = phone ? 1 : neighborScale;
    const edgeInset = height * 0.06;
    const top = prev ? prev.offsetTop + prev.offsetHeight * (1 - scale) / 2 : active.offsetTop;
    const bottom = next
      ? next.offsetTop + next.offsetHeight * (1 + scale) / 2
      : active.offsetTop + active.offsetHeight;
    const minY = edgeInset - top;
    const maxY = height - edgeInset - bottom;
    const desiredY = height * (phone ? phoneAnchor : lyricAnchor) - center;
    // 三句放得下时避开遮罩边缘，极长歌词则优先让当前句留在视口内。
    const activeMinY = edgeInset - active.offsetTop;
    const activeMaxY = height - edgeInset - active.offsetTop - active.offsetHeight;
    const targetY = phone && minY > maxY ? Math.max(activeMinY, Math.min(activeMaxY, desiredY)) : minY <= maxY
      ? Math.min(maxY, Math.max(minY, desiredY))
      : Math.min(Math.max(activeMinY, activeMaxY), Math.max(activeMinY, (minY + maxY) / 2));

    if (duration && Math.abs(browse.currentY - targetY) < 0.5) return;
    browse.currentY = targetY;
    gsap.to(reel, { y: targetY, duration, ease: "power3.out", overwrite: "auto" });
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

      const phone = window.matchMedia(phoneQuery).matches;
      const dur = animate && !reduceMotionRef.current ? timing.scroll / 1000 : 0;

      // 手动浏览期间只更新播放进度，不自动滚动到当前句。
      if (!manualBrowseRef.current.active) {
        scrollDurationRef.current = dur;
        if (prevIdx === nextIdx) {
          positionReel(nextIdx, dur);
        } else {
          const previousLine = lines[prevIdx];
          previousLineOffsetRef.current = dur && previousLine
            ? { line: previousLine, top: previousLine.offsetTop }
            : null;
        }

        lines.forEach((el, i) => {
          if (!el) return;
          if (phone && i !== nextIdx) {
            const distance = i - nextIdx;
            const alpha = distance === -1 ? .39 : [0, .78, .56, .34][distance] ?? 0;
            if (alpha || (i >= prevIdx - 1 && i <= prevIdx + 3)) {
              gsap.to(el, { scale: 1, autoAlpha: alpha, duration: dur ? timing.phoneFade / 1000 : 0, overwrite: true });
            } else if (el.style.visibility !== "hidden") gsap.set(el, { autoAlpha: 0, overwrite: true });
          } else if (i === nextIdx) {
            gsap.to(el, { scale: 1, autoAlpha: 1, duration: dur ? timing.active / 1000 : 0, ease: "power3.out", overwrite: "auto" });
          } else if (Math.abs(i - nextIdx) === 1) {
            gsap.to(el, { scale: neighborScale, autoAlpha: 0.6, duration: dur ? timing.neighbor / 1000 : 0, ease: "power3.out", overwrite: "auto" });
          } else if (prevIdx >= 0 && Math.abs(i - prevIdx) <= 1) {
            gsap.to(el, { scale: neighborScale, autoAlpha: 0, duration: dur ? timing.leave / 1000 : 0, ease: "power2.out", overwrite: "auto" });
          } else {
            gsap.set(el, { scale: neighborScale, autoAlpha: 0, overwrite: "auto" });
          }
        });
      }
    },
    [positionReel, reduceMotionRef, resetLineSweep]
  );
  useLayoutEffect(() => {
    const previous = previousLineOffsetRef.current;
    previousLineOffsetRef.current = null;
    const reel = lyricsReelRef.current;
    if (reel && previous?.line.isConnected) {
      // 前后句重新换行时，从上一句的原位置开始滚动，避免重排先把它推走。
      const shift = previous.top - previous.line.offsetTop;
      if (shift) {
        const y = Number(gsap.getProperty(reel, "y")) + shift;
        gsap.set(reel, { y, overwrite: "auto" });
        manualBrowseRef.current.currentY = y;
      }
    }
    positionReel(activeLyricIdx, scrollDurationRef.current);
  }, [activeLyricIdx, isBrowsingLyrics, positionReel]);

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
    (deltaY: number, direct = false) => {
      const reel = lyricsReelRef.current;
      const viewport = lyricsViewportRef.current;
      const lines = reelLineRefs.current;
      if (!reel || !viewport || lines.length < 2 || audioUnavailable) return;

      const vpH = viewport.clientHeight || window.innerHeight * 0.68;
      const maxScrollY = vpH * lyricAnchor;
      const lastEl = lines[lines.length - 1];
      const minScrollY = lastEl ? maxScrollY - (lastEl.offsetTop + lastEl.offsetHeight * 0.5) : -vpH;

      const wasActive = manualBrowseRef.current.active;
      manualBrowseRef.current.active = true;
      if (!wasActive) {
        setIsBrowsingLyrics(true);
        manualBrowseRef.current.currentY = Number(gsap.getProperty(reel, "y")) || 0;
        lines.forEach((el, i) => {
          if (!el) return;
          const isCur = i === activeLyricIdxRef.current;
          gsap.to(el, {
            scale: isCur || direct ? 1 : LYRIC_LAYOUT.browseScale,
            autoAlpha: isCur ? 1 : 0.62,
            duration: timing.browse / 1000,
            ease: "power2.out",
            overwrite: "auto",
          });
        });
      }

      const nextY = Math.max(minScrollY, Math.min(maxScrollY, manualBrowseRef.current.currentY - deltaY * (direct ? 1 : 0.92)));
      manualBrowseRef.current.currentY = nextY;
      gsap.to(reel, { y: nextY, duration: direct ? 0 : timing.browseScroll / 1000, ease: "power2.out", overwrite: "auto" });

      if (manualBrowseRef.current.timer !== null) {
        window.clearTimeout(manualBrowseRef.current.timer);
      }
      manualBrowseRef.current.timer = window.setTimeout(() => {
        exitManualBrowse(true);
      }, LYRIC_RESUME_MS);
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

    // 有逐字时间戳时按实际起止时间高亮，保留字间停顿。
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
      // 仅对歌词高亮和换句补偿音频延迟，跳转、进度和循环仍使用媒体时间。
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
  const enteredReel = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const reel = lyricsReelRef.current;
    if (!preparedLyrics.length || !reel) enteredReel.current = null;
    if (!visible || !preparedLyrics.length || audioUnavailable || !reel) return;
    // 首帧绘制前先按实际播放时间定位，切源补齐翻译时也重新测量。
    syncLyricsFrame(getCurrentSec(), true);
    const index = activeLyricIdxRef.current;
    positionReel(index, 0);
    if (enteredReel.current === reel) return;
    enteredReel.current = reel;
    if (reduceMotionRef.current) return;

    // 只动文字，行本身的缩放和透明度仍由滚动逻辑控制。
    const rows = reelLineRefs.current;
    const last = index + (window.matchMedia(phoneQuery).matches ? 3 : 1);
    const entrance = gsap.timeline();
    for (let i = Math.max(0, index - 1); i <= last; i++) {
      const row = rows[i];
      if (!row) continue;
      const active = i === index;
      entrance.from(row.firstElementChild, {
        opacity: 0, y: active ? 12 : 6, duration: (active ? timing.intro : timing.introNeighbor) / 1000,
        ease: "power2.out", clearProps: "opacity,transform",
      }, active ? 0 : timing.introDelay / 1000);
    }
    return () => { entrance.progress(1).kill(); };
  }, [visible, preparedLyrics, audioUnavailable, getCurrentSec, syncLyricsFrame, positionReel, reduceMotionRef]);
  useEffect(() => {
    if (!visible || !preparedLyrics.length) return;
    const recenter = () => positionReel(activeLyricIdxRef.current, 0);
    document.fonts.addEventListener("loadingdone", recenter);
    const media = window.matchMedia(phoneQuery);
    const refresh = () => scrollReelTo(activeLyricIdxRef.current, false);
    media.addEventListener("change", refresh);
    const observer = new ResizeObserver(recenter);
    if (lyricsViewportRef.current) observer.observe(lyricsViewportRef.current);
    return () => {
      observer.disconnect();
      media.removeEventListener("change", refresh);
      document.fonts.removeEventListener("loadingdone", recenter);
    };
  }, [visible, preparedLyrics.length, positionReel, scrollReelTo]);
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
