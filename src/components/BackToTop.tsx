import { useEffect, useState, type RefObject } from "react";
import { ArrowUp } from "lucide-react";

export function BackToTop({ target }: { target: RefObject<HTMLDivElement | null> }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const list = target.current;
    if (!list) return;
    const compact = window.matchMedia("(max-width: 767px), (pointer: coarse)");
    let hideTimer: number | undefined;
    const update = () => {
      window.clearTimeout(hideTimer);
      const pastThreshold = list.clientHeight > 0 && list.scrollTop > list.clientHeight * 0.8;
      setVisible(pastThreshold);
      if (pastThreshold && compact.matches) {
        hideTimer = window.setTimeout(() => setVisible(false), 1800);
      }
    };
    const observer = new ResizeObserver(update);
    observer.observe(list);
    list.addEventListener("scroll", update, { passive: true });
    update();
    return () => {
      window.clearTimeout(hideTimer);
      observer.disconnect();
      list.removeEventListener("scroll", update);
    };
  }, [target]);

  function scrollToTop() {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.current?.scrollTo({ top: 0, behavior: reduced ? "instant" : "smooth" });
  }

  return (
    <button type="button" aria-label="回到顶部" title="回到顶部" disabled={!visible}
      className="back-to-top surface-shadow absolute right-5 grid size-9 place-items-center rounded-full bg-menu text-content backdrop-blur-md"
      onClick={scrollToTop}>
      <ArrowUp size={18} />
    </button>
  );
}
