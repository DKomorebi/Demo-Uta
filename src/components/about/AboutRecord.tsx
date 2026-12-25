import { useRef } from "react";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";

const trackSeconds = 8;
const degreesPerSecond = 180;

export function AboutRecord() {
  const root = useRef<HTMLDivElement>(null);
  const taps = useRef<number[]>([]);
  const targetAngle = useRef(0);
  const trackRef = useRef<gsap.core.Timeline | null>(null);
  const { contextSafe } = useGSAP({ scope: root });

  const turn = contextSafe(() => {
    const previous = trackRef.current;
    if (previous && previous.progress() < 1) return;
    previous?.progress(1).kill();
    trackRef.current = null;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const now = performance.now();
    taps.current = [...taps.current.filter(time => now - time < 1500), now];
    const disc = root.current!.querySelector("img")!;
    gsap.killTweensOf(disc);
    if (taps.current.length < 3) {
      if (reduced) return;
      // 连点时从当前位置接着转，每次把终点向前推一圈。
      targetAngle.current += 360;
      gsap.fromTo(disc, { scale: .94 }, {
        rotation: targetAngle.current, scale: 1, duration: .86, ease: "power2.out",
        clearProps: "transform",
        onComplete: () => { targetAngle.current = 0; },
      });
      return;
    }

    taps.current = [];
    targetAngle.current = 0;
    const track = gsap.timeline({ defaults: { ease: "sine.inOut" } });
    trackRef.current = track;
    // 接着前两次点击的角度匀速旋转，补足最后一圈再归位。
    const angle = Number(gsap.getProperty(disc, "rotation"));
    const endAngle = Math.ceil((angle + trackSeconds * degreesPerSecond) / 360) * 360;
    const duration = reduced ? trackSeconds : (endAngle - angle) / degreesPerSecond;
    track.to(".record-caption", { opacity: 0, duration: .22 }, .25)
      .to(".record-message", { opacity: 1, duration: .36 }, .47)
      .to(".record-message", { opacity: 0, duration: .32 }, duration - .64)
      .to(".record-caption", { opacity: 1, duration: .32 }, duration - .32);

    if (reduced) {
      gsap.set(disc, { clearProps: "transform" });
      return;
    }
    track.to(disc, { scale: 1, duration: .2 }, 0)
      .to(disc, { rotation: endAngle, duration, ease: "none", clearProps: "transform" }, 0);
  });

  return <div ref={root} className="flex flex-col items-center">
    <button type="button" aria-label="转动黑胶" className="about-record relative rounded-full" onClick={turn}>
      <span className="record-sleeve block">
        <img width="76" height="76" alt="" src="/brand/logo.png" draggable={false} />
      </span>
    </button>
    <h3 className="mt-2 text-2xl font-bold tracking-tight">Demo-Uta</h3>
    <p className="mt-1 grid text-sm" lang="ja">
      <span className="record-caption col-start-1 row-start-1 text-content/70">でも、歌。</span>
      <span aria-hidden="true" className="record-message col-start-1 row-start-1 text-[var(--accent-lit)] opacity-0">まだ、聴こえる。</span>
    </p>
  </div>;
}
