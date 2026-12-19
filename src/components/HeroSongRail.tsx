"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, type CSSProperties } from "react";
import gsap from "gsap";
import { phoneQuery } from "@/lib/mobile";
import type { SongMeta } from "@/types/music";
import { HeroSongCard } from "./HeroSongCard";

const HOVER_INTENT_MS = 64;
const FOCUS_SPRING_OMEGA = 14;
// 焦点卡放大后，每张卡按自身到焦点的距离单向让位：距离越近推得越多，且随距离单调变化，不会先收后推。
const RAIL_PUSH_RATIO = 0.16;
const RAIL_PUSH_FALLOFF = 0.35;

function focusShifts(count: number, value: number, width: number): number[] {
  const push = width * RAIL_PUSH_RATIO;
  return Array.from({ length: count }, (_, i) => {
    const d = i - value;
    return Math.sign(d) * push * (1 - Math.exp(-Math.abs(d) / RAIL_PUSH_FALLOFF));
  });
}

interface HeroSongRailProps {
  songs: SongMeta[];
  focusedIdx: number;
  active: boolean;
  reduceMotion: boolean;
  loading: boolean;
  skeletonCount: number;
  error: boolean;
  nowPlayingId?: string;
  isPlaying: boolean;
  onFocusChange: (index: number) => void;
  onActivate: (song: SongMeta, index: number, img: HTMLImageElement | null, isNowPlaying: boolean) => void;
  onRetry: () => void;
}

