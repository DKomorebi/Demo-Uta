"use client";

import { PLAYER_DEFAULTS } from "@/config/player";
import { WebUpdateNotice } from "./WebUpdateNotice";
import { DesktopUpdateNotice } from "./DesktopUpdate";
import { GESTURE, NOTICE_MS, PLAYER_HIDE_MS } from "@/config/interaction";
import { phoneQuery } from "@/lib/mobile";
import { ShuffleOrder } from "@/lib/shuffle";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import {
  Pause,
  Play,
} from "lucide-react";
import { AuthModal } from "./AuthModal";
import { CatalogModal, type CatalogTarget } from "./CatalogModal";
import { FluidBackground } from "./FluidBackground";
import { SoftBackground } from "./SoftBackground";
import { StaticBackground } from "./StaticBackground";
import { HomeIntro } from "./HomeIntro";
import { usePlayerBackground } from "@/hooks/usePlayerBackground";
import { useSidePanel } from "@/platform/useSidePanel";
import { FullscreenExit } from "./DesktopSettings";
import { LibraryDrawer } from "./LibraryDrawer";
import { PlatformSyncModal } from "./PlatformSyncModal";
import { TrackNavigation } from "./TrackNavigation";
import { PlayerTopBar } from "./PlayerTopBar";
import { VolumeHoldRing, type VolumeRingPhase } from "./VolumeHoldRing";
import { BackgroundSelector, PlayerControlDock } from "./PlayerControlDock";
import {
  DEFAULT_PALETTE,
  extractAlbumPalette,
  formatTime,
  getProxiedCoverUrl,
  makeFallbackCover,
  type AlbumPalette,
} from "@/lib/client-utils";
import type {
  PlayMode,
  SongMeta,
} from "@/types/music";

import { HomeActions } from "./HomeActions";
import { HeroSongRail } from "./HeroSongRail";
import { PlaylistPicker } from "./PlaylistPicker";
import type { SongActions } from "./SongActions";
import { SongSearch } from "./SongSearch";
import { LyricsView } from "./LyricsView";
import { useHeroWallpaper } from "@/hooks/useHeroWallpaper";
import { useAudioPlayer } from "@/hooks/useAudioPlayer";
import { useDesktopPlayback } from "@/platform/useDesktopPlayback";
import { useLibrary } from "@/hooks/useLibrary";
import { useLyrics } from "@/hooks/useLyrics";
import { useLyricTimeline } from "@/hooks/useLyricTimeline";

import { lineLoop } from "@/lib/lyric-timeline";
import { buildHomeSongs, HOME_SONG_SLOTS, historyToSongMeta } from "@/lib/home-songs";
import {
  HOLD_RING_DELAY_MS,
  isDownSwipe,
  isHorizontalSwipe,
  isUpSwipe,
  lockAxis,
  LONG_PRESS_MS,
  playerZoneAt,
  volumeDragSpan,
  volumeFromDrag,
  type PlayerGestureZone,
  type PlayerRect,
} from "@/lib/player-gestures";
gsap.registerPlugin(useGSAP);

