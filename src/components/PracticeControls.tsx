import { useEffect, useRef } from "react";
import { DockSlider } from "./DockSlider";
import { Repeat2, ArrowLeftRight, X, Timer } from "lucide-react";
import { lineIndexAt, lineLoop } from "@/lib/lyric-timeline";
import { formatTime } from "@/lib/client-utils";
import type { AudioPlayer } from "@/hooks/useAudioPlayer";
import type { LyricLine } from "@/types/music";

export interface PracticeProps {
  player: AudioPlayer;
  lines: LyricLine[];
}

const action = "flex items-center justify-center gap-1 h-11 rounded-[14px] bg-white/[0.08] px-2 text-xs text-white/85 hover:bg-white/15 disabled:opacity-40 aria-pressed:bg-white/90 aria-pressed:text-slate-950";

function PitchStep({ pitch, direction, ready }: {
  pitch: AudioPlayer["pitch"];
  direction: -1 | 1;
  ready: boolean;
}) {
  const timer = useRef<number | undefined>(undefined);
  const repeated = useRef(false);
  const disabled = !ready || pitch.semitones * direction >= 12;

  function stopRepeat() {
    window.clearTimeout(timer.current);
  }

  useEffect(() => {
    if (disabled) stopRepeat();
    return stopRepeat;
  }, [disabled]);

  function step() {
    pitch.setSemitones(value => Math.min(12, Math.max(-12, value + direction)));
  }

  function repeat() {
    repeated.current = true;
    step();
    timer.current = window.setTimeout(repeat, 160);
  }

  return (
    <button type="button" className={action + " touch-manipulation text-xl"}
      aria-label={direction < 0 ? "降低一个半音" : "升高一个半音"}
      disabled={disabled}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return;
        repeated.current = false;
        event.currentTarget.setPointerCapture(event.pointerId);
        timer.current = window.setTimeout(repeat, 450);
      }}
      onLostPointerCapture={stopRepeat}
      onPointerUp={stopRepeat}
      onPointerCancel={stopRepeat}
      onContextMenu={event => event.preventDefault()}
      onClick={event => {
        if (!repeated.current || event.detail === 0) step();
      }}
    >
      {direction < 0 ? "♭" : "♯"}
    </button>
  );
}

export function PracticeControls({ player, lines }: PracticeProps) {
  const { ready, rate, setRate, loop, setLoop, pointA, markAB } = player;
  const { semitones, resetPitch, loading, error } = player.pitch;
  const ab = loop?.kind === "ab";
  const single = loop?.kind === "line";

  function toggleLine() {
    const index = lineIndexAt(lines, player.getCurrentSec());
    setLoop(single ? null : lineLoop(lines, index, player.durationRef.current));
  }

  return <>
    <DockSlider label="播放倍速" value={rate} min={0.5} onChange={setRate}
      icon={<Timer size={18} />} action="恢复原速" onAction={() => setRate(1)} />
    <div role="group" aria-label="调性" className="grid grid-cols-3 gap-2 text-white/85">
      <PitchStep pitch={player.pitch} direction={-1} ready={ready} />
      <button type="button" className="h-11 rounded-[14px] text-sm tabular-nums hover:bg-white/10"
        aria-label="恢复原调" title="恢复原调" disabled={!semitones} onClick={resetPitch}>
        <span aria-live="polite">{semitones === 0 ? "原调" : `${semitones > 0 ? "+" : ""}${semitones} 半音`}</span>
      </button>
      <PitchStep pitch={player.pitch} direction={1} ready={ready} />
    </div>
    {(loading || error) && <p role="status" className="text-center text-xs text-white/75">
      {error || "正在加载变调组件…"}
    </p>}
    <div className="grid grid-cols-2 gap-2">
      <button className={action} type="button" disabled={!ready || !lines.length} aria-pressed={single} onClick={toggleLine} title="单句循环" aria-label="单句循环"><Repeat2 size={18} /></button>
      <button className={action} type="button" disabled={!ready} aria-pressed={ab} title={lines.length ? "A 取当前句开头，B 取当前句结尾" : "按当前播放时间设置"} onClick={() => markAB(lines)}
        aria-label={ab ? "取消 AB 循环" : pointA === null ? "设置 A 点" : "设置 B 点"}>
        <span className={pointA !== null ? "opacity-50" : ""}>A</span>
        <ArrowLeftRight size={15} />
        <span className={!ab && pointA === null ? "opacity-50" : ""}>B</span>
      </button>
    </div>
    {(loop || pointA !== null) && <div role="status" className="dock-content flex items-center justify-between text-xs text-white/80">
      {loop ? (single ? "单句 " : "AB ") + formatTime(loop.start) + " – " + formatTime(loop.end) : "A " + formatTime(pointA!)}
      <button aria-label="清除循环" className="p-2" onClick={() => setLoop(null)}><X size={16}/></button>
    </div>}
  </>;
}