export function HeroSongRail({
  songs, focusedIdx, active, reduceMotion, loading, skeletonCount, error,
  nowPlayingId, isPlaying, onFocusChange, onActivate, onRetry,
}: HeroSongRailProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const cardsRef = useRef<HTMLElement[]>([]);
  const centersRef = useRef<number[]>([]);
  const visualFocusRef = useRef(focusedIdx);
  const tiltRef = useRef({ index: -1, x: 0, y: 0 });
  const tiltTweenRef = useRef<gsap.core.Tween | null>(null);
  const springTargetRef = useRef(focusedIdx);
  const springVelRef = useRef(0);
  const springTickRef = useRef<((time: number, deltaMs: number) => void) | null>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const wheelUntilRef = useRef(0);
  const dragRef = useRef<{ id: number; x: number; y: number; axis: "x" | "y" | null } | null>(null);
  const lastDragAtRef = useRef(0);

  // 始终读取最新的 props，避免延迟触发的 hover 回调使用过期闭包。
  const focusedIdxRef = useRef(focusedIdx);
  const onFocusChangeRef = useRef(onFocusChange);
  const reduceMotionRef = useRef(reduceMotion);
  focusedIdxRef.current = focusedIdx;
  onFocusChangeRef.current = onFocusChange;
  reduceMotionRef.current = reduceMotion;

  const measure = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    // 骨架屏与卡片共用同一套焦点让位，加载中首位同样展开，与加载完成后的布局一致。
    const cards = Array.from(track.children).filter(
      (el): el is HTMLElement => el instanceof HTMLElement
        && (el.classList.contains("hero-card") || el.classList.contains("hero-skeleton")),
    );
    cardsRef.current = cards;
    // offsetLeft/offsetWidth 基于布局坐标，不受入场或返回转场期间父级 scale 的影响。
    centersRef.current = cards.map((card) => card.offsetLeft + card.offsetWidth / 2);
  }, []);

  // 由连续的焦点值推导每张卡的缩放/明暗和轨道位移，产生整排联动的焦点动效。
  const applyVisuals = useCallback((value: number) => {
    visualFocusRef.current = value;
    const track = trackRef.current;
    const viewport = viewportRef.current;
    if (!track || !viewport) return;
    const phone = window.matchMedia(phoneQuery).matches;
    const cards = cardsRef.current;

    if (phone) {
      for (const card of cards) {
        card.style.zIndex = "";
        const eq = card.querySelector<HTMLElement>(".hero-card-eq");
        if (eq) eq.style.transform = "";
        const meta = card.querySelector<HTMLElement>(".hero-card-meta");
        if (meta) meta.style.transform = "";
        const art = card.querySelector<HTMLElement>(".hero-card-art, .hero-skeleton-art");
        if (art) {
          art.style.transform = "";
          art.style.filter = "";
        }
      }
      track.style.transform = "";
      viewport.classList.remove("is-overflowing");
      return;
    }

    const reduced = reduceMotionRef.current;
    const shifts = reduced ? cards.map(() => 0) : focusShifts(cards.length, value, cards[0]?.offsetWidth ?? 0);
    for (let i = 0; i < cards.length; i += 1) {
      const card = cards[i];
      const art = card.querySelector<HTMLElement>(".hero-card-art, .hero-skeleton-art");
      if (!art) continue;
      const distance = Math.abs(i - value);
      const weight = Math.exp(-2.4 * distance * distance);
      const brightness = 0.70 + 0.30 * weight;
      const saturation = 0.88 + 0.12 * weight;
      const eq = card.querySelector<HTMLElement>(".hero-card-eq");
      if (eq) eq.style.transform = reduced ? "" : `scale(${(1 / (0.94 + 0.30 * weight)).toFixed(4)})`;
      const meta = card.querySelector<HTMLElement>(".hero-card-meta");
      if (meta) meta.style.transform = `translate3d(${(shifts[i] ?? 0).toFixed(2)}px, 0, 0)`;
      if (reduced) {
        art.style.transform = "none";
      } else {
        const scale = 0.94 + 0.30 * weight;
        const lift = -4 * weight;
        const tilt = tiltRef.current;
        const tiltX = i === tilt.index ? -tilt.y * 9 * weight : 0;
        const tiltY = i === tilt.index ? tilt.x * 12 * weight : 0;
        const shift = shifts[i] ?? 0;
        art.style.transform = `translate3d(${shift.toFixed(2)}px, ${lift.toFixed(2)}px, 0) scale(${scale.toFixed(4)}) rotateX(${tiltX.toFixed(2)}deg) rotateY(${tiltY.toFixed(2)}deg)`;
      }
      art.style.filter = `brightness(${brightness.toFixed(3)}) saturate(${saturation.toFixed(3)})`;
      card.style.zIndex = String(Math.round(weight * 10) + 1);
    }

    const viewportW = viewport.clientWidth;
    const trackW = track.offsetWidth;
    viewport.classList.toggle("is-overflowing", trackW > viewportW + 1);
    let x = 0;
    if (trackW > viewportW + 1) {
      const centers = centersRef.current;
      if (centers.length) {
        const maxIdx = centers.length - 1;
        const clamped = Math.max(0, Math.min(maxIdx, value));
        const lo = Math.floor(clamped);
        const hi = Math.min(maxIdx, lo + 1);
        const center = centers[lo] + (centers[hi] - centers[lo]) * (clamped - lo);
        x = viewportW / 2 - center;
        x = Math.max(viewportW - trackW, Math.min(0, x));
      }
    }
    track.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0)`;
  }, []);

  useLayoutEffect(() => {
    measure();
    applyVisuals(visualFocusRef.current);
  }, [measure, applyVisuals, songs, skeletonCount]);

  useEffect(() => {
    const viewport = viewportRef.current;
    const track = trackRef.current;
    if (!viewport || !track) return;
    const refresh = () => {
      measure();
      applyVisuals(visualFocusRef.current);
    };
    const observer = new ResizeObserver(refresh);
    observer.observe(viewport);
    observer.observe(track);
    const media = window.matchMedia(phoneQuery);
    media.addEventListener("change", refresh);
    window.addEventListener("resize", refresh);
    return () => {
      observer.disconnect();
      media.removeEventListener("change", refresh);
      window.removeEventListener("resize", refresh);
    };
  }, [measure, applyVisuals, songs, skeletonCount]);

  // 焦点用临界阻尼弹簧跟随：连续切换时速度保持连续，不会因重新起算而回弹或抖动。
  const stopFocusSpring = useCallback(() => {
    if (springTickRef.current) {
      gsap.ticker.remove(springTickRef.current);
      springTickRef.current = null;
    }
    springVelRef.current = 0;
  }, []);

  useEffect(() => {
    const maxIdx = Math.max(0, songs.length - 1);
    const target = Math.max(0, Math.min(focusedIdx, maxIdx));
    const phone = window.matchMedia(phoneQuery).matches;
    if (!active || reduceMotion || phone) {
      stopFocusSpring();
      applyVisuals(target);
      return;
    }
    springTargetRef.current = target;
    if (!springTickRef.current) {
      const step = (_time: number, deltaMs: number) => {
        const dt = Math.min(deltaMs, 50) / 1000;
        const goal = springTargetRef.current;
        const x = visualFocusRef.current;
        const v = springVelRef.current;
        const accel = FOCUS_SPRING_OMEGA * FOCUS_SPRING_OMEGA * (goal - x) - 2 * FOCUS_SPRING_OMEGA * v;
        const nextV = v + accel * dt;
        const nextX = x + nextV * dt;
        if (Math.abs(goal - nextX) < 0.0005 && Math.abs(nextV) < 0.0005) {
          stopFocusSpring();
          applyVisuals(goal);
          return;
        }
        springVelRef.current = nextV;
        applyVisuals(nextX);
      };
      springTickRef.current = step;
      gsap.ticker.add(step);
    }
  }, [focusedIdx, active, reduceMotion, songs.length, applyVisuals, stopFocusSpring]);

  const clearHoverTimer = useCallback(() => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => {
    if (hoverTimerRef.current !== null) window.clearTimeout(hoverTimerRef.current);
    stopFocusSpring();
    tiltTweenRef.current?.kill();
  }, [stopFocusSpring]);

  const handleHover = useCallback((index: number) => {
    clearHoverTimer();
    if (reduceMotionRef.current) {
      if (index !== focusedIdxRef.current) onFocusChangeRef.current(index);
      return;
    }
    hoverTimerRef.current = window.setTimeout(() => {
      hoverTimerRef.current = null;
      if (index !== focusedIdxRef.current) onFocusChangeRef.current(index);
    }, HOVER_INTENT_MS);
  }, [clearHoverTimer]);

  const handleFocus = useCallback((index: number) => {
    clearHoverTimer();
    if (index !== focusedIdxRef.current) onFocusChangeRef.current(index);
  }, [clearHoverTimer]);

  // 离开轨道时保留最后聚焦的封面，只取消尚未触发的悬停切换。
  // 倾斜回正时用缓动过渡，避免指针离开时突然变平。
  const settleTilt = useCallback(() => {
    const tilt = tiltRef.current;
    if (tilt.index === -1) return;
    tiltTweenRef.current?.kill();
    const state = { x: tilt.x, y: tilt.y };
    const index = tilt.index;
    tiltTweenRef.current = gsap.to(state, {
      x: 0,
      y: 0,
      duration: 0.6,
      ease: "power3.out",
      onUpdate: () => {
        tiltRef.current = { index, x: state.x, y: state.y };
        applyVisuals(visualFocusRef.current);
      },
      onComplete: () => {
        tiltTweenRef.current = null;
        tiltRef.current = { index: -1, x: 0, y: 0 };
        applyVisuals(visualFocusRef.current);
      },
    });
  }, [applyVisuals]);

  const handleLeave = useCallback(() => {
    clearHoverTimer();
    settleTilt();
  }, [clearHoverTimer, settleTilt]);

  const handleWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    if (!songs.length) return;
    const dx = event.shiftKey ? event.deltaY : event.deltaX;
    if (Math.abs(dx) < 12 || (!event.shiftKey && Math.abs(dx) <= Math.abs(event.deltaY))) return;
    const now = performance.now();
    if (now < wheelUntilRef.current) return;
    wheelUntilRef.current = now + 240;
    const current = focusedIdxRef.current;
    const next = Math.max(0, Math.min(songs.length - 1, current + Math.sign(dx)));
    if (next !== current) onFocusChangeRef.current(next);
  };

  const handleActivate = useCallback((song: SongMeta, index: number, img: HTMLImageElement | null, isNowPlaying: boolean) => {
    // 横向滑动结束后浏览器仍可能派发 click，忽略这次误触。
    if (performance.now() - lastDragAtRef.current < 280) return;
    clearHoverTimer();
    onActivate(song, index, img, isNowPlaying);
  }, [clearHoverTimer, onActivate]);

  // 平板等非手机宽度的粗指针设备没有键盘/横向滚轮，用左右滑动切换焦点卡片兜底。
  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" || !event.isPrimary) return;
    if (window.matchMedia(phoneQuery).matches) return;
    dragRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY, axis: null };
  };
  // 鼠标悬停在聚焦卡片上时按指针位置做轻微 3D 倾斜，模拟 PS5 主页的跟手质感。
  const updateTilt = (event: React.PointerEvent<HTMLDivElement>) => {
    const card = (event.target as HTMLElement).closest<HTMLElement>(".hero-card");
    const index = card ? cardsRef.current.indexOf(card as HTMLElement) : -1;
    const focused = index >= 0 && index === Math.round(visualFocusRef.current) && !reduceMotionRef.current;
    let next = { index: -1, x: 0, y: 0 };
    if (focused && card) {
      const rect = card.getBoundingClientRect();
      const x = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width) * 2 - 1));
      const y = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height) * 2 - 1));
      next = { index, x, y };
    }
    if (next.index === -1) {
      if (!tiltTweenRef.current) settleTilt();
      return;
    }
    tiltTweenRef.current?.kill();
    tiltTweenRef.current = null;
    const prev = tiltRef.current;
    if (prev.index === next.index && prev.x === next.x && prev.y === next.y) return;
    tiltRef.current = next;
    applyVisuals(visualFocusRef.current);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse") {
      updateTilt(event);
      return;
    }
    const drag = dragRef.current;
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.axis) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      drag.axis = Math.abs(dx) > Math.abs(dy) * 1.2 ? "x" : "y";
      if (drag.axis === "x") event.currentTarget.setPointerCapture(event.pointerId);
    }
    // 横向手势由轨道消费，避免父级首页把事件当成舞台切换手势。
    if (drag.axis === "x") event.stopPropagation();
  };
  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== event.pointerId) return;
    dragRef.current = null;
    if (drag.axis !== "x") return;
    event.stopPropagation();
    lastDragAtRef.current = performance.now();
    const dx = event.clientX - drag.x;
    if (Math.abs(dx) < 36) return;
    const current = Math.max(0, Math.min(songs.length - 1, focusedIdxRef.current));
    const steps = Math.max(1, Math.round(Math.abs(dx) / 110));
    const next = Math.max(0, Math.min(songs.length - 1, current + (dx < 0 ? steps : -steps)));
    if (next !== current) onFocusChangeRef.current(next);
  };
  const handlePointerCancel = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.axis === "x") event.stopPropagation();
    dragRef.current = null;
  };

  if (!songs.length && !loading) {
    return (
      <div className="hero-rail hero-rail-empty" role="status">
        <span>{error ? "推荐歌曲加载失败" : "暂时没有推荐歌曲"}</span>
        <button type="button" onClick={onRetry}>重试</button>
      </div>
    );
  }

  const activeIdx = Math.max(0, Math.min(focusedIdx, Math.max(0, songs.length - 1)));
  const showSkeletons = skeletonCount > 0 && loading;

  return (
    <div className="hero-rail">
      <div
        ref={viewportRef}
        className="hero-rail-viewport no-scrollbar"
        role="group"
        aria-label="最近播放与精选推荐"
        aria-busy={showSkeletons}
        onMouseLeave={handleLeave}
        onBlur={(event) => {
          if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
          handleLeave();
        }}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
      >
        <div ref={trackRef} className="hero-rail-track">
          {songs.map((song, idx) => (
            <HeroSongCard
              key={song.id}
              song={song}
              index={idx}
              isFocused={idx === activeIdx}
              isNowPlaying={Boolean(nowPlayingId && nowPlayingId === song.id)}
              isPlaying={isPlaying}
              onHover={handleHover}
              onFocus={handleFocus}
              onActivate={handleActivate}
            />
          ))}
          {showSkeletons && Array.from({ length: skeletonCount }, (_, index) => (
            <div
              key={`hero-skeleton-${index}`}
              className="hero-skeleton"
              aria-hidden="true"
              style={{ "--sk-delay": `${index * 80}ms` } as CSSProperties}
            >
              <span className="hero-skeleton-art" />
              <span className="hero-skeleton-meta">
                <span className="hero-skeleton-line" />
                <span className="hero-skeleton-line" />
              </span>
            </div>
          ))}
        </div>
      </div>
      {showSkeletons && <span className="sr-only" role="status">正在加载推荐歌曲</span>}
    </div>
  );
}
