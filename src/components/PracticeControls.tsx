import { DockSlider } from "./DockSlider";
import { Timer, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { lineIndexAt, lineLoop } from "@/lib/lyric-timeline";
import { formatTime } from "@/lib/client-utils";
import type { AudioPlayer } from "@/hooks/useAudioPlayer";
import type { LyricLine } from "@/types/music";

export interface PracticeProps {
  player: AudioPlayer;
  lines: LyricLine[];
  onStep: (delta: number) => void;
}

const action = "min-h-10 rounded-xl bg-white/[0.07] px-2 text-xs text-white/85 hover:bg-white/15 disabled:opacity-40 aria-pressed:bg-white/90 aria-pressed:text-slate-950";

export function PracticeControls({ player, lines, onStep, canStart }: PracticeProps & { canStart: boolean }) {
  const { isPlaying, ready, togglePlayPause, rate, setRate, loop, setLoop, pointA, markAB } = player;
  const ab = loop?.kind === "ab";
  const single = loop?.kind === "line";

  function toggleLine() {
    const index = lineIndexAt(lines, player.getCurrentSec());
    setLoop(single ? null : lineLoop(lines, index, player.durationRef.current));
  }

  return <>
    <div className="flex items-center justify-center gap-6">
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
    <div className="grid grid-cols-2 gap-2">
      <button className={action} type="button" disabled={!ready || !lines.length} aria-pressed={single} onClick={toggleLine}>单句循环</button>
      <button className={action} type="button" disabled={!ready} aria-pressed={ab} title={lines.length ? "A 取当前句开头，B 取当前句结尾" : "按当前播放时间设置"} onClick={() => markAB(lines)}>
        {ab ? "取消 AB" : pointA === null ? (lines.length ? "A · 当前句首" : "设 A 点") : (lines.length ? "B · 当前句尾" : "设 B 点")}
      </button>
    </div>
    {(loop || pointA !== null) && <div role="status" className="dock-content flex items-center justify-between text-xs text-white/80">
      {loop ? (single ? "单句 " : "AB ") + formatTime(loop.start) + " – " + formatTime(loop.end) : "A " + formatTime(pointA!)}
      <button className="px-2 py-1 underline" onClick={() => setLoop(null)}>清除</button>
    </div>}
  </>;
}
