import { useEffect, useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";

export type PlayerBackground = "immersive" | "soft" | "focus";

const storageKey = "utabi:player-background";

export function usePlayerBackground(reduceMotion: boolean) {
  const layerRef = useRef<HTMLDivElement>(null);
  const [fadingOut, setFadingOut] = useState(false);
  const [pageVisible, setPageVisible] = useState(true);
  // 读取偏好前不创建 WebGL 画布，避免专注模式刷新时短暂启动渲染。
  const [background, setBackground] = useState<PlayerBackground | null>(null);

  useEffect(() => {
    const syncVisibility = () => setPageVisible(!document.hidden);
    syncVisibility();
    document.addEventListener("visibilitychange", syncVisibility);
    return () => document.removeEventListener("visibilitychange", syncVisibility);
  }, []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      setBackground(saved === "focus" || saved === "soft" ? saved : "immersive");
    } catch {
      setBackground("immersive");
    }
  }, []);

  useLayoutEffect(() => {
    if (!layerRef.current || !background) return;
    const fade = gsap.to(layerRef.current, {
      opacity: background === "immersive" ? 1 : 0,
      duration: reduceMotion ? 0 : 0.6,
      ease: "power2.inOut",
      onComplete: () => setFadingOut(false),
    });
    return () => { fade.kill(); };
  }, [background, reduceMotion]);

  function selectBackground(mode: PlayerBackground) {
    if (mode === background) return;
    // 淡出结束后再卸载流体画布，反向切换时从当前透明度继续。
    setFadingOut(showImmersive && mode !== "immersive" && !reduceMotion);
    setBackground(mode);
    try {
      localStorage.setItem(storageKey, mode);
    } catch {
      // 浏览器禁止存储时仍可在当前页面切换。
    }
  }

  const showImmersive = background === "immersive" || fadingOut;
  return { background, selectBackground, layerRef, showImmersive, pageVisible };
}
