import { useRef } from "react";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";

const trackSeconds = 8;
const degreesPerSecond = 180;
const coastSeconds = 1.2;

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
    const disc = root.current!.querySelector<HTMLElement>(".record-disc")!;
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
    // 匀减速段的平均速度为巡航速度的一半，提前留出这段角度，保证整圈停稳。
    const angle = Number(gsap.getProperty(disc, "rotation"));
    const coastAngle = degreesPerSecond * coastSeconds / 2;
    const endAngle = Math.ceil((angle + trackSeconds * degreesPerSecond - coastAngle) / 360) * 360;
    const cruise = (endAngle - coastAngle - angle) / degreesPerSecond;
    const duration = reduced ? trackSeconds : cruise + coastSeconds;
    track.to(".record-caption", { opacity: 0, duration: .36 }, .25)
      .to(".record-message", { opacity: 1, duration: .36 }, .25)
      .to(".record-message", { opacity: 0, duration: .6 }, duration - .8)
      .to(".record-caption", { opacity: 1, duration: .6 }, duration - .8);

    if (reduced) {
      gsap.set(disc, { clearProps: "transform" });
      return;
    }
    // 保留最终变换，下一次点击从停下的整圈角度继续顺时针转。
    targetAngle.current = endAngle;
    track.set(disc, { scale: 1, force3D: true }, 0)
      .to(disc, { rotation: endAngle - coastAngle, duration: cruise, ease: "none" }, 0)
      .to(disc, { rotation: endAngle, duration: coastSeconds, ease: "power1.out" }, cruise);
  });

  return <div ref={root} className="about-brand mb-3 flex min-h-[108px] items-center justify-center gap-4">
    <button type="button" aria-label="转动黑胶" className="about-record size-[72px] shrink-0 rounded-full" onClick={turn}>
      <span className="record-sleeve block size-full">
        <img className="record-disc w-full" width="72" height="72" alt="" src="/brand/logo.png" draggable={false} />
      </span>
    </button>
    <div>
      <h3 className="text-3xl font-bold tracking-tight">Demo-Uta</h3>
      <p className="mt-1 grid text-sm tracking-widest" lang="ja">
        <span className="record-caption col-start-1 row-start-1 text-content/70">でも、歌。</span>
        <span aria-hidden="true" className="record-message col-start-1 row-start-1 text-[var(--accent-lit)] opacity-0">まだ、聴こえる。</span>
      </p>
    </div>
  </div>;
}
