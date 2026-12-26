import { useEffect } from "react";
import type { AudioPlayer } from "../hooks/useAudioPlayer";

type Command = "play" | "pause" | "toggle" | "next" | "previous" | "seek";
type Handler = (command: Command, position?: number) => void;

declare global {
  interface Window {
    demoUtaMedia?: {
      subscribe(handler: Handler): () => void;
      update(state: {
        title: string; artist: string; album: string;
        ready: boolean; playing: boolean; position: number; duration: number; rate: number;
      }): void;
    };
  }
}

export function useDesktopPlayback(
  player: AudioPlayer,
  step: (delta: number) => void,
  seek: (seconds: number) => void,
) {
  const { currentTrack, audioRef, ready, isPlaying, rate, togglePlayPause, startPlayback } = player;
  useEffect(() => {
    const media = window.demoUtaMedia;
    if (!media || !currentTrack) return;
    return media.subscribe((command, position) => {
      const audio = audioRef.current;
      if (!audio) return;
      if (command === "next" || command === "previous") {
        step(command === "next" ? 1 : -1);
        return;
      }
      if (!ready) return;
      if (command === "toggle") togglePlayPause();
      if (command === "play" && audio.paused) void startPlayback(false);
      if (command === "pause") audio.pause();
      if (command === "seek" && typeof position === "number" && Number.isFinite(position)) seek(position);
    });
  }, [currentTrack, audioRef, ready, step, seek, togglePlayPause, startPlayback]);

  useEffect(() => {
    const media = window.demoUtaMedia;
    const audio = audioRef.current;
    if (!media || !audio) return;
    const publish = () => media.update({
      title: currentTrack?.name ?? "",
      artist: currentTrack?.artists ?? "",
      album: currentTrack?.album ?? "",
      ready, playing: ready && isPlaying, rate,
      position: audio.currentTime,
      duration: Number.isFinite(audio.duration) ? audio.duration : 0,
    });
    // 系统按倍速推进时间轴，跳转和练唱回跳时再校准。
    publish();
    audio.addEventListener("seeked", publish);
    audio.addEventListener("durationchange", publish);
    return () => {
      audio.removeEventListener("seeked", publish);
      audio.removeEventListener("durationchange", publish);
    };
  }, [audioRef, currentTrack, ready, isPlaying, rate]);
}
