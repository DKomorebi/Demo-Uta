import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

interface Props {
  account: React.ReactNode;
  dockOpen: boolean;
  playing: boolean;
  onStep: (delta: number) => void;
}

export function TrackNavigation({ playing, onStep, account, dockOpen }: Props) {
  const [shown, setShown] = useState(true);
  const [reveal, setReveal] = useState(0);
  useEffect(() => {
    setShown(true);
    if (!playing) return;
    const timer = window.setTimeout(() => setShown(false), 3000);
    return () => window.clearTimeout(timer);
  }, [playing, reveal]);

  return (
    <div className="track-navigation contents" data-visible={shown || !playing || dockOpen}
      onPointerDown={event => {
        if (event.pointerType === "touch") setReveal(n => n + 1);
      }}>
      {account}
      {!dockOpen && <nav data-stop-stage-click aria-label="切换歌曲">
        {([-1, 1] as const).map(delta => {
          const Icon = delta === -1 ? ChevronLeft : ChevronRight;
          return (
            <div className="track-edge" key={delta}>
              <button type="button" aria-label={delta === -1 ? "上一曲" : "下一曲"}
                onClick={() => onStep(delta)}>
                <Icon size={30} strokeWidth={2.1} />
              </button>
            </div>
          );
        })}
      </nav>}
    </div>
  );
}
