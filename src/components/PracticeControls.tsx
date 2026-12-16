import { useEffect, useRef } from "react";
import { DockSlider } from "./DockSlider";
import { Repeat2, ArrowLeftRight, X, Timer, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { lineIndexAt, lineLoop } from "@/lib/lyric-timeline";
import { formatTime } from "@/lib/client-utils";
import type { AudioPlayer } from "@/hooks/useAudioPlayer";
import type { LyricLine } from "@/types/music";

export interface PracticeProps {
  player: AudioPlayer;
  lines: LyricLine[];
  onStep: (delta: number) => void;
}

const action = "flex items-center justify-center gap-1 min-h-10 rounded-xl bg-white/[0.07] px-2 text-xs text-white/85 hover:bg-white/15 disabled:opacity-40 aria-pressed:bg-white/90 aria-pressed:text-slate-950";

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
    <button type="button" className={action + " w-11 touch-manipulation text-xl"}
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

export function PracticeControls({ player, lines, onStep, canStart }: PracticeProps & { canStart: boolean }) {
  const { isPlaying, ready, togglePlayPause, rate, setRate, loop, setLoop, pointA, markAB } = player;
  const { semitones, resetPitch, loading, error } = player.pitch;
  const ab = loop?.kind === "ab";
  const single = loop?.kind === "line";

  function toggleLine() {
    const index = lineIndexAt(lines, player.getCurrentSec());
    setLoop(single ? null : lineLoop(lines, index, player.durationRef.current));
  }

  return <>
    <div className="hidden items-center justify-center gap-6 md:flex">
      <button type="button" aria-label="上一曲" className="p-3" onClick={() => onStep(-1)}><SkipBack size={20} fill="currentColor" /></button>
      <button type="button" disabled={!ready && !canStart} aria-label={isPlaying ? "暂停" : "播放"}
        onClick={() => canStart ? onStep(0) : togglePlayPause()}
        className="grid h-12 w-12 place-items-center rounded-full bg-white text-slate-950 hover:scale-105 disabled:opacity-50">
        <span className="dock-icon" key={String(isPlaying)}>
          {isPlaying ? <Pause size={21} fill="currentColor" /> : <Play size={21} fill="currentColor" />}
        </span>
      </button>
      <button type="button" aria-label="下一曲" className="p-3" onClick={() => onStep(1)}><SkipForward size={20} fill="currentColor" /></button>
    </div>
    <DockSlider label="播放倍速" value={rate} min={0.5} onChange={setRate}
      icon={<Timer size={18} />} action="恢复原速" onAction={() => setRate(1)} />
    <div role="group" aria-label="调性" className="flex items-center gap-1 text-white/85">
      <span className="mr-auto pl-3 text-sm">调性</span>
      <PitchStep pitch={player.pitch} direction={-1} ready={ready} />
      <button type="button" className="h-11 w-20 rounded-xl text-sm tabular-nums hover:bg-white/10"
        aria-label="恢复原调" title="恢复原调" disabled={!semitones} onClick={resetPitch}>
        <span aria-live="polite">{semitones === 0 ? "原调" : `${semitones > 0 ? "+" : ""}${semitones} 半音`}</span>
      </button>
      <PitchStep pitch={player.pitch} direction={1} ready={ready} />
    </div>
    {(loading || error) && <p role="status" className="text-center text-xs text-white/75">
      {error || "正在加载变调组件…"}
    </p>}
    <div className="grid grid-cols-2 gap-2">
      <button className={action} type="button" disabled={!ready || !lines.length} aria-pressed={single} onClick={toggleLine} title="单句循环" aria-label="单句循环"><Repeat2 size={19} /></button>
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
