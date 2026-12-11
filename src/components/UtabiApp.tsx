"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import {
  AlertCircle,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Disc3,
  Download,
  Heart,
  ListMusic,
  ListPlus,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Search,
  Shuffle,
  User,
  X,
} from "lucide-react";
import { AuthModal } from "./AuthModal";
import { CatalogModal, type CatalogTarget } from "./CatalogModal";
import { FluidBackground } from "./FluidBackground";
import { LibraryDrawer, type LibraryTab } from "./LibraryDrawer";
import { PlatformSyncModal } from "./PlatformSyncModal";
import {
  countMoraWeight,
  extractAlbumPalette,
  formatTime,
  getProxiedCoverUrl,
  makeFallbackCover,
  type AlbumPalette,
} from "@/lib/client-utils";
import type {
  AlbumMeta,
  ArtistMeta,
  FavoriteRecord,
  HistoryRecord,
  LyricLine,
  PlatformAccountInfo,
  PlaylistRecord,
  PlayMode,
  SongMeta,
  TrackPayload,
  UserProfile,
} from "@/types/music";

gsap.registerPlugin(useGSAP);

interface KaraUnitModel {
  type: "ruby" | "char" | "word" | "space";
  text: string;
  reading?: string;
  pStart: number;
  pEnd: number;
}

interface PreparedLyricLine extends LyricLine {
  units: KaraUnitModel[];
  totalWeight: number;
}

const DEFAULT_PALETTE: AlbumPalette = {
  c1: [76, 138, 224],
  c2: [162, 92, 186],
  c3: [38, 72, 124],
  accent: [255, 217, 138],
};

