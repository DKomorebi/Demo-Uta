"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import { DEFAULT_PALETTE, extractAlbumPalette, type AlbumPalette } from "@/lib/client-utils";

type Artwork = HTMLImageElement | HTMLCanvasElement;

interface FluidBackgroundProps {
  coverUrl: string;
  entryCoverRef: React.RefObject<HTMLImageElement | null>;
  holdingHero: boolean;
  onPrepared: () => void;
  palette: AlbumPalette;
  onPalette: (palette: AlbumPalette) => void;
  active: boolean;
  bassRef: React.MutableRefObject<number>;
  highRef: React.MutableRefObject<number>;
  playing: boolean;
  pointerRef: React.MutableRefObject<{ x: number; y: number }>;
}

// 预先模糊封面，避免每帧对全尺寸图层重复计算。
// 原图和镜像都按 background-size: cover 的规则裁剪。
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
  if (!source || !ctx) return false;
  source.drawImage(image, (w - dw) * (mirror ? .75 : .5), (h - dh) * (mirror ? .3 : .5), dw, dh);
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  if ("filter" in ctx) ctx.filter = "none";
  // 用不透明底色填充边缘，避免模糊后透出上一张封面。
  ctx.fillStyle = "#0a0d16";
  ctx.fillRect(0, 0, w, h);
  const tone = "saturate(110%) brightness(0.48)";
  if ("filter" in ctx) ctx.filter = `blur(${42 * ratio}px) ${tone}`;
  else canvas.style.filter = "blur(42px) " + tone;
  ctx.drawImage(scratch, 0, 0);
  return true;
}

// 交替使用两张画布，避免在移动端清空合成器正在显示的纹理。
function CoverPair({ image, mirror = false, holdingHero }: { image: Artwork | null; mirror?: boolean; holdingHero: boolean }) {
  const first = useRef<HTMLCanvasElement>(null);
  const second = useRef<HTMLCanvasElement>(null);
  const current = useRef<HTMLCanvasElement | null>(null);
  const transition = useRef<Animation | null>(null);
  const holding = useRef(holdingHero);
  useLayoutEffect(() => { holding.current = holdingHero; }, [holdingHero]);

  useLayoutEffect(() => {
    if (!image || !first.current || !second.current) return;
    const a = first.current;
    const b = second.current;
    let frame = 0;
    const lightTransition = window.matchMedia("(any-pointer: coarse)").matches;

    // 触屏设备固定显示同一张画布，在离屏画布上准备封面，避免交换合成层。
    function paintTouch(artwork: Artwork, animate: boolean) {
      const ctx = a.getContext("2d");
      const target = document.createElement("canvas");
      if (!ctx || !drawCover(target, artwork, mirror)) return;
      cancelAnimationFrame(frame);
      const snapshot = b.getContext("2d");
      const fade = animate && a.width > 0 && snapshot && !holding.current &&
        !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (fade) {
        b.width = a.width;
        b.height = a.height;
        snapshot.drawImage(a, 0, 0);
      }
      if (a.width !== target.width) a.width = target.width;
      if (a.height !== target.height) a.height = target.height;
      a.style.filter = target.style.filter;
      const start = performance.now();
      const render = (now: number) => {
        const progress = fade && !holding.current ? Math.min(1, Math.max(0, (now - start) / 1200)) : 1;
        if (progress < 1) {
          ctx.drawImage(b, 0, 0, a.width, a.height);
          ctx.globalAlpha = (1 - Math.cos(Math.PI * progress)) / 2;
          frame = requestAnimationFrame(render);
        }
        ctx.drawImage(target, 0, 0);
        ctx.globalAlpha = 1;
      };
      render(start);
    }

    if (lightTransition) b.style.display = "none";
    function paint(artwork: Artwork) {
      if (lightTransition) return paintTouch(artwork, true);
      let previous = current.current;
      let next = previous === a ? b : a;
      if (previous && transition.current?.playState === "running") {
        // 快速连切时将当前可见的混合色保留在底层。
        const ctx = next.getContext("2d");
        if (!ctx) return;
        if ("filter" in ctx) ctx.filter = "none";
        ctx.globalAlpha = Number(getComputedStyle(previous).opacity);
        ctx.drawImage(previous, 0, 0, next.width, next.height);
        ctx.globalAlpha = 1;
        [previous, next] = [next, previous];
      }
      transition.current?.cancel();
      transition.current = null;
      next.style.opacity = "0";
      if (!drawCover(next, artwork, mirror)) return;
      if (previous) previous.style.zIndex = "0";
      next.style.zIndex = "1";
      current.current = next;
      next.style.opacity = "1";
      if (previous && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        transition.current = next.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: 1200, easing: "ease-in-out",
        });
      }
    }
    paint(image);
    let timer: number;
    const resize = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (lightTransition) paintTouch(image, false);
        else paint(image);
      }, 180);
    };
    window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(frame);
      b.style.display = "";
      window.removeEventListener("resize", resize);
      window.clearTimeout(timer);
    };
  }, [image, mirror]);

  useLayoutEffect(() => {
    if (holdingHero) transition.current?.cancel();
  }, [image, holdingHero]);
  return (<>
    <canvas className="fluid-cover" width={0} height={0} ref={first} />
    <canvas className="fluid-cover" width={0} height={0} ref={second} />
  </>);
}

export function FluidBackground({
  coverUrl,
  entryCoverRef,
  holdingHero,
  onPrepared,
  palette,
  onPalette,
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
    if (!holdingHero || preparedUrl !== coverUrl) return;
    // 留出两帧让浏览器合成新画布，再开始淡出首页壁纸。
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(onPrepared);
    });
    return () => cancelAnimationFrame(frame);
  }, [holdingHero, preparedUrl, coverUrl, onPrepared]);

  useEffect(() => {
    let stale = false;
    // 曲目详情可能稍后补上封面，短暂缺图时保留上首歌的画面与配色。
    let fallback: number | undefined;
    const missing = () => {
      if (stale) return;
      setPreparedUrl(coverUrl);
      fallback = window.setTimeout(() => {
        setAvailable(false);
        onPalette(DEFAULT_PALETTE);
      }, 600);
    };
    const cleanup = () => {
      stale = true;
      window.clearTimeout(fallback);
    };
    const present = (artwork: Artwork, source: HTMLImageElement) => {
      if (stale) return;
      onPalette(extractAlbumPalette(source, coverUrl) ?? DEFAULT_PALETTE);
      setCover(artwork);
      setAvailable(true);
      setPreparedUrl(coverUrl);
    };
    if (!coverUrl) {
      missing();
      return cleanup;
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
        present(snapshot, card);
        return cleanup;
      }
    }
    const image = new Image();
    image.src = coverUrl;
    image.decode().then(() => present(image, image)).catch(missing);
    return cleanup;
  }, [coverUrl, entryCoverRef, onPalette]);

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
    // 只限制背景的刷新频率，避免影响共享的 GSAP 时钟和歌词动画。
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
        <div ref={base} className="absolute inset-0 isolate"><CoverPair image={cover} holdingHero={holdingHero} /></div>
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
