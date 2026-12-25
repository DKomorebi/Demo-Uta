import { USE_LYRIC_VOCAL_WINDOWS } from "@/config/features";
import { PLAYER_DEFAULTS } from "@/config/player";
import { useCallback, useRef, useState } from "react";
import { inVocalWindow, vocalWindows, type PreparedLyricLine } from "@/lib/lyric-timeline";

export function useVocalReduction() {
  const [level, setLevel] = useState(1);
  const [available, setAvailable] = useState(false);
  const previous = useRef(0);
  const processor = useRef<AudioWorkletNode | null>(null);
  const windows = useRef<ReturnType<typeof vocalWindows>>([]);
  const singing = useRef(true);

  const syncPosition = useCallback((seconds: number) => {
    if (!USE_LYRIC_VOCAL_WINDOWS) return;
    const active = inVocalWindow(windows.current, seconds);
    if (singing.current === active) return;
    singing.current = active;
    processor.current?.port.postMessage({ singing: active });
  }, []);

  const setVocalLines = useCallback((lines: PreparedLyricLine[], seconds: number) => {
    if (!USE_LYRIC_VOCAL_WINDOWS) return;
    windows.current = vocalWindows(lines);
    syncPosition(seconds);
  }, [syncPosition]);

  const connect = useCallback(async (source: MediaElementAudioSourceNode, output: AudioNode) => {
    const ctx = source.context;
    if (!ctx.audioWorklet) return;
    try {
      await ctx.audioWorklet.addModule("/vocal-reduction.js");
      if (ctx.state === "closed") return;
      const node = new AudioWorkletNode(ctx, "vocal-reduction", { outputChannelCount: [2] });
      node.port.postMessage({ singing: singing.current });
      if (PLAYER_DEFAULTS.vocalLevel < 1) {
        node.port.postMessage(1 - PLAYER_DEFAULTS.vocalLevel);
        previous.current = PLAYER_DEFAULTS.vocalLevel;
        setLevel(PLAYER_DEFAULTS.vocalLevel);
      }
      node.onprocessorerror = () => {
        source.connect(output);
        source.disconnect(node);
        node.disconnect();
        processor.current = null;
        setLevel(1);
        setAvailable(false);
      };
      source.connect(node);
      node.connect(output);
      source.disconnect(output);
      processor.current = node;
      setAvailable(true);
    } catch {
      // 不支持 Worklet 或加载失败时保留直连原声。
    }
  }, []);

  function change(value: number) {
    if (!processor.current) return;
    const next = Math.round(Math.max(0, Math.min(1, value)) * 100) / 100;
    processor.current.port.postMessage(1 - next);
    if (next < 1) previous.current = next;
    setLevel(next);
  }

  function toggle() {
    change(level < 1 ? 1 : previous.current);
  }

  return { connect, available, level, change, toggle, setVocalLines, syncPosition };
}
