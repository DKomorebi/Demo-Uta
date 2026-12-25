import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { MIN_LOOP_SECONDS, PLAYER_DEFAULTS } from "@/config/player";
import { lineIndexAt, lineLoop, practicePoint, type PracticeLoop } from "@/lib/lyric-timeline";
import { formatTime } from "@/lib/client-utils";
import { LoopControls, PracticeAdjustments } from "../PracticeControls";

// 只复用播放器的控件，演示状态不连接音频或用户设置。
export function AdjustmentDemo() {
  const [rate, setRate] = useState(PLAYER_DEFAULTS.playbackRate);
  const [semitones, setSemitones] = useState(PLAYER_DEFAULTS.semitones);
  const [level, setLevel] = useState(PLAYER_DEFAULTS.vocalLevel);
  const previous = useRef(0);

  function change(value: number) {
    const next = Math.round(value * 100) / 100;
    if (next < 1) previous.current = next;
    setLevel(next);
  }

  return <div className="about-demo dock-controls">
    <PracticeAdjustments ready rate={rate} setRate={setRate}
      pitch={{ semitones, setSemitones, resetPitch: () => setSemitones(0), error: "" }}
      vocalReduction={{ available: true, level, change, toggle: () => change(level < 1 ? 1 : previous.current) }} />
    <p className="p-2 text-center text-xs text-content/65">试着拖动滑条或长按加减键，不影响播放。</p>
  </div>;
}

const lineSeconds = 2;
const lines = ["第一句", "第二句", "第三句"].map((text, index) => ({
  time: index * lineSeconds, duration: lineSeconds, text, tokens: [{ t: text }], trans: "", isMeta: false,
}));
const duration = lines.length * lineSeconds;

export function LoopDemo() {
  const container = useRef<HTMLDivElement>(null);
  const [seconds, setSeconds] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [dragging, setDragging] = useState(false);
  const index = lineIndexAt(lines, seconds);
  const [pointA, setPointA] = useState<number | null>(null);
  const [loop, setLoop] = useState<PracticeLoop | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const fold = container.current?.closest("details");
    function pauseWhenClosed() {
      if (!fold?.open) setPlaying(false);
    }
    fold?.addEventListener("toggle", pauseWhenClosed);
    return () => fold?.removeEventListener("toggle", pauseWhenClosed);
  }, []);

  useEffect(() => {
    if (!playing || dragging) return;
    let previous = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const elapsed = (now - previous) / 1000;
      previous = now;
      setSeconds(current => {
        const next = current + elapsed;
        if (loop && next >= loop.end) return loop.start + (next - loop.start) % (loop.end - loop.start);
        return Math.min(next, duration);
      });
    }, 33);
    return () => window.clearInterval(timer);
  }, [playing, dragging, loop]);

  useEffect(() => {
    if (seconds >= duration && !dragging) setPlaying(false);
  }, [seconds, dragging]);

  function applyLoop(next: PracticeLoop | null) {
    setError("");
    setPointA(null);
    setLoop(next);
    if (next) {
      setSeconds(next.start);
      setPlaying(true);
    }
  }

  function seek(time: number) {
    setError("");
    if (loop && (time < loop.start || time >= loop.end)) applyLoop(null);
    setSeconds(time);
  }

  function markAB() {
    if (loop?.kind === "ab") return applyLoop(null);
    const time = practicePoint(lines, seconds, duration, pointA === null ? "start" : "end");
    if (time === null) return;
    if (pointA === null) {
      applyLoop(null);
      setPointA(time);
    } else if (time - pointA < MIN_LOOP_SECONDS) {
      setError("请选择起点所在句或之后的句子。");
    } else {
      applyLoop({ kind: "ab", start: pointA, end: time });
    }
  }

  const start = loop?.kind === "ab" ? loop.start : pointA;
  const position = (time: number) => `${time / duration * 100}%`;
  return <div ref={container} className="about-demo loop-demo dock-controls">
    <div className="flex items-center justify-between text-xs tabular-nums text-content/65">
      <span>{formatTime(seconds)}</span>
      <span className="text-sm font-medium text-content">{lines[index].text}</span>
      <span>{formatTime(duration)}</span>
    </div>
    <div className="loop-track relative flex h-12 items-center">
      <div aria-hidden="true" className="relative h-1 w-full rounded-full bg-surface/20 text-[var(--accent-lit)]">
        {loop && <span className="absolute -inset-y-1 rounded bg-current opacity-20"
          style={{ left: position(loop.start), width: position(loop.end - loop.start) }} />}
        <span className="absolute inset-y-0 left-0 rounded-full bg-current" style={{ width: position(seconds) }} />
        {lines.slice(1).map(line => <span key={line.time} className="absolute -inset-y-0.5 w-px bg-content/60"
          style={{ left: position(line.time) }} />)}
        {start !== null && <span className="loop-marker" style={{ left: position(start) }}>A</span>}
        {loop?.kind === "ab" && <span className="loop-marker" style={{ left: position(loop.end) }}>B</span>}
        <span className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-current"
          style={{ left: position(seconds) }} />
      </div>
      <input type="range" aria-label="演示进度" aria-valuetext={formatTime(seconds)}
        min={0} max={duration} step={0.01} value={seconds}
        className="absolute inset-0 h-full w-full cursor-pointer appearance-none opacity-0"
        onPointerDown={event => {
          event.currentTarget.setPointerCapture(event.pointerId);
          setDragging(true);
        }}
        onLostPointerCapture={() => setDragging(false)}
        onChange={event => seek(event.currentTarget.valueAsNumber)} />
    </div>
    <LoopControls ready hasLines loop={loop} pointA={pointA} markAB={markAB}
      clearLoop={() => applyLoop(null)}
      toggleLine={() => applyLoop(loop?.kind === "line" ? null : lineLoop(lines, index, duration))}>
      <button type="button" className="grid size-11 place-items-center rounded-full bg-action text-on-play"
        aria-label={playing ? "暂停演示" : "播放演示"} onClick={() => {
          if (seconds >= duration) setSeconds(0);
          setPlaying(!playing);
        }}>
        {playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
      </button>
    </LoopControls>
    {error && <p role="alert" className="text-center text-xs text-content/75">{error}</p>}
  </div>;
}