function prepareLyrics(rawLyrics: LyricLine[]): PreparedLyricLine[] {
  const vocal = rawLyrics.filter((l) => !l.isMeta && l.text.trim());
  const source = vocal.length ? vocal : rawLyrics;
  const segmentRe = /([A-Za-z0-9]+(?:['’\-][A-Za-z0-9]+)*)|(\s+)|([\s\S])/g;

  return source.map((line) => {
    const tokens = line.tokens.length ? line.tokens : [{ t: line.text }];
    const rawUnits: Array<{ type: KaraUnitModel["type"]; text: string; reading?: string; w: number }> = [];
    let totalW = 0;

    for (const tok of tokens) {
      if (tok.r) {
        const w = countMoraWeight(tok.r);
        rawUnits.push({ type: "ruby", text: tok.t, reading: tok.r, w });
        totalW += w;
      } else {
        let match: RegExpExecArray | null;
        segmentRe.lastIndex = 0;
        while ((match = segmentRe.exec(tok.t)) !== null) {
          if (match[1]) {
            // 完整英文单词作为不可拆分的整体单元，避免行尾截断与字母黏连
            const word = match[1];
            const w = Math.max(1.1, word.length * 0.48);
            rawUnits.push({ type: "word", text: word, w });
            totalW += w;
          } else if (match[2]) {
            rawUnits.push({ type: "space", text: " ", w: 0.25 });
            totalW += 0.25;
          } else if (match[3]) {
            const ch = match[3];
            const w = countMoraWeight(ch);
            rawUnits.push({ type: "char", text: ch, w });
            totalW += w;
          }
        }
      }
    }

    const safeTotal = Math.max(1, totalW);
    let acc = 0;
    const units: KaraUnitModel[] = rawUnits.map((u) => {
      const pStart = acc / safeTotal;
      acc += u.w;
      const pEnd = acc / safeTotal;
      return { type: u.type, text: u.text, reading: u.reading, pStart, pEnd };
    });

    return { ...line, units, totalWeight: safeTotal };
  });
}

export function UtabiApp() {
  const appRootRef = useRef<HTMLDivElement | null>(null);
  const heroBgRef = useRef<HTMLDivElement | null>(null);
  const heroHoverARef = useRef<HTMLDivElement | null>(null);
  const heroHoverBRef = useRef<HTMLDivElement | null>(null);
  const heroStageRef = useRef<HTMLElement | null>(null);
  const playerStageRef = useRef<HTMLElement | null>(null);
  const flipGhostRef = useRef<HTMLDivElement | null>(null);
  const flipGhostImgRef = useRef<HTMLImageElement | null>(null);
  const metaGroupRef = useRef<HTMLElement | null>(null);
  const lyricsViewportRef = useRef<HTMLElement | null>(null);
  const lyricsReelRef = useRef<HTMLDivElement | null>(null);
  const reelLineRefs = useRef<Array<HTMLElement | null>>([]);
  const unitSpanRefs = useRef<Array<Array<HTMLSpanElement | null>>>([]);

  const playbackToastRef = useRef<HTMLDivElement | null>(null);
  const progressHitRef = useRef<HTMLDivElement | null>(null);
  const progressFillRef = useRef<HTMLDivElement | null>(null);
  const progressThumbRef = useRef<HTMLDivElement | null>(null);
  const progressTipRef = useRef<HTMLDivElement | null>(null);
  const clockRef = useRef<HTMLSpanElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // 视图与过渡状态
  const [view, setView] = useState<"hero" | "player">("hero");
  const viewRef = useRef<"hero" | "player">("hero");
  const transitioningRef = useRef(false);
  const reduceMotionRef = useRef(false);
  const [reduceMotion, setReduceMotion] = useState(false);

  // 播放页下滑/下拉返回首页手势状态
  const pullStateRef = useRef({
    active: false,
    startY: 0,
    dy: 0,
    didDrag: false,
  });

  // 精选曲单与多维搜索状态
  const [featuredSongs, setFeaturedSongs] = useState<SongMeta[]>([]);
  const [focusedHeroIdx, setFocusedHeroIdx] = useState(0);
  const [heroQuery, setHeroQuery] = useState("");
  const [heroResults, setHeroResults] = useState<SongMeta[]>([]);
  const [heroArtists, setHeroArtists] = useState<ArtistMeta[]>([]);
  const [heroAlbums, setHeroAlbums] = useState<AlbumMeta[]>([]);
  const [heroResultsOpen, setHeroResultsOpen] = useState(false);
  const [heroSearching, setHeroSearching] = useState(false);
  const [searchHovered, setSearchHovered] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const heroSearchInputRef = useRef<HTMLInputElement | null>(null);
  const miniVinylRef = useRef<HTMLButtonElement | null>(null);

  // 播放模式（列表循环 / 单曲循环 / 随机播放）
  const [playMode, setPlayMode] = useState<PlayMode>("list");
  const playModeRef = useRef<PlayMode>("list");

  // 独立弹窗状态（认证 / 音源同步 / 歌手专辑详情页）
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [catalogTarget, setCatalogTarget] = useState<CatalogTarget>(null);

  // 高精度音频平滑时钟锚点（消除 HTML5 audio.currentTime 250ms 跳变）
  const audioClockAnchorRef = useRef({ rawAudioSec: 0, perfMs: 0 });

  // 播放状态
  const [playlist, setPlaylist] = useState<SongMeta[]>([]);
  const playlistRef = useRef<SongMeta[]>([]);
  const currentIndexRef = useRef(0);
  const [currentTrack, setCurrentTrack] = useState<SongMeta | null>(null);
  const [statusHint, setStatusHint] = useState("");
  const [preparedLyrics, setPreparedLyrics] = useState<PreparedLyricLine[]>([]);
  const lyricsRef = useRef<PreparedLyricLine[]>([]);
  const activeLyricIdxRef = useRef(-1);
  const [activeLyricIdx, setActiveLyricIdx] = useState(-1);

  const [albumCoverUrl, setAlbumCoverUrl] = useState("");
  const [albumPalette, setAlbumPalette] = useState<AlbumPalette>(DEFAULT_PALETTE);
  const [toastPlaying, setToastPlaying] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioUnavailable, setAudioUnavailable] = useState(false);
  const [audioUnavailableMsg, setAudioUnavailableMsg] = useState("");

  const isPlayingRef = useRef(false);
  const hasAudioRef = useRef(false);
  const durationRef = useRef(240);
  const isDraggingRef = useRef(false);
  const dragPreviewSecRef = useRef(0);
  const companionAnchorPerfRef = useRef(0);
  const companionAnchorSecRef = useRef(0);

  // Web Audio 与指针实时数据
  const bassRef = useRef(0);
  const highRef = useRef(0);
  const pointerRef = useRef({ x: 0.5, y: 0.4 });
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const freqDataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const audioConnectedRef = useRef(false);

  // 播放页右侧：当前播放列表面板 & 添加至歌单弹层
  const [queueOpen, setQueueOpen] = useState(false);
  const [playlistPopoverOpen, setPlaylistPopoverOpen] = useState(false);
  const [quickPlaylistName, setQuickPlaylistName] = useState("");
  const [addedPlaylistId, setAddedPlaylistId] = useState<number | null>(null);

  // Hero 悬停壁纸双缓冲
  const heroHoverSlotRef = useRef<"a" | "b">("a");
  const lastHeroHoverUrlRef = useRef("");

  // 用户系统与 Prisma 数据
  const [user, setUser] = useState<UserProfile | null>(null);
  const [favorites, setFavorites] = useState<FavoriteRecord[]>([]);
  const [playlists, setPlaylists] = useState<PlaylistRecord[]>([]);
  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const [platformAccounts, setPlatformAccounts] = useState<PlatformAccountInfo[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<LibraryTab>("favorites");

  const favoriteIds = useMemo(() => new Set(favorites.map((f) => f.songId)), [favorites]);
  const isCurrentFavorite = currentTrack ? favoriteIds.has(currentTrack.id) : false;

  useEffect(() => {
    playlistRef.current = playlist;
  }, [playlist]);

  useEffect(() => {
    lyricsRef.current = preparedLyrics;
  }, [preparedLyrics]);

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

  // ==================== 加载用户会话与 Prisma 个人曲库 ====================
  const refreshUserLibrary = useCallback(async () => {
    try {
      const [favRes, plRes, hisRes, platRes] = await Promise.all([
        fetch("/api/favorites"),
        fetch("/api/playlists"),
        fetch("/api/history"),
        fetch("/api/platforms"),
      ]);
      if (favRes.ok) setFavorites((await favRes.json()).items || []);
      if (plRes.ok) setPlaylists((await plRes.json()).items || []);
      if (hisRes.ok) setHistory((await hisRes.json()).items || []);
      if (platRes.ok) setPlatformAccounts((await platRes.json()).items || []);
    } catch {
      // 忽略瞬时波动
    }
  }, []);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => {
        if (d.user) {
          setUser(d.user);
          refreshUserLibrary();
        }
      })
      .catch(() => {});
  }, [refreshUserLibrary]);

  // ==================== Hero 伪 PS5 悬停壁纸双缓冲 ====================
  const updateHeroHoverWallpaper = useCallback((rawCover?: string) => {
    const proxied = getProxiedCoverUrl(rawCover);
    if (!proxied || proxied.startsWith("data:") || proxied === lastHeroHoverUrlRef.current) return;
    lastHeroHoverUrlRef.current = proxied;

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (lastHeroHoverUrlRef.current !== proxied) return;
      const nextEl = heroHoverSlotRef.current === "a" ? heroHoverBRef.current : heroHoverARef.current;
      const prevEl = heroHoverSlotRef.current === "a" ? heroHoverARef.current : heroHoverBRef.current;
      if (!nextEl || !prevEl) return;
      nextEl.style.backgroundImage = `url("${proxied}")`;
      nextEl.style.opacity = "0.74";
      prevEl.style.opacity = "0";
      heroHoverSlotRef.current = heroHoverSlotRef.current === "a" ? "b" : "a";
      if (!reduceMotionRef.current) {
        gsap.fromTo(nextEl, { scale: 1.09 }, { scale: 1.03, duration: 1.35, ease: "power2.out", overwrite: "auto" });
      }
    };
    img.src = proxied;
  }, []);

  useEffect(() => {
    playModeRef.current = playMode;
  }, [playMode]);

  const loadFeaturedSongs = useCallback(() => {
    fetch("/api/featured", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        const items = (d.items || []) as SongMeta[];
        setFeaturedSongs(items);
        if (items[0]?.cover) updateHeroHoverWallpaper(items[0].cover);
      })
      .catch(() => {});
  }, [updateHeroHoverWallpaper]);

  useEffect(() => {
    loadFeaturedSongs();
  }, [loadFeaturedSongs]);

  const applyCoverPalette = useCallback((rawCover?: string) => {
    const proxied = getProxiedCoverUrl(rawCover);
    if (!proxied || proxied.startsWith("data:")) return;
    setAlbumCoverUrl(proxied);

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const pal = extractAlbumPalette(img, proxied);
      if (!pal) return;
      setAlbumPalette(pal);
      const [ar, ag, ab] = pal.accent;
      document.documentElement.style.setProperty("--accent-lit", `rgb(${ar}, ${ag}, ${ab})`);
      document.documentElement.style.setProperty("--accent-soft", `rgba(${ar}, ${ag}, ${ab}, 0.24)`);
      document.documentElement.style.setProperty("--accent-glow", `rgba(${ar}, ${ag}, ${ab}, 0.52)`);
    };
    img.src = proxied;
  }, []);

  // ==================== GSAP 初始化与 Context-Safe 动画 ====================
  const { contextSafe } = useGSAP(
    () => {
      if (!reduceMotionRef.current) {
        gsap.fromTo(
          ".hero-anim-in",
          { y: 18, autoAlpha: 0 },
          { y: 0, autoAlpha: 1, duration: 0.7, stagger: 0.09, ease: "power3.out", clearProps: "transform" }
        );
      }
    },
    { scope: appRootRef }
  );

  // 首页左下角黑胶唱片切歌过渡动画
  useGSAP(
    () => {
      if (!miniVinylRef.current || !currentTrack || reduceMotionRef.current) return;
      gsap.fromTo(
        miniVinylRef.current,
        { scale: 0.72, rotate: -38, autoAlpha: 0.35 },
        { scale: 1, rotate: 0, autoAlpha: 1, duration: 0.52, ease: "back.out(1.6)", overwrite: "auto" }
      );
    },
    { dependencies: [currentTrack?.id], scope: appRootRef }
  );

  // ==================== Web Audio API 实时频谱 ====================
  const ensureAudioAnalyser = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audioConnectedRef.current) {
      if (audioCtxRef.current?.state === "suspended") audioCtxRef.current.resume().catch(() => {});
      return;
    }
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.82;
      const src = ctx.createMediaElementSource(audio);
      src.connect(analyser);
      analyser.connect(ctx.destination);
      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
      freqDataRef.current = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      audioConnectedRef.current = true;
    } catch {
      // 降级包络
    }
  }, []);

  // ==================== GSAP 连续垂直平滑滚动歌词与 Mora KTV 逐字扫光 ====================
  const resetLineSweep = useCallback((lineIdx: number, fillPct: string) => {
    const units = unitSpanRefs.current[lineIdx];
    if (!units) return;
    for (const span of units) {
      if (!span) continue;
      span.style.setProperty("--fill", fillPct);
      span.classList.remove("is-singing");
    }
  }, []);

  const scrollReelTo = useCallback(
    (nextIdx: number, animate = true) => {
      const reel = lyricsReelRef.current;
      const viewport = lyricsViewportRef.current;
      const lines = reelLineRefs.current;
      if (!reel || !viewport || !lines.length || nextIdx < 0 || nextIdx >= lines.length) return;

      const prevIdx = activeLyricIdxRef.current;
      activeLyricIdxRef.current = nextIdx;
      setActiveLyricIdx(nextIdx);

      lines.forEach((_, i) => {
        if (i < nextIdx) resetLineSweep(i, "100%");
        else if (i > nextIdx) resetLineSweep(i, "0%");
      });

      const activeEl = lines[nextIdx];
      if (!activeEl) return;
      const vpH = viewport.clientHeight || window.innerHeight * 0.68;
      const targetCenterY = vpH * 0.41;
      const lineCenterY = activeEl.offsetTop + activeEl.offsetHeight * 0.5;
      const targetReelY = targetCenterY - lineCenterY;

      const dur = animate && !reduceMotionRef.current ? 0.66 : 0;

      gsap.to(reel, { y: targetReelY, duration: dur, ease: "power3.out", overwrite: "auto" });

      lines.forEach((el, i) => {
        if (!el) return;
        if (i === nextIdx) {
          gsap.to(el, { scale: 1, autoAlpha: 1, duration: dur ? 0.6 : 0, ease: "power3.out", overwrite: "auto" });
        } else if (i === nextIdx + 1) {
          gsap.to(el, { scale: 0.68, autoAlpha: 0.56, duration: dur ? 0.62 : 0, ease: "power3.out", overwrite: "auto" });
        } else if (i === prevIdx || i === nextIdx - 1) {
          gsap.to(el, { scale: 0.84, autoAlpha: 0, duration: dur ? 0.44 : 0, ease: "power2.out", overwrite: "auto" });
        } else {
          gsap.set(el, { scale: 0.72, autoAlpha: 0 });
        }
      });
    },
    [resetLineSweep]
  );

  const updateKtvSweep = useCallback((curSec: number, lineIdx: number) => {
    const lines = lyricsRef.current;
    const item = lines[lineIdx];
    const spans = unitSpanRefs.current[lineIdx];
    if (!item || !spans) return;

    const nextLine = lines[lineIdx + 1];
    const rawSpan = nextLine ? Math.max(0.45, nextLine.time - item.time) : Math.min(7.5, Math.max(2.5, durationRef.current - item.time));
    // 结合音拍数估算实际演唱时长，防止长间奏导致 KTV 高亮严重拖慢
    const estimatedSingSec = Math.max(1.2, item.totalWeight * 0.28);
    const vocalSpan = Math.max(0.55, Math.min(rawSpan * 0.92, Math.max(estimatedSingSec, rawSpan * 0.65)));
    const lineProgress = Math.min(1, Math.max(0, (curSec - item.time) / vocalSpan));

    item.units.forEach((u, idx) => {
      const span = spans[idx];
      if (!span) return;
      const spanW = Math.max(0.0001, u.pEnd - u.pStart);
      const localP = Math.min(1, Math.max(0, (lineProgress - u.pStart) / spanW));
      span.style.setProperty("--fill", `${(localP * 100).toFixed(1)}%`);
      const singing = u.type !== "space" && localP > 0.02 && localP < 0.98;
      if (singing !== span.classList.contains("is-singing")) {
        span.classList.toggle("is-singing", singing);
      }
    });
  }, []);

  const setProgressVisual = useCallback((sec: number) => {
    const total = durationRef.current > 0 ? durationRef.current : 1;
    const ratio = Math.min(1, Math.max(0, sec / total));
    const pct = ratio * 100;
    if (progressFillRef.current) progressFillRef.current.style.transform = `scaleX(${ratio.toFixed(4)})`;
    if (progressThumbRef.current) progressThumbRef.current.style.left = `${pct.toFixed(2)}%`;
    if (progressHitRef.current) progressHitRef.current.setAttribute("aria-valuenow", String(Math.round(pct)));
    if (clockRef.current) clockRef.current.textContent = `${formatTime(sec)} / ${formatTime(total)}`;
  }, []);

  const getCurrentSec = useCallback(() => {
    if (isDraggingRef.current) return dragPreviewSecRef.current;
    if (hasAudioRef.current && audioRef.current) {
      const raw = audioRef.current.currentTime || 0;
      const anchor = audioClockAnchorRef.current;
      const now = performance.now();
      if (!isPlayingRef.current) {
        anchor.rawAudioSec = raw;
        anchor.perfMs = now;
        return raw;
      }
      // 当浏览器推进了 audio.currentTime 或发生跳跃时重设锚点，帧间做平滑毫秒插值
      if (Math.abs(raw - anchor.rawAudioSec) > 0.001) {
        anchor.rawAudioSec = raw;
        anchor.perfMs = now;
        return raw;
      }
      const extra = Math.min(0.28, Math.max(0, (now - anchor.perfMs) / 1000));
      return Math.min(durationRef.current || raw + extra, raw + extra);
    }
    if (!isPlayingRef.current) return companionAnchorSecRef.current;
    const dt = (performance.now() - companionAnchorPerfRef.current) / 1000;
    return Math.min(durationRef.current, companionAnchorSecRef.current + dt);
  }, []);

  const syncLyricsFrame = useCallback(
    (curSec: number, forceJump = false) => {
      setProgressVisual(curSec);
      const lines = lyricsRef.current;
      if (!lines.length) return;

      let nextIdx = 0;
      for (let i = 0; i < lines.length; i++) {
        if (curSec + 0.08 >= lines[i].time) nextIdx = i;
        else break;
      }

      if (nextIdx !== activeLyricIdxRef.current || forceJump) {
        scrollReelTo(nextIdx, !forceJump);
      }

      if (curSec + 0.08 >= lines[nextIdx].time) {
        updateKtvSweep(curSec, nextIdx);
      } else {
        resetLineSweep(nextIdx, "0%");
      }
    },
    [resetLineSweep, scrollReelTo, setProgressVisual, updateKtvSweep]
  );

  const seekToSec = useCallback(
    (targetSec: number) => {
      const clamped = Math.max(0, Math.min(durationRef.current || 300, targetSec));
      audioClockAnchorRef.current = { rawAudioSec: clamped, perfMs: performance.now() };
      if (hasAudioRef.current && audioRef.current) {
        audioRef.current.currentTime = clamped;
      } else {
        companionAnchorSecRef.current = clamped;
        companionAnchorPerfRef.current = performance.now();
      }
      syncLyricsFrame(clamped, true);
    },
    [syncLyricsFrame]
  );

  // ==================== 顶层 z-[70] 瞬态单图标播放/暂停反馈 ====================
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

  const startPlayback = useCallback(
    (showFeedback = true) => {
      if (!hasAudioRef.current || !audioRef.current) {
        isPlayingRef.current = false;
        setIsPlaying(false);
        setStatusHint(audioUnavailableMsg || "找不到对应音源");
        return;
      }
      ensureAudioAnalyser();
      audioRef.current
        .play()
        .then(() => {
          isPlayingRef.current = true;
          setIsPlaying(true);
          if (showFeedback) flashPlaybackToast(true);
        })
        .catch(() => {
          isPlayingRef.current = false;
          setIsPlaying(false);
        });
    },
    [audioUnavailableMsg, ensureAudioAnalyser, flashPlaybackToast]
  );

  const pausePlayback = useCallback(
    (showFeedback = true) => {
      if (hasAudioRef.current && audioRef.current) {
        audioRef.current.pause();
      } else if (isPlayingRef.current) {
        companionAnchorSecRef.current = getCurrentSec();
      }
      isPlayingRef.current = false;
      setIsPlaying(false);
      if (showFeedback) flashPlaybackToast(false);
    },
    [flashPlaybackToast, getCurrentSec]
  );

  const togglePlayPause = useCallback(() => {
    if (!hasAudioRef.current) {
      setStatusHint(audioUnavailableMsg || "找不到对应音源");
      return;
    }
    if (isPlayingRef.current) pausePlayback(true);
    else startPlayback(true);
  }, [audioUnavailableMsg, pausePlayback, startPlayback]);

  // ==================== 曲目加载 + 自动记录播放历史 ====================
  const loadSeqRef = useRef(0);

  const loadTrackAndPlay = useCallback(
    async (songMeta: SongMeta, autoPlay = true) => {
      const seq = ++loadSeqRef.current;
      pausePlayback(false);

      setCurrentTrack(songMeta);
      setStatusHint("");
      setAudioUnavailable(false);
      setAudioUnavailableMsg("");
      durationRef.current = songMeta.duration ? songMeta.duration / 1000 : 240;
      companionAnchorSecRef.current = 0;
      companionAnchorPerfRef.current = performance.now();
      setProgressVisual(0);

      if (songMeta.cover) applyCoverPalette(songMeta.cover);

      try {
        const qs = new URLSearchParams({
          name: songMeta.name,
          artists: songMeta.artists,
          album: songMeta.album || "",
          cover: songMeta.cover || "",
        });
        const resp = await fetch(`/api/track/${encodeURIComponent(songMeta.id)}?${qs.toString()}`);
        const data = (await resp.json()) as TrackPayload;
        if (seq !== loadSeqRef.current) return;

        const rawTrack = data.track || songMeta;
        const track: SongMeta = {
          ...rawTrack,
          name: rawTrack.name || songMeta.name,
          artists: rawTrack.artists || songMeta.artists,
          album: rawTrack.album || songMeta.album || "",
          cover: rawTrack.cover || songMeta.cover || "",
        };
        setCurrentTrack(track);

        const resolvedCover = track.coverProxy || track.cover || songMeta.cover || "";
        if (resolvedCover) applyCoverPalette(resolvedCover);

        if (track.duration) {
          durationRef.current = track.duration / 1000;
          setProgressVisual(0);
        }

        const prepped = prepareLyrics(data.lyrics || []);
        reelLineRefs.current = [];
        unitSpanRefs.current = [];
        activeLyricIdxRef.current = -1;
        setActiveLyricIdx(-1);
        setPreparedLyrics(prepped);

        if (!track.duration && prepped.length) {
          durationRef.current = prepped[prepped.length - 1].time + 16;
        }

        const audioInfo = data.audio;
        if (audioInfo?.playable && audioInfo.audioUrl && audioRef.current) {
          hasAudioRef.current = true;
          setAudioUnavailable(false);
          setAudioUnavailableMsg("");
          audioRef.current.src = audioInfo.audioUrl;
          setStatusHint("");
          if (autoPlay) startPlayback(false);
        } else {
          hasAudioRef.current = false;
          isPlayingRef.current = false;
          setIsPlaying(false);
          if (audioRef.current) {
            audioRef.current.pause();
            audioRef.current.removeAttribute("src");
            audioRef.current.load();
          }
          const msg = audioInfo?.message || "找不到对应音源";
          setAudioUnavailable(true);
          setAudioUnavailableMsg(msg);
          setStatusHint(msg);
        }

        fetch("/api/history", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            songId: track.id,
            name: track.name,
            artists: track.artists,
            album: track.album,
            cover: track.cover || songMeta.cover || "",
            duration: track.duration || songMeta.duration || 0,
          }),
        })
          .then((r) => {
            if (r.status === 201) refreshUserLibrary();
          })
          .catch(() => {});
      } catch {
        if (seq !== loadSeqRef.current) return;
        hasAudioRef.current = false;
        isPlayingRef.current = false;
        setIsPlaying(false);
        setAudioUnavailable(true);
        setAudioUnavailableMsg("找不到对应音源");
        setStatusHint("网络波动，找不到对应音源");
      }
    },
    [applyCoverPalette, pausePlayback, refreshUserLibrary, setProgressVisual, startPlayback]
  );

  useEffect(() => {
    if (!preparedLyrics.length) return;
    const raf = requestAnimationFrame(() => {
      const els = reelLineRefs.current.filter(Boolean) as HTMLElement[];
      if (els.length) gsap.set(els, { scale: 0.72, autoAlpha: 0 });
      syncLyricsFrame(getCurrentSec(), true);
    });
    return () => cancelAnimationFrame(raf);
  }, [preparedLyrics, getCurrentSec, syncLyricsFrame]);

  // ==================== 双向对称 GSAP 仪式感空间转场 ====================
  const transitionToPlayer = contextSafe((songMeta: SongMeta, queue: SongMeta[], index: number, sourceImgEl?: HTMLImageElement | null) => {
    if (transitioningRef.current) return;
    setPlaylist(queue);
    playlistRef.current = queue;
    currentIndexRef.current = index;

    if (songMeta.cover) applyCoverPalette(songMeta.cover);
    loadTrackAndPlay(songMeta, true);

    if (viewRef.current === "player") return;

    transitioningRef.current = true;
    viewRef.current = "player";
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
        if (activeLyricIdxRef.current >= 0) scrollReelTo(activeLyricIdxRef.current, false);
      },
    });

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
        borderRadius: 18,
        filter: "blur(0px)",
        autoAlpha: 0.96,
      });

      tl.to(
        flipGhostRef.current,
        {
          x: window.innerWidth * 0.5 - (rect.left + rect.width * 0.5),
          y: window.innerHeight * 0.48 - (rect.top + rect.height * 0.5),
          scale: 4.4,
          autoAlpha: 0,
          filter: "blur(36px)",
          duration: 0.8,
          ease: "expo.inOut",
        },
        0
      );
    }

    tl.to(
      heroStageRef.current,
      {
        scale: 0.92,
        autoAlpha: 0,
        duration: 0.44,
        ease: "power3.inOut",
        onComplete: () => {
          if (heroStageRef.current) heroStageRef.current.style.pointerEvents = "none";
        },
      },
      0
    )
      .to(heroBgRef.current, { autoAlpha: 0, duration: 0.78, ease: "power2.inOut" }, 0.1)
      .set(playerStageRef.current, { y: 0, scale: 1, pointerEvents: "auto" }, 0.28)
      .fromTo(playerStageRef.current, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.48, ease: "power2.out" }, 0.28)
      .fromTo(
        metaGroupRef.current ? Array.from(metaGroupRef.current.children) : [],
        { x: -20, autoAlpha: 0 },
        { x: 0, autoAlpha: 1, duration: 0.52, stagger: 0.06, ease: "power3.out" },
        0.34
      )
      .fromTo(
        lyricsViewportRef.current,
        { y: 26, autoAlpha: 0 },
        { y: 0, autoAlpha: 1, duration: 0.58, ease: "power3.out" },
        0.36
      );
  });

  // 点击首页左下角旋转唱片无缝返回播放页（不中断当前播放进度）
  const resumePlayerFromMiniDisc = contextSafe((sourceEl?: HTMLElement | null) => {
    if (viewRef.current === "player" || transitioningRef.current || !currentTrack) return;

    transitioningRef.current = true;
    viewRef.current = "player";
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
        if (activeLyricIdxRef.current >= 0) scrollReelTo(activeLyricIdxRef.current, false);
      },
    });

    if (sourceEl && flipGhostRef.current && flipGhostImgRef.current) {
      const rect = sourceEl.getBoundingClientRect();
      flipGhostImgRef.current.src = getProxiedCoverUrl(currentTrack.cover) || makeFallbackCover(currentTrack.name);
      gsap.set(flipGhostRef.current, {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        x: 0,
        y: 0,
        scale: 1,
        borderRadius: 999,
        filter: "blur(0px)",
        autoAlpha: 0.92,
      });

      tl.to(
        flipGhostRef.current,
        {
          x: window.innerWidth * 0.5 - (rect.left + rect.width * 0.5),
          y: window.innerHeight * 0.48 - (rect.top + rect.height * 0.5),
          scale: 5.2,
          autoAlpha: 0,
          filter: "blur(34px)",
          duration: 0.72,
          ease: "expo.inOut",
        },
        0
      );
    }

    tl.to(
      heroStageRef.current,
      {
        scale: 0.94,
        autoAlpha: 0,
        duration: 0.38,
        ease: "power3.inOut",
        onComplete: () => {
          if (heroStageRef.current) heroStageRef.current.style.pointerEvents = "none";
        },
      },
      0
    )
      .to(heroBgRef.current, { autoAlpha: 0, duration: 0.68, ease: "power2.inOut" }, 0.08)
      .set(playerStageRef.current, { y: 0, scale: 1, pointerEvents: "auto" }, 0.24)
      .fromTo(playerStageRef.current, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.44, ease: "power2.out" }, 0.24);
  });

  const transitionBackToHero = contextSafe(() => {
    if (viewRef.current === "hero" || transitioningRef.current) return;
    transitioningRef.current = true;
    setQueueOpen(false);
    setPlaylistPopoverOpen(false);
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
        y: 68,
        scale: 0.96,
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
      .set(heroStageRef.current, { pointerEvents: "auto" }, 0.22)
      .fromTo(heroStageRef.current, { scale: 0.94, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: 0.52, ease: "power3.out" }, 0.22)
      .fromTo(
        ".hero-anim-in",
        { y: 14, autoAlpha: 0 },
        { y: 0, autoAlpha: 1, duration: 0.42, stagger: 0.05, ease: "power3.out", clearProps: "transform" },
        0.26
      );
  });

  const stepPlaylist = useCallback(
    (delta: number, isAutoEnd = false) => {
      const q = playlistRef.current;
      if (!q.length) return;
      const mode = playModeRef.current;

      if (isAutoEnd && mode === "single") {
        seekToSec(0);
        startPlayback(false);
        return;
      }

      if (mode === "shuffle" && q.length > 1) {
        let next = currentIndexRef.current;
        while (next === currentIndexRef.current) {
          next = Math.floor(Math.random() * q.length);
        }
        currentIndexRef.current = next;
        loadTrackAndPlay(q[next], true);
        return;
      }

      const next = (currentIndexRef.current + delta + q.length) % q.length;
      currentIndexRef.current = next;
      loadTrackAndPlay(q[next], true);
    },
    [loadTrackAndPlay, seekToSec, startPlayback]
  );

  const cyclePlayMode = useCallback(() => {
    setPlayMode((prev) => (prev === "list" ? "single" : prev === "single" ? "shuffle" : "list"));
  }, []);

  const handleEnqueueSong = useCallback((song: SongMeta) => {
    setPlaylist((prev) => {
      if (prev.some((s) => s.id === song.id)) return prev;
      const next = [...prev, song];
      playlistRef.current = next;
      return next;
    });
  }, []);

  const handleEnqueueAll = useCallback((songs: SongMeta[]) => {
    setPlaylist((prev) => {
      const seen = new Set(prev.map((s) => s.id));
      const added = songs.filter((s) => !seen.has(s.id));
      const next = [...prev, ...added];
      playlistRef.current = next;
      return next;
    });
  }, []);

  // ==================== 播放页按住鼠标下拉 / 触摸下滑返回首页手势 ====================
  const handleStagePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    const target = e.target as HTMLElement;
    if (
      target.closest("[data-stop-stage-click]") ||
      target.closest(".reel-line.is-next") ||
      queueOpen ||
      drawerOpen ||
      transitioningRef.current
    ) {
      return;
    }
    if (e.button !== 0 && e.pointerType === "mouse") return;
    pullStateRef.current = {
      active: true,
      startY: e.clientY,
      dy: 0,
      didDrag: false,
    };
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const ps = pullStateRef.current;
    if (!ps.active) return;
    const dy = e.clientY - ps.startY;
    ps.dy = dy;
    if (dy > 8) {
      ps.didDrag = true;
      const clamped = Math.min(280, dy);
      if (playerStageRef.current) {
        gsap.set(playerStageRef.current, {
          y: clamped * 0.48,
          scale: 1 - Math.min(0.07, clamped / 2400),
          opacity: 1 - Math.min(0.45, clamped / 420),
        });
      }
      if (heroBgRef.current) {
        gsap.set(heroBgRef.current, {
          autoAlpha: Math.min(0.68, clamped / 240),
        });
      }
    }
  };

  const finishStagePull = () => {
    const ps = pullStateRef.current;
    if (!ps.active) return;
    ps.active = false;
    if (!ps.didDrag) return;

    if (ps.dy >= 105) {
      transitionBackToHero();
    } else {
      // 未达阈值，物理弹簧回弹原位
      if (playerStageRef.current) {
        gsap.to(playerStageRef.current, { y: 0, scale: 1, opacity: 1, duration: 0.42, ease: "power3.out" });
      }
      if (heroBgRef.current) {
        gsap.to(heroBgRef.current, { autoAlpha: 0, duration: 0.34, ease: "power2.out" });
      }
    }
  };

  // ==================== 主 RAF 循环 ====================
  useEffect(() => {
    let rafId = 0;
    const loop = (nowMs: number) => {
      const nowSec = nowMs * 0.001;
      if (analyserRef.current && freqDataRef.current && isPlayingRef.current && hasAudioRef.current) {
        analyserRef.current.getByteFrequencyData(freqDataRef.current);
        let b = 0;
        for (let i = 0; i < 10; i++) b += freqDataRef.current[i];
        let h = 0;
        for (let i = 14; i < 56; i++) h += freqDataRef.current[i];
        bassRef.current += (Math.min(1, b / (10 * 230)) - bassRef.current) * 0.22;
        highRef.current += (Math.min(1, h / (42 * 195)) - highRef.current) * 0.18;
      } else if (isPlayingRef.current) {
        const sb = 0.22 + 0.12 * Math.sin(nowSec * 2.5);
        const sh = 0.15 + 0.07 * Math.cos(nowSec * 3.2);
        bassRef.current += (sb - bassRef.current) * 0.1;
        highRef.current += (sh - highRef.current) * 0.1;
      } else {
        bassRef.current += (0.07 - bassRef.current) * 0.06;
        highRef.current += (0.04 - highRef.current) * 0.06;
      }

      if (isPlayingRef.current && !isDraggingRef.current) {
        const cur = getCurrentSec();
        syncLyricsFrame(cur, false);
        if (!hasAudioRef.current && cur >= durationRef.current) {
          pausePlayback(false);
          seekToSec(0);
        }
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [getCurrentSec, pausePlayback, seekToSec, syncLyricsFrame]);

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
      const tag = (e.target as HTMLElement | null)?.tagName || "";
      if (tag === "INPUT" || tag === "TEXTAREA") {
        if (e.key === "Escape") {
          (e.target as HTMLElement).blur();
          setHeroResultsOpen(false);
        }
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (viewRef.current === "player") transitionBackToHero();
        setSearchFocused(true);
        setTimeout(() => heroSearchInputRef.current?.focus(), 60);
        return;
      }
      if (catalogTarget) {
        if (e.key === "Escape") setCatalogTarget(null);
        return;
      }
      if (authModalOpen) {
        if (e.key === "Escape") setAuthModalOpen(false);
        return;
      }
      if (syncModalOpen) {
        if (e.key === "Escape") setSyncModalOpen(false);
        return;
      }
      if (drawerOpen) {
        if (e.key === "Escape") setDrawerOpen(false);
        return;
      }
      if (viewRef.current === "player") {
        if (e.code === "Space") {
          e.preventDefault();
          togglePlayPause();
        } else if (e.key === "Escape") {
          if (playlistPopoverOpen) setPlaylistPopoverOpen(false);
          else if (queueOpen) setQueueOpen(false);
          else transitionBackToHero();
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
  }, [authModalOpen, catalogTarget, drawerOpen, getCurrentSec, playlistPopoverOpen, queueOpen, scrollReelTo, seekToSec, syncModalOpen, togglePlayPause, transitionBackToHero]);

  // ==================== 搜歌与用户操作 ====================
  const handleHeroSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const kw = heroQuery.trim();
    if (!kw) return;
    setHeroResultsOpen(true);
    setHeroSearching(true);
    try {
      const resp = await fetch(`/api/search?keyword=${encodeURIComponent(kw)}&limit=18`);
      const d = await resp.json();
      setHeroArtists(d.artists || []);
      setHeroAlbums(d.albums || []);
      setHeroResults(d.items || []);
    } finally {
      setHeroSearching(false);
    }
  };

  const handleToggleFavorite = async (song: SongMeta) => {
    if (!user) {
      setQueueOpen(false);
      setPlaylistPopoverOpen(false);
      setAuthModalOpen(true);
      return;
    }
    const already = favoriteIds.has(song.id);
    if (already) {
      await fetch(`/api/favorites?songId=${encodeURIComponent(song.id)}`, { method: "DELETE" });
    } else {
      await fetch("/api/favorites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          songId: song.id,
          name: song.name,
          artists: song.artists,
          album: song.album,
          cover: song.cover,
          duration: song.duration,
        }),
      });
    }
    await refreshUserLibrary();
    loadFeaturedSongs();
  };

  const handleCreatePlaylist = async (name: string): Promise<boolean> => {
    const resp = await fetch("/api/playlists", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    if (resp.ok) {
      await refreshUserLibrary();
      return true;
    }
    return false;
  };

  const handleDeletePlaylist = async (playlistId: number) => {
    await fetch(`/api/playlists/${playlistId}`, { method: "DELETE" });
    await refreshUserLibrary();
  };

  const handleAddTrackToPlaylist = async (playlistId: number, song: SongMeta) => {
    await fetch(`/api/playlists/${playlistId}/songs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        songId: song.id,
        name: song.name,
        artists: song.artists,
        album: song.album,
        cover: song.cover,
        duration: song.duration,
      }),
    });
    await refreshUserLibrary();
  };

  const handleRemoveSongFromPlaylist = async (playlistId: number, songId: string) => {
    await fetch(`/api/playlists/${playlistId}/songs?songId=${encodeURIComponent(songId)}`, { method: "DELETE" });
    await refreshUserLibrary();
  };

  const handleClearHistory = async () => {
    await fetch("/api/history", { method: "DELETE" });
    setHistory([]);
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setFavorites([]);
    setPlaylists([]);
    setHistory([]);
    setPlatformAccounts([]);
    setDrawerOpen(false);
    loadFeaturedSongs();
  };

  const handleQuickCreateAndAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = quickPlaylistName.trim();
    if (!name || !currentTrack) return;
    const resp = await fetch("/api/playlists", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    if (resp.ok) {
      const data = await resp.json();
      const createdId = data.item?.id as number | undefined;
      if (createdId) {
        await handleAddTrackToPlaylist(createdId, currentTrack);
        setAddedPlaylistId(createdId);
        setTimeout(() => setAddedPlaylistId(null), 1600);
      } else {
        await refreshUserLibrary();
      }
      setQuickPlaylistName("");
    }
  };

  const searchExpanded = searchHovered || searchFocused || heroQuery.trim().length > 0 || heroResultsOpen;

  // ==================== 底部进度条拖动 ====================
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
    <div ref={appRootRef} className="relative h-dvh w-full overflow-hidden">
      {/* 播放器专属：专辑封面景深 + 柔和克制 WebGL 域扭曲流体 */}
      <FluidBackground
        coverUrl={albumCoverUrl}
        palette={albumPalette}
        active={view === "player"}
        bassRef={bassRef}
        highRef={highRef}
        pointerRef={pointerRef}
        reduceMotion={reduceMotion}
      />

      {/* Hero 首页专属：通透暮色剧场 + 伪 PS5 悬停专辑壁纸 */}
      <div
        ref={heroBgRef}
        className="fixed inset-0 z-[5] overflow-hidden pointer-events-none"
        style={{
          background: "linear-gradient(155deg, #1b2438 0%, #161d2f 48%, #121726 100%)",
        }}
        aria-hidden="true"
      >
        <div
          ref={heroHoverARef}
          className="absolute -inset-[4%] bg-cover bg-[center_26%] opacity-0 transition-opacity duration-[680ms] ease-cinema"
          style={{ filter: "blur(12px) saturate(132%) brightness(0.68)", transform: "scale(1.05)" }}
        />
        <div
          ref={heroHoverBRef}
          className="absolute -inset-[4%] bg-cover bg-[center_26%] opacity-0 transition-opacity duration-[680ms] ease-cinema"
          style={{ filter: "blur(12px) saturate(132%) brightness(0.68)", transform: "scale(1.05)" }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 80% 62% at 50% 20%, rgba(28, 38, 62, 0.14) 0%, rgba(16, 22, 36, 0.54) 64%, rgba(13, 18, 30, 0.82) 100%), linear-gradient(to bottom, rgba(20, 26, 42, 0.14) 0%, rgba(16, 21, 35, 0.50) 56%, rgba(13, 17, 28, 0.84) 94%)",
          }}
        />
        <div className="cinema-grain absolute inset-0 opacity-[0.028] mix-blend-overlay" />
      </div>

      {/* PS5 空间转场共享飞行封面幽灵层 */}
      <div
        ref={flipGhostRef}
        className="fixed z-40 overflow-hidden rounded-[20px] opacity-0 invisible pointer-events-none shadow-[0_36px_90px_rgba(0,0,0,0.6)]"
        aria-hidden="true"
      >
        <img ref={flipGhostImgRef} alt="" className="h-full w-full object-cover block" />
      </div>

      {/* ==================== 第一幕：Demo-Uta 极致纯净全屏 Hero 选歌页（3 等分线构图） ==================== */}
      <section
        ref={heroStageRef}
        className="fixed inset-0 z-10 flex flex-col items-center justify-between px-5 pb-[14vh] pt-[24vh] md:px-14"
        aria-label="选歌首页"
      >
        {/* 首页右上角：极简纯图标用户入口 */}
        <div className="fixed right-6 top-6 z-20 md:right-12 md:top-9">
          <button
            type="button"
            onClick={() => {
              if (!user) {
                setAuthModalOpen(true);
              } else {
                setDrawerTab("favorites");
                setDrawerOpen(true);
              }
            }}
            aria-label={user ? user.username : "登录 / 用户中心"}
            title={user ? user.username : "登录 / 注册"}
            className="relative rounded-full p-2.5 text-white/75 transition duration-200 hover:scale-110 hover:text-white hover:drop-shadow-[0_0_12px_rgba(255,255,255,0.45)]"
          >
            <User className="h-5 w-5" strokeWidth={1.8} />
            {user && (
              <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-emerald-300 shadow-[0_0_8px_rgba(110,231,183,0.9)]" />
            )}
          </button>
        </div>

        {/* 上中视觉焦点：全新微光学液态玻璃指令搜索舱 */}
        <div
          className="hero-anim-in relative z-20 flex w-full max-w-[640px] flex-col items-center"
          onMouseEnter={() => setSearchHovered(true)}
          onMouseLeave={() => setSearchHovered(false)}
        >
          <form
            onSubmit={handleHeroSearch}
            onClick={() => {
              if (!searchFocused) heroSearchInputRef.current?.focus();
            }}
            style={{
              transition:
                "width 520ms cubic-bezier(0.22, 1, 0.36, 1), padding 440ms cubic-bezier(0.22, 1, 0.36, 1), border-color 280ms ease, box-shadow 340ms ease",
            }}
            className={`search-command-shell flex h-[56px] items-center overflow-hidden rounded-full cursor-text ${
              searchExpanded
                ? "is-expanded w-full gap-3 pl-5 pr-2.5"
                : "w-[118px] justify-center gap-2.5 px-4"
            }`}
          >
            <Search className="h-[18px] w-[18px] shrink-0 text-white/80" strokeWidth={2} />
            {!searchExpanded && (
              <span className="shrink-0 rounded-md border border-white/15 bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-white/50">
                ⌘K
              </span>
            )}
            <input
              ref={heroSearchInputRef}
              type="search"
              value={heroQuery}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setSearchFocused(false)}
              onChange={(e) => setHeroQuery(e.target.value)}
              aria-label="搜索歌曲、歌手或专辑"
              className={`bg-transparent text-[15px] font-medium text-white outline-none transition-all duration-300 ${
                searchExpanded
                  ? "min-w-0 flex-1 opacity-100"
                  : "w-0 min-w-0 flex-none opacity-0 pointer-events-none"
              }`}
            />
            <button
              type="submit"
              aria-label="执行搜索"
              tabIndex={searchExpanded ? 0 : -1}
              className={`flex shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition-all duration-300 hover:scale-105 hover:bg-white/25 ${
                searchExpanded
                  ? "h-9 w-9 opacity-100 scale-100"
                  : "h-0 w-0 opacity-0 scale-75 overflow-hidden pointer-events-none"
              }`}
            >
              <ArrowRight className="h-4 w-4" strokeWidth={2.2} />
            </button>
          </form>

          {/* 专业音乐软件式多维搜索结果面板：歌手 / 专辑优先 + 单曲 */}
          {heroResultsOpen && (
            <div className="thin-glass absolute left-0 right-0 top-[calc(100%+14px)] flex max-h-[min(54vh,460px)] flex-col gap-2 overflow-hidden rounded-[26px] p-3">
              <div className="flex items-center justify-between px-2">
                <span className="text-[11px] font-semibold tracking-wider text-white/45">
                  {heroSearching ? "搜索中..." : "搜索结果"}
                </span>
                <button
                  type="button"
                  onClick={() => setHeroResultsOpen(false)}
                  aria-label="关闭结果"
                  className="rounded-full p-1 text-white/55 transition hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="subtle-scroll flex flex-col gap-3 overflow-y-auto px-1 pb-1">
                {heroSearching ? (
                  <div className="px-3 py-6 text-center text-sm text-white/55">...</div>
                ) : (
                  <>
                    {/* 优先展示：匹配的歌手与专辑 */}
                    {(heroArtists.length > 0 || heroAlbums.length > 0) && (
                      <div className="flex flex-col gap-2">
                        {heroArtists.length > 0 && (
                          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
                            {heroArtists.map((ar) => (
                              <button
                                key={ar.id}
                                type="button"
                                onMouseEnter={() => ar.avatar && updateHeroHoverWallpaper(ar.avatar)}
                                onClick={() => {
                                  setHeroResultsOpen(false);
                                  setCatalogTarget({ type: "artist", id: ar.id, name: ar.name });
                                }}
                                className="flex shrink-0 items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.06] px-3 py-2 text-left transition hover:border-white/25 hover:bg-white/[0.12]"
                              >
                                <img
                                  src={getProxiedCoverUrl(ar.avatar) || makeFallbackCover(ar.name)}
                                  alt={ar.name}
                                  className="h-10 w-10 rounded-full object-cover"
                                />
                                <div className="min-w-0 max-w-[140px]">
                                  <div className="truncate text-xs font-bold text-white">{ar.name}</div>
                                  <div className="text-[10px] text-white/50">歌手</div>
                                </div>
                              </button>
                            ))}
                          </div>
                        )}

                        {heroAlbums.length > 0 && (
                          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
                            {heroAlbums.map((al) => (
                              <button
                                key={al.id}
                                type="button"
                                onMouseEnter={() => al.cover && updateHeroHoverWallpaper(al.cover)}
                                onClick={() => {
                                  setHeroResultsOpen(false);
                                  setCatalogTarget({ type: "album", id: al.id, name: al.name });
                                }}
                                className="flex shrink-0 items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.05] px-2.5 py-2 text-left transition hover:border-white/25 hover:bg-white/[0.11]"
                              >
                                <img
                                  src={getProxiedCoverUrl(al.cover) || makeFallbackCover(al.name)}
                                  alt={al.name}
                                  className="h-10 w-10 rounded-xl object-cover"
                                />
                                <div className="min-w-0 max-w-[160px]">
                                  <div className="truncate text-xs font-semibold text-white">{al.name}</div>
                                  <div className="flex items-center gap-1 truncate text-[10px] text-white/50">
                                    <Disc3 className="h-2.5 w-2.5 shrink-0" />
                                    <span className="truncate">{al.artistName || "专辑"}</span>
                                  </div>
                                </div>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* 单曲列表 */}
                    <div className="flex flex-col gap-0.5">
                      {heroResults.map((item, idx) => (
                        <div
                          key={item.id}
                          onMouseEnter={() => item.cover && updateHeroHoverWallpaper(item.cover)}
                          className="group flex w-full items-center gap-2 rounded-2xl px-2 py-1.5 text-white/90 transition hover:bg-white/10 hover:text-white"
                        >
                          <button
                            type="button"
                            onClick={(ev) => {
                              const img = ev.currentTarget.querySelector("img");
                              transitionToPlayer(item, heroResults, idx, img);
                            }}
                            className="flex min-w-0 flex-1 items-center gap-3 text-left"
                          >
                            <img
                              src={getProxiedCoverUrl(item.cover) || makeFallbackCover(item.name)}
                              alt=""
                              className="h-10 w-10 shrink-0 rounded-xl bg-white/10 object-cover"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-sm font-semibold">
                                {item.tns ? `${item.name} (${item.tns})` : item.name}
                              </div>
                              <div className="truncate text-xs text-white/60">
                                {[item.artists, item.source === "qq" ? "QQ" : ""].filter(Boolean).join(" · ")}
                              </div>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEnqueueSong(item)}
                            title="加入播放列表"
                            className="rounded-full p-1.5 text-white/45 opacity-0 transition group-hover:opacity-100 hover:bg-white/15 hover:text-white"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                          <span className="shrink-0 pr-1 text-xs text-white/45">
                            {formatTime(item.duration / 1000)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        {/* 下三分之一线：PS5 横向高清专辑封面流（8 曲智能推荐） */}
        <div className="hero-anim-in flex w-full max-w-[1280px] flex-col items-center">
          <div
            className="no-scrollbar flex w-full items-center justify-start gap-4 overflow-x-auto px-6 py-6 md:justify-center md:gap-5"
            role="listbox"
            aria-label="精选推荐曲目"
          >
            {featuredSongs.map((song, idx) => {
              const isFocused = idx === focusedHeroIdx;
              return (
                <button
                  key={song.id}
                  type="button"
                  onMouseEnter={() => {
                    setFocusedHeroIdx(idx);
                    if (song.cover) updateHeroHoverWallpaper(song.cover);
                  }}
                  onFocus={() => {
                    setFocusedHeroIdx(idx);
                    if (song.cover) updateHeroHoverWallpaper(song.cover);
                  }}
                  onClick={(ev) => {
                    const img = ev.currentTarget.querySelector("img");
                    transitionToPlayer(song, featuredSongs, idx, img);
                  }}
                  aria-label={song.name}
                  className={`relative aspect-square w-[94px] shrink-0 overflow-hidden rounded-[18px] border bg-white/5 transition-transform duration-300 ease-cinema md:w-[clamp(96px,8.2vw,118px)] ${
                    isFocused
                      ? "-translate-y-1.5 scale-[1.12] border-white/70 shadow-[0_24px_54px_rgba(0,0,0,0.58),0_0_28px_rgba(255,255,255,0.16)]"
                      : "scale-[0.96] border-white/15 shadow-[0_16px_36px_rgba(0,0,0,0.4)] hover:border-white/35"
                  }`}
                >
                  <img
                    src={getProxiedCoverUrl(song.cover) || makeFallbackCover(song.name)}
                    alt={song.name}
                    className="block h-full w-full object-cover"
                  />
                </button>
              );
            })}
          </div>
        </div>

        {/* 首页左下角：旋转黑胶唱片最小化播放器（切歌带 GSAP 旋转弹入动效） */}
        {currentTrack && !audioUnavailable && (
          <button
            ref={miniVinylRef}
            type="button"
            onClick={(ev) => resumePlayerFromMiniDisc(ev.currentTarget)}
            aria-label={`返回播放：${currentTrack.name}`}
            title={`${currentTrack.name} · ${currentTrack.artists}`}
            className="group fixed bottom-7 left-7 z-20 flex h-[64px] w-[64px] items-center justify-center rounded-full p-0 transition duration-300 ease-cinema hover:scale-110 md:bottom-10 md:left-12 md:h-[72px] md:w-[72px]"
            style={{
              boxShadow: isPlaying
                ? "0 14px 36px rgba(0,0,0,0.62), 0 0 24px var(--accent-soft)"
                : "0 12px 28px rgba(0,0,0,0.52)",
            }}
          >
            <span
              className={`relative flex h-full w-full items-center justify-center rounded-full border border-white/20 ${
                isPlaying ? "vinyl-disc-spin" : "vinyl-disc-paused"
              }`}
              style={{
                background:
                  "repeating-radial-gradient(circle at center, #111520 0px, #111520 2px, #1b2234 3px, #111520 4px)",
              }}
            >
              <span
                className="pointer-events-none absolute inset-0 rounded-full opacity-45"
                style={{
                  background:
                    "conic-gradient(from 40deg, transparent 0deg, rgba(255,255,255,0.22) 28deg, transparent 62deg, transparent 180deg, rgba(255,255,255,0.16) 210deg, transparent 250deg)",
                }}
              />
              <img
                src={getProxiedCoverUrl(currentTrack.cover) || makeFallbackCover(currentTrack.name)}
                alt={currentTrack.name}
                className="relative z-10 h-[62%] w-[62%] rounded-full border border-white/25 object-cover shadow-[0_0_10px_rgba(0,0,0,0.65)]"
              />
              <span className="pointer-events-none absolute z-20 h-2.5 w-2.5 rounded-full border border-white/40 bg-[#111520] shadow-inner" />
            </span>
          </button>
        )}
      </section>

      {/* ==================== 第二幕：极致纯净电影级居中播放舞台（支持按住下拉返回首页） ==================== */}
      <main
        ref={playerStageRef}
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={finishStagePull}
        onPointerCancel={finishStagePull}
        onClick={(e) => {
          if (pullStateRef.current.didDrag) {
            pullStateRef.current.didDrag = false;
            return;
          }
          const target = e.target as HTMLElement;
          if (
            target.closest("[data-stop-stage-click]") ||
            target.closest(".reel-line.is-next")
          ) {
            return;
          }
          if (playlistPopoverOpen) {
            setPlaylistPopoverOpen(false);
            return;
          }
          if (queueOpen) {
            setQueueOpen(false);
            return;
          }
          togglePlayPause();
        }}
        className="fixed inset-0 z-12 flex flex-col justify-between px-6 py-7 opacity-0 invisible pointer-events-none cursor-pointer md:px-16 md:py-10"
        aria-label="沉浸播放舞台"
        aria-hidden={view !== "player"}
      >
        {/* 顶部栏：左上角光学对齐 [返回按钮 + 歌名/歌手/专辑]；右上角 [播放模式 / 喜爱 / 添加至歌单 / 当前播放列表 / 下载] */}
        <div className="relative z-20 flex items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3.5 md:gap-4">
            <button
              type="button"
              data-stop-stage-click
              onClick={() => transitionBackToHero()}
              aria-label="返回首页"
              title="返回首页（也可按住页面下拉）"
              className="group flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/12 bg-white/[0.06] text-white/70 backdrop-blur-xl transition duration-200 hover:-translate-x-0.5 hover:border-white/25 hover:bg-white/[0.14] hover:text-white"
            >
              <ChevronLeft className="h-5 w-5 transition-transform duration-200 group-hover:-translate-x-0.5" strokeWidth={1.9} />
            </button>

            <header ref={metaGroupRef} className="flex min-w-0 max-w-[min(560px,58vw)] flex-col gap-0.5 pointer-events-none">
              <h2 className="truncate text-[clamp(1.25rem,2.05vw,1.85rem)] font-extrabold leading-tight tracking-[-0.02em] text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.42)]">
                {currentTrack?.name || ""}
              </h2>
              <div className="flex min-w-0 items-center gap-2 text-sm">
                <span className="truncate font-medium text-white/75">{currentTrack?.artists || ""}</span>
                {currentTrack?.album && (
                  <>
                    <span className="text-white/30">·</span>
                    <span className="truncate font-semibold tracking-[0.015em]" style={{ color: "var(--accent-lit)" }}>
                      {currentTrack.album}
                    </span>
                  </>
                )}
              </div>
            </header>
          </div>

          {/* 右上角：纯图标无边框按钮组（播放模式 / 喜爱 / 添加至歌单 / 当前播放列表 / 下载） */}
          <div data-stop-stage-click className="relative flex items-center gap-1.5 cursor-default">
            <button
              type="button"
              onClick={cyclePlayMode}
              aria-label={
                playMode === "single" ? "单曲循环" : playMode === "shuffle" ? "列表随机" : "列表循环"
              }
              title={playMode === "single" ? "单曲循环" : playMode === "shuffle" ? "列表随机" : "列表循环"}
              className={`rounded-full p-2.5 text-white transition duration-200 hover:scale-115 hover:drop-shadow-[0_0_12px_rgba(255,255,255,0.48)] ${
                playMode === "list" ? "opacity-45 hover:opacity-100" : "opacity-95"
              }`}
            >
              {playMode === "single" ? (
                <Repeat1 className="h-5 w-5" strokeWidth={1.85} />
              ) : playMode === "shuffle" ? (
                <Shuffle className="h-5 w-5" strokeWidth={1.85} />
              ) : (
                <Repeat className="h-5 w-5" strokeWidth={1.85} />
              )}
            </button>

            {currentTrack && (
              <button
                type="button"
                onClick={() => handleToggleFavorite(currentTrack)}
                aria-label={isCurrentFavorite ? "取消喜爱" : "喜爱"}
                title={isCurrentFavorite ? "已喜爱" : "喜爱"}
                className={`rounded-full p-2.5 transition duration-200 hover:scale-115 hover:drop-shadow-[0_0_12px_rgba(255,255,255,0.48)] ${
                  isCurrentFavorite ? "text-rose-400 opacity-100" : "text-white opacity-45 hover:opacity-100"
                }`}
              >
                <Heart className={`h-5 w-5 ${isCurrentFavorite ? "fill-current" : ""}`} strokeWidth={1.8} />
              </button>
            )}

            {currentTrack && (
              <button
                type="button"
                onClick={() => {
                  if (!user) {
                    setAuthModalOpen(true);
                    return;
                  }
                  setQueueOpen(false);
                  setPlaylistPopoverOpen((v) => !v);
                }}
                aria-label="添加至歌单"
                title="添加至歌单"
                className={`rounded-full p-2.5 text-white transition duration-200 hover:scale-115 hover:drop-shadow-[0_0_12px_rgba(255,255,255,0.48)] ${
                  playlistPopoverOpen ? "opacity-100" : "opacity-45 hover:opacity-100"
                }`}
              >
                <ListPlus className="h-5 w-5" strokeWidth={1.8} />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setPlaylistPopoverOpen(false);
                setQueueOpen((v) => !v);
              }}
              aria-label="当前播放列表"
              title="当前播放列表"
              className={`rounded-full p-2.5 text-white transition duration-200 hover:scale-115 hover:drop-shadow-[0_0_12px_rgba(255,255,255,0.48)] ${
                queueOpen ? "opacity-100" : "opacity-45 hover:opacity-100"
              }`}
            >
              <ListMusic className="h-5 w-5" strokeWidth={1.8} />
            </button>

            {currentTrack && !audioUnavailable && (
              <a
                href={`/api/download/${encodeURIComponent(currentTrack.id)}?name=${encodeURIComponent(currentTrack.name)}&artists=${encodeURIComponent(currentTrack.artists)}`}
                target="_blank"
                rel="noreferrer"
                aria-label="下载音频"
                title="下载音频"
                className="rounded-full p-2.5 text-white opacity-45 transition duration-200 hover:scale-115 hover:opacity-100 hover:drop-shadow-[0_0_12px_rgba(255,255,255,0.48)]"
              >
                <Download className="h-5 w-5" strokeWidth={1.8} />
              </a>
            )}

            {/* 添加至歌单快捷浮层 */}
            {playlistPopoverOpen && currentTrack && user && (
              <div
                data-stop-stage-click
                className="thin-glass absolute right-0 top-[calc(100%+10px)] z-50 flex w-[272px] flex-col gap-2.5 rounded-2xl p-3.5"
              >
                <div className="flex items-center justify-between text-xs font-semibold text-white/90">
                  <span>添加至歌单</span>
                  <button
                    type="button"
                    onClick={() => setPlaylistPopoverOpen(false)}
                    aria-label="关闭歌单浮层"
                    className="rounded-full p-1 text-white/50 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <form onSubmit={handleQuickCreateAndAdd} className="flex gap-1.5">
                  <input
                    type="text"
                    value={quickPlaylistName}
                    onChange={(e) => setQuickPlaylistName(e.target.value)}
                    placeholder="新建歌单并加入..."
                    className="min-w-0 flex-1 rounded-xl border border-white/12 bg-white/[0.07] px-2.5 py-1.5 text-xs text-white placeholder:text-white/40 outline-none focus:border-white/35"
                  />
                  <button
                    type="submit"
                    aria-label="新建并加入"
                    className="rounded-xl bg-white/90 p-1.5 text-[#0b101d] transition hover:bg-white"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </form>

                <div className="subtle-scroll flex max-h-[210px] flex-col gap-1 overflow-y-auto">
                  {playlists.length === 0 ? (
                    <p className="py-4 text-center text-xs text-white/45">暂无歌单，请在上方新建</p>
                  ) : (
                    playlists.map((pl) => {
                      const exists = pl.songs.some((s) => s.songId === currentTrack.id);
                      const justAdded = addedPlaylistId === pl.id;
                      return (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={async () => {
                            await handleAddTrackToPlaylist(pl.id, currentTrack);
                            setAddedPlaylistId(pl.id);
                            setTimeout(() => setAddedPlaylistId(null), 1600);
                          }}
                          className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs text-white/85 transition hover:bg-white/10 hover:text-white"
                        >
                          <span className="truncate font-medium">{pl.name}</span>
                          <span className="shrink-0 text-[11px] text-white/55">
                            {justAdded || exists ? (
                              <Check className="h-3.5 w-3.5 text-emerald-300" />
                            ) : (
                              `${pl.songs.length} 首`
                            )}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 右侧按需滑出：当前播放列表面板 */}
        {queueOpen && (
          <aside
            data-stop-stage-click
            className="thin-glass fixed right-5 top-20 bottom-16 z-40 flex w-[min(360px,calc(100vw-40px))] flex-col gap-3 rounded-3xl p-4 cursor-default"
            aria-label="当前播放列表"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <span className="text-sm font-semibold text-white">当前播放列表 ({playlist.length})</span>
              <div className="flex items-center gap-1">
                {currentTrack && (
                  <button
                    type="button"
                    onClick={() => handleToggleFavorite(currentTrack)}
                    aria-label={isCurrentFavorite ? "取消收藏" : "收藏当前歌曲"}
                    title={isCurrentFavorite ? "已收藏" : "收藏当前歌曲"}
                    className="rounded-full p-1.5 text-white/75 transition hover:scale-110 hover:text-white"
                  >
                    <Heart className={`h-4 w-4 ${isCurrentFavorite ? "fill-rose-400 text-rose-400" : ""}`} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setQueueOpen(false);
                    setDrawerTab("playlists");
                    setDrawerOpen(true);
                  }}
                  aria-label="我的曲库与歌单"
                  title="我的曲库 / 歌单 / 音源同步"
                  className="rounded-full p-1.5 text-white/75 transition hover:scale-110 hover:text-white"
                >
                  <User className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setQueueOpen(false)}
                  aria-label="关闭列表"
                  className="rounded-full p-1.5 text-white/60 transition hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="subtle-scroll flex flex-1 flex-col gap-1 overflow-y-auto pr-1">
              {playlist.map((song, idx) => {
                const isCur = currentTrack?.id === song.id;
                return (
                  <button
                    key={`${song.id}-${idx}`}
                    type="button"
                    onClick={() => {
                      currentIndexRef.current = idx;
                      loadTrackAndPlay(song, true);
                    }}
                    className={`flex w-full items-center gap-3 rounded-2xl p-2 text-left transition ${
                      isCur ? "bg-white/15" : "hover:bg-white/[0.08]"
                    }`}
                  >
                    <img
                      src={getProxiedCoverUrl(song.cover) || makeFallbackCover(song.name)}
                      alt=""
                      className="h-10 w-10 shrink-0 rounded-xl bg-white/10 object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <div
                        className="truncate text-sm font-semibold"
                        style={{ color: isCur ? "var(--accent-lit)" : "#ffffff" }}
                      >
                        {song.name}
                      </div>
                      <div className="truncate text-xs text-white/60">{song.artists}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>
        )}

        {/* 左右边缘极简无边框悬停切歌热区 */}
        <div
          data-stop-stage-click
          className="group fixed left-0 top-1/2 z-20 flex h-[46vh] w-[96px] -translate-y-1/2 items-center justify-start pl-5 cursor-default md:pl-9"
        >
          <button
            type="button"
            onClick={() => stepPlaylist(-1)}
            aria-label="上一曲"
            className="-translate-x-2.5 p-2.5 text-white/75 opacity-0 transition duration-200 ease-cinema group-hover:translate-x-0 group-hover:opacity-90 hover:!scale-115 hover:!text-white hover:drop-shadow-[0_0_14px_rgba(255,255,255,0.5)]"
          >
            <ChevronLeft className="h-8 w-8" strokeWidth={1.65} />
          </button>
        </div>

        <div
          data-stop-stage-click
          className="group fixed right-0 top-1/2 z-20 flex h-[46vh] w-[96px] -translate-y-1/2 items-center justify-end pr-5 cursor-default md:pr-9"
        >
          <button
            type="button"
            onClick={() => stepPlaylist(1)}
            aria-label="下一曲"
            className="translate-x-2.5 p-2.5 text-white/75 opacity-0 transition duration-200 ease-cinema group-hover:translate-x-0 group-hover:opacity-90 hover:!scale-115 hover:!text-white hover:drop-shadow-[0_0_14px_rgba(255,255,255,0.5)]"
          >
            <ChevronRight className="h-8 w-8" strokeWidth={1.65} />
          </button>
        </div>

        {/* 正中央：严格无音源提示 或 GSAP 连续垂直平滑滚动歌词队列 */}
        <section
          ref={lyricsViewportRef}
          className="lyrics-reel-mask relative z-[3] min-h-0 flex-1 overflow-hidden px-2 md:px-20"
          aria-live="polite"
        >
          {audioUnavailable ? (
            <div
              data-stop-stage-click
              className="flex h-full w-full flex-col items-center justify-center gap-4 text-center cursor-default"
            >
              <div className="flex h-16 w-16 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-white/75 backdrop-blur-xl">
                <AlertCircle className="h-7 w-7" strokeWidth={1.6} />
              </div>
              <div className="text-2xl font-bold tracking-wide text-white md:text-3xl">
                {audioUnavailableMsg || "找不到对应音源"}
              </div>
              <p className="max-w-md text-sm text-white/55">
                该歌曲暂无可直接播放的官方音频源（可能受版权或会员限制），已停止播放，不会强行替换其他歌曲。
              </p>
              <div className="mt-2 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => transitionBackToHero()}
                  className="rounded-full border border-white/20 bg-white/10 px-5 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
                >
                  返回选歌
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!user) setAuthModalOpen(true);
                    else setSyncModalOpen(true);
                  }}
                  className="rounded-full bg-white/90 px-5 py-2 text-xs font-bold text-[#0c101a] transition hover:bg-white"
                >
                  绑定平台会员音源
                </button>
              </div>
            </div>
          ) : (
            <div ref={lyricsReelRef} className="relative flex w-full flex-col items-center gap-7 will-change-transform">
              {preparedLyrics.length === 0 ? (
                <div className="pt-[30vh] text-2xl font-semibold text-white/55">...</div>
              ) : (
                preparedLyrics.map((line, lineIdx) => {
                  const isActive = lineIdx === activeLyricIdx;
                  const isNext = lineIdx === activeLyricIdx + 1;
                  return (
                    <article
                      key={`${line.time}-${lineIdx}`}
                      ref={(el) => {
                        reelLineRefs.current[lineIdx] = el;
                      }}
                      onClick={(ev) => {
                        if (isNext) {
                          ev.stopPropagation();
                          seekToSec(line.time);
                          if (!isPlayingRef.current) startPlayback(false);
                        }
                      }}
                      className={`reel-line flex w-full max-w-[min(1160px,88vw)] flex-col items-center text-center origin-center will-change-transform ${
                        isActive
                          ? "is-active pointer-events-auto cursor-default"
                          : isNext
                          ? "is-next pointer-events-auto cursor-pointer"
                          : "pointer-events-none"
                      }`}
                    >
                      <div className="text-[clamp(1.7rem,7.2vw,2.55rem)] font-extrabold leading-[1.56] tracking-[0.035em] [word-break:keep-all] drop-shadow-[0_8px_28px_rgba(0,0,0,0.44)] md:text-[clamp(2.2rem,4.6vw,4.1rem)]">
                        {line.units.map((u, uIdx) =>
                          u.type === "space" ? (
                            <span
                              key={uIdx}
                              ref={(sp) => {
                                if (!unitSpanRefs.current[lineIdx]) unitSpanRefs.current[lineIdx] = [];
                                unitSpanRefs.current[lineIdx][uIdx] = sp;
                              }}
                              className="kara-space"
                              aria-hidden="true"
                            >
                              {" "}
                            </span>
                          ) : (
                            <span
                              key={uIdx}
                              ref={(sp) => {
                                if (!unitSpanRefs.current[lineIdx]) unitSpanRefs.current[lineIdx] = [];
                                unitSpanRefs.current[lineIdx][uIdx] = sp;
                              }}
                              className={`kara-unit ${u.type === "word" ? "is-latin" : ""}`}
                              style={{ ["--fill" as string]: "0%" }}
                            >
                              {u.type === "ruby" ? (
                                <ruby>
                                  <span className="kara-text">{u.text}</span>
                                  <rt>{u.reading}</rt>
                                </ruby>
                              ) : (
                                <span className="kara-text">{u.text}</span>
                              )}
                            </span>
                          )
                        )}
                      </div>

                      {line.trans && <div className="reel-trans">{line.trans}</div>}
                    </article>
                  );
                })
              )}
            </div>
          )}
        </section>

        {/* 最底部：唯一常驻可拖动极简进度条 */}
        <footer data-stop-stage-click className="relative z-20 flex w-full flex-col gap-2 cursor-default">
          <div className="flex min-w-0 items-center justify-between gap-4 text-sm text-white/45 pointer-events-none">
            <span className="min-w-0 truncate tracking-[0.04em]">{statusHint}</span>
            <span ref={clockRef} className="shrink-0 tracking-[0.04em]">
              0:00 / 0:00
            </span>
          </div>

          <div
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
            className="group relative -my-2.5 flex h-[26px] touch-none items-center cursor-pointer"
          >
            <div
              ref={progressTipRef}
              className="pointer-events-none absolute bottom-6 left-0 -translate-x-1/2 rounded-full border border-white/15 bg-[#0a0e16]/80 px-2.5 py-0.5 text-xs font-semibold text-white opacity-0 backdrop-blur-md transition-opacity duration-150 group-hover:opacity-100 group-[.is-dragging]:opacity-100"
            >
              0:00
            </div>
            <div className="relative h-[3px] w-full overflow-hidden rounded-full bg-white/18 transition-[height] duration-150 group-hover:h-[6px] group-[.is-dragging]:h-[6px]">
              <div
                ref={progressFillRef}
                className="h-full w-full origin-left scale-x-0 will-change-transform"
                style={{
                  background: "linear-gradient(90deg, rgba(255,255,255,0.78), var(--accent-lit))",
                  boxShadow: "0 0 14px var(--accent-glow)",
                }}
              />
            </div>
            <div
              ref={progressThumbRef}
              className="pointer-events-none absolute left-0 top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 scale-0 rounded-full bg-white shadow-[0_0_14px_var(--accent-glow)] transition-transform duration-150 group-hover:scale-100 group-[.is-dragging]:scale-100"
            />
          </div>
        </footer>
      </main>

      {/* 置于最顶层 z-[70]（跳出 main 层叠上下文）：点击页面/空格播放暂停瞬态单图标反馈 */}
      <div
        ref={playbackToastRef}
        className="thin-glass fixed left-1/2 top-1/2 z-[70] flex h-[74px] w-[74px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-white opacity-0 invisible pointer-events-none"
        aria-hidden="true"
      >
        {toastPlaying ? (
          <Play className="h-8 w-8 translate-x-[2px] fill-current" />
        ) : (
          <Pause className="h-8 w-8 fill-current" />
        )}
      </div>

      {/* 我的音乐库侧边栏 */}
      <LibraryDrawer
        open={drawerOpen}
        initialTab={drawerTab}
        user={user}
        favorites={favorites}
        playlists={playlists}
        history={history}
        platformAccounts={platformAccounts}
        currentTrack={currentTrack}
        onClose={() => setDrawerOpen(false)}
        onOpenAuth={() => setAuthModalOpen(true)}
        onOpenSyncModal={() => {
          setDrawerOpen(false);
          setSyncModalOpen(true);
        }}
        onLogout={handleLogout}
        onPlaySong={(song, queue, idx) => transitionToPlayer(song, queue, idx, null)}
        onToggleFavorite={handleToggleFavorite}
        onCreatePlaylist={handleCreatePlaylist}
        onDeletePlaylist={handleDeletePlaylist}
        onAddTrackToPlaylist={handleAddTrackToPlaylist}
        onRemoveSongFromPlaylist={handleRemoveSongFromPlaylist}
        onClearHistory={handleClearHistory}
      />

      {/* 独立居中登录 / 注册弹窗 */}
      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthSuccess={(loggedInUser) => {
          setUser(loggedInUser);
          refreshUserLibrary().then(() => loadFeaturedSongs());
        }}
      />

      {/* 独立居中音源与账号同步弹窗 */}
      <PlatformSyncModal
        open={syncModalOpen}
        platformAccounts={platformAccounts}
        onClose={() => setSyncModalOpen(false)}
        onRefreshLibrary={async () => {
          await refreshUserLibrary();
          loadFeaturedSongs();
        }}
      />

      {/* 歌手 / 专辑沉浸式详情视图 */}
      <CatalogModal
        target={catalogTarget}
        user={user}
        playlists={playlists}
        onClose={() => setCatalogTarget(null)}
        onNavigate={(next) => setCatalogTarget(next)}
        onPlaySong={(song, queue, idx) => transitionToPlayer(song, queue, idx, null)}
        onEnqueueSong={handleEnqueueSong}
        onEnqueueAll={handleEnqueueAll}
        onAddTrackToPlaylist={handleAddTrackToPlaylist}
        onRequireAuth={() => setAuthModalOpen(true)}
      />

      <audio
        ref={audioRef}
        preload="auto"
        crossOrigin="anonymous"
        onPlay={() => {
          isPlayingRef.current = true;
          setIsPlaying(true);
        }}
        onPause={() => {
          isPlayingRef.current = false;
          setIsPlaying(false);
        }}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 1) {
            durationRef.current = d;
            setProgressVisual(getCurrentSec());
          }
        }}
        onEnded={() => stepPlaylist(1, true)}
      />
    </div>
  );
}
