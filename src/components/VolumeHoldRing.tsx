"use client";

import { ChevronsUpDown, Pointer, Volume1, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, type CSSProperties } from "react";
import gsap from "gsap";
import { LONG_PRESS_MS } from "@/lib/player-gestures";

export type VolumeRingPhase = "idle" | "holding" | "armed" | "volume";

interface Props {
  phase: VolumeRingPhase;
  volume: number;
  holdKey: number;
}

const RING_SIZE = 66;
const RADIUS = 31;
const STROKE = 4;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

const HOLD_COLOR = "#ffd98a";
const VOLUME_COLOR = "#7fd7ff";

export function VolumeHoldRing({ phase, volume, holdKey }: Props) {
  const active = phase !== "idle";
  const rootRef = useRef<HTMLDivElement | null>(null);
  const lastActiveRef = useRef<{ phase: VolumeRingPhase; volume: number }>({ phase: "idle", volume });
  if (active) lastActiveRef.current = { phase, volume };
  const shownPhase = active ? phase : lastActiveRef.current.phase;
  const shownVolume = active ? volume : lastActiveRef.current.volume;
  const reduceMotion = typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    gsap.killTweensOf(el);
    if (active) {
      if (reduceMotion) {
        gsap.set(el, { scale: 1, autoAlpha: 0.96 });
        return;
      }
      gsap.fromTo(
        el,
        { scale: 0.78, autoAlpha: 0 },
        { scale: 1, autoAlpha: 0.96, duration: 0.16, ease: "power2.out" }
      );
    } else if (reduceMotion) {
      gsap.set(el, { scale: 1, autoAlpha: 0, visibility: "hidden" });
    } else {
      gsap.to(el, { scale: 1.16, autoAlpha: 0, duration: 0.34, delay: 0.14, ease: "power2.in" });
    }
  }, [active, reduceMotion]);

  useEffect(() => {
    if (rootRef.current) gsap.set(rootRef.current, { scale: 1, autoAlpha: 0, visibility: "hidden" });
  }, []);
  const pct = Math.round(Math.min(1, Math.max(0, shownVolume)) * 100);
  const VolumeIcon = shownVolume === 0 ? VolumeX : pct < 50 ? Volume1 : Volume2;
  const isHolding = shownPhase === "holding";
  const isVolume = shownPhase === "volume" || shownPhase === "armed";
  const color = isVolume ? VOLUME_COLOR : HOLD_COLOR;
  const Icon = isHolding ? Pointer : shownPhase === "armed" ? ChevronsUpDown : VolumeIcon;

  const offset = isVolume ? CIRCUMFERENCE * (1 - pct / 100) : CIRCUMFERENCE;

  return (
    <div
      ref={rootRef}
      data-stop-stage-click
      aria-hidden="true"
      className="thin-glass pointer-events-none fixed left-1/2 top-1/2 z-[65] grid h-[74px] w-[74px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full text-white"
    >
      <svg
        width={RING_SIZE}
        height={RING_SIZE}
        viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
        className="absolute -rotate-90"
        style={{
          "--ring-circumference": CIRCUMFERENCE,
          "--volume-hold-duration": `${LONG_PRESS_MS}ms`,
        } as CSSProperties}
      >
        <circle
          cx={RING_SIZE / 2}
          cy={RING_SIZE / 2}
          r={RADIUS}
          fill="none"
          stroke="rgba(255,255,255,0.18)"
          strokeWidth={STROKE}
        />
        <circle
          key={`${isVolume ? "volume" : "hold"}-${holdKey}`}
          cx={RING_SIZE / 2}
          cy={RING_SIZE / 2}
          r={RADIUS}
          fill="none"
          stroke={isHolding ? "currentColor" : color}
          strokeWidth={STROKE}
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={offset}
          className={isHolding ? "volume-hold-progress" : undefined}
          style={{
            filter: `drop-shadow(0 0 6px ${isHolding ? "currentColor" : color})`,
            transition: shownPhase === "volume" ? "stroke-dashoffset 80ms linear" : undefined,
          }}
        />
      </svg>
      <div className="relative flex flex-col items-center justify-center leading-none">
        <Icon className="h-5 w-5" strokeWidth={1.8} />
        {isVolume && (
          <span className="mt-0.5 text-[10px] font-bold tabular-nums">{pct}%</span>
        )}
      </div>
    </div>
  );
}
