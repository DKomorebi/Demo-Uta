"use client";

import { phoneQuery } from "@/lib/mobile";
import { DockSlider } from "./DockSlider";
import type { PlayerBackground } from "@/hooks/usePlayerBackground";
import { CoverImage } from "./CoverImage";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { PracticeControls, type PracticeProps } from "./PracticeControls";
import {
  SkipBack, SkipForward, Play, Pause,
  Blend,
  Check,
  Download,
  Focus,
  Heart,
  ListMusic,
  ListPlus,
  Plus,
  Repeat,
  Repeat1,
  Shuffle,
  SlidersHorizontal,
  SlidersVertical,
  CircleStop,
  Volume1,
  Volume2,
  VolumeX,
  Waves,
} from "lucide-react";
import type { AlbumPalette } from "@/lib/client-utils";
import { PLAYER_DEFAULTS } from "@/config/player";
import type { LibraryActionResult } from "@/hooks/useLibrary";
import type { PlayMode, PlaylistRecord, SongMeta, UserProfile } from "@/types/music";

const modeNames: Record<PlayMode, string> = { list: "列表循环", single: "单曲循环", shuffle: "列表随机", once: "只播放当前曲" };
const backgroundOptions = [
  { mode: "immersive", label: "沉浸模式", icon: Waves },
  { mode: "soft", label: "柔和模式", icon: Blend },
  { mode: "focus", label: "专注模式", icon: Focus },
] as const;

const tabBarClass = "dock-tabs grid grid-cols-3 bg-surface/[0.06]";
const tabButtonClass = "flex h-11 md:h-9 items-center justify-center transition text-content/50 hover:text-content/85 aria-pressed:text-content";

