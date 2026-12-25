"use client";

import { RAIL_ART, RAIL_PUSH_RATIO, RAIL_PUSH_FALLOFF } from "@/config/layout";
import { MOTION } from "@/config/motion";
import { useCallback, useEffect, useLayoutEffect, useRef, type CSSProperties } from "react";
import gsap from "gsap";
import { phoneQuery } from "@/lib/mobile";
import type { SongMeta } from "@/types/music";
import { HeroSongCard } from "./HeroSongCard";

function cardPose(index: number, focus: number) {
  const distance = index - focus;
  return {
    weight: Math.exp(-2.4 * distance * distance),
    shift: Math.sign(distance) * RAIL_PUSH_RATIO * (1 - Math.exp(-Math.abs(distance) / RAIL_PUSH_FALLOFF)),
  };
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
  const posesRef = useRef<ReturnType<typeof cardPose>[]>([]);
  const wheelUntilRef = useRef(0);
  const dragRef = useRef<{ id: number; x: number; y: number; axis: "x" | "y" | null } | null>(null);
  const lastDragAtRef = useRef(0);

  // 稳定的交互回调通过 ref 读取最新焦点。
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
  const applyVisuals = useCallback(() => {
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
    const width = reduced ? 0 : cards[0]?.offsetWidth ?? 0;
    for (let i = 0; i < cards.length; i += 1) {
      const card = cards[i];
      const art = card.querySelector<HTMLElement>(".hero-card-art, .hero-skeleton-art");
      if (!art) continue;
      const pose = posesRef.current[i] ?? cardPose(i, visualFocusRef.current);
      const weight = pose.weight;
      const shift = pose.shift * width;
      const brightness = 0.70 + 0.30 * weight;
      const saturation = 0.88 + 0.12 * weight;
      const scale = RAIL_ART.scale + RAIL_ART.focusGrowth * weight;
      const eq = card.querySelector<HTMLElement>(".hero-card-eq");
      if (eq) eq.style.transform = reduced ? "" : `scale(${(1 / scale).toFixed(4)})`;
      const meta = card.querySelector<HTMLElement>(".hero-card-meta");
      if (meta) meta.style.transform = `translate3d(${shift.toFixed(2)}px, 0, 0)`;
      if (reduced) {
        art.style.transform = "none";
      } else {
        const lift = -RAIL_ART.lift * weight;
        const tilt = tiltRef.current;
        const tiltX = i === tilt.index ? -tilt.y * RAIL_ART.tiltX : 0;
        const tiltY = i === tilt.index ? tilt.x * RAIL_ART.tiltY : 0;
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
        const clamped = Math.max(0, Math.min(maxIdx, visualFocusRef.current));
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
    applyVisuals();
  }, [measure, applyVisuals, songs, skeletonCount]);

  useEffect(() => {
    const viewport = viewportRef.current;
    const track = trackRef.current;
    if (!viewport || !track) return;
    const refresh = () => {
      measure();
      applyVisuals();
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

  useLayoutEffect(() => {
    const target = Math.max(0, Math.min(focusedIdx, songs.length - 1));
    const end = cardsRef.current.map((_, index) => cardPose(index, target));
    const start = posesRef.current;
    if (!active || reduceMotion || window.matchMedia(phoneQuery).matches || start.length !== end.length) {
      posesRef.current = end;
      visualFocusRef.current = target;
      applyVisuals();
      return;
    }

    // 直接插值每张封面的缩放权重和让位距离，只有溢出轨道的滚动需要连续索引。
    const from = visualFocusRef.current;
    const progress = { value: 0 };
    const tween = gsap.to(progress, {
      value: 1,
      duration: MOTION.rail.reorder / 1000,
      ease: "power3.out",
      onUpdate: () => {
        const t = progress.value;
        visualFocusRef.current = from + (target - from) * t;
        posesRef.current = end.map((pose, index) => ({
          weight: start[index].weight + (pose.weight - start[index].weight) * t,
          shift: start[index].shift + (pose.shift - start[index].shift) * t,
        }));
        applyVisuals();
      },
    });
    return () => { tween.kill(); };
  }, [focusedIdx, active, reduceMotion, songs.length, skeletonCount, applyVisuals]);

  useEffect(() => () => {
    tiltTweenRef.current?.kill();
  }, []);

  const handleFocus = useCallback((index: number) => {
    if (index !== focusedIdxRef.current) onFocusChangeRef.current(index);
  }, []);

  // 离开轨道时保留聚焦的封面，仅让倾斜角度回正。
  const settleTilt = useCallback(() => {
    const tilt = tiltRef.current;
    if (tilt.index === -1) return;
    tiltTweenRef.current?.kill();
    const state = { x: tilt.x, y: tilt.y };
    const index = tilt.index;
    tiltTweenRef.current = gsap.to(state, {
      x: 0,
      y: 0,
      duration: MOTION.rail.enter / 1000,
      ease: "power3.out",
      onUpdate: () => {
        tiltRef.current = { index, x: state.x, y: state.y };
        applyVisuals();
      },
      onComplete: () => {
        tiltTweenRef.current = null;
        tiltRef.current = { index: -1, x: 0, y: 0 };
        applyVisuals();
      },
    });
  }, [applyVisuals]);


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
    onActivate(song, index, img, isNowPlaying);
  }, [onActivate]);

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
    let next = { index: -1, x: 0, y: 0 };
    if (card && index >= 0 && !reduceMotionRef.current) {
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
    applyVisuals();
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
        onMouseLeave={settleTilt}
        onBlur={(event) => {
          if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
          settleTilt();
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
