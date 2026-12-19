"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import type { AlbumPalette } from "@/lib/client-utils";

interface FluidBackgroundProps {
  coverUrl: string;
  palette: AlbumPalette;
  active: boolean;
  bassRef: React.MutableRefObject<number>;
  highRef: React.MutableRefObject<number>;
  playing: boolean;
  pointerRef: React.MutableRefObject<{ x: number; y: number }>;
}

export function FluidBackground({
  coverUrl,
  palette,
  active,
  playing,
  bassRef,
  highRef,
  pointerRef,
}: FluidBackgroundProps) {
  const base = useRef<HTMLDivElement>(null);
  const reflection = useRef<HTMLDivElement>(null);
  const light = useRef<HTMLDivElement>(null);
  const highlight = useRef<HTMLDivElement>(null);
  const pulse = useRef<HTMLDivElement>(null);
  const clock = useRef({ time: 0, speed: 0, bass: 0, baseline: 0, high: 0, x: 0, y: 0 });
  const timeline = useRef<gsap.core.Timeline | null>(null);
  const [covers, setCovers] = useState({ urls: ["", ""], current: 0 });

  // 新封面加载完成才切换，两层共用同一对封面，切歌不重启动画。
  useEffect(() => {
    if (!coverUrl) {
      setCovers({ urls: ["", ""], current: 0 });
      return;
    }
    const image = new Image();
    image.onload = () => {
      setCovers(previous => {
        const current = 1 - previous.current;
        const urls = [...previous.urls];
        urls[current] = coverUrl;
        return { urls, current };
      });
    };
    image.onerror = () => setCovers({ urls: ["", ""], current: 0 });
    image.src = coverUrl;
    return () => {
      image.onload = null;
      image.onerror = null;
    };
  }, [coverUrl]);

  useEffect(() => {
    const drift = gsap.timeline({
      paused: true,
      defaults: { ease: "sine.inOut", repeat: -1, yoyo: true },
    });
    drift.fromTo(base.current,
      { rotation: -7, xPercent: -5, yPercent: 3, scale: 1.1 },
      { rotation: 8, xPercent: 6, yPercent: -4, scale: 1.2, duration: 22 }, 0);
    drift.fromTo(reflection.current,
      { rotation: 10, xPercent: 6, yPercent: -5, scale: 1.28 },
      { rotation: -9, xPercent: -6, yPercent: 5, scale: 1.16, duration: 29 }, 0);
    timeline.current = drift;
    return () => {
      drift.kill();
      timeline.current = null;
    };
  }, []);

  useEffect(() => {
    const drift = timeline.current;
    const state = clock.current;
    if (!active || !drift || !pulse.current || !light.current || !highlight.current) {
      state.speed = 0;
      return;
    }
    if (!playing && state.speed === 0) return;

    const move = gsap.quickSetter(pulse.current, "css");
    const glow = gsap.quickSetter(light.current, "css");
    const shimmer = gsap.quickSetter(highlight.current, "css");
    const ramp = gsap.to(state, { speed: playing ? 1 : 0, duration: 0.8, ease: "sine.inOut" });

    // 以增量推进时间，让音量变化只影响后续速度，暂停时停在当前构图。
    const tick = (_time: number, deltaMs: number) => {
      const seconds = Math.min(deltaMs, 80) / 1000;
      const dt = seconds * state.speed;
      const follow = 1 - Math.exp(-dt * 3);
      // 鼓点推动光影沿原轨迹加速，衰减时不回弹。
      const low = playing ? bassRef.current : 0;
      state.baseline += (low - state.baseline) * (1 - Math.exp(-seconds / 0.45));
      const attack = Math.max(0, low - state.baseline);
      const target = Math.min(1, low * 0.22 + attack * 2.6);
      const response = target > state.bass ? 0.11 : 0.42;
      state.bass += (target - state.bass) * (1 - Math.exp(-seconds / response));
      state.high += (highRef.current - state.high) * follow;
      state.x += ((pointerRef.current.x - 0.5) * 2 - state.x) * follow;
      state.y += ((pointerRef.current.y - 0.5) * 2 - state.y) * follow;
      state.time += dt * (0.55 + state.bass * 2.1 + state.high * 0.35);
      drift.totalTime(state.time);
      move({ scale: 1 + state.baseline * 0.008, xPercent: state.x, yPercent: state.y });

      // 两束光沿错开的弧线交叠，亮度保持稳定。
      const phase = state.time * 0.42;
      glow({ xPercent: 16 * Math.sin(phase), yPercent: 11 * Math.sin(phase * 0.72) });
      shimmer({ xPercent: -15 * Math.sin(phase * 0.83), yPercent: 12 * Math.sin(phase * 0.92) });
      if (!playing && state.speed === 0) gsap.ticker.remove(tick);
    };
    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
      ramp.kill();
    };
  }, [active, playing, bassRef, highRef, pointerRef]);

  const coverLayers = covers.urls.map((url, index) => (
    <div
      key={index}
      className="fluid-cover"
      style={{
        backgroundImage: url ? `url("${url}")` : undefined,
        opacity: url && index === covers.current ? 1 : 0,
      }}
    />
  ));

  return (
    <div
      className="fixed inset-0 z-0 overflow-hidden bg-[#0a0d16] pointer-events-none"
      aria-hidden="true"
    >
      <div
        className="absolute inset-0 bg-gradient-to-br from-current to-transparent"
        style={{
          color: `rgba(${palette.c1.join(",")}, 0.18)`,
          backgroundColor: `rgba(${palette.c3.join(",")}, 0.12)`,
          transition: "color 1.2s ease, background-color 1.2s ease",
        }}
      />
      <div ref={pulse} className="absolute inset-0">
        <div ref={base} className="absolute inset-0">{coverLayers}</div>
        <div ref={reflection} className="fluid-reflection absolute inset-0 opacity-40">{coverLayers}</div>
      </div>
      <div
        ref={light}
        className="fluid-light absolute -inset-[26%]"
        style={{ color: `rgb(${palette.c2.join(",")})` }}
      />
      <div
        ref={highlight}
        className="fluid-light fluid-highlight absolute -inset-[26%]"
        style={{ color: `rgb(${palette.accent.join(",")})` }}
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 88% 76% at 50% 48%, rgba(6, 8, 13, 0.42) 0%, rgba(5, 6, 11, 0.32) 38%, rgba(5, 6, 11, 0.56) 72%, rgba(3, 4, 7, 0.85) 100%), linear-gradient(to bottom, rgba(4, 5, 9, 0.42) 0%, transparent 22%, transparent 78%, rgba(3, 4, 8, 0.72) 100%)",
        }}
      />
      <div className="cinema-grain absolute inset-0 opacity-[0.015] mix-blend-overlay" />
    </div>
  );
}