export function BackgroundSelector({ background, onBackgroundChange }: Pick<PlayerControlDockProps, "background" | "onBackgroundChange">) {
  return (
    <div
      role="group"
      aria-label="背景模式"
      className={tabBarClass}
      style={{ "--tab": backgroundOptions.findIndex(option => option.mode === background) } as CSSProperties}
    >
      {backgroundOptions.map(({ mode, label, icon: Icon }) => (
        <button
          key={mode}
          type="button"
          title={label}
          aria-label={label}
          aria-pressed={background === mode}
          onClick={() => onBackgroundChange(mode)}
          className={tabButtonClass}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}


type DockSubView = "controls" | "queue" | "playlist";

interface PlayerControlDockProps extends PracticeProps {
  onStep: (delta: number) => void;
  onExpand: () => void;
  open: boolean;
  onToggleOpen: () => void;
  onClose: () => void;
  currentTrack: SongMeta | null;
  albumPalette: AlbumPalette;
  background: PlayerBackground;
  onBackgroundChange: (mode: PlayerBackground) => void;
  audioUnavailable: boolean;
  playMode: PlayMode;
  onCyclePlayMode: () => void;
  isCurrentFavorite: boolean;
  favoritePending: boolean;
  onToggleFavorite: (song: SongMeta) => Promise<LibraryActionResult | undefined>;
  volume: number;
  onVolumeChange: (v: number) => void;
  playlist: SongMeta[];
  onSelectQueueTrack: (song: SongMeta, index: number) => void;
  user: UserProfile | null;
  playlists: PlaylistRecord[];
  onAddTrackToPlaylist: (playlistId: number, song: SongMeta) => Promise<boolean>;
  onQuickCreateAndAdd: (name: string) => Promise<number | undefined>;
  onOpenLibraryOrAuth: () => void;
}

export function PlayerControlDock({
  player, lines, onStep, onExpand,
  open,
  onToggleOpen,
  onClose,
  currentTrack,
  albumPalette,
  background,
  onBackgroundChange,
  audioUnavailable,
  playMode,
  onCyclePlayMode,
  isCurrentFavorite,
  favoritePending,
  onToggleFavorite,
  volume,
  onVolumeChange,
  playlist,
  onSelectQueueTrack,
  user,
  playlists,
  onAddTrackToPlaylist,
  onQuickCreateAndAdd,
  onOpenLibraryOrAuth,
}: PlayerControlDockProps) {
  const canStart = !currentTrack && playlist.length > 0;
  const [favoriteError, setFavoriteError] = useState<{ songId: string; userId?: number; message: string }>();
  const { isPlaying, ready, togglePlayPause } = player;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const controlsRef = useRef<HTMLDivElement | null>(null);
  const lastNonZeroVolRef = useRef<number>(PLAYER_DEFAULTS.volume);

  const [subView, setSubView] = useState<DockSubView>("controls");
  const ModeIcon = { list: Repeat, single: Repeat1, shuffle: Shuffle, once: CircleStop }[playMode];
  const [newPlName, setNewPlName] = useState("");
  const [addedPlId, setAddedPlId] = useState<number | null>(null);

  useEffect(() => {
    if (!open) return;
    if (controlsRef.current) controlsRef.current.scrollTop = 0;
    const dismiss = (event: MouseEvent) => {
      if ((event.target as Element)?.closest?.(".lyrics-reel-mask") && rootRef.current?.querySelector("[data-sheet=practice]") && window.matchMedia(phoneQuery).matches) return;
      if (rootRef.current && !event.composedPath().includes(rootRef.current)) onClose();
    };
    document.addEventListener("click", dismiss);
    return () => document.removeEventListener("click", dismiss);
  }, [open, onClose]);

  // 根据专辑配色计算面板底色。
  const [r1, g1, b1] = albumPalette.c1;
  const [r3, g3, b3] = albumPalette.c3;
  const panelBg = `linear-gradient(165deg, rgba(${Math.round(r1 * 0.22 + 12)}, ${Math.round(
    g1 * 0.22 + 10
  )}, ${Math.round(b1 * 0.22 + 18)}, 0.94) 0%, rgba(${Math.round(r3 * 0.2 + 10)}, ${Math.round(
    g3 * 0.2 + 8
  )}, ${Math.round(b3 * 0.2 + 14)}, 0.96) 100%)`;

  const volPct = Math.round(volume * 100);
  const VolumeIcon = volume === 0 ? VolumeX : volPct < 50 ? Volume1 : Volume2;

  const handleToggleMute = () => {
    if (volume > 0) {
      lastNonZeroVolRef.current = volume;
      onVolumeChange(0);
    } else {
      onVolumeChange(lastNonZeroVolRef.current);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newPlName.trim();
    if (!trimmed) return;
    const createdId = await onQuickCreateAndAdd(trimmed);
    if (createdId) {
      setAddedPlId(createdId);
      setTimeout(() => setAddedPlId(null), 1600);
    }
    setNewPlName("");
  };

  const dragStart = useRef(0);
  const miniStart = useRef(0);
  const [practice, setPractice] = useState(false);
  const sheet = subView === "controls" && practice ? "practice" : subView;
  function addToPlaylist() {
    if (user) setSubView("playlist");
    else { onClose(); onOpenLibraryOrAuth(); }
  }
  function toggleSheet(next: DockSubView) {
    if (open && subView === next) return onClose();
    setSubView(next);
    if (!open) onToggleOpen();
  }
  const coverTrack = currentTrack ?? playlist[0];
  const tab = subView === "controls" ? 0 : subView === "queue" ? 1 : 2;

  return (
    <div ref={rootRef} data-stop-stage-click className="dock-root pointer-events-none fixed z-dock ml-auto shrink-0 cursor-default text-base text-content md:relative">
      {open && <button aria-label="关闭面板" onClick={onClose} className="pointer-events-auto fixed inset-0 bg-scrim/45 md:hidden" tabIndex={-1} />}
      <div
        id="player-dock" data-sheet={sheet}
        role="region"
        aria-label="播放控制面板"
        style={{ "--album-panel-bg": panelBg } as CSSProperties}
        className="player-dock pointer-events-none mb-2 subtle-scroll flex md:absolute md:bottom-full md:right-0 max-h-[calc(100dvh-118px)] flex-col gap-2 overflow-hidden [&>:not(.dock-body)]:shrink-0 rounded-panel opacity-0 surface-shadow backdrop-blur-2xl"
        aria-hidden={!open}
        inert={!open}
      >
        <button type="button" aria-label="收起面板" className="grid h-8 w-full touch-none place-items-center md:hidden"
          onClick={onClose} onPointerDown={e => {
            dragStart.current = e.clientY;
            e.currentTarget.setPointerCapture(e.pointerId);
          }} onPointerUp={e => { if (e.clientY - dragStart.current > 48) onClose(); }}>
          <span className="h-1 w-10 rounded-full bg-surface/35" />
        </button>
        <div className="sheet-tabs md:hidden">
          {subView === "controls" ? <>
            <button aria-pressed={!practice} onClick={() => setPractice(false)}>播放</button>
            <button aria-pressed={practice} onClick={() => setPractice(true)}>练唱</button>
          </> : <span>{subView === "queue" ? "播放队列 · " + playlist.length : "添加至歌单"}</span>}
        </div>
        {coverTrack && (
          <div className="dock-track flex min-w-0 items-center gap-3 pb-2">
            <CoverImage key={coverTrack.id} cover={coverTrack.cover} name={coverTrack.name} alt=""
              className="size-[var(--dock-cover-size)] shrink-0 rounded-xl bg-surface/5 object-cover" />
            <div className="min-w-0 flex-1">
              <div title={coverTrack.name} className="truncate text-base font-semibold leading-6 text-content">
                {coverTrack.name}
              </div>
              {coverTrack.album && (
                <div title={coverTrack.album} className="truncate text-xs leading-5 text-content/55">
                  {coverTrack.album}
                </div>
              )}
              <div title={coverTrack.artists} className="truncate text-[13px] leading-5 text-content/80">
                {coverTrack.artists}
              </div>
            </div>
          </div>
        )}

        {/* 控制面板导航 */}
        <div style={{ "--tab": tab } as CSSProperties} className={tabBarClass}>
          <button
            type="button"
            onClick={() => setSubView("controls")}
            title="播放控制"
            aria-label="播放控制" aria-pressed={subView === "controls"}
            className={tabButtonClass}
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setSubView("queue")}
            title="当前播放列表"
            aria-label="当前播放列表" aria-pressed={subView === "queue"}
            className={tabButtonClass}
          >
            <ListMusic className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={addToPlaylist}
            disabled={!currentTrack}
            title="添加至歌单"
            aria-label="添加至歌单" aria-pressed={subView === "playlist"}
            className={tabButtonClass}
          >
            <ListPlus className="h-4 w-4" />
          </button>
        </div>

        <div className="dock-body relative min-h-0">
          {/* 保留控制页的自然高度，队列和歌单在同一区域内独立滚动。 */}
          <div ref={controlsRef} inert={subView !== "controls"} aria-hidden={subView !== "controls"}
            className="dock-controls subtle-scroll flex max-h-full flex-col gap-2 overflow-y-auto overscroll-contain aria-hidden:invisible [&>*]:shrink-0">
            <div className="hidden items-center justify-center gap-6 md:-mb-0.5 md:flex md:pt-0.5">
              <button type="button" aria-label="上一曲" className="p-3" onClick={() => onStep(-1)}><SkipBack size={20} fill="currentColor" /></button>
              <button type="button" disabled={!ready && !canStart} aria-label={isPlaying ? "暂停" : "播放"}
                onClick={() => canStart ? onStep(0) : togglePlayPause()}
                className="grid h-12 w-12 place-items-center rounded-full bg-action text-on-play hover:scale-105 disabled:opacity-50">
                <span className="dock-icon" key={String(isPlaying)}>
                  {isPlaying ? <Pause size={21} fill="currentColor" /> : <Play size={21} fill="currentColor" />}
                </span>
              </button>
              <button type="button" aria-label="下一曲" className="p-3" onClick={() => onStep(1)}><SkipForward size={20} fill="currentColor" /></button>
            </div>
            <div className="dock-actions mb-2 grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={onCyclePlayMode}
                aria-label={modeNames[playMode]}
                title={modeNames[playMode]}
                className="dock-action"
                data-active={playMode !== "list"}
              >
                <span className="dock-icon" key={playMode}><ModeIcon size={18} strokeWidth={1.9} /></span>
              </button>

              <button
                type="button"
                disabled={!currentTrack || favoritePending}
                onClick={async () => {
                  if (!currentTrack) return;
                  setFavoriteError(undefined);
                  const result = await onToggleFavorite(currentTrack);
                  if (result && !result.ok) {
                    setFavoriteError({ songId: currentTrack.id, userId: user?.id, message: result.message });
                  }
                }}
                aria-label={isCurrentFavorite ? "取消喜爱" : "喜爱"}
                title={isCurrentFavorite ? "已喜爱" : "喜爱"}
                className="dock-action"
                aria-pressed={isCurrentFavorite}
              >
                <Heart className={`size-[18px] ${isCurrentFavorite ? "fill-current" : ""}`} strokeWidth={1.9} />
              </button>

              <button type="button" aria-label="添加至歌单" disabled={!currentTrack}
                className="dock-action phone-add" onClick={addToPlaylist}><ListPlus size={19}/></button>
              {currentTrack && !audioUnavailable && /^\d+$/.test(currentTrack.id) ? (
                <a
                  href={`/api/download/${encodeURIComponent(currentTrack.id)}?name=${encodeURIComponent(
                    currentTrack.name
                  )}&artists=${encodeURIComponent(currentTrack.artists)}`}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="下载音频"
                  title="下载音频"
                  className="dock-action"
                >
                  <Download size={18} strokeWidth={1.9} />
                </a>
              ) : (
                <div
                  aria-label="暂无可下载音源" aria-disabled="true"
                  className="dock-action"
                >
                  <Download size={18} strokeWidth={1.9} />
                </div>
              )}
            </div>

            {favoriteError && favoriteError.songId === currentTrack?.id && favoriteError.userId === user?.id && (
              <p role="alert" className="text-center text-xs text-error-soft">{favoriteError.message}</p>
            )}

            <PracticeControls player={player} lines={lines}>
              <DockSlider label="音量调节" value={volume} onChange={onVolumeChange}
                action={volume === 0 ? "取消静音" : "静音"} onAction={handleToggleMute}
                icon={<span key={VolumeIcon.displayName} className="dock-icon"><VolumeIcon size={18} /></span>} />
            </PracticeControls>
            <BackgroundSelector background={background} onBackgroundChange={onBackgroundChange} />
          </div>

          {/* 播放队列 */}
          {subView === "queue" && (
            <div className="dock-content phone-queue-list subtle-scroll absolute inset-0 flex overscroll-contain flex-col gap-1 overflow-y-auto pr-0.5">
              {playlist.length === 0 ? (
                <p className="py-8 text-center text-xs text-content/40">播放列表为空</p>
              ) : (
                playlist.map((song, idx) => {
                  const isCur = currentTrack?.id === song.id;
                  return (
                    <button
                      key={`${song.id}-${idx}`}
                      type="button"
                      onClick={() => {
                        onSelectQueueTrack(song, idx);
                        if (window.matchMedia(phoneQuery).matches) onClose();
                      }}
                      className={`flex w-full items-center gap-3 rounded-2xl p-2 text-left transition ${
                        isCur ? "bg-surface/[0.15]" : "hover:bg-surface/[0.08]"
                      }`}
                    >
                      <CoverImage
                        cover={song.cover} name={song.name}
                        alt=""
                        className="h-9 w-9 shrink-0 rounded-lg bg-surface/10 object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <div
                          className="truncate text-xs font-semibold"
                          style={{ color: isCur ? "var(--accent-lit)" : "rgb(var(--content-rgb))" }}
                        >
                          {song.name}
                        </div>
                        <div className="truncate text-[11px] text-content/50">{song.artists}</div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          )}

          {/* 添加至歌单 */}
          {subView === "playlist" && currentTrack && (
            <div className="dock-content absolute inset-0 flex flex-col gap-2">
              <form onSubmit={handleCreateSubmit} className="flex gap-1.5">
                <input
                  type="text"
                  value={newPlName}
                  onChange={(e) => setNewPlName(e.target.value)}
                  placeholder="新建歌单并加入..."
                  className="min-w-0 flex-1 rounded-xl bg-surface/[0.07] px-3 py-2 text-xs text-content placeholder:text-content/38 outline-none focus:bg-surface/[0.12]"
                />
                <button
                  type="submit"
                  aria-label="新建并加入"
                  className="rounded-xl bg-action/90 px-2.5 text-on-catalog transition hover:bg-action"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </form>

              <div className="subtle-scroll flex min-h-0 flex-1 overscroll-contain flex-col gap-1 overflow-y-auto pr-0.5">
                {playlists.length === 0 ? (
                  <p className="py-5 text-center text-xs text-content/40">暂无歌单，可在上方新建</p>
                ) : (
                  playlists.map((pl) => {
                    const exists = pl.songs.some((s) => s.songId === currentTrack.id);
                    const justAdded = addedPlId === pl.id;
                    return (
                      <button
                        key={pl.id}
                        type="button"
                        onClick={async () => {
                          if (!await onAddTrackToPlaylist(pl.id, currentTrack)) return;
                          setAddedPlId(pl.id);
                          setTimeout(() => setAddedPlId(null), 1600);
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs text-content/85 transition hover:bg-surface/[0.10] hover:text-content"
                      >
                        <span className="truncate font-medium">{pl.name}</span>
                        <span className="shrink-0 text-[11px] text-content/45">
                          {justAdded || exists ? (
                            <Check className="h-3.5 w-3.5 text-success" />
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

      <nav aria-label="移动播放控制" className="phone-controls pointer-events-auto relative flex items-center justify-between md:hidden">
        {coverTrack && <button className="phone-song" aria-label={"打开播放页：" + coverTrack.name}
          onPointerDown={e => { miniStart.current = e.clientY; e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerUp={e => { if (miniStart.current - e.clientY > 36) { miniStart.current = -1; onClose(); onExpand(); } }}
          onClick={e => { if (!e.detail || miniStart.current !== -1) { onClose(); onExpand(); } }}>
          <CoverImage cover={coverTrack.cover} name={coverTrack.name} alt="" className="size-10 shrink-0 rounded-xl object-cover"/>
          <span className="min-w-0"><span className="block truncate text-[13px] font-semibold">{coverTrack.name}</span>
            <span className="block truncate text-xs text-content/60">{coverTrack.artists}</span></span>
        </button>}
        <button className="phone-settings" aria-label="播放设置" aria-pressed={open && subView === "controls"} onClick={() => toggleSheet("controls")}><SlidersHorizontal size={21}/></button>
        <button aria-label="上一曲" onClick={() => onStep(-1)}><SkipBack size={22} fill="currentColor"/></button>
        <button className="phone-play" disabled={currentTrack ? !player.ready : !playlist.length} aria-label={player.isPlaying ? "暂停" : "播放"}
          onClick={() => currentTrack ? player.togglePlayPause() : onExpand()}>
          {player.isPlaying ? <Pause fill="currentColor"/> : <Play fill="currentColor"/>}
        </button>
        <button aria-label="下一曲" onClick={() => onStep(1)}><SkipForward size={22} fill="currentColor"/></button>
        <button className="phone-queue" aria-label="打开队列" aria-pressed={open && subView === "queue"} onClick={() => toggleSheet("queue")}><ListMusic size={22}/></button>
      </nav>
      <div className="hidden justify-end md:flex">
        <button
          type="button"
          onClick={() => { if (!open) setSubView("controls"); onToggleOpen(); }}
          aria-expanded={open}
          aria-controls="player-dock"
          aria-label={open ? "收起控制面板" : "打开播放控制面板"}
          title={open ? "收起控制面板" : "播放控制与列表"}
          className="dock-toggle group pointer-events-auto ml-1 grid size-10 place-items-center rounded-full text-content/60 transition-colors duration-150 hover:text-content focus-visible:ring-2 focus-visible:ring-line/75 aria-expanded:text-[var(--accent-lit)]"
        >
          <span className="grid size-8 place-items-center rounded-full transition-colors duration-150 group-hover:bg-surface/10 group-aria-expanded:bg-surface/10">
            <SlidersVertical size={18} strokeWidth={1.8} aria-hidden="true" />
          </span>
        </button>
      </div>
    </div>
  );
}
