import { MOTION } from "@/config/motion";
import { useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import { phoneQuery } from "@/lib/mobile";

export function useSearchTransition(detail: boolean) {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = host.current;
    const form = root?.querySelector("form");
    const rail = root?.parentElement?.querySelector<HTMLElement>(".phone-picks");
    if (!root || !form || !rail || root.hasAttribute("data-detail") === detail) return;
    // 只移动原来的输入框，避免文字和光标跟随容器缩放。
    const before = form.getBoundingClientRect();
    gsap.killTweensOf([form, rail]);
    gsap.set(form, { clearProps: "transform" });
    root.toggleAttribute("data-detail", detail);
    rail.inert = detail;
    const after = form.getBoundingClientRect();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const phone = window.matchMedia(phoneQuery).matches;
    if (!reduced && !phone) {
      gsap.fromTo(form, { x: before.left - after.left, y: before.top - after.top }, {
        x: 0, y: 0, duration: MOTION.search.move / 1000, ease: "power3.inOut", clearProps: "transform",
      });
    }
    gsap.to(rail, { autoAlpha: detail ? 0 : 1, scale: detail ? .94 : 1,
      duration: reduced || phone ? 0 : MOTION.search.railFade / 1000,
      delay: reduced || phone || detail ? 0 : MOTION.search.railReturnDelay / 1000,
      ease: "power2.out", ...(!detail && { clearProps: "transform,opacity,visibility" }) });
  }, [detail]);
  return host;
}