export function UtabiApp() {
  const appRootRef = useRef<HTMLDivElement | null>(null);
  const heroBgRef = useRef<HTMLDivElement | null>(null);
  const heroStageRef = useRef<HTMLElement | null>(null);
  const playerStageRef = useRef<HTMLElement | null>(null);
  const flipGhostRef = useRef<HTMLDivElement | null>(null);
  const flipGhostImgRef = useRef<HTMLImageElement | null>(null);
  const metaGroupRef = useRef<HTMLElement | null>(null);
  const footerRef = useRef<HTMLElement | null>(null);

  const playbackToastRef = useRef<HTMLDivElement | null>(null);
  const progressHitRef = useRef<HTMLDivElement | null>(null);
  const progressFillRef = useRef<HTMLDivElement | null>(null);
  const progressThumbRef = useRef<HTMLDivElement | null>(null);
  const progressTipRef = useRef<HTMLDivElement | null>(null);
  const clockRef = useRef<HTMLSpanElement | null>(null);

  // 视图与过渡状态
  const [view, setView] = useState<"hero" | "player">("hero");
  const viewRef = useRef<"hero" | "player">("hero");
  const transitioningRef = useRef(false);
  const reduceMotionRef = useRef(false);
  const [reduceMotion, setReduceMotion] = useState(false);


  const lyricTouch = useRef<number | null>(null);
  const swipe = useRef({ id: -1, x: 0, y: 0, axis: "", dragged: false });
  const barSwipe = useRef({ id: -1, x: 0, y: 0, axis: "", dragged: false });
  const openPlayerFromSwipeRef = useRef<() => void>(() => {});
  const playerSwipe = useRef({
    id: -1, x: 0, y: 0, axis: "" as "" | "x" | "y", dragged: false,
    zone: "none" as PlayerGestureZone, startVolume: PLAYER_DEFAULTS.volume, lastVolume: PLAYER_DEFAULTS.volume, armed: false,
  });
  const longPressTimer = useRef<number | null>(null);
  const holdDelayTimer = useRef<number | null>(null);
  const longPressTarget = useRef<HTMLElement | null>(null);
  const topSwipe = useRef({ id: -1, x: 0, y: 0, axis: "" as "" | "x" | "y", dragged: false });
  const [uiVisible, setUiVisible] = useState(true);
  const [uiRevealKey, setUiRevealKey] = useState(0);
  const [volumeRing, setVolumeRing] = useState<{ phase: VolumeRingPhase; volume: number; key: number }>({
    phase: "idle", volume: PLAYER_DEFAULTS.volume, key: 0,
  });

  // 首页歌曲与搜索状态
  const [featuredSongs, setFeaturedSongs] = useState<SongMeta[]>([]);
  const [featuredStatus, setFeaturedStatus] = useState<"loading" | "ready" | "error">("loading");
  const [guestHistory, setGuestHistory] = useState<SongMeta[]>([]);
  const [focusedHeroIdx, setFocusedHeroIdx] = useState(0);
  const focusedHeroIdxRef = useRef(0);
  focusedHeroIdxRef.current = focusedHeroIdx;
  const [railHoverCover, setRailHoverCover] = useState<string | null>(null);
  const [searchHoverCover, setSearchHoverCover] = useState<string | null>(null);
  const [heroResultsOpen, setHeroResultsOpen] = useState(false);
  const [searchDetail, setSearchDetail] = useState(false);
  const heroSearchInputRef = useRef<HTMLInputElement | null>(null);


  // 队列播放模式
  const [playMode, setPlayMode] = useState<PlayMode>("list");
  const playModeRef = useRef<PlayMode>("list");
  const shuffleRef = useRef<ShuffleOrder | null>(null);

  // 弹窗状态
  const [picker, setPicker] = useState<{ song: SongMeta; owner?: number } | null>(null);
  const [songNotice, setSongNotice] = useState("");
  const noticeTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(noticeTimer.current), []);
  const notifySong = useCallback((message: string) => {
    window.clearTimeout(noticeTimer.current);
    setSongNotice(message);
    noticeTimer.current = window.setTimeout(() => setSongNotice(""), NOTICE_MS);
  }, []);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const afterLogin = useRef<(() => void) | undefined>(undefined);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [catalogTarget, setCatalogTarget] = useState<CatalogTarget>(null);

  // 播放队列与当前曲目
  const [playlist, setPlaylist] = useState<SongMeta[]>([]);
  const playlistRef = useRef<SongMeta[]>([]);
  const currentIndexRef = useRef(0);

  const [holdingHero, setHoldingHero] = useState(false);
  const entryCoverRef = useRef<HTMLImageElement | null>(null);
  const [leavingHero, setLeavingHero] = useState(false);
  const releaseHero = useCallback(() => {
    entryCoverRef.current = null;
    setHoldingHero(false);
  }, []);
  const { background, selectBackground, layerRef, showImmersive, pageVisible, staticBackground } = usePlayerBackground(reduceMotion);
  const [albumPalette, setAlbumPalette] = useState<AlbumPalette>(DEFAULT_PALETTE);
  const [toastPlaying, setToastPlaying] = useState(true);
  const pointerRef = useRef({ x: 0.5, y: 0.4 });
  // 播放控制面板
  const [dockOpen, setDockOpen] = useState(false);
  const closeDock = useCallback(() => setDockOpen(false), []);

  const { drawerOpen, desktop, openLibrary: handleAccount, closePanel } = useSidePanel(closeDock);
  useEffect(() => {
    if (drawerOpen || !window.demoUtaPreferences) return;
    const failed = () => notifySong("偏好未能保存到本机");
    window.addEventListener("demo-uta:save-error", failed);
    return () => window.removeEventListener("demo-uta:save-error", failed);
  }, [drawerOpen, notifySong]);

  useEffect(() => {
    playlistRef.current = playlist;
  }, [playlist]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      reduceMotionRef.current = mq.matches;
      setReduceMotion(mq.matches);
    };
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const changePlayMode = useCallback((mode: PlayMode) => {
    playModeRef.current = mode;
    shuffleRef.current = null;
    setPlayMode(mode);
  }, []);

  const featuredRequest = useRef<AbortController | null>(null);
  const loadFeaturedSongs = useCallback(() => {
    featuredRequest.current?.abort();
    const controller = new AbortController();
    featuredRequest.current = controller;
    setFeaturedStatus("loading");
    fetch("/api/featured", { cache: "no-store", signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw new Error("featured request failed");
        return r.json();
      })
      .then((d) => {
        if (controller.signal.aborted) return;
        const items = (d.items || []) as SongMeta[];
        setFeaturedSongs(items);
        setFeaturedStatus("ready");
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setFeaturedStatus("error");
      });
  }, []);


  const { contextSafe } = useGSAP(() => {}, { scope: appRootRef });
  // 品牌入场结束后再显示首页内容。
  const revealHero = contextSafe(() => {
    if (reduceMotionRef.current) return;
    gsap.fromTo(
      ".hero-anim-in",
      { y: 18, "--hero-opacity": 0 },
      { y: 0, "--hero-opacity": 1, duration: 0.7, stagger: 0.09, ease: "power3.out", clearProps: "transform,--hero-opacity" }
    );
  });

  // 播放与暂停反馈
  const flashPlaybackToast = contextSafe((playing: boolean) => {
    if (viewRef.current !== "player" || !playbackToastRef.current) return;
    setToastPlaying(playing);
    const el = playbackToastRef.current;
    gsap.killTweensOf(el);
    if (reduceMotionRef.current) {
      gsap.fromTo(el, { autoAlpha: 0.94 }, { autoAlpha: 0, duration: 0.4 });
      return;
    }
    gsap
      .timeline()
      .fromTo(el, { scale: 0.78, autoAlpha: 0 }, { scale: 1, autoAlpha: 0.96, duration: 0.16, ease: "power2.out" })
      .to(el, { scale: 1.16, autoAlpha: 0, duration: 0.34, delay: 0.14, ease: "power2.in" });
  });

  const library = useLibrary();
  const { user, favorites, playlists, history, platformAccounts, favoriteIds,
    refreshUserLibrary, handleAddTrackToPlaylist } = library;
  useEffect(() => { setGuestHistory([]); }, [user?.id]);
  useEffect(() => {
    if (picker && (picker.owner !== user?.id || (!user && !authModalOpen))) setPicker(null);
  }, [picker, user?.id, authModalOpen]);
  const featuredKey = JSON.stringify([user?.id, favorites.slice(0, HOME_SONG_SLOTS).map(f=>f.songId),
    playlists.slice(0,6).map(p=>[p.id,p.songs.slice(0, HOME_SONG_SLOTS).map(s=>s.songId)])]);
  useEffect(() => {
    loadFeaturedSongs();
    return () => featuredRequest.current?.abort();
  }, [loadFeaturedSongs,featuredKey]);
  useEffect(() => {
    if (drawerOpen && !desktop && user) void refreshUserLibrary();
    if (!user) setSyncModalOpen(false);
  }, [drawerOpen, desktop, user?.id, refreshUserLibrary]);
  const bindingKey = user && platformAccounts.length
    ? JSON.stringify([user.id, ...platformAccounts.map(a => a.platform + a.updatedAt).sort()])
    : "";
  const handlePlayed = useCallback((song: SongMeta) => {
    if (!user) {
      setGuestHistory(prev => [song, ...prev.filter(item => item.id !== song.id)].slice(0, HOME_SONG_SLOTS));
    }
    void library.recordPlayback(song);
  }, [user, library.recordPlayback]);
  const player = useAudioPlayer(handlePlayed, flashPlaybackToast, bindingKey);
  const { audioRef, isPlaying, audioUnavailableMsg, statusHint, getCurrentSec, startPlayback,
    togglePlayPause, loadTrackAndPlay, currentTrack, durationRef, isDraggingRef, dragPreviewSecRef,
    volume, setVolume, bassRef, highRef } = player;
  const volumeRef = useRef(volume);
  useEffect(() => { volumeRef.current = volume; }, [volume]);
  const audioUnavailable = Boolean(audioUnavailableMsg);
  const lyrics = useLyrics(player.currentTrack?.id ?? "", player.lyricsId);
  const { preparedLyrics } = lyrics;
  const { setVocalLines } = player.vocalReduction;
  useEffect(() => {
    setVocalLines(preparedLyrics, audioRef.current?.currentTime ?? 0);
  }, [preparedLyrics, setVocalLines, audioRef]);
  const isCurrentFavorite = currentTrack ? favoriteIds.has(currentTrack.id) : false;
  const hasActivePlayback = Boolean(currentTrack && !audioUnavailable);
  const showProgress = view === "player" || hasActivePlayback;

  const proxiedCover = getProxiedCoverUrl(currentTrack?.cover);
  const albumCoverUrl = proxiedCover.startsWith("data:") ? "" : proxiedCover;
  useEffect(() => {
    if (albumPalette === DEFAULT_PALETTE) return;
    const style = document.documentElement.style;
    style.setProperty("--album-accent-rgb", albumPalette.accent.join(" "));
    return () => {
      style.removeProperty("--album-accent-rgb");
    };
  }, [albumPalette]);
  // 首页先展示播放历史，剩余位置用精选歌曲补齐。
  const historySongs = useMemo(
    () => user ? history.map(historyToSongMeta) : guestHistory,
    [user, history, guestHistory],
  );
  const displayHeroSongs = useMemo(
    () => buildHomeSongs(historySongs, featuredSongs),
    [historySongs, featuredSongs],
  );
  const heroLeadId = displayHeroSongs[0]?.id ?? "";
  const heroLeadCover = displayHeroSongs[0]?.cover ?? "";
  const playbackCover = hasActivePlayback ? currentTrack?.cover : undefined;
  const heroHoverCover = searchHoverCover || railHoverCover;
  const staticMode = staticBackground && background !== "focus" ? background : null;
  const heroFocusCover = (background === "soft" || staticMode) && view === "hero"
    ? heroHoverCover || displayHeroSongs[focusedHeroIdx]?.cover || ""
    : "";
  const heroFocusProxied = heroFocusCover ? getProxiedCoverUrl(heroFocusCover) : "";
  const paletteCoverUrl = !heroFocusProxied.startsWith("data:") && heroFocusProxied
    ? heroFocusProxied
    : albumCoverUrl;

  useEffect(() => {
    // 封面背景组件在解码时同步更新配色。
    if (showImmersive || staticMode) return;
    const url = paletteCoverUrl;
    if (!url) {
      setAlbumPalette(DEFAULT_PALETTE);
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => setAlbumPalette(extractAlbumPalette(img, url) ?? DEFAULT_PALETTE);
    img.onerror = () => setAlbumPalette(DEFAULT_PALETTE);
    img.src = url;
    return () => {
      img.onload = null;
      img.onerror = null;
    };
  }, [paletteCoverUrl, showImmersive, staticMode]);

  const { aRef: heroHoverARef, bRef: heroHoverBRef } = useHeroWallpaper({
    enabled: !staticBackground && background === "immersive" && !leavingHero,
    // 悬停预览只在首页生效，播放页内保持默认壁纸就绪，返回首页时不会看到旧封面切换。
    previewCover: view === "hero" ? heroHoverCover || undefined : undefined,
    targetCover: playbackCover,
    fallbackCover: heroLeadCover,
    reduceMotion,
  });

  useEffect(() => {
    setFocusedHeroIdx(0);
    setRailHoverCover(null);
  }, [heroLeadId]);

  useEffect(() => {
    if (focusedHeroIdxRef.current > Math.max(0, displayHeroSongs.length - 1)) {
      setFocusedHeroIdx(Math.max(0, displayHeroSongs.length - 1));
    }
  }, [displayHeroSongs.length]);

  useEffect(() => {
    if (!heroResultsOpen) setSearchHoverCover(null);
  }, [heroResultsOpen]);

  useEffect(() => {
    // 切到播放页时清空悬停状态；返回首页时把焦点落回当前播放曲目，衔接舞台淡入。
    if (view === "player") {
      setRailHoverCover(null);
      setSearchHoverCover(null);
      return;
    }
    const playingIdx = currentTrack && hasActivePlayback
      ? displayHeroSongs.findIndex((song) => song.id === currentTrack.id)
      : -1;
    setFocusedHeroIdx(playingIdx >= 0 ? playingIdx : 0);
    setRailHoverCover(null);
    setSearchHoverCover(null);
    // 只在视图切换时复位，避免播放进度更新打断悬停/键盘焦点。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  const updateHeroHoverWallpaper = useCallback((cover: string) => {
    setSearchHoverCover(cover || null);
  }, []);

  const handleHeroFocusChange = useCallback((index: number) => {
    setFocusedHeroIdx(index);
    const song = displayHeroSongs[index];
    setRailHoverCover(song?.cover || null);
  }, [displayHeroSongs]);

  // 提前解码首页封面，悬停切换壁纸时不需要等待图片加载。
  useEffect(() => {
    if (view !== "hero") return;
    const seen = new Set<string>();
    for (const song of displayHeroSongs) {
      const url = getProxiedCoverUrl(song.cover);
      if (!url || url.startsWith("data:") || seen.has(url)) continue;
      seen.add(url);
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.decoding = "async";
      img.src = url;
      if (typeof img.decode === "function") void img.decode().catch(() => {});
    }
  }, [displayHeroSongs, view]);

  const setProgressVisual = useCallback((sec: number) => {
    const total = durationRef.current > 0 ? durationRef.current : 1;
    const ratio = Math.min(1, Math.max(0, sec / total));
    const pct = ratio * 100;
    if (progressFillRef.current) progressFillRef.current.style.transform = `scaleX(${ratio.toFixed(4)})`;
    if (progressThumbRef.current) progressThumbRef.current.style.left = `${pct.toFixed(2)}%`;
    if (progressHitRef.current) progressHitRef.current.setAttribute("aria-valuenow", String(Math.round(pct)));
    if (clockRef.current) clockRef.current.textContent = `${formatTime(sec)} / ${formatTime(total)}`;
  }, []);

  const timeline = useLyricTimeline(preparedLyrics, player, view === "player", reduceMotionRef, setProgressVisual);
  const { activeLyricIdxRef, scrollReelTo, syncLyricsFrame } = timeline;
  const seekToSec = useCallback((sec: number) => {
    player.seek(sec);
    syncLyricsFrame(getCurrentSec(), true);
  }, [player.seek, syncLyricsFrame, getCurrentSec]);
  useEffect(() => { setProgressVisual(getCurrentSec()); }, [currentTrack, setProgressVisual, getCurrentSec]);
  // 首页与播放页之间的转场
  const transitionToPlayer = contextSafe((songMeta: SongMeta, queue: SongMeta[], index: number, sourceImgEl?: HTMLImageElement | null) => {
    if (transitioningRef.current) return;
    if (queue !== playlistRef.current || index !== currentIndexRef.current) {
      shuffleRef.current = null;
    }
    setPlaylist(queue);
    playlistRef.current = queue;
    currentIndexRef.current = index;

    void loadTrackAndPlay(songMeta);
    showPlayer(songMeta, sourceImgEl);
  });

  useEffect(() => {
    if (view !== "player" || holdingHero || reduceMotionRef.current) return;
    const fade = gsap.to(heroBgRef.current, { autoAlpha: 0, duration: .62, delay: .08, ease: "power2.inOut" });
    return () => { fade.kill(); };
  }, [view, holdingHero]);

  const showPlayer = contextSafe((songMeta: SongMeta, sourceImgEl?: HTMLImageElement | null) => {
    if (viewRef.current === "player" || transitioningRef.current) return;

    transitioningRef.current = true;
    viewRef.current = "player";
    setDockOpen(false);
    setView("player");
    setHeroResultsOpen(false);

    if (reduceMotionRef.current) {
      gsap.set([heroStageRef.current, heroBgRef.current], { autoAlpha: 0, pointerEvents: "none" });
      gsap.set(playerStageRef.current, { y: 0, scale: 1, autoAlpha: 1, pointerEvents: "auto" });
      transitioningRef.current = false;
      return;
    }

    const tl = gsap.timeline({
      onComplete: () => {
        transitioningRef.current = false;
        setLeavingHero(false);
        if (activeLyricIdxRef.current >= 0) scrollReelTo(activeLyricIdxRef.current, false);
      },
    });

    const immersive = background === "immersive";
    if (immersive && !staticBackground) {
      // Only the wallpaper waits for decoding. Never stall playback or navigation.
      entryCoverRef.current = sourceImgEl ?? null;
      setLeavingHero(true);
      setHoldingHero(true);
      tl.call(releaseHero, [], .32);
    }
    if (sourceImgEl && flipGhostRef.current && flipGhostImgRef.current) {
      const rect = sourceImgEl.getBoundingClientRect();
      flipGhostImgRef.current.src = getProxiedCoverUrl(songMeta.cover) || makeFallbackCover(songMeta.name);
      gsap.set(flipGhostRef.current, {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        x: 0,
        y: 0,
        scale: 1,
        borderRadius: "var(--home-cover-radius)",
        filter: "blur(0px)",
        autoAlpha: 0.96,
      });

      tl.to(
        flipGhostRef.current,
        {
          x: window.innerWidth * 0.5 - (rect.left + rect.width * 0.5),
          y: window.innerHeight * 0.48 - (rect.top + rect.height * 0.5),
          scale: immersive ? 1.8 : 4.4,
          autoAlpha: 0,
          filter: immersive ? "blur(0px)" : "blur(36px)",
          duration: immersive ? .48 : .8,
          ease: immersive ? "power2.out" : "expo.inOut",
        },
        0
      );
    }

    tl.to(
      heroStageRef.current,
      {
        scale: 0.92,
        "--hero-opacity": 0,
        startAt: { "--hero-opacity": 1 },
        duration: 0.44,
        ease: "power3.inOut",
        onComplete: () => {
          gsap.set(heroStageRef.current, { autoAlpha: 0, pointerEvents: "none", clearProps: "--hero-opacity" });
        },
      },
      0
    )
      .set(playerStageRef.current, { y: 0, scale: 1, pointerEvents: "auto" }, 0.28)
      .fromTo(playerStageRef.current, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.48, ease: "power2.out" }, 0.28)
      .fromTo(
        metaGroupRef.current ? Array.from(metaGroupRef.current.children) : [],
        { x: -20, autoAlpha: 0 },
        { x: 0, autoAlpha: 1, duration: 0.52, stagger: 0.06, ease: "power3.out" },
        0.34
      )
      .fromTo(
        timeline.lyricsViewportRef.current,
        { y: 26, autoAlpha: 0 },
        { y: 0, autoAlpha: 1, duration: 0.58, ease: "power3.out" },
        0.36
      );
  });

  const handleHeroActivate = useCallback((
    song: SongMeta, idx: number, img: HTMLImageElement | null, isNowPlaying: boolean,
  ) => {
    if (isNowPlaying) showPlayer(song, img);
    else transitionToPlayer(song, displayHeroSongs, idx, img);
  }, [displayHeroSongs, showPlayer, transitionToPlayer]);

  const transitionBackToHero = contextSafe(() => {
    if (viewRef.current === "hero" || transitioningRef.current) return;
    stopPullReset();
    transitioningRef.current = true;
    setDockOpen(false);
    viewRef.current = "hero";
    setView("hero");

    if (reduceMotionRef.current) {
      gsap.set(playerStageRef.current, { y: 0, scale: 1, autoAlpha: 0, pointerEvents: "none" });
      gsap.set(heroBgRef.current, { autoAlpha: 1 });
      gsap.set(heroStageRef.current, { scale: 1, autoAlpha: 1, pointerEvents: "auto" });
      transitioningRef.current = false;
      return;
    }

    const tl = gsap.timeline({
      onComplete: () => {
        transitioningRef.current = false;
      },
    });

    tl.to(
      playerStageRef.current,
      {
        y: "+=68",
        scale: (_, target) => Math.min(0.96, Number(gsap.getProperty(target, "scaleX"))),
        autoAlpha: 0,
        duration: 0.38,
        ease: "power2.in",
        onComplete: () => {
          if (playerStageRef.current) {
            playerStageRef.current.style.pointerEvents = "none";
            gsap.set(playerStageRef.current, { y: 0, scale: 1 });
          }
        },
      },
      0
    )
      .to(heroBgRef.current, { autoAlpha: 1, duration: 0.54, ease: "power2.inOut" }, 0.08)
      .set(heroStageRef.current, { autoAlpha: 1, pointerEvents: "auto" }, 0.22)
      .fromTo(heroStageRef.current, { scale: 0.94 }, { scale: 1, duration: 0.52, ease: "power3.out" }, 0.22)
      .fromTo(".phone-title", { opacity: 0 }, { opacity: 1, duration: 0.52, ease: "power3.out", clearProps: "opacity" }, 0.22)
      .fromTo(
        ".hero-anim-in",
        { y: 14, "--hero-opacity": 0 },
        { y: 0, "--hero-opacity": 1, duration: 0.42, stagger: 0.05, ease: "power3.out", clearProps: "transform,--hero-opacity" },
        0.26
      );
  });

  const stepPlaylist = useCallback(
    (delta: number, isAutoEnd = false) => {
      const q = playlistRef.current;
      if (!q.length) return;
      const mode = playModeRef.current;

      if (isAutoEnd && mode === "once") return;
      if (isAutoEnd && mode === "single") {
        seekToSec(0);
        startPlayback(false);
        return;
      }

      if (mode === "shuffle" && q.length > 1) {
        const order = shuffleRef.current ??= new ShuffleOrder(q, currentIndexRef.current);
        const next = delta < 0 ? order.previous() : order.next(q);
        if (next === undefined) return;
        currentIndexRef.current = next;
        loadTrackAndPlay(q[next]);
        return;
      }

      const next = (currentIndexRef.current + delta + q.length) % q.length;
      currentIndexRef.current = next;
      loadTrackAndPlay(q[next]);
    },
    [loadTrackAndPlay, seekToSec, startPlayback]
  );

  useDesktopPlayback(player, stepPlaylist, seekToSec);
  const dockQueue = playlist.length ? playlist : displayHeroSongs;
  function initialDockIndex(delta = 0) {
    if (playModeRef.current === "shuffle") return Math.floor(Math.random() * dockQueue.length);
    return (delta + dockQueue.length) % dockQueue.length;
  }

  function startDockQueue() {
    if (!dockQueue.length) return;
    const index = initialDockIndex();
    transitionToPlayer(dockQueue[index], dockQueue, index);
  }

  function selectDockTrack(song: SongMeta, index: number) {
    if (!playlist.length) {
      setPlaylist(dockQueue);
      playlistRef.current = dockQueue;
    }
    if (playModeRef.current === "shuffle") {
      const order = shuffleRef.current ??= new ShuffleOrder(dockQueue, currentTrack ? currentIndexRef.current : undefined);
      order.select(dockQueue, index);
    }
    currentIndexRef.current = index;
    void loadTrackAndPlay(song);
  }

  const cyclePlayMode = useCallback(() => {
    const prev = playModeRef.current;
    changePlayMode(prev === "list" ? "single" : prev === "single" ? "shuffle" : prev === "shuffle" ? "once" : "list");
  }, [changePlayMode]);

  const enqueue = useCallback((songs: SongMeta[]) => {
    const next = [...playlistRef.current];
    const seen = new Set(next.map(song => song.id));
    for (const song of songs) {
      if (seen.has(song.id)) continue;
      seen.add(song.id);
      next.push(song);
    }
    const count = next.length - playlistRef.current.length;
    if (!count) {
      notifySong(songs.length === 1 ? "歌曲已在播放队列中" : "歌曲均已在播放队列中");
      return;
    }
    playlistRef.current = next;
    setPlaylist(next);
    notifySong(songs.length === 1 ? "已加入播放队列：" + songs[0].name : "已加入播放队列 " + count + " 首");
  }, [notifySong]);

  const closeLogin = useCallback(() => {
    afterLogin.current = undefined;
    setAuthModalOpen(false);
  }, []);

  // 上滑统一从当前歌曲或待播队列进入播放页。
  const openPlayerFromSwipe = () => {
    if (currentTrack && !audioUnavailable) showPlayer(currentTrack);
    else if (currentTrack) transitionToPlayer(currentTrack, dockQueue, currentIndexRef.current);
    else startDockQueue();
  };
  openPlayerFromSwipeRef.current = openPlayerFromSwipe;

  // 首页手势超过阈值后锁定方向，避免把滑动识别为点击。
  const stageGestures = {
    onPointerDown(e: React.PointerEvent<HTMLElement>) {
      if (!e.isPrimary || e.button !== 0) return;
      swipe.current = { id: -1, x: e.clientX, y: e.clientY, axis: "", dragged: false };
      if (transitioningRef.current || dockOpen || drawerOpen || authModalOpen || syncModalOpen || catalogTarget ||
        heroResultsOpen || searchDetail ||
        (e.target as Element).closest("[data-stop-stage-click],input,textarea") ||
        (window.matchMedia(phoneQuery).matches && (e.target as Element).closest(".phone-picks [role=group]"))) return;
      swipe.current.id = e.pointerId;
    },
    onPointerMove(e: React.PointerEvent<HTMLElement>) {
      const state = swipe.current;
      if (e.pointerId !== state.id) return;
      // 横向滑动由轨道消费并在轨道内阻止冒泡；指针已抬起时清理残留手势状态。
      if (!state.axis && e.buttons === 0) {
        state.id = -1;
        return;
      }
      const dx = Math.abs(e.clientX - state.x);
      const dy = e.clientY - state.y;
      if (!state.axis) {
        if (Math.max(dx, Math.abs(dy)) < GESTURE.axisThreshold) return;
        state.axis = dx > Math.abs(dy) ? "x" : "y";
        state.dragged = true;
        e.currentTarget.setPointerCapture(e.pointerId);
      }
    },
    onPointerUp(e: React.PointerEvent<HTMLElement>) {
      const state = swipe.current;
      if (e.pointerId !== state.id) return;
      state.id = -1;
      const dx = e.clientX - state.x;
      const dy = e.clientY - state.y;
      if (state.axis !== "x" && isUpSwipe(dy, dx)) {
        state.dragged = true;
        openPlayerFromSwipe();
      }
    },
    onPointerCancel(e: React.PointerEvent<HTMLElement>) {
      if (e.pointerId !== swipe.current.id) return;
      swipe.current.id = -1;
    },
    onClickCapture(e: React.MouseEvent<HTMLElement>) {
      if (swipe.current.dragged && e.detail > 0) {
        e.preventDefault();
        e.stopPropagation();
        swipe.current.dragged = false;
      }
    },
  };

  // 底部播放栏上滑同样进入播放页；歌曲详情页只开放这一处上滑入口。
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (!e.isPrimary || e.button !== 0) return;
      const state = barSwipe.current;
      state.id = -1;
      state.x = e.clientX;
      state.y = e.clientY;
      state.axis = "";
      state.dragged = false;
      if (viewRef.current !== "hero" || transitioningRef.current || dockOpen || drawerOpen ||
        authModalOpen || picker || syncModalOpen || catalogTarget || heroResultsOpen) return;
      const footer = footerRef.current;
      if (!footer) return;
      const controls = footer.querySelector<HTMLElement>(".phone-controls");
      const rects = [footer.getBoundingClientRect(), ...(controls ? [controls.getBoundingClientRect()] : [])];
      const inBar = rects.some(rect => rect.width > 0 && rect.height > 0 &&
        e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom);
      if (!inBar) return;
      if (!searchDetail && !footer.contains(e.target as Node)) return;
      state.id = e.pointerId;
    };
    const onPointerMove = (e: PointerEvent) => {
      const state = barSwipe.current;
      if (e.pointerId !== state.id) return;
      if (!state.axis && e.buttons === 0) {
        state.id = -1;
        return;
      }
      const dx = e.clientX - state.x;
      const dy = e.clientY - state.y;
      if (!state.axis) {
        const axis = lockAxis(dx, dy);
        if (!axis) return;
        state.axis = axis;
        state.dragged = true;
      }
    };
    const onPointerUp = (e: PointerEvent) => {
      const state = barSwipe.current;
      if (e.pointerId !== state.id) return;
      state.id = -1;
      const dx = e.clientX - state.x;
      const dy = e.clientY - state.y;
      if (state.axis !== "x" && isUpSwipe(dy, dx)) {
        state.dragged = true;
        openPlayerFromSwipeRef.current();
      }
    };
    const onPointerCancel = (e: PointerEvent) => {
      if (e.pointerId !== barSwipe.current.id) return;
      barSwipe.current.id = -1;
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("pointermove", onPointerMove, true);
    window.addEventListener("pointerup", onPointerUp, true);
    window.addEventListener("pointercancel", onPointerCancel, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("pointermove", onPointerMove, true);
      window.removeEventListener("pointerup", onPointerUp, true);
      window.removeEventListener("pointercancel", onPointerCancel, true);
    };
  }, [authModalOpen, picker, catalogTarget, dockOpen, drawerOpen, heroResultsOpen, searchDetail, syncModalOpen]);

  const handleBlankPlaybackClick = useCallback(() => {
    if (transitioningRef.current || drawerOpen || authModalOpen || syncModalOpen || catalogTarget) return;
    if (dockOpen) {
      setDockOpen(false);
      return;
    }
    if (!hasActivePlayback) return;
    togglePlayPause();
  }, [authModalOpen, catalogTarget, dockOpen, drawerOpen, hasActivePlayback, syncModalOpen, togglePlayPause]);

  const handleHeroClick = (e: React.MouseEvent<HTMLElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest("button,a,input,textarea,select,form,[role='slider'],[data-stop-stage-click]")) return;
    if (transitioningRef.current || drawerOpen || authModalOpen || syncModalOpen || catalogTarget || heroResultsOpen) return;
    if (dockOpen) {
      setDockOpen(false);
      return;
    }
    if (!hasActivePlayback) return;
    togglePlayPause();
  };

  function stopPullReset() {
    if (playerStageRef.current) gsap.killTweensOf(playerStageRef.current, "y,scaleX,scaleY,opacity");
    if (heroBgRef.current) gsap.killTweensOf(heroBgRef.current, "opacity");
  }

  function applyPull(dy: number) {
    if (reduceMotionRef.current) return;
    const pull = Math.max(0, Math.min(280, dy));
    gsap.set(playerStageRef.current, {
      y: pull * .48, scale: 1 - Math.min(.07, pull / 2400), opacity: 1 - Math.min(.45, pull / 420),
    });
    gsap.set(heroBgRef.current, { autoAlpha: Math.min(.68, pull / 240) });
  }
  function resetPull() {
    if (reduceMotionRef.current || transitioningRef.current) return;
    gsap.to(playerStageRef.current, { y: 0, scale: 1, opacity: 1, duration: .42, ease: "power3.out" });
    gsap.to(heroBgRef.current, { autoAlpha: 0, duration: .34, ease: "power2.out" });
  }

  const getLyricTextRects = () => {
    const root = playerStageRef.current;
    if (!root) return [] as PlayerRect[];
    const rects: PlayerRect[] = [];
    root.querySelectorAll<HTMLElement>(".reel-line").forEach((line) => {
      const candidates = [line.firstElementChild as HTMLElement | null, line.querySelector<HTMLElement>(".reel-trans")];
      for (const el of candidates) {
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) rects.push(rect);
      }
    });
    return rects;
  };

  const bumpUiTimer = useCallback(() => setUiRevealKey(k => k + 1), []);
  const toggleUi = useCallback(() => {
    if (uiVisible) setUiVisible(false);
    else { setUiVisible(true); setUiRevealKey(k => k + 1); }
  }, [uiVisible]);

  useEffect(() => {
    if (view !== "player" || !isPlaying || dockOpen || drawerOpen || authModalOpen || syncModalOpen || catalogTarget) {
      setUiVisible(true);
      return;
    }
    const timer = window.setTimeout(() => setUiVisible(false), PLAYER_HIDE_MS);
    return () => window.clearTimeout(timer);
  }, [view, isPlaying, dockOpen, drawerOpen, authModalOpen, syncModalOpen, catalogTarget, uiRevealKey]);

  const practicing = () => dockOpen && window.matchMedia(phoneQuery).matches &&
    document.getElementById("player-dock")?.dataset.sheet === "practice";
  const playerGestureBlocked = () => transitioningRef.current || (dockOpen && !practicing()) || drawerOpen ||
    authModalOpen || syncModalOpen || Boolean(catalogTarget);

  const clearLongPress = useCallback(() => {
    if (holdDelayTimer.current !== null) {
      window.clearTimeout(holdDelayTimer.current);
      holdDelayTimer.current = null;
    }
    if (longPressTimer.current !== null) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    longPressTarget.current = null;
  }, []);

  useEffect(() => clearLongPress, [clearLongPress]);

  const hideVolumeRing = useCallback(() => {
    setVolumeRing(r => r.phase === "idle" ? r : { ...r, phase: "idle" });
  }, []);

  // 横滑切歌，竖滑浏览歌词。空白处轻触暂停，长按后竖滑调节音量。
  const playerGestures = {
    onPointerDown(e: React.PointerEvent<HTMLElement>) {
      if (!e.isPrimary || e.button !== 0) return;
      clearLongPress();
      const state = playerSwipe.current;
      state.id = -1;
      state.x = e.clientX;
      state.y = e.clientY;
      state.axis = "";
      state.dragged = false;
      state.zone = "none";
      state.armed = false;
      state.startVolume = volumeRef.current;
      state.lastVolume = volumeRef.current;
      lyricTouch.current = null;
      hideVolumeRing();
      if (playerGestureBlocked() || (e.target as Element).closest("[data-stop-stage-click],input,textarea")) return;
      const zone = playerZoneAt(e.clientX, e.clientY, getLyricTextRects());
      state.id = e.pointerId;
      state.zone = zone;
      lyricTouch.current = preparedLyrics.length ? e.clientY : null;
      if (zone === "control") {
        const pointerId = e.pointerId;
        longPressTarget.current = e.currentTarget;
        // 先等待短暂延迟，避免轻点和暂停反馈重叠。
        holdDelayTimer.current = window.setTimeout(() => {
          holdDelayTimer.current = null;
          if (playerSwipe.current.id !== pointerId || playerSwipe.current.axis || playerSwipe.current.armed) return;
          setVolumeRing({ phase: "holding", volume: volumeRef.current, key: Date.now() });
          longPressTimer.current = window.setTimeout(() => {
            longPressTimer.current = null;
            if (playerSwipe.current.id !== pointerId || playerSwipe.current.axis || playerSwipe.current.armed) return;
            playerSwipe.current.armed = true;
            playerSwipe.current.dragged = true;
            lyricTouch.current = null;
            setVolumeRing(r => r.phase === "holding" ? { ...r, phase: "armed" } : r);
            try {
              longPressTarget.current?.setPointerCapture(pointerId);
            } catch {}
          }, LONG_PRESS_MS);
        }, HOLD_RING_DELAY_MS);
      }
      bumpUiTimer();
    },
    onPointerMove(e: React.PointerEvent<HTMLElement>) {
      const state = playerSwipe.current;
      if (e.pointerId !== state.id) return;
      const dx = e.clientX - state.x;
      const dy = e.clientY - state.y;
      if (!state.axis) {
        const axis = lockAxis(dx, dy);
        if (!axis) return;
        clearLongPress();
        if (!state.armed) hideVolumeRing();
        state.axis = axis;
        state.dragged = true;
        e.currentTarget.setPointerCapture(e.pointerId);
      }
      if (state.axis !== "y") return;
      if (state.zone === "control" && state.armed) {
        const next = volumeFromDrag(state.startVolume, dy, volumeDragSpan(window.innerHeight));
        if (Math.abs(next - state.lastVolume) < 0.002) return;
        state.lastVolume = next;
        setVolume(next);
        setVolumeRing(r => r.phase === "armed" || r.phase === "volume" ? { ...r, phase: "volume", volume: next } : r);
        return;
      }
      if (lyricTouch.current !== null) {
        timeline.browseBy(lyricTouch.current - e.clientY, true);
        lyricTouch.current = e.clientY;
      }
    },
    onPointerUp(e: React.PointerEvent<HTMLElement>) {
      const state = playerSwipe.current;
      if (e.pointerId !== state.id) return;
      clearLongPress();
      hideVolumeRing();
      state.id = -1;
      lyricTouch.current = null;
      const dx = e.clientX - state.x;
      const dy = e.clientY - state.y;
      if (state.axis === "x" && isHorizontalSwipe(dx, dy)) {
        state.dragged = true;
        stepPlaylist(dx < 0 ? 1 : -1);
      }
    },
    onPointerCancel(e: React.PointerEvent<HTMLElement>) {
      if (e.pointerId !== playerSwipe.current.id) return;
      clearLongPress();
      hideVolumeRing();
      playerSwipe.current.id = -1;
      playerSwipe.current.dragged = false;
      lyricTouch.current = null;
    },
    onClickCapture(e: React.MouseEvent<HTMLElement>) {
      if (playerSwipe.current.dragged && e.detail > 0) {
        e.preventDefault();
        e.stopPropagation();
        playerSwipe.current.dragged = false;
        return;
      }
      if (viewRef.current !== "player" || e.detail === 0 || playerGestureBlocked()) return;
      const target = e.target as HTMLElement;
      if (target.closest("[data-stop-stage-click],input,textarea")) return;
      // 仅点击歌词文字时跳转，行内空白仍用于切换播放状态。
      if (playerZoneAt(e.clientX, e.clientY, getLyricTextRects()) === "control") {
        e.preventDefault();
        e.stopPropagation();
        togglePlayPause();
      }
    },
  };

  const handlePlayerClick = (e: React.MouseEvent<HTMLElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest("[data-stop-stage-click]")) return;
    if (dockOpen && !practicing()) setDockOpen(false);
  };

  const handleTopCenterClick = () => {
    if (playerGestureBlocked() || topSwipe.current.dragged) return;
    toggleUi();
  };

  // 顶部中央区域支持轻触显隐控件和下拉返回首页。
  const topCenterHandlers = {
    onPointerDown(e: React.PointerEvent<HTMLButtonElement>) {
      if (!e.isPrimary || e.button !== 0) return;
      topSwipe.current = { id: e.pointerId, x: e.clientX, y: e.clientY, axis: "", dragged: false };
    },
    onPointerMove(e: React.PointerEvent<HTMLButtonElement>) {
      const state = topSwipe.current;
      if (e.pointerId !== state.id || playerGestureBlocked()) return;
      const dx = e.clientX - state.x;
      const dy = e.clientY - state.y;
      if (!state.axis) {
        const axis = lockAxis(dx, dy);
        if (!axis) return;
        state.axis = axis;
        state.dragged = true;
        if (axis === "y") stopPullReset();
        e.currentTarget.setPointerCapture(e.pointerId);
      }
      if (state.axis === "y" && dy > 0) applyPull(dy);
    },
    onPointerUp(e: React.PointerEvent<HTMLButtonElement>) {
      const state = topSwipe.current;
      if (e.pointerId !== state.id) return;
      state.id = -1;
      const dx = e.clientX - state.x;
      const dy = e.clientY - state.y;
      if (state.axis === "y") {
        if (isDownSwipe(dy, dx)) transitionBackToHero();
        else resetPull();
      }
    },
    onPointerCancel(e: React.PointerEvent<HTMLButtonElement>) {
      if (e.pointerId !== topSwipe.current.id) return;
      topSwipe.current.id = -1;
      resetPull();
    },
    onClick: handleTopCenterClick,
  };

  useEffect(() => {
    const onPointer = (e: PointerEvent) => {
      pointerRef.current = {
        x: e.clientX / Math.max(1, window.innerWidth),
        y: e.clientY / Math.max(1, window.innerHeight),
      };
    };
    const onResize = () => {
      if (viewRef.current === "player" && activeLyricIdxRef.current >= 0) {
        scrollReelTo(activeLyricIdxRef.current, false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (authModalOpen || picker || drawerOpen) return;
      const tag = (e.target as HTMLElement | null)?.tagName || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (tag === "BUTTON" && e.code === "Space")) {
        if (e.key === "Escape") {
          (e.target as HTMLElement).blur();
          setHeroResultsOpen(false);
        }
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (viewRef.current === "player") transitionBackToHero();
        setTimeout(() => heroSearchInputRef.current?.focus(), 60);
        return;
      }
      if (catalogTarget) {
        if (e.key === "Escape") setCatalogTarget(null);
        return;
      }
      if (syncModalOpen) {
        if (e.key === "Escape") setSyncModalOpen(false);
        return;
      }
      if (dockOpen && e.key === "Escape") {
        setDockOpen(false);
        return;
      }
      if (viewRef.current === "hero" && !searchDetail && !heroResultsOpen && !dockOpen && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        const target = e.target as Element | null;
        if (!target?.closest?.("[data-stop-stage-click], input, textarea, select, [contenteditable='true']")) {
          const cards = appRootRef.current?.querySelectorAll<HTMLButtonElement>(".hero-rail-viewport .hero-card");
          if (cards?.length) {
            e.preventDefault();
            const current = Math.max(0, Math.min(cards.length - 1, focusedHeroIdxRef.current));
            const next = Math.max(0, Math.min(cards.length - 1, current + (e.key === "ArrowRight" ? 1 : -1)));
            cards[next]?.focus({ preventScroll: true });
          }
          return;
        }
      }
      if (viewRef.current === "player") {
        if (e.code === "Space") {
          e.preventDefault();
          togglePlayPause();
        } else if (e.key === "Escape") {
          transitionBackToHero();
        } else if (e.code === "ArrowRight") {
          seekToSec(getCurrentSec() + 5);
        } else if (e.code === "ArrowLeft") {
          seekToSec(getCurrentSec() - 5);
        }
      }
    };

    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("resize", onResize);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [authModalOpen, picker, catalogTarget, dockOpen, drawerOpen, getCurrentSec, heroResultsOpen, searchDetail, scrollReelTo, seekToSec, syncModalOpen, togglePlayPause, transitionBackToHero]);

  const handleToggleFavorite = async (song: SongMeta) => {
    if (!user) { setDockOpen(false); setAuthModalOpen(true); return; }
    return library.toggleFavorite(song);
  };
  const songActions: SongActions = {
    favoriteIds, pending: library.pendingActions, enqueue,
    async favorite(song) {
      const result = await handleToggleFavorite(song);
      if (result && !result.ok) notifySong(result.message);
    },
    pick(song) {
      setPicker({ song, owner: user?.id });
      if (!user) setAuthModalOpen(true);
    },
  };
  const handleClearHistory = useCallback(async () => {
    setGuestHistory([]);
    return library.handleClearHistory();
  }, [library.handleClearHistory]);
  const handleQuickCreateAndAdd = async (name: string) => {
    if (!currentTrack) return;
    const id = await library.createPlaylist(name);
    if (id && await handleAddTrackToPlaylist(id, currentTrack)) return id;
  };
  const refreshPlatforms = useCallback(() => refreshUserLibrary(), [refreshUserLibrary]);

  // 播放进度拖动
  const getProgressRatio = (clientX: number) => {
    const rect = progressHitRef.current?.getBoundingClientRect();
    if (!rect || !rect.width) return 0;
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  };

  const updateProgressTip = (clientX: number) => {
    const ratio = getProgressRatio(clientX);
    const sec = ratio * (durationRef.current || 0);
    if (progressTipRef.current) {
      progressTipRef.current.style.left = `${(ratio * 100).toFixed(2)}%`;
      progressTipRef.current.textContent = formatTime(sec);
    }
    return sec;
  };

  return (
    <div ref={appRootRef} className="relative h-dvh w-full overflow-hidden bg-canvas"
      data-player-background={background}>
      <HomeIntro reduceMotion={reduceMotion} onDone={revealHero} />
      {staticMode && (
        <StaticBackground mode={staticMode} coverUrl={paletteCoverUrl}
          onPalette={setAlbumPalette} reduceMotion={reduceMotion} />
      )}
      {!staticBackground && (
        <SoftBackground
          active={background === "soft"}
          palette={albumPalette}
          inPlayer={view === "player"}
          playing={isPlaying}
          motionEnabled={pageVisible && !reduceMotion}
        />
      )}
      <div ref={layerRef} className="pointer-events-none fixed inset-0 z-0 opacity-0" aria-hidden="true">
        {showImmersive && (
          <FluidBackground
            coverUrl={albumCoverUrl}
            entryCoverRef={entryCoverRef}
            holdingHero={holdingHero}
            onPrepared={releaseHero}
            onPalette={setAlbumPalette}
            palette={albumPalette}
            active={view === "player" && pageVisible && !reduceMotion}
            playing={isPlaying}
            bassRef={bassRef}
            highRef={highRef}
            pointerRef={pointerRef}
          />
        )}

        {/* 首页壁纸与遮罩 */}
        <div
          ref={heroBgRef}
          className="hero-wallpaper fixed inset-0 z-wallpaper overflow-hidden pointer-events-none"
          style={{ background: showImmersive
            ? "var(--hero-base)"
            : "inherit" }}
          aria-hidden="true"
        >
          {showImmersive && (
            <>
              <div
                ref={heroHoverARef}
                data-hero-wallpaper="a"
                className="absolute inset-0 bg-cover bg-[center_26%] opacity-0"
                style={{ filter: "blur(6px) saturate(122%) brightness(0.76)" }}
              />
              <div
                ref={heroHoverBRef}
                data-hero-wallpaper="b"
                className="absolute inset-0 bg-cover bg-[center_26%] opacity-0"
                style={{ filter: "blur(4px) saturate(122%) brightness(0.76)" }}
              />
              <div
                className="absolute inset-0"
                style={{
                  background: "var(--hero-shade)",
                }}
              />
              <div className="cinema-grain absolute inset-0 opacity-[0.028] mix-blend-overlay" />
            </>
          )}
        </div>
      </div>

      {/* 转场期间由独立图层承接封面，避免受页面淡出影响。 */}
      <div
        ref={flipGhostRef}
        className="fixed z-40 overflow-hidden rounded-[20px] opacity-0 invisible pointer-events-none surface-shadow"
        aria-hidden="true"
      >
        <img ref={flipGhostImgRef} alt="" className="h-full w-full object-cover block" />
      </div>

      <HomeActions user={user} onAccount={handleAccount} visible={view === "hero" || uiVisible} />

      {/* 选歌首页 */}
      <section
        ref={heroStageRef}
        data-search-open={heroResultsOpen}
        {...stageGestures}
        onClick={handleHeroClick}
        style={{ touchAction: heroResultsOpen || searchDetail ? "auto" : "pan-x pinch-zoom" }}
        className="fixed inset-0 z-10 flex flex-col items-center justify-between px-5 pb-[14vh] pt-[24vh] md:px-14"
        aria-label="选歌首页"
      >
        <h1 className="phone-title md:hidden">Demo-Uta</h1>
        <SongSearch suggestions={displayHeroSongs} onHome={view === "hero"} heroSearchInputRef={heroSearchInputRef} heroResultsOpen={heroResultsOpen}
          detail={searchDetail} setDetail={setSearchDetail} scope={bindingKey || String(user?.id ?? "guest")}
          blocked={Boolean(picker || catalogTarget || drawerOpen || dockOpen || authModalOpen || syncModalOpen)}
          closeLayer={() => {
            if (authModalOpen) closeLogin();
            else if (picker) setPicker(null);
            else if (syncModalOpen) setSyncModalOpen(false);
            else if (drawerOpen) closePanel();
            else if (catalogTarget) setCatalogTarget(null);
            else if (dockOpen) setDockOpen(false);
            else transitionBackToHero();
          }}
          songActions={songActions} currentId={currentTrack?.id} playing={isPlaying}
          setHeroResultsOpen={setHeroResultsOpen} hasActivePlayback={hasActivePlayback} onBlankClick={handleBlankPlaybackClick}
          updateHeroHoverWallpaper={updateHeroHoverWallpaper} setCatalogTarget={setCatalogTarget}
          transitionToPlayer={transitionToPlayer}
        />

        {/* 首页歌曲列表 */}
        <div className="hero-anim-in phone-picks flex w-full max-w-[1280px] flex-col items-center">
          <h2 className="hero-picks-title mb-3 self-start text-base font-semibold tracking-wide text-content/85 md:hidden">
            {historySongs.length ? "最近播放" : "精选歌曲"}
          </h2>
          <HeroSongRail
            songs={displayHeroSongs}
            focusedIdx={focusedHeroIdx}
            active={view === "hero"}
            reduceMotion={reduceMotion}
            loading={featuredStatus === "loading"}
            skeletonCount={featuredStatus === "loading" ? Math.max(0, HOME_SONG_SLOTS - displayHeroSongs.length) : 0}
            error={featuredStatus === "error"}
            nowPlayingId={hasActivePlayback ? currentTrack?.id : undefined}
            isPlaying={isPlaying}
            onFocusChange={handleHeroFocusChange}
            onActivate={handleHeroActivate}
            onRetry={loadFeaturedSongs}
          />
        </div>
      </section>

      {/* 播放页 */}
      <main
        ref={playerStageRef}
        {...playerGestures}
        style={{ touchAction: "pinch-zoom" }}
        onClick={handlePlayerClick}
        className="fixed inset-0 z-12 flex flex-col justify-between px-6 py-7 opacity-0 invisible pointer-events-none cursor-pointer md:px-16 md:py-10"
        aria-label="沉浸播放舞台"
        aria-hidden={view !== "player"}
      >
        <PlayerTopBar
          track={currentTrack}
          visible={uiVisible}
          metaGroupRef={metaGroupRef}
          onBack={() => transitionBackToHero()}
          onArtist={(id, name) => setCatalogTarget({ type: "artist", id, name })}
          onAlbum={(id, name) => setCatalogTarget({ type: "album", id, name })}
          centerHandlers={topCenterHandlers}
        />

        {view === "player" && (
          <TrackNavigation
            dockOpen={dockOpen}
            key={currentTrack?.id}
            visible={uiVisible}
            onStep={(delta) => { bumpUiTimer(); stepPlaylist(delta); }}
          />
        )}

        <LyricsView onRetry={() => { if (currentTrack) void loadTrackAndPlay(currentTrack); }}
          lyrics={lyrics} timeline={timeline} audioUnavailableMsg={audioUnavailableMsg}
          onBack={transitionBackToHero}
          onBind={() => user ? setSyncModalOpen(true) : setAuthModalOpen(true)}
          onSeek={index => {
            if (player.loop?.kind === "line") player.setLoop(lineLoop(preparedLyrics, index, durationRef.current));
            seekToSec(Math.max(0, preparedLyrics[index].time));
            if (!isPlaying) void startPlayback(false);
          }}
        />
      </main>

      {view === "player" && (
        <VolumeHoldRing phase={volumeRing.phase} volume={volumeRing.phase === "volume" ? volumeRing.volume : volume} holdKey={volumeRing.key} />
      )}

      {/* 未选歌时保留控制入口，隐藏空时间和进度条。 */}
      <footer
        ref={footerRef}
        data-view={view}
        data-stop-stage-click
        onClickCapture={(e) => {
          const state = barSwipe.current;
          if (!state.dragged) return;
          state.dragged = false;
          if (e.detail > 0) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        className="progress-footer pointer-events-none fixed inset-x-0 bottom-0 z-progress flex flex-col gap-3 px-6 pb-6 pt-2 md:px-16 md:pb-8"
      >
        <div className="flex min-w-0 items-center gap-1 text-sm text-content/45">
          <span hidden={!showProgress} className="min-w-0 flex-1 truncate tracking-[0.04em] max-md:hidden">
            {view === "hero" && currentTrack ? `${currentTrack.name} · ${currentTrack.artists}` : statusHint}
          </span>
          <span hidden={!showProgress} className="min-w-0 flex-1 truncate text-left text-xs text-content/80 md:hidden">{statusHint}</span>
          <span hidden={!showProgress} ref={clockRef} className="shrink-0 tracking-[0.04em] tabular-nums">
            0:00 / 0:00
          </span>
          <PlayerControlDock
            onExpand={() => {
              if (currentTrack) showPlayer(currentTrack);
              else startDockQueue();
            }}
            player={player}
            lines={preparedLyrics}
            onStep={delta => {
              if (currentTrack) stepPlaylist(delta);
              else if (dockQueue.length) {
                const index = initialDockIndex(delta);
                selectDockTrack(dockQueue[index], index);
              }
            }}
            open={dockOpen}
            onToggleOpen={() => setDockOpen((v) => !v)}
            onClose={closeDock}
            currentTrack={currentTrack}
            albumPalette={albumPalette}
            background={background ?? "immersive"}
            onBackgroundChange={selectBackground}
            audioUnavailable={audioUnavailable}
            playMode={playMode}
            onCyclePlayMode={cyclePlayMode}
            isCurrentFavorite={isCurrentFavorite}
            favoritePending={Boolean(currentTrack && library.pendingActions.has("favorite:" + currentTrack.id))}
            onToggleFavorite={handleToggleFavorite}
            volume={volume}
            onVolumeChange={setVolume}
            playlist={dockQueue}
            onSelectQueueTrack={selectDockTrack}
            user={user}
            playlists={playlists}
            onAddTrackToPlaylist={handleAddTrackToPlaylist}
            onQuickCreateAndAdd={handleQuickCreateAndAdd}
            onOpenLibraryOrAuth={() => setAuthModalOpen(true)}
          />
        </div>

        <div
          inert={!showProgress}
          ref={progressHitRef}
          role="slider"
          tabIndex={0}
          aria-label="拖动调节播放进度"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={0}
          onPointerMove={(e) => {
            const sec = updateProgressTip(e.clientX);
            if (isDraggingRef.current) {
              dragPreviewSecRef.current = sec;
              syncLyricsFrame(sec, false);
            }
          }}
          onPointerDown={(e) => {
            e.stopPropagation();
            isDraggingRef.current = true;
            progressHitRef.current?.classList.add("is-dragging");
            e.currentTarget.setPointerCapture(e.pointerId);
            const sec = updateProgressTip(e.clientX);
            dragPreviewSecRef.current = sec;
            syncLyricsFrame(sec, true);
          }}
          onPointerUp={(e) => {
            if (!isDraggingRef.current) return;
            const sec = updateProgressTip(e.clientX);
            isDraggingRef.current = false;
            progressHitRef.current?.classList.remove("is-dragging");
            seekToSec(sec);
          }}
          onPointerCancel={(e) => {
            if (!isDraggingRef.current) return;
            const sec = updateProgressTip(e.clientX);
            isDraggingRef.current = false;
            progressHitRef.current?.classList.remove("is-dragging");
            seekToSec(sec);
          }}
          className={`group relative -my-2.5 flex h-[26px] touch-none items-center cursor-pointer transition-opacity ${showProgress ? "pointer-events-auto opacity-100" : "opacity-0"}`}
        >
          <div
            ref={progressTipRef}
            className="pointer-events-none absolute bottom-6 left-0 -translate-x-1/2 rounded-pill bg-progress-label/85 px-2.5 py-0.5 text-xs font-semibold text-content opacity-0 backdrop-blur-md transition-opacity duration-150 group-hover:opacity-100 group-[.is-dragging]:opacity-100"
          >
            0:00
          </div>
          <div className="relative h-[3px] w-full overflow-hidden rounded-full bg-surface/[0.18] transition-[height] duration-150 group-hover:h-[6px] group-[.is-dragging]:h-[6px]">
            <div
              ref={progressFillRef}
              className="h-full w-full origin-left scale-x-0 will-change-transform"
              style={{
                background: "linear-gradient(90deg, var(--progress-start), var(--accent-lit))",
                boxShadow: "0 0 14px var(--accent-glow)",
              }}
            />
          </div>
          <div
            ref={progressThumbRef}
            className="pointer-events-none absolute left-0 top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 scale-0 rounded-full bg-action shadow-[0_0_14px_var(--accent-glow)] transition-transform duration-150 group-hover:scale-100 group-[.is-dragging]:scale-100"
          />
        </div>
      </footer>

      {/* 反馈图标放在 main 外，避免被播放页的层叠上下文遮挡。 */}
      <div
        ref={playbackToastRef}
        className="thin-glass fixed left-1/2 top-1/2 z-feedback flex h-[74px] w-[74px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-content opacity-0 invisible pointer-events-none"
        aria-hidden="true"
      >
        {toastPlaying ? (
          <Play className="h-8 w-8 translate-x-[2px] fill-current" />
        ) : (
          <Pause className="h-8 w-8 fill-current" />
        )}
      </div>

      <FullscreenExit />
      <DesktopUpdateNotice playing={isPlaying} />
      <LibraryDrawer
        key={desktop ? "desktop" : "library"}
        desktopSettings={desktop && <BackgroundSelector background={background ?? "immersive"} onBackgroundChange={selectBackground} />}
        backgroundSelector={<BackgroundSelector background={background ?? "immersive"} onBackgroundChange={selectBackground} />}
        sync={library}
        open={drawerOpen}
        isPlaying={isPlaying}
        currentTrack={currentTrack}
        onClose={closePanel}
        onOpenSyncModal={() => {
          closePanel();
          setSyncModalOpen(true);
        }}
        guestHistory={guestHistory}
        onLogin={resume => {
          afterLogin.current = resume;
          setAuthModalOpen(true);
        }}
        onPlayQueue={(queue, start) => {
          if (!queue.length || transitioningRef.current) return;
          if (typeof start !== "number") changePlayMode(start);
          if (start === "shuffle") {
            const order = new ShuffleOrder(queue);
            const index = order.next(queue, currentTrack?.id);
            transitionToPlayer(queue[index], queue, index);
            shuffleRef.current = order;
            return;
          }
          const index = start === "list" ? 0 : start;
          transitionToPlayer(queue[index], queue, index);
        }}
        onClearHistory={handleClearHistory}
      />

      <AuthModal
        open={authModalOpen}
        onClose={closeLogin}
        onAuthSuccess={account => {
          library.signedIn(account);
          afterLogin.current?.();
          setPicker(prev => prev && { ...prev, owner: account.id });
        }}
      />

      <PlatformSyncModal
        open={syncModalOpen}
        userId={user?.id}
        platformAccounts={platformAccounts}
        skippedPlaylists={library.skippedPlaylists}
        onUnbind={library.unbindPlatform}
        onClose={() => setSyncModalOpen(false)}
        onRefreshLibrary={refreshPlatforms}
      />

      <CatalogModal
        target={catalogTarget}
        songActions={songActions}
        onClose={() => setCatalogTarget(null)}
        onNavigate={(next) => setCatalogTarget(next)}
        onPlaySong={(song, queue, idx) => transitionToPlayer(song, queue, idx, null)}
      />

      {user && picker?.owner === user.id && (
        <PlaylistPicker userId={user.id} song={picker.song} playlists={playlists} create={library.createPlaylist}
          add={library.addTrack} onClose={() => setPicker(null)}
          onSaved={message => { setPicker(null); notifySong(message); }} />
      )}
      {process.env.NEXT_PUBLIC_WEB_BUILD && <WebUpdateNotice playing={isPlaying} />}
      {songNotice && <div role="status"
        className="pointer-events-none fixed inset-x-0 bottom-[15vh] z-toast mx-auto w-fit max-w-[90vw] truncate rounded-pill bg-toast/95 px-4 py-2 text-sm text-content surface-shadow">
        {songNotice}
      </div>}

      <audio
        ref={audioRef}
        preload="auto"
        crossOrigin="anonymous"
        {...player.audioEvents}
        onLoadedMetadata={() => {
          player.audioEvents.onLoadedMetadata();
          setProgressVisual(getCurrentSec());
        }}
        onSeeked={() => {
          player.audioEvents.onSeeked();
          syncLyricsFrame(getCurrentSec(), true);
        }}
        onEnded={() => { if (!player.repeatOnEnd()) stepPlaylist(1, true); }}
      />
    </div>
  );
}
