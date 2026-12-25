"use client";

import { VOLUME_RING } from "@/config/layout";
import { MOTION } from "@/config/motion";
import { ChevronsUpDown, Pointer, Volume1, Volume2, VolumeX } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import { LONG_PRESS_MS } from "@/lib/player-gestures";

export type VolumeRingPhase = "idle" | "holding" | "armed" | "volume";

interface Props {
  phase: VolumeRingPhase;
  volume: number;
  holdKey: number;
}

const { size: RING_SIZE, strokeWidth: STROKE } = VOLUME_RING;
const RADIUS = (RING_SIZE - STROKE) / 2;
const OUTER_SIZE = RING_SIZE + VOLUME_RING.inset * 2;
const timing = MOTION.volumeRing;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function VolumeHoldRing({ phase, volume, holdKey }: Props) {
  const active = phase !== "idle";
  const rootRef = useRef<HTMLDivElement | null>(null);
  const lastActiveRef = useRef<{ phase: VolumeRingPhase; volume: number }>({ phase: "idle", volume });
  if (active) lastActiveRef.current = { phase, volume };
  const shownPhase = active ? phase : lastActiveRef.current.phase;
  const shownVolume = active ? volume : lastActiveRef.current.volume;
  const reduceMotion = typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const progressRef = useRef<SVGCircleElement>(null);
  const pointerRef = useRef<HTMLDivElement>(null);
  const iconRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  const pct = Math.round(Math.min(1, Math.max(0, shownVolume)) * 100);
  const VolumeIcon = pct === 0 ? VolumeX : pct < 50 ? Volume1 : Volume2;
  const Icon = shownPhase === "armed" ? ChevronsUpDown : VolumeIcon;
  const holding = phase === "holding";

  useLayoutEffect(() => {
    const root = rootRef.current;
    const ring = progressRef.current;
    const pointer = pointerRef.current;
    const icon = iconRef.current;
    const label = labelRef.current;
    if (!root || !ring || !pointer || !icon || !label) return;
    if (!active && lastActiveRef.current.phase === "idle") return;

    // GSAP 需要具体的颜色值才能在两种主题色之间插值。
    const colors = getComputedStyle(root);
    const animation = gsap.timeline();
    if (!active) {
      animation.to(root, { scale: 1.16, autoAlpha: 0, duration: timing.exit / 1000, delay: timing.exitDelay / 1000, ease: "power2.in" });
    } else if (holding) {
      animation.set(pointer, { scale: 1, opacity: 1 })
        .set([icon, label], { opacity: 0 })
        .fromTo(root, { scale: .78, autoAlpha: 0 },
          { scale: 1, autoAlpha: .96, duration: timing.enter / 1000, ease: "power2.out" }, 0)
        .fromTo(ring, { color: colors.getPropertyValue("--ring-start").trim(), strokeDashoffset: CIRCUMFERENCE },
          { color: colors.getPropertyValue("--ring-end").trim(), strokeDashoffset: 0, autoRound: false, duration: LONG_PRESS_MS / 1000, ease: "none" }, 0);
    } else {
      animation.to(root, { scale: 1.04, duration: .13, repeat: 1, yoyo: true, ease: "sine.inOut" })
        .to(ring, { color: colors.getPropertyValue("--ring-volume").trim(), duration: .28 }, 0)
        .to(pointer, { opacity: 0, scale: .75, duration: .12 }, 0)
        .fromTo(icon, { opacity: 0, scale: .8 }, { opacity: 1, scale: 1, duration: .18 }, .08)
        .fromTo(label, { opacity: 0, y: 3 }, { opacity: 1, y: 0, duration: .2 }, .12);
    }
    if (reduceMotion) animation.progress(1);
    return () => { animation.kill(); };
  }, [active, holding, holdKey, reduceMotion]);

  // 拖动只接管环长，不重播图标和颜色的过渡。
  useLayoutEffect(() => {
    if (phase !== "armed" && phase !== "volume") return;
    const tween = gsap.to(progressRef.current, {
      autoRound: false,
      strokeDashoffset: CIRCUMFERENCE * (1 - pct / 100),
      duration: reduceMotion ? 0 : (phase === "armed" ? timing.arm : timing.progress) / 1000,
      ease: phase === "armed" ? "power2.out" : "none",
    });
    return () => { tween.kill(); };
  }, [phase, pct, reduceMotion]);

  return (
    <div
      ref={rootRef}
      style={{ width: OUTER_SIZE, height: OUTER_SIZE }}
      data-stop-stage-click
      aria-hidden="true"
      className="thin-glass pointer-events-none fixed left-1/2 top-1/2 z-volume grid -translate-x-1/2 -translate-y-1/2 place-items-center overflow-hidden rounded-full invisible opacity-0 text-content"
    >
      <svg
        width={RING_SIZE}
        height={RING_SIZE}
        viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
        className="absolute inset-0 m-auto overflow-visible"
      >
        <circle
          cx={RING_SIZE / 2}
          cy={RING_SIZE / 2}
          r={RADIUS}
          fill="none"
          stroke="var(--ring-track)"
          strokeWidth={STROKE}
        />
        <circle
          ref={progressRef}
          cx={RING_SIZE / 2}
          cy={RING_SIZE / 2}
          r={RADIUS}
          transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
          fill="none"
          stroke="currentColor"
          strokeWidth={STROKE}
          strokeLinecap={shownPhase !== "holding" && pct === 0 ? "butt" : "round"}
          strokeDasharray={CIRCUMFERENCE}
          style={{ filter: "drop-shadow(0 0 3px currentColor)" }}
        />
      </svg>
      <div ref={pointerRef} className="absolute">
        <Pointer className="h-5 w-5" strokeWidth={1.8} />
      </div>
      <div className="relative flex flex-col items-center justify-center leading-none">
        <div ref={iconRef}>
          <Icon className="h-5 w-5" strokeWidth={1.8} />
        </div>
        <span ref={labelRef} className="mt-0.5 text-[10px] font-bold tabular-nums">{pct}%</span>
      </div>
    </div>
  );
}
