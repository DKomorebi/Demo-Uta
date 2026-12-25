"use client";

import { MIN_LOOP_SECONDS, PLAYER_DEFAULTS } from "@/config/player";
import { useCallback, useEffect, useRef, useState } from "react";
import type { LyricLine, SongMeta, TrackPayload } from "@/types/music";
import { usePitchShift } from "./usePitchShift";
import { useVocalReduction } from "./useVocalReduction";
import { practicePoint, type PracticeLoop } from "@/lib/lyric-timeline";

export function useAudioPlayer(onPlayed: (song: SongMeta) => void, feedback: (playing: boolean) => void, bindingKey: string) {
  const feedbackRef = useRef(feedback);
  useEffect(() => { feedbackRef.current = feedback; }, [feedback]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [currentTrack, setCurrentTrack] = useState<SongMeta | null>(null);
  const [lyricsId, setLyricsId] = useState("");
  const [isPlaying, setIsPlaying] = useState(false);
  const [ready, setReady] = useState(false);
  const [audioUnavailableMsg, setError] = useState("");
  const [previewBinding, setPreviewBinding] = useState<string | null>(null);
  const [sourceHint, setSourceHint] = useState("");
  const [statusHint, setStatusHint] = useState("");
  const [rate, setRate] = useState<number>(PLAYER_DEFAULTS.playbackRate);
  const [volume, setVolume] = useState<number>(PLAYER_DEFAULTS.volume);
  const [loop, setLoopState] = useState<PracticeLoop | null>(null);
  const [pointA, setPointA] = useState<number | null>(null);
  const loopRef = useRef<PracticeLoop | null>(null);
  const durationRef = useRef(0);
  const isDraggingRef = useRef(false);
  const dragPreviewSecRef = useRef(0);
  const loadRef = useRef<AbortController | null>(null);
  const retrySource = useRef<(() => Promise<string>) | null>(null);
  const pendingHistory = useRef<SongMeta | null>(null);
  const bassRef = useRef(0);
  const highRef = useRef(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const freqDataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const pitchInputRef = useRef<AudioNode | null>(null);
  const vocalReduction = useVocalReduction();
  const { connect: connectVocalReduction, syncPosition } = vocalReduction;
  const pitch = usePitchShift(pitchInputRef, analyserRef);
  const { resetPitch, setSemitones } = pitch;
  // Web Audio 频谱分析
  const ensureAudioAnalyser = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (pitchInputRef.current) {
      if (audioCtxRef.current?.state === "suspended") audioCtxRef.current.resume().catch(() => {});
      return;
    }
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.maxDecibels = -12;
      analyser.smoothingTimeConstant = 0.4;
      // 固定变调入口，让人声处理器加载后可以独立切换上游。
      const pitchInput = ctx.createGain();
      pitchInput.connect(analyser);
      analyser.connect(ctx.destination);
      const src = ctx.createMediaElementSource(audio);
      src.connect(pitchInput);
      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
      freqDataRef.current = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      pitchInputRef.current = pitchInput;
      void connectVocalReduction(src, pitchInput);
    } catch {
      // 无法初始化 Web Audio 时保留媒体元素播放。
    }
  }, [connectVocalReduction]);

  useEffect(() => () => {
    loadRef.current?.abort();
    void audioCtxRef.current?.close();
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = volume;
    audio.defaultPlaybackRate = rate;
    audio.playbackRate = rate;
    audio.preservesPitch = true;
  }, [volume, rate]);

  const getCurrentSec = useCallback(() =>
    isDraggingRef.current ? dragPreviewSecRef.current : audioRef.current?.currentTime ?? 0, []);

  const startPlayback = useCallback(async (showFeedback = true) => {
    const audio = audioRef.current;
    if (!audio?.hasAttribute("src")) return;
    const load = loadRef.current;
    ensureAudioAnalyser();
    try {
      await audio.play();
      if (load === loadRef.current) {
        setStatusHint("");
        if (showFeedback) feedbackRef.current(true);
      }
    } catch (err) {
      if (load !== loadRef.current || (err instanceof DOMException && err.name === "AbortError")) return;
      if (err instanceof DOMException && err.name === "NotAllowedError") {
        setStatusHint("无法自动播放，请点击播放");
      }
    }
  }, [ensureAudioAnalyser]);

  const togglePlayPause = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !ready) return;
    if (audio.paused) void startPlayback();
    else { audio.pause(); feedback(false); }
  }, [ready, startPlayback, feedback]);

  const setLoop = useCallback((value: PracticeLoop | null) => {
    loopRef.current = value;
    setLoopState(value);
    setPointA(null);
    setStatusHint("");
    if (value && audioRef.current) audioRef.current.currentTime = value.start;
  }, []);

  function markAB(lines: LyricLine[]) {
    if (loop?.kind === "ab") return setLoop(null);
    const now = practicePoint(lines, getCurrentSec(), durationRef.current, pointA === null ? "start" : "end");
    if (now === null) {
      setStatusHint("当前歌词超出可播放范围");
      return;
    }
    if (pointA === null) {
      setLoop(null);
      setPointA(now);
    } else if (now - pointA < MIN_LOOP_SECONDS) {
      setStatusHint(`B 点须在 A 点之后至少 ${MIN_LOOP_SECONDS} 秒`);
    } else setLoop({ kind: "ab", start: pointA, end: now });
  }

  const seek = useCallback((target: number) => {
    const audio = audioRef.current;
    if (!audio?.hasAttribute("src")) return;
    const sec = Math.min(durationRef.current, Math.max(0, target));
    const range = loopRef.current;
    if (range && (sec < range.start || sec >= range.end)) setLoop(null);
    audio.currentTime = sec;
  }, [setLoop]);

  const syncPlayback = useCallback(() => {
    const audio = audioRef.current;
    const range = loopRef.current;
    if (range && audio && !audio.paused && !isDraggingRef.current && audio.currentTime >= range.end) {
      audio.currentTime = range.start;
    }
    if (audio) syncPosition(audio.currentTime);
  }, [syncPosition]);

  const loadTrackAndPlay = useCallback(async (song: SongMeta) => {
    const audio = audioRef.current;
    if (!audio) return;
    // 切歌时取消上一首的加载请求，防止迟到的响应覆盖当前音源。
    loadRef.current?.abort();
    const controller = new AbortController();
    loadRef.current = controller;
    retrySource.current = null;
    audio.pause();
    resetPitch();
    audio.removeAttribute("src");
    audio.load();
    pendingHistory.current = null;
    isDraggingRef.current = false;
    setLoop(null);
    setIsPlaying(false);
    setError("");
    setReady(false);
    setPreviewBinding(null);
    setSourceHint("");
    setStatusHint("");
    setCurrentTrack(song);
    setLyricsId(song.id);
    durationRef.current = song.duration / 1000;
    ensureAudioAnalyser();
    setSemitones(PLAYER_DEFAULTS.semitones);
    try {
      const params = new URLSearchParams({ name: song.name, artists: song.artists, album: song.album, cover: song.cover, duration: String(song.duration) });
      const res = await fetch("/api/track/" + encodeURIComponent(song.id) + "?" + params, {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(25000)]),
      });
      if (!res.ok) throw new Error("加载失败");
      const data: TrackPayload = await res.json();
      if (controller.signal.aborted) return;
      const resolved = {
        ...data.track,
        artistLinks: data.track.artistLinks?.length ? data.track.artistLinks
          : data.audio.catalog?.artistLinks?.length ? data.audio.catalog.artistLinks : song.artistLinks,
        albumId: data.track.albumId || data.audio.catalog?.albumId || song.albumId,
        duration: data.track.duration || song.duration,
        cover: data.track.cover || song.cover,
      };
      setCurrentTrack(resolved);
      setLyricsId(data.lyricsId);
      if (!data.audio.playable || !data.audio.audioUrl) {
        setError(data.audio.message || "找不到对应音源");
        return;
      }
      const describe = (a: TrackPayload["audio"]) => a.previewSeconds
        ? (a.previewSeconds > 0 ? "仅试听 " + a.previewSeconds + " 秒" : "仅试听") + " · " + (a.message || "请检查平台绑定和播放权限")
        : a.isFallback ? a.message : "";
      setSourceHint(describe(data.audio));
      if (data.audio.previewSeconds) setPreviewBinding(bindingKey);
      durationRef.current = resolved.duration / 1000;
      pendingHistory.current = resolved;
      // 仅在首播失败时使用当前音源提供的备用线路或标准音质。
      const { backupAudioUrl: backup, standardTrackId } = data.audio;
      if (backup) {
        retrySource.current = async () => backup;
      } else if (standardTrackId) {
        retrySource.current = async () => {
          const response = await fetch("/api/track/" + encodeURIComponent(standardTrackId) + "?quality=standard&duration=" + resolved.duration, {
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
          });
          if (!response.ok) return "";
          const result: TrackPayload = await response.json();
          if (!controller.signal.aborted && result.audio.previewSeconds) {
            setSourceHint(describe(result.audio));
            setPreviewBinding(bindingKey);
          }
          return result.audio.playable ? result.audio.audioUrl : "";
        };
      }
      audio.src = data.audio.audioUrl;
      audio.playbackRate = audio.defaultPlaybackRate;
      setReady(true);
      void startPlayback(false);
    } catch {
      if (!controller.signal.aborted) setError("音频加载失败，请重试");
    }
  }, [bindingKey, ensureAudioAnalyser, resetPitch, setSemitones, setLoop, startPlayback]);

  // 新绑定生效时后台重查试听中的曲目，失败或仍为试听时不打断原播放。
  useEffect(() => {
    const audio = audioRef.current;
    const load = loadRef.current;
    if (!bindingKey || previewBinding === null || previewBinding === bindingKey ||
        !audio || !load || !currentTrack || !ready) return;
    const controller = new AbortController();
    const params = new URLSearchParams({
      name: currentTrack.name, artists: currentTrack.artists, album: currentTrack.album,
      duration: String(currentTrack.duration), cover: currentTrack.cover,
    });
    fetch("/api/track/" + encodeURIComponent(currentTrack.id) + "?" + params, {
      cache: "no-store",
      signal: AbortSignal.any([load.signal, controller.signal, AbortSignal.timeout(25000)]),
    }).then(async res => {
      if (!res.ok) return;
      const data: TrackPayload = await res.json();
      if (controller.signal.aborted || load.signal.aborted || !data.audio.playable || !data.audio.audioUrl) return;
      setPreviewBinding(data.audio.previewSeconds ? bindingKey : null);
      if (data.audio.previewSeconds) {
        setSourceHint("仅试听" + (data.audio.previewSeconds > 0 ? " " + data.audio.previewSeconds + " 秒" : "") + " · " + data.audio.message);
        return;
      }
      const resume = !audio.paused;
      const position = audio.currentTime;
      const backup = data.audio.backupAudioUrl;
      retrySource.current = backup ? async () => backup : null;
      setLyricsId(data.lyricsId);
      setSourceHint(data.audio.message);
      audio.src = data.audio.audioUrl;
      audio.playbackRate = audio.defaultPlaybackRate;
      audio.currentTime = position;
      if (resume) void startPlayback(false);
    }).catch(() => {});
    return () => controller.abort();
  }, [bindingKey, previewBinding, currentTrack, ready, startPlayback]);

  useEffect(() => {
    if (!isPlaying) return;
    let frame: number;
    const update = () => {
      syncPlayback();
      if (analyserRef.current && freqDataRef.current) {
        const analyser = analyserRef.current;
        const data = freqDataRef.current;
        analyser.getByteFrequencyData(data);
        // 按实际采样率选择频段，避免人声和中频掩盖底鼓的起伏。
        const binHz = analyser.context.sampleRate / analyser.fftSize;
        const bassEnd = Math.round(180 / binHz);
        const highStart = Math.ceil(2600 / binHz);
        const highEnd = Math.min(data.length, Math.ceil(9500 / binHz));
        let low = 0;
        let high = 0;
        for (let i = Math.max(1, Math.round(40 / binHz)); i <= bassEnd; i++) {
          const amplitude = Math.max(0, (data[i] - 96) / 159);
          low += amplitude * amplitude;
        }
        for (let i = highStart; i < highEnd; i++) high += data[i];
        bassRef.current = Math.min(1, Math.sqrt(low / 2));
        highRef.current = high / (255 * Math.max(1, highEnd - highStart));
      }
      frame = requestAnimationFrame(update);
    };
    frame = requestAnimationFrame(update);
    return () => cancelAnimationFrame(frame);
  }, [isPlaying, syncPlayback]);

  const audioEvents = {
    onPlaying() {
      const audio = audioRef.current;
      if (!audio || audio.paused || audio.currentSrc !== audio.src) return;
      syncPosition(audio.currentTime);
      setIsPlaying(true);
      retrySource.current = null;
      // 收到 playing 事件后才写入历史，避免记录加载失败的歌曲。
      if (pendingHistory.current) {
        onPlayed(pendingHistory.current);
        pendingHistory.current = null;
      }
    },
    onPause() { setIsPlaying(false); },
    onTimeUpdate: syncPlayback,
    onSeeked: () => syncPosition(audioRef.current?.currentTime ?? 0),
    onLoadedMetadata() {
      const d = audioRef.current?.duration;
      if (d && Number.isFinite(d)) durationRef.current = d;
    },
    async onError() {
      const audio = audioRef.current;
      const load = loadRef.current;
      if (!audio?.error || !audio.hasAttribute("src") || !load || load.signal.aborted) return;
      const code = audio.error.code;
      const retry = retrySource.current;
      retrySource.current = null;
      setReady(false);
      setIsPlaying(false);
      if (retry) {
        setStatusHint("正在重试音频加载…");
        const url = await retry().catch(() => "");
        if (load.signal.aborted || load !== loadRef.current) return;
        if (url) {
          audio.src = url;
          audio.playbackRate = audio.defaultPlaybackRate;
          setReady(true);
          setStatusHint("");
          void startPlayback(false);
          return;
        }
      }
      setStatusHint("");
      setError(code === 3 ? "当前浏览器无法解码这首歌" : "音频加载失败，请重试");
    },
  };
  function repeatOnEnd() {
    if (!loopRef.current || !audioRef.current) return false;
    audioRef.current.currentTime = loopRef.current.start;
    void startPlayback(false);
    return true;
  }

  return {
    audioRef, audioEvents, currentTrack, lyricsId, isPlaying, ready, statusHint: statusHint || sourceHint, audioUnavailableMsg,
    durationRef, isDraggingRef, dragPreviewSecRef, bassRef, highRef, rate, setRate, volume, setVolume,
    getCurrentSec, seek, togglePlayPause, startPlayback, loadTrackAndPlay, repeatOnEnd,
    loop, setLoop, pointA, markAB, pitch, vocalReduction,
  };
}

export type AudioPlayer = ReturnType<typeof useAudioPlayer>;
