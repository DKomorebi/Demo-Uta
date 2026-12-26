import { preferenceStorage } from "../platform/preferences.ts";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";

export type PlayerBackground = "immersive" | "soft" | "focus";

const storageKey = "utabi:player-background";

export function usePlayerBackground(reduceMotion: boolean) {
  const layerRef = useRef<HTMLDivElement>(null);
  const [fadingOut, setFadingOut] = useState(false);
  const [pageVisible, setPageVisible] = useState(true);
  // 读取偏好后再挂载沉浸背景，避免刷新时创建不需要的画布。
  const [background, setBackground] = useState<PlayerBackground | null>(null);
  const [staticBackground, setStaticBackground] = useState(false);

  useEffect(() => {
    const syncVisibility = () => setPageVisible(!document.hidden);
    syncVisibility();
    document.addEventListener("visibilitychange", syncVisibility);
    return () => document.removeEventListener("visibilitychange", syncVisibility);
  }, []);

  useEffect(() => {
    // 按主要输入方式判断，横竖屏切换和桌面辅助触屏不改变渲染路径。
    setStaticBackground(window.matchMedia("(pointer: coarse) and (hover: none)").matches);
    function refresh() {
      try {
        const saved = preferenceStorage().getItem(storageKey);
        setBackground(saved === "focus" || saved === "soft" ? saved : "immersive");
      } catch {
        setBackground("immersive");
      }
    }
    refresh();
    window.addEventListener("demo-uta:preferences-ready", refresh);
    return () => window.removeEventListener("demo-uta:preferences-ready", refresh);
  }, []);

  useLayoutEffect(() => {
    if (!layerRef.current || !background || staticBackground) return;
    const fade = gsap.to(layerRef.current, {
      opacity: background === "immersive" ? 1 : 0,
      duration: reduceMotion ? 0 : 0.6,
      ease: "power2.inOut",
      onComplete: () => setFadingOut(false),
    });
    return () => { fade.kill(); };
  }, [background, reduceMotion, staticBackground]);

  function selectBackground(mode: PlayerBackground) {
    if (mode === background) return;
    // 淡出后再卸载背景，方便中途切回时从当前透明度继续。
    setFadingOut(showImmersive && mode !== "immersive" && !reduceMotion);
    setBackground(mode);
    try {
      preferenceStorage().setItem(storageKey, mode);
    } catch {
      // 浏览器禁止存储时仍可在当前页面切换。
    }
  }

  const showImmersive = !staticBackground && (background === "immersive" || fadingOut);
  return { background, selectBackground, layerRef, showImmersive, pageVisible, staticBackground };
}
