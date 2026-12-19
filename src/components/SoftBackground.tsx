import { useEffect, useRef } from "react";
import gsap from "gsap";
import type { AlbumPalette } from "@/lib/client-utils";

// 将封面取色混入深灰底，限制亮度，避免高饱和封面影响歌词对比度。
function tint(rgb: AlbumPalette["c1"], strength: number) {
  return `rgb(${rgb.map(channel => Math.round(24 + channel * strength)).join(", ")})`;
}

const drift = [
  { xPercent: 5, yPercent: 4, scale: 1.08, duration: 24 },
  { xPercent: -7, yPercent: -5, scale: 1.12, duration: 32 },
  { xPercent: 4, yPercent: -3, scale: 1.06, duration: 42 },
];

interface SoftBackgroundProps {
  palette: AlbumPalette;
  active: boolean;
  inPlayer: boolean;
  playing: boolean;
  motionEnabled: boolean;
}

export function SoftBackground({ palette, active, inPlayer, playing, motionEnabled }: SoftBackgroundProps) {
  const root = useRef<HTMLDivElement>(null);
  const motion = useRef<gsap.core.Timeline | null>(null);

  // 切歌只更新颜色，保留三层柔光各自的运动进度。
  useEffect(() => {
    if (!root.current) return;
    const layers = Array.from(root.current.children);
    if (!active || !inPlayer) {
      const settle = gsap.to(layers, {
        xPercent: 0, yPercent: 0, scale: 1, duration: 0.7, ease: "sine.inOut",
      });
      return () => { settle.kill(); };
    }
    const timeline = gsap.timeline({ paused: true });
    drift.forEach((settings, index) => {
      timeline.to(layers[index], { ...settings, ease: "sine.inOut", repeat: -1, yoyo: true }, 0);
    });
    motion.current = timeline.timeScale(0);
    return () => {
      timeline.kill();
      motion.current = null;
    };
  }, [active, inPlayer]);

  useEffect(() => {
    const timeline = motion.current;
    if (!timeline) return;
    if (!motionEnabled) {
      timeline.pause();
      return;
    }
    timeline.resume();
    const ramp = gsap.to(timeline, {
      timeScale: playing ? 1 : 0,
      duration: 1.2,
      ease: "sine.inOut",
      onComplete: () => { if (!playing) timeline.pause(); },
    });
    return () => { ramp.kill(); };
  }, [active, inPlayer, motionEnabled, playing]);

  return (
    <div
      ref={root}
      aria-hidden="true"
      className="soft-background pointer-events-none fixed inset-0 overflow-hidden"
      data-player={inPlayer}
      style={{
        opacity: active ? 1 : 0,
        backgroundColor: tint(palette.c3, 0.1),
      }}
    >
      <div style={{ color: tint(palette.c1, 0.24) }} />
      <div style={{ color: tint(palette.c2, 0.18) }} />
      <div style={{ color: tint(palette.c3, 0.29) }} />
    </div>
  );
}
