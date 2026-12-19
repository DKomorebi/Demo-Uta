"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import type { AlbumPalette } from "@/lib/client-utils";

type Artwork = HTMLImageElement | HTMLCanvasElement;

interface FluidBackgroundProps {
  coverUrl: string;
  entryCoverRef: React.RefObject<HTMLImageElement | null>;
  holdingHero: boolean;
  onPrepared: () => void;
  palette: AlbumPalette;
  active: boolean;
  bassRef: React.MutableRefObject<number>;
  highRef: React.MutableRefObject<number>;
  playing: boolean;
  pointerRef: React.MutableRefObject<{ x: number; y: number }>;
}

// Keep the expensive blur out of the animated, full-resolution compositor layers.
// The base and mirror use the same crop rules as background-size: cover.
function drawCover(canvas: HTMLCanvasElement, image: Artwork, mirror: boolean) {
  const width = window.innerWidth * 1.32;
  const height = window.innerHeight * 1.32;
  const ratio = Math.min(.5, 640 / Math.max(width, height));
  const w = Math.max(1, Math.round(width * ratio));
  const h = Math.max(1, Math.round(height * ratio));
  const scale = Math.max(w / image.width, h / image.height);
  const dw = image.width * scale;
  const dh = image.height * scale;
  const scratch = document.createElement("canvas");
  scratch.width = w;
  scratch.height = h;
  const source = scratch.getContext("2d");
  const ctx = canvas.getContext("2d");
  if (!source || !ctx) return;
  source.drawImage(image, (w - dw) * (mirror ? .75 : .5), (h - dh) * (mirror ? .3 : .5), dw, dh);
  canvas.width = w;
  canvas.height = h;
  // Opaque edges keep the previous artwork from bleeding through the blur.
  ctx.fillStyle = "#0a0d16";
  ctx.fillRect(0, 0, w, h);
  const tone = "saturate(110%) brightness(0.48)";
  if ("filter" in ctx) ctx.filter = `blur(${42 * ratio}px) ${tone}`;
  else canvas.style.filter = "blur(42px) " + tone;
  ctx.drawImage(scratch, 0, 0);
}

// Freeze the visible mix before replacing the front layer, even mid-transition.
function blendCover(back: HTMLCanvasElement, front: HTMLCanvasElement, image: Artwork, mirror: boolean) {
  const ctx = back.getContext("2d");
  if (!ctx) return;
  if (front.width) {
    const alpha = Number(getComputedStyle(front).opacity);
    if (alpha === 1 || !back.width) {
      back.width = front.width;
      back.height = front.height;
    }
    ctx.globalAlpha = alpha;
    ctx.drawImage(front, 0, 0, back.width, back.height);
    ctx.globalAlpha = 1;
  }
  front.getAnimations().forEach(animation => animation.cancel());
  drawCover(front, image, mirror);
  if (back.width && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const fade = front.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 1200, easing: "ease-in-out" });
    fade.onfinish = () => { if (!front.getAnimations().length) back.width = 0; };
  } else back.width = 0;
}

function CoverPair({ image, mirror = false, holdingHero }: { image: Artwork | null; mirror?: boolean; holdingHero: boolean }) {
  const back = useRef<HTMLCanvasElement>(null);
  const front = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    if (!image || !back.current || !front.current) return;
    const a = back.current;
    const b = front.current;
    blendCover(a, b, image, mirror);
    let timer: number;
    const resize = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => blendCover(a, b, image, mirror), 180);
    };
    window.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("resize", resize);
      window.clearTimeout(timer);
    };
  }, [image, mirror]);
  useLayoutEffect(() => {
    // The opaque home wallpaper already provides the crossfade.
    if (!holdingHero || !front.current || !back.current) return;
    front.current.getAnimations().forEach(animation => animation.cancel());
    back.current.width = 0;
  }, [image, holdingHero]);
  return (<>
    <canvas className="fluid-cover" width={0} height={0} ref={back} />
    <canvas className="fluid-cover" width={0} height={0} ref={front} />
  </>);
}

export function FluidBackground({
  coverUrl,
  entryCoverRef,
  holdingHero,
  onPrepared,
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
  const [cover, setCover] = useState<Artwork | null>(null);
  const [available, setAvailable] = useState(false);
  const [preparedUrl, setPreparedUrl] = useState("");

  useLayoutEffect(() => {
    if (holdingHero && preparedUrl === coverUrl) onPrepared();
  }, [holdingHero, preparedUrl, coverUrl, onPrepared]);

  useEffect(() => {
    let stale = false;
    // A missing or failed cover fades out as a unit; never blank both buffers.
    if (!coverUrl) {
      setAvailable(false);
      setPreparedUrl("");
      return;
    }
    const card = entryCoverRef.current;
    if (card?.complete && card.naturalWidth && card.getAttribute("src") === coverUrl) {
      // Keep a detached snapshot: the card can be reused or removed by the home carousel.
      const snapshot = document.createElement("canvas");
      const scale = Math.min(1, 960 / Math.max(card.naturalWidth, card.naturalHeight));
      snapshot.width = Math.max(1, Math.round(card.naturalWidth * scale));
      snapshot.height = Math.max(1, Math.round(card.naturalHeight * scale));
      const ctx = snapshot.getContext("2d");
      if (ctx) {
        ctx.drawImage(card, 0, 0, snapshot.width, snapshot.height);
        setCover(snapshot);
        setAvailable(true);
        setPreparedUrl(coverUrl);
        return;
      }
    }
    const image = new Image();
    image.src = coverUrl;
    image.decode().then(() => {
      if (stale) return;
      setCover(image);
      setAvailable(true);
      setPreparedUrl(coverUrl);
    }).catch(() => {
      if (!stale) {
        setAvailable(false);
        setPreparedUrl(coverUrl);
      }
    });
    return () => { stale = true; };
  }, [coverUrl, entryCoverRef]);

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
    // Throttle only this slow background, not GSAP's shared ticker or lyrics.
    let elapsed = 0;
    const tick = (_time: number, deltaMs: number) => {
      elapsed += deltaMs;
      if (elapsed < 1000 / 60 - 0.7 && (playing || state.speed > 0)) return;
      const seconds = Math.min(elapsed, 80) / 1000;
      elapsed = 0;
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
      <div ref={pulse} className="fluid-pulse absolute inset-0" style={{ opacity: available ? 1 : 0, transition: holdingHero ? "none" : undefined }}>
        <div ref={base} className="absolute inset-0"><CoverPair image={cover} holdingHero={holdingHero} /></div>
        <div ref={reflection} className="fluid-reflection absolute inset-0 opacity-40"><CoverPair image={cover} holdingHero={holdingHero} mirror /></div>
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
