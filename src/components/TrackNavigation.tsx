import { ChevronLeft, ChevronRight } from "lucide-react";

interface Props {
  dockOpen: boolean;
  visible: boolean;
  onStep: (delta: number) => void;
}

export function TrackNavigation({ visible, onStep, dockOpen }: Props) {
  return (
    <div className="track-navigation contents" data-visible={visible && !dockOpen}>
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
