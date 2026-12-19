"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";

interface HomeIntroProps {
  reduceMotion: boolean;
  onDone: () => void;
}

// Logo 停留结束后，遮罩淡出与首页入场同时开始。
export function HomeIntro({ reduceMotion, onDone }: HomeIntroProps) {
  const [visible, setVisible] = useState(!reduceMotion);
  const rootRef = useRef<HTMLDivElement>(null);
  const logoRef = useRef<HTMLImageElement>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    if (reduceMotion) {
      setVisible(false);
      onDoneRef.current();
      return;
    }
    const root = rootRef.current;
    const logo = logoRef.current;
    if (!root || !logo) return;

    let timeline: gsap.core.Timeline | null = null;
    let cancelled = false;
    // 等图片解码完成再开始，避免 logo 在加载中途出现。
    const start = () => {
      if (cancelled) return;
      timeline = gsap.timeline({
        onComplete: () => setVisible(false),
      });
      // 遮罩开始淡出时（仍完全不透明）就通知首页，首页内容在遮罩下方淡入，避免内容先露出再被隐藏。
      timeline
        .fromTo(logo, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.5, ease: "power1.out" })
        .to({}, { duration: 0.4 })
        .call(() => onDoneRef.current())
        .to(root, { autoAlpha: 0, duration: 0.6, ease: "power1.inOut" });
    };
    logo.decode().then(start, () => {
      if (cancelled) return;
      setVisible(false);
      onDoneRef.current();
    });

    return () => {
      cancelled = true;
      timeline?.kill();
    };
  }, [reduceMotion]);

  if (!visible) return null;

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[60] flex items-center justify-center bg-[#18181b]"
    >
      <img
        ref={logoRef}
        src="/brand/logo.png"
        alt=""
        className="size-40 select-none"
        style={{ opacity: 0 }}
        draggable={false}
      />
    </div>
  );
}
