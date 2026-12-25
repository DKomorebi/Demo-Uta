import { MAX_SEMITONES, MIN_PLAYBACK_RATE } from "@/config/player";
import { useEffect, useRef, type ReactNode } from "react";
import { DockSlider } from "./DockSlider";
import { Repeat2, ArrowLeftRight, X, Timer, MicVocal, Minus, Plus } from "lucide-react";
import { lineIndexAt, lineLoop } from "@/lib/lyric-timeline";
import { formatTime } from "@/lib/client-utils";
import type { AudioPlayer } from "@/hooks/useAudioPlayer";
import type { LyricLine } from "@/types/music";

export interface PracticeProps {
  player: AudioPlayer;
  lines: LyricLine[];
}

function PitchStep({ pitch, direction, ready }: {
  pitch: AudioPlayer["pitch"];
  direction: -1 | 1;
  ready: boolean;
}) {
  const timer = useRef<number | undefined>(undefined);
  const repeated = useRef(false);
  const disabled = !ready || pitch.semitones * direction >= MAX_SEMITONES;

  function stopRepeat() {
    window.clearTimeout(timer.current);
  }

  useEffect(() => {
    if (disabled) stopRepeat();
    return stopRepeat;
  }, [disabled]);

  function step() {
    pitch.setSemitones(value => Math.min(MAX_SEMITONES, Math.max(-MAX_SEMITONES, value + direction)));
  }

  function repeat() {
    repeated.current = true;
    step();
    timer.current = window.setTimeout(repeat, 160);
  }

  return (
    <button type="button" className="dock-action touch-manipulation"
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
      {direction < 0 ? <Minus size={18} /> : <Plus size={18} />}
    </button>
  );
}

export function PracticeControls({ player, lines, children }: PracticeProps & { children: ReactNode }) {
  const { ready, rate, setRate, loop, setLoop, pointA, markAB, vocalReduction } = player;
  const { semitones, resetPitch, error } = player.pitch;
  const ab = loop?.kind === "ab";
  const single = loop?.kind === "line";

  function toggleLine() {
    const index = lineIndexAt(lines, player.getCurrentSec());
    setLoop(single ? null : lineLoop(lines, index, player.durationRef.current));
  }

  return <>
    <div className="dock-adjustments rounded-segment bg-surface/[0.05] p-1">
      {children}
      <DockSlider label="播放倍速" value={rate} min={MIN_PLAYBACK_RATE} onChange={setRate}
        icon={<Timer size={18} />} action="恢复原速" onAction={() => setRate(1)} />
      <DockSlider
        label="人声保留量"
        disabled={!vocalReduction.available}
        value={vocalReduction.level}
        onChange={vocalReduction.change}
        icon={<MicVocal size={18} className={vocalReduction.level < 1 ? "text-[var(--accent-lit)]" : ""} />}
        action={vocalReduction.level < 1 ? "恢复原声" : "弱化人声"}
        onAction={vocalReduction.toggle}
      />
      <div role="group" aria-label="调性" className="grid grid-cols-3 gap-2 text-content/85">
        <PitchStep pitch={player.pitch} direction={-1} ready={ready} />
        <button type="button" className="dock-action text-sm tabular-nums" data-active={semitones !== 0}
          aria-label="恢复原调" title="恢复原调" disabled={!semitones} onClick={resetPitch}>
          <span aria-live="polite">{semitones === 0 ? "原调" : `${semitones > 0 ? "+" : ""}${semitones} 半音`}</span>
        </button>
        <PitchStep pitch={player.pitch} direction={1} ready={ready} />
      </div>
    </div>
    {error && <p role="alert" className="text-center text-xs text-content/75">{error}</p>}
    <div className="loop-actions grid grid-cols-2 gap-2">
      <button className="dock-action text-xs" type="button" disabled={!ready || !lines.length} aria-pressed={single} onClick={toggleLine} title="单句循环" aria-label="单句循环"><Repeat2 size={18} /><span className="md:hidden">单句</span></button>
      <button className="dock-action ab-loop text-sm leading-none" type="button" disabled={!ready} aria-pressed={ab} title={lines.length ? "A 取当前句开头，B 取当前句结尾" : "按当前播放时间设置"} onClick={() => markAB(lines)}
        aria-label={ab ? "取消 AB 循环" : pointA === null ? "设置 A 点" : "设置 B 点"}>
        <span className={pointA !== null ? "opacity-50" : ""}>A</span>
        <ArrowLeftRight size={15} />
        <span className={!ab && pointA === null ? "opacity-50" : ""}>B</span>
      </button>
    </div>
    <div className="loop-status">{(loop || pointA !== null) && <div role="status" className="dock-content flex items-center justify-between text-xs text-content/80">
      {loop ? (single ? "单句 " : "AB ") + formatTime(loop.start) + " – " + formatTime(loop.end) : "A " + formatTime(pointA!)}
      <button aria-label="清除循环" className="p-2" onClick={() => setLoop(null)}><X size={16}/></button>
    </div>}</div>
  </>;
}
