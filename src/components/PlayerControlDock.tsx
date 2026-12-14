"use client";

import { CoverImage } from "./CoverImage";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { PracticeControls, type PracticeProps } from "./PracticeControls";
import {
  Check,
  Download,
  Heart,
  ListMusic,
  ListPlus,
  Plus,
  Repeat,
  Repeat1,
  Shuffle,
  SlidersHorizontal,
  User,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { AlbumPalette } from "@/lib/client-utils";
import { getProxiedCoverUrl, makeFallbackCover } from "@/lib/client-utils";
import type { PlayMode, PlaylistRecord, SongMeta, UserProfile } from "@/types/music";

type DockSubView = "controls" | "queue" | "playlist";

interface PlayerControlDockProps extends PracticeProps {
  open: boolean;
  onToggleOpen: () => void;
  onClose: () => void;
  currentTrack: SongMeta | null;
  albumPalette: AlbumPalette;
  audioUnavailable: boolean;
  playMode: PlayMode;
  onCyclePlayMode: () => void;
  isCurrentFavorite: boolean;
  onToggleFavorite: (song: SongMeta) => Promise<void>;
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
  player, lines, onStep,
  open,
  onToggleOpen,
  onClose,
  currentTrack,
  albumPalette,
  audioUnavailable,
  playMode,
  onCyclePlayMode,
  isCurrentFavorite,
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
  const rootRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const lastNonZeroVolRef = useRef(1);

  const [subView, setView] = useState<DockSubView>("controls");
  const previousHeight = useRef(0);
  function setSubView(next: DockSubView) {
    if (next === subView) return;
    previousHeight.current = open ? panelRef.current?.offsetHeight ?? 0 : 0;
    setView(next);
  }

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel || !previousHeight.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animation = panel.animate(
      [{ height: previousHeight.current + "px" }, { height: panel.offsetHeight + "px" }],
      { duration: 260, easing: "cubic-bezier(.22,1,.36,1)" }
    );
    return () => animation.cancel();
  }, [subView]);
  const [newPlName, setNewPlName] = useState("");
  const [addedPlId, setAddedPlId] = useState<number | null>(null);

  useEffect(() => {
    if (!open) return;
    if (panelRef.current) panelRef.current.scrollTop = 0;
    const dismiss = (event: MouseEvent) => {
      if (rootRef.current && !event.composedPath().includes(rootRef.current)) onClose();
    };
    document.addEventListener("click", dismiss);
    return () => document.removeEventListener("click", dismiss);
  }, [open, onClose]);

  // 融合专辑主色调的深邃哑光卡片底色
  const [r1, g1, b1] = albumPalette.c1;
  const [r3, g3, b3] = albumPalette.c3;
  const panelBg = `linear-gradient(165deg, rgba(${Math.round(r1 * 0.22 + 12)}, ${Math.round(
    g1 * 0.22 + 10
  )}, ${Math.round(b1 * 0.22 + 18)}, 0.94) 0%, rgba(${Math.round(r3 * 0.2 + 10)}, ${Math.round(
    g3 * 0.2 + 8
  )}, ${Math.round(b3 * 0.2 + 14)}, 0.96) 100%)`;

  const volPct = Math.round(volume * 100);
  const VolumeIcon = volPct === 0 ? VolumeX : volPct < 50 ? Volume1 : Volume2;

  const handleToggleMute = () => {
    if (volume > 0) {
      lastNonZeroVolRef.current = volume;
      onVolumeChange(0);
    } else {
      onVolumeChange(lastNonZeroVolRef.current || 0.8);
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

  const coverTrack = currentTrack ?? playlist[0];
  const coverSrc = getProxiedCoverUrl(coverTrack?.cover) || makeFallbackCover(coverTrack?.name);
  const tab = subView === "controls" ? 0 : subView === "queue" ? 1 : 2;

  return (
    <div ref={rootRef} data-stop-stage-click className="pointer-events-none fixed bottom-[78px] right-5 z-[45] cursor-default md:bottom-[86px] md:right-10">
      {/* 集成控制面板卡片 */}
      <div
        ref={panelRef}
        id="player-dock"
        role="region"
        aria-label="播放控制面板"
        style={{ background: panelBg }}
        className="player-dock pointer-events-none mb-3.5 subtle-scroll flex max-h-[calc(100dvh-168px)] w-[min(324px,calc(100vw-40px))] flex-col gap-3 overflow-y-auto overscroll-contain [&>*]:shrink-0 rounded-[26px] p-4 opacity-0 shadow-[0_28px_72px_rgba(0,0,0,0.62)] backdrop-blur-2xl"
        aria-hidden={!open}
        inert={!open}
      >
        {coverTrack && (
          <div className="dock-cover">
            <img key={coverTrack.id} src={coverSrc} alt={coverTrack.name}
              title={[coverTrack.name, coverTrack.artists].filter(Boolean).join(" · ")}
              onError={event => {
                const img = event.currentTarget;
                if (!img.src.startsWith("data:")) img.src = makeFallbackCover(coverTrack.name);
              }}
              className="block h-full w-full object-cover" />
          </div>
        )}

        {/* 顶部功能视图切换条（主控 / 播放队列 / 添加至歌单 / 我的曲库） */}
        <div style={{ "--tab": tab } as CSSProperties} className="dock-tabs grid grid-cols-4 gap-1 rounded-2xl bg-white/[0.06] p-1">
          <button
            type="button"
            onClick={() => setSubView("controls")}
            title="播放控制"
            aria-label="播放控制" aria-pressed={subView === "controls"}
            className={`flex h-9 items-center justify-center rounded-xl transition ${
              subView === "controls" ? "text-white" : "text-white/50 hover:text-white/85"
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setSubView("queue")}
            title="当前播放列表"
            aria-label="当前播放列表" aria-pressed={subView === "queue"}
            className={`flex h-9 items-center justify-center rounded-xl transition ${
              subView === "queue" ? "text-white" : "text-white/50 hover:text-white/85"
            }`}
          >
            <ListMusic className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (!user) {
                onClose();
                onOpenLibraryOrAuth();
                return;
              }
              setSubView("playlist");
            }}
            disabled={!currentTrack}
            title="添加至歌单"
            aria-label="添加至歌单" aria-pressed={subView === "playlist"}
            className={`flex h-9 items-center justify-center rounded-xl transition ${
              subView === "playlist" ? "text-white" : "text-white/50 hover:text-white/85"
            }`}
          >
            <ListPlus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenLibraryOrAuth();
            }}
            title={user ? user.username : "登录 / 我的曲库"}
            aria-label="我的曲库"
            className="flex h-9 items-center justify-center rounded-xl text-white/50 transition hover:bg-white/[0.08] hover:text-white"
          >
            <User className="h-4 w-4" />
          </button>
        </div>

        {/* 子视图 1：主控制区（三联大圆角按钮 + 音量调节滑条） */}
        {subView === "controls" && (
          <div className="dock-content dock-controls flex flex-col gap-2.5">
            <PracticeControls player={player} lines={lines} onStep={onStep} canStart={!currentTrack && !!playlist.length} />
            {/* 三联大圆角功能方块：播放模式 / 喜爱 / 下载 */}
            <div className="dock-actions grid grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={onCyclePlayMode}
                aria-label={
                  playMode === "single" ? "单曲循环" : playMode === "shuffle" ? "列表随机" : "列表循环"
                }
                title={
                  playMode === "single" ? "单曲循环" : playMode === "shuffle" ? "列表随机" : "列表循环"
                }
                className={`flex h-12 items-center justify-center rounded-2xl transition active:scale-95 ${
                  playMode === "list"
                    ? "bg-white/[0.08] text-white/80 hover:bg-white/[0.14] hover:text-white"
                    : "bg-white/[0.18] text-white"
                }`}
              >
                {playMode === "single" ? (
                  <Repeat1 className="h-5 w-5" strokeWidth={1.9} />
                ) : playMode === "shuffle" ? (
                  <Shuffle className="h-5 w-5" strokeWidth={1.9} />
                ) : (
                  <Repeat className="h-5 w-5" strokeWidth={1.9} />
                )}
              </button>

              <button
                type="button"
                disabled={!currentTrack}
                onClick={() => currentTrack && onToggleFavorite(currentTrack)}
                aria-label={isCurrentFavorite ? "取消喜爱" : "喜爱"}
                title={isCurrentFavorite ? "已喜爱" : "喜爱"}
                className={`flex h-12 items-center justify-center rounded-2xl transition active:scale-95 disabled:opacity-40 ${
                  isCurrentFavorite
                    ? "bg-rose-500/30 text-rose-400 hover:bg-rose-500/40"
                    : "bg-white/[0.08] text-white/80 hover:bg-white/[0.14] hover:text-white"
                }`}
              >
                <Heart className={`h-5 w-5 ${isCurrentFavorite ? "fill-current" : ""}`} strokeWidth={1.9} />
              </button>

              {currentTrack && !audioUnavailable && /^\d+$/.test(currentTrack.id) ? (
                <a
                  href={`/api/download/${encodeURIComponent(currentTrack.id)}?name=${encodeURIComponent(
                    currentTrack.name
                  )}&artists=${encodeURIComponent(currentTrack.artists)}`}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="下载音频"
                  title="下载音频"
                  className="flex h-12 items-center justify-center rounded-2xl bg-white/[0.08] text-white/80 transition hover:bg-white/[0.14] hover:text-white active:scale-95"
                >
                  <Download className="h-5 w-5" strokeWidth={1.9} />
                </a>
              ) : (
                <div
                  aria-label="暂无可下载音源"
                  className="flex h-12 items-center justify-center rounded-2xl bg-white/[0.04] text-white/25"
                >
                  <Download className="h-5 w-5" strokeWidth={1.9} />
                </div>
              )}
            </div>

            {/* 音量控制条 */}
            <div className="dock-volume">
              <button type="button" onClick={handleToggleMute}
                aria-label={volPct === 0 ? "取消静音" : "静音"}
                className="grid h-11 w-11 shrink-0 place-items-center rounded-xl hover:text-white">
                <span key={VolumeIcon.displayName} className="dock-icon">
                  <VolumeIcon size={18} />
                </span>
              </button>
              <div className="volume-range">
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={volPct}
                  aria-label="音量调节"
                  aria-valuetext={volPct + "%"}
                  onChange={event => onVolumeChange(Number(event.target.value) / 100)}
                  onPointerDown={event => {
                    const range = event.currentTarget;
                    range.parentElement!.style.removeProperty("--pull");
                    range.parentElement!.style.removeProperty("--stretch");
                    range.setPointerCapture(event.pointerId);
                    range.dataset.dragging = "true";
                  }}
                  onLostPointerCapture={event => { delete event.currentTarget.dataset.dragging; }}
                  onPointerMove={event => {
                    const range = event.currentTarget;
                    if (!event.buttons || !range.dataset.dragging) return;
                    const { left, right, width } = range.getBoundingClientRect();
                    const overflow = event.clientX - Math.max(left, Math.min(right, event.clientX));
                    const pull = 5 * Math.tanh(overflow / 55);
                    range.parentElement!.style.setProperty("--pull", pull + "px");
                    range.parentElement!.style.setProperty("--stretch", String(1 + 2 * Math.abs(pull) / width));
                  }}
                />
                <span aria-hidden="true" className="volume-track">
                  <span className="volume-fill" style={{ transform: `scaleX(${volume})` }} />
                </span>
              </div>
              <span aria-hidden="true" className="volume-value">{volPct}%</span>
            </div>
          </div>
        )}

        {/* 子视图 2：内嵌当前播放列表 */}
        {subView === "queue" && (
          <div className="dock-content subtle-scroll flex max-h-[210px] flex-col gap-1 overflow-y-auto pr-0.5">
            {playlist.length === 0 ? (
              <p className="py-8 text-center text-xs text-white/40">播放列表为空</p>
            ) : (
              playlist.map((song, idx) => {
                const isCur = currentTrack?.id === song.id;
                return (
                  <button
                    key={`${song.id}-${idx}`}
                    type="button"
                    onClick={() => onSelectQueueTrack(song, idx)}
                    className={`flex w-full items-center gap-2.5 rounded-xl p-2 text-left transition ${
                      isCur ? "bg-white/[0.15]" : "hover:bg-white/[0.08]"
                    }`}
                  >
                    <CoverImage
                      cover={song.cover} name={song.name}
                      alt=""
                      className="h-9 w-9 shrink-0 rounded-lg bg-white/10 object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <div
                        className="truncate text-xs font-semibold"
                        style={{ color: isCur ? "var(--accent-lit)" : "#ffffff" }}
                      >
                        {song.name}
                      </div>
                      <div className="truncate text-[11px] text-white/50">{song.artists}</div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        )}

        {/* 子视图 3：内嵌添加至歌单 */}
        {subView === "playlist" && currentTrack && (
          <div className="dock-content flex flex-col gap-2">
            <form onSubmit={handleCreateSubmit} className="flex gap-1.5">
              <input
                type="text"
                value={newPlName}
                onChange={(e) => setNewPlName(e.target.value)}
                placeholder="新建歌单并加入..."
                className="min-w-0 flex-1 rounded-xl bg-white/[0.07] px-3 py-2 text-xs text-white placeholder:text-white/38 outline-none focus:bg-white/[0.12]"
              />
              <button
                type="submit"
                aria-label="新建并加入"
                className="rounded-xl bg-white/90 px-2.5 text-[#0c101a] transition hover:bg-white"
              >
                <Plus className="h-4 w-4" />
              </button>
            </form>

            <div className="subtle-scroll flex max-h-[168px] flex-col gap-1 overflow-y-auto pr-0.5">
              {playlists.length === 0 ? (
                <p className="py-5 text-center text-xs text-white/40">暂无歌单，可在上方新建</p>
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
                      className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs text-white/85 transition hover:bg-white/[0.10] hover:text-white"
                    >
                      <span className="truncate font-medium">{pl.name}</span>
                      <span className="shrink-0 text-[11px] text-white/45">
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

      {/* 右下角圆形触发按钮（打开时变为白色圆底 X，与参考图一致） */}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => { if (!open) setSubView("controls"); onToggleOpen(); }}
          aria-expanded={open}
          aria-controls="player-dock"
          aria-label={open ? "收起控制面板" : "打开播放控制面板"}
          title={open ? "收起控制面板" : "播放控制与列表"}
          className={`pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full transition duration-200 hover:scale-105 active:scale-95 ${
            open
              ? "bg-white text-[#11151e] shadow-[0_10px_28px_rgba(0,0,0,0.45)]"
              : "bg-white/[0.10] text-white/75 backdrop-blur-xl hover:bg-white/[0.18] hover:text-white"
          }`}
        >
          <span className="dock-icon" key={String(open)}>
            {open ? <X size={20} /> : <SlidersHorizontal size={18} />}
          </span>
        </button>
      </div>
    </div>
  );
}
