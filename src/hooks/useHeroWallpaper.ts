import { useEffect, useRef } from "react";
import gsap from "gsap";
import { getProxiedCoverUrl } from "@/lib/client-utils";

interface HeroWallpaperOptions {
  /** 只有沉浸背景且未处于进入播放页的遮挡阶段时才更新壁纸。 */
  enabled: boolean;
  /** 悬停/聚焦预览封面；加载失败时保留当前壁纸。 */
  previewCover?: string;
  /** 默认目标封面（当前播放曲）。 */
  targetCover?: string;
  /** 目标封面缺失或加载失败时的兜底封面（首页首曲）。 */
  fallbackCover?: string;
  reduceMotion: boolean;
}

function toWallpaperUrl(raw?: string) {
  if (!raw) return "";
  const proxied = getProxiedCoverUrl(raw);
  return proxied && !proxied.startsWith("data:") ? proxied : "";
}

/**
 * 首页壁纸管理：双图层共用一条 GSAP 时间线交叉淡入淡出，
 * 带请求令牌防止快速切歌/悬停时旧图回调覆盖新图。
 * 过渡期间只改变透明度与轻微缩放，与进入/返回播放页的舞台转场互不抢帧。
 */
export function useHeroWallpaper({
  enabled, previewCover, targetCover, fallbackCover, reduceMotion,
}: HeroWallpaperOptions) {
  const aRef = useRef<HTMLDivElement | null>(null);
  const bRef = useRef<HTMLDivElement | null>(null);
  const activeSlotRef = useRef<"a" | "b" | null>(null);
  const lastUrlRef = useRef("");
  const requestRef = useRef(0);
  const timelineRef = useRef<gsap.core.Timeline | null>(null);
  const mountedLayersRef = useRef<{ a: HTMLDivElement; b: HTMLDivElement } | null>(null);

  useEffect(() => {
    if (!enabled) {
      // 取消尚未完成的图片加载回调，避免切页后才更新壁纸。
      requestRef.current += 1;
      return;
    }
    const a = aRef.current;
    const b = bRef.current;
    if (!a || !b) return;
    // 背景模式切走再切回沉浸时图层会重新挂载，旧 URL 缓存已失效，需要重新淡入。
    if (mountedLayersRef.current?.a !== a || mountedLayersRef.current?.b !== b) {
      mountedLayersRef.current = { a, b };
      timelineRef.current?.kill();
      timelineRef.current = null;
      lastUrlRef.current = "";
      activeSlotRef.current = null;
    }
    const request = (requestRef.current += 1);
    const layers = { a, b } as const;

    const clearLayers = () => {
      timelineRef.current?.kill();
      timelineRef.current = null;
      lastUrlRef.current = "";
      activeSlotRef.current = null;
      if (reduceMotion) {
        gsap.set([a, b], { opacity: 0, scale: 1 });
        return;
      }
      const timeline = gsap.timeline();
      timeline.to([a, b], { opacity: 0, duration: 0.45, ease: "power2.inOut" });
      timelineRef.current = timeline;
    };

    const snapActive = () => {
      timelineRef.current?.kill();
      timelineRef.current = null;
      const slot = activeSlotRef.current;
      if (!slot) return;
      const active = layers[slot];
      const other = layers[slot === "a" ? "b" : "a"];
      gsap.set(other, { opacity: 0, scale: 1, zIndex: 0 });
      gsap.set(active, { opacity: 0.74, scale: 1, zIndex: 1 });
    };

    const reveal = (url: string) => {
      if (request !== requestRef.current) return;
      if (url === lastUrlRef.current && activeSlotRef.current) {
        if (reduceMotion) snapActive();
        return;
      }
      const previousSlot = activeSlotRef.current;
      const nextSlot: "a" | "b" = previousSlot === "a" ? "b" : "a";
      const otherSlot: "a" | "b" = nextSlot === "a" ? "b" : "a";
      const next = layers[nextSlot];
      // 不论是否有活动中的旧图层，都把另一层淡出，避免清空后再切图时叠出残影。
      const other = layers[previousSlot ?? otherSlot];
      timelineRef.current?.kill();
      timelineRef.current = null;
      lastUrlRef.current = url;
      activeSlotRef.current = nextSlot;
      next.style.backgroundImage = `url("${url}")`;
      gsap.set(other, { zIndex: 0 });
      gsap.set(next, { zIndex: 1 });
      if (reduceMotion) {
        if (other !== next) gsap.set(other, { opacity: 0, scale: 1 });
        gsap.set(next, { opacity: 0.74, scale: 1 });
        return;
      }
      const timeline = gsap.timeline();
      timeline.fromTo(
        next,
        { opacity: 0, scale: 1.035 },
        { opacity: 0.74, scale: 1, duration: 1, ease: "power2.inOut" },
        0,
      );
      if (other !== next) {
        timeline.to(other, { opacity: 0, duration: 0.95, ease: "power2.inOut" }, 0.05);
      }
      timelineRef.current = timeline;
    };

    const load = (url: string, onError: () => void) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        if (request !== requestRef.current) return;
        reveal(url);
      };
      img.onerror = () => {
        if (request !== requestRef.current) return;
        onError();
      };
      img.src = url;
    };

    const preview = toWallpaperUrl(previewCover);
    if (preview) {
      if (preview === lastUrlRef.current && activeSlotRef.current) {
        if (reduceMotion) snapActive();
        return;
      }
      // 预览图失败时保留当前壁纸，不打断正在播放歌曲的默认背景。
      load(preview, () => {});
      return;
    }

    const fallback = toWallpaperUrl(fallbackCover);
    const base = toWallpaperUrl(targetCover) || fallback;
    if (!base) {
      clearLayers();
      return;
    }
    if (base === lastUrlRef.current && activeSlotRef.current) {
      if (reduceMotion) snapActive();
      return;
    }
    load(base, () => {
      if (fallback && fallback !== base) load(fallback, clearLayers);
      else clearLayers();
    });
  }, [enabled, previewCover, targetCover, fallbackCover, reduceMotion]);

  useEffect(() => () => {
    requestRef.current += 1;
    timelineRef.current?.kill();
  }, []);

  return { aRef, bRef };
}
