import { useEffect, useState } from "react";
import type { PlayerBackground } from "@/hooks/usePlayerBackground";
import { DEFAULT_PALETTE, extractAlbumPalette, type AlbumPalette } from "@/lib/client-utils";

// 仅在换封面时生成一次小图。没有 Canvas 滤镜时用低分辨率插值柔化。
function coverBackground(image: HTMLImageElement) {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  const size = "filter" in ctx ? 128 : 10;
  canvas.width = canvas.height = size;
  const scale = size * 1.5 / Math.min(image.naturalWidth, image.naturalHeight);
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;
  if ("filter" in ctx) ctx.filter = "blur(10px)";
  ctx.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
  return `var(--static-shade), url(${canvas.toDataURL()}) center / cover rgb(var(--canvas-rgb))`;
}

function softBackground(palette: AlbumPalette) {
  const first = palette.c1.join(",");
  const second = palette.c2.join(",");
  return `radial-gradient(ellipse at 15% 10%, rgba(${first},.24), transparent 75%),
    radial-gradient(ellipse at 90% 80%, rgba(${second},.18), transparent 75%), rgb(var(--canvas-rgb))`;
}

interface Props {
  mode: Exclude<PlayerBackground, "focus">;
  coverUrl: string;
  onPalette: (palette: AlbumPalette) => void;
  reduceMotion: boolean;
}

export function StaticBackground({ mode, coverUrl, onPalette, reduceMotion }: Props) {
  const [paint, setPaint] = useState("rgb(var(--canvas-rgb))");
  const [previous, setPrevious] = useState("rgb(var(--canvas-rgb))");

  useEffect(() => {
    const reset = () => {
      onPalette(DEFAULT_PALETTE);
      setPaint("rgb(var(--canvas-rgb))");
    };
    if (!coverUrl) {
      // 切歌时曲目详情可能晚于播放状态到达。
      const timer = window.setTimeout(reset, 600);
      return () => window.clearTimeout(timer);
    }
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      const palette = extractAlbumPalette(image, coverUrl) ?? DEFAULT_PALETTE;
      onPalette(palette);
      const cover = mode === "immersive" && coverBackground(image);
      setPaint(cover || softBackground(palette));
    };
    image.onerror = reset;
    image.src = coverUrl;
    return () => {
      image.onload = null;
      image.onerror = null;
    };
  }, [mode, coverUrl, onPalette]);

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ background: reduceMotion ? paint : previous }}>
      {!reduceMotion && previous !== paint && (
        <div key={paint} className="absolute inset-0 animate-[static-cover-in_280ms_ease-out]"
          style={{ background: paint }} onAnimationEnd={() => setPrevious(paint)} />
      )}
    </div>
  );
}
