"use client";

import { LibrarySync, LibrarySyncStatus } from "./LibrarySync";
import { ConfirmLibraryAction } from "./ConfirmLibraryAction";
import type { LibraryActionResult, useLibrary } from "@/hooks/useLibrary";
import { CoverImage } from "./CoverImage";
import { useCallback, useEffect, useState, useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import {
  X,
  Heart,
  Plus,
  Trash2,
  LogOut,
  Play,
  Settings2,
  ChevronRight,
} from "lucide-react";
import type {
  FavoriteRecord,
  HistoryRecord,
  PlatformAccountInfo,
  PlaylistRecord,
  SongMeta,
  UserProfile,
} from "@/types/music";
import { formatTime, getProxiedCoverUrl } from "@/lib/client-utils";

gsap.registerPlugin(useGSAP);

export type LibraryTab = "favorites" | "playlists" | "history";

interface LibraryDrawerProps {
  sync: ReturnType<typeof useLibrary>;
  open: boolean;
  initialTab: LibraryTab;
  user: UserProfile | null;
  favorites: FavoriteRecord[];
  playlists: PlaylistRecord[];
  history: HistoryRecord[];
  platformAccounts: PlatformAccountInfo[];
  currentTrack: SongMeta | null;
  onClose: () => void;
  onOpenAuth: () => void;
  onOpenSyncModal: () => void;
  onLogout: () => void;
  onPlaySong: (song: SongMeta, queue: SongMeta[], index: number) => void;
  onToggleFavorite: (song: SongMeta) => Promise<LibraryActionResult | undefined>;
  onCreatePlaylist: (name: string) => Promise<boolean>;
  onDeletePlaylist: (playlistId: number) => Promise<LibraryActionResult>;
  onAddTrackToPlaylist: (playlistId: number, song: SongMeta) => Promise<boolean>;
  onRemoveSongFromPlaylist: ReturnType<typeof useLibrary>["handleRemoveSongFromPlaylist"];
  onClearHistory: () => Promise<LibraryActionResult>;
}

type Confirmation = { userId: number; trigger: HTMLButtonElement } & (
  { type: "history" } | { type: "playlist"; playlist: PlaylistRecord }
);

export function LibraryDrawer({
  sync,
  open,
  initialTab,
  user,
  favorites,
  playlists,
  history,
  platformAccounts,
  currentTrack,
  onClose,
  onOpenAuth,
  onOpenSyncModal,
  onLogout,
  onPlaySong,
  onToggleFavorite,
  onCreatePlaylist,
  onDeletePlaylist,
  onAddTrackToPlaylist,
  onRemoveSongFromPlaylist,
  onClearHistory,
}: LibraryDrawerProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const focusFallback = useCallback(() => closeRef.current, []);

  const [tab, setTab] = useState<LibraryTab>(initialTab);
  const [newPlaylistName, setNewPlaylistName] = useState("");
  const [expandedPlaylistId, setExpandedPlaylistId] = useState<number | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState("");
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const userId = user?.id;
  const activeConfirmation = open && confirmation?.userId === userId ? confirmation : null;

  useEffect(() => {
    if (!open || confirmation?.userId !== userId) setConfirmation(null);
  }, [open, userId, confirmation]);
  useEffect(() => () => {
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
  }, []);

  useGSAP(
    () => {
      if (!panelRef.current || !backdropRef.current) return;
      if (open) {
        setTab(initialTab);
        gsap.to(backdropRef.current, { autoAlpha: 1, duration: 0.28, ease: "power2.out" });
        gsap.fromTo(
          panelRef.current,
          { xPercent: 100, autoAlpha: 0.92 },
          { xPercent: 0, autoAlpha: 1, duration: 0.44, ease: "power3.out" }
        );
      } else {
        gsap.to(backdropRef.current, { autoAlpha: 0, duration: 0.24, ease: "power2.in" });
        gsap.to(panelRef.current, {
          xPercent: 100,
          autoAlpha: 0.8,
          duration: 0.3,
          ease: "power2.in",
        });
      }
    },
    { dependencies: [open, initialTab], scope: rootRef }
  );

  const showToast = (msg: string) => {
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    setFeedbackMsg(msg);
    feedbackTimer.current = setTimeout(() => setFeedbackMsg(""), 4000);
  };

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newPlaylistName.trim();
    if (!trimmed) return;
    const ok = await onCreatePlaylist(trimmed);
    if (ok) {
      setNewPlaylistName("");
      showToast(`已创建歌单「${trimmed}」`);
    }
  };

  const toSongMeta = (r: {
    songId: string;
    name: string;
    artists: string;
    album: string;
    cover: string;
    duration: number;
  }): SongMeta => ({
    id: r.songId,
    name: r.name,
    artists: r.artists,
    album: r.album,
    cover: r.cover,
    coverProxy: r.cover ? getProxiedCoverUrl(r.cover) : "",
    duration: r.duration,
    source: r.songId.startsWith("qq:") ? "qq" : "netease",
  });

  const hasConnectedPlatform = platformAccounts.length > 0;
  const userId = user?.id;
  const [avatar, setAvatar] = useState<{ userId: number; url: string }>();
  useEffect(() => {
    if (!open || userId === undefined || avatar?.userId === userId) return;
    let active = true;
    import("@winkfold/avatars/doodles").then(({ renderDoodlesDataUri }) => {
      if (!active) return;
      setAvatar({ userId, url: renderDoodlesDataUri({
        name: `demo-uta:${userId}`,
        size: 40,
        shape: "circle",
        motion: "off",
        colors: ["#c9aa7c", "#bd9294", "#d4af98", "#bda496"],
      }) });
    }).catch(() => {});
    return () => { active = false; };
  }, [avatar?.userId, open, userId]);

  return (
    <div ref={rootRef} className="fixed inset-0 z-[80] pointer-events-none" inert={!open} style={{pointerEvents:open ? "auto" : "none"}} aria-hidden={!open}>
      {/* 柔和暗幕遮罩 */}
      <div
        ref={backdropRef}
        onClick={onClose}
        className="absolute inset-0 bg-black/52 opacity-0 transition-opacity"
      />

      {/* 宽适哑光深曜石全高侧边栏（对标 Apple Music / Linear 编辑风留白） */}
      <aside
        ref={panelRef}
        className="absolute right-0 top-0 bottom-0 flex w-[min(520px,92vw)] flex-col bg-[#11151e] shadow-[-28px_0_72px_rgba(0,0,0,0.62)] opacity-0"
      >
        {/* 顶部极简标题栏（用户信息已整合至最下方栏位） */}
        <div className="flex items-center justify-between px-8 pb-5 pt-7">
          <h2 className="text-xl font-bold tracking-tight text-white">音乐库</h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="关闭曲库"
            className="flex h-10 w-10 items-center justify-center rounded-full text-white/55 transition hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {!user ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-6 px-10 text-center">
            <p className="max-w-[280px] text-[15px] leading-relaxed text-white/55">
              登录 Demo-Uta 账号，随时同步你的喜爱曲目、自建歌单与历史记录。
            </p>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAuth();
              }}
              className="rounded-full bg-white px-8 py-3 text-sm font-bold text-[#0c101a] transition hover:scale-[1.03]"
            >
              登录 / 注册
            </button>
          </div>
        ) : (
          <>
            {/* 现代编辑风下划线导航栏（宽裕字距与清晰层级） */}
            <nav className="flex items-center gap-8 border-b border-white/[0.07] px-8">
              {(
                [
                  { id: "favorites", label: "喜爱", count: favorites.length },
                  { id: "playlists", label: "歌单", count: playlists.length },
                  { id: "history", label: "历史", count: history.length },
                ] as const
              ).map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`relative flex items-baseline gap-1.5 pb-4 text-[15px] font-semibold transition ${
                      active ? "text-white" : "text-white/45 hover:text-white/80"
                    }`}
                  >
                    <span>{item.label}</span>
                    <span className={`text-xs font-normal ${active ? "text-white/60" : "text-white/30"}`}>
                      {item.count}
                    </span>
                    {active && (
                      <span className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full bg-white" />
                    )}
                  </button>
                );
              })}
            </nav>

            {feedbackMsg && (
              <div role="status" className="mx-8 mt-5 rounded-2xl bg-white/[0.08] px-4 py-2.5 text-xs font-medium text-white/95">
                {feedbackMsg}
              </div>
            )}

            {/* 主滚动列表区：大留白、大封面、舒适行高 */}
            <div className="subtle-scroll flex-1 overflow-y-auto px-6 py-6">
              {/* 1. 喜爱 */}
              {tab === "favorites" && (
                <div className="flex flex-col gap-2.5">
                  {favorites.length === 0 ? (
                    <p className="py-20 text-center text-sm text-white/35">暂无喜爱曲目</p>
                  ) : (
                    favorites.map((fav, idx) => {
                      const queue = favorites.map(toSongMeta);
                      return (
                        <div
                          key={fav.id}
                          className="group flex items-center gap-4 rounded-2xl px-3.5 py-3 transition hover:bg-white/[0.06]"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onPlaySong(queue[idx], queue, idx);
                              onClose();
                            }}
                            className="flex min-w-0 flex-1 items-center gap-4 text-left"
                          >
                            <CoverImage
                              cover={fav.cover} name={fav.name}
                              alt={fav.name}
                              className="h-14 w-14 shrink-0 rounded-2xl bg-white/[0.06] object-cover shadow-md"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-[15px] font-semibold leading-snug text-white">
                                {fav.name}
                              </div>
                              <div className="mt-1 truncate text-[13px] text-white/50">{fav.artists}</div>
                            </div>
                          </button>
                          <button
                            type="button"
                            disabled={sync.pendingActions.has("favorite:" + fav.songId)}
                            onClick={async () => {
                              const result = await onToggleFavorite(queue[idx]);
                              if (result) showToast(result.ok ? "已取消喜爱" : result.message);
                            }}
                            title="取消喜爱"
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-rose-400/85 transition hover:scale-110 hover:bg-white/[0.06] hover:text-rose-400"
                          >
                            <Heart className="h-[18px] w-[18px] fill-current" />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* 2. 歌单 */}
              {tab === "playlists" && (
                <div className="flex flex-col gap-5 px-2">
                  <form onSubmit={handleCreatePlaylist} className="flex items-center gap-2.5">
                    <input
                      type="text"
                      value={newPlaylistName}
                      onChange={(e) => setNewPlaylistName(e.target.value)}
                      placeholder="新建歌单名称..."
                      className="h-12 min-w-0 flex-1 rounded-2xl bg-white/[0.06] px-4 text-sm text-white placeholder:text-white/35 outline-none transition focus:bg-white/[0.10]"
                    />
                    <button
                      type="submit"
                      className="flex h-12 shrink-0 items-center gap-1.5 rounded-2xl bg-white px-5 text-sm font-bold text-[#0c101a] transition hover:scale-[1.02]"
                    >
                      <Plus className="h-4 w-4" />
                      <span>新建</span>
                    </button>
                  </form>

                  {playlists.length === 0 ? (
                    <p className="py-16 text-center text-sm text-white/35">暂无歌单</p>
                  ) : (
                    <div className="flex flex-col gap-3.5">
                      {playlists.map((pl) => {
                        const isExpanded = expandedPlaylistId === pl.id;
                        const queue = pl.songs.map(toSongMeta);
                        return (
                          <div
                            key={pl.id}
                            className="rounded-3xl bg-white/[0.04] p-4 transition hover:bg-white/[0.06]"
                          >
                            <div className="flex items-center justify-between gap-3">
                              <button
                                type="button"
                                onClick={() => setExpandedPlaylistId(isExpanded ? null : pl.id)}
                                className="flex min-w-0 flex-1 items-center gap-4 text-left"
                              >
                                <CoverImage
                                  cover={pl.cover} name={pl.name}
                                  alt={pl.name}
                                  className="h-16 w-16 shrink-0 rounded-2xl bg-white/[0.08] object-cover shadow-md"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="truncate text-[15px] font-bold leading-snug text-white">
                                    {pl.name}
                                  </div>
                                  <div className="mt-1.5 text-[13px] text-white/45">
                                    {pl.songs.length} 首歌曲
                                  </div>
                                </div>
                              </button>

                              <div className="flex items-center gap-1.5">
                                {currentTrack && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      if (!await onAddTrackToPlaylist(pl.id, currentTrack)) return;
                                      showToast(`已加入「${pl.name}」`);
                                    }}
                                    className="rounded-full bg-white/[0.07] px-3 py-1.5 text-xs font-medium text-white/80 transition hover:bg-white/[0.15] hover:text-white"
                                  >
                                    + 当前
                                  </button>
                                )}
                                {queue.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onPlaySong(queue[0], queue, 0);
                                      onClose();
                                    }}
                                    title="播放歌单"
                                    className="flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.08] text-white transition hover:scale-105 hover:bg-white/[0.16]"
                                  >
                                    <Play className="h-4 w-4 translate-x-[1px] fill-current" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                   disabled={sync.pendingActions.has("playlist:" + pl.id)}
                                   onClick={event => setConfirmation({ type: "playlist", playlist: pl, userId: user.id, trigger: event.currentTarget })}
                                  title="删除歌单"
                                   aria-label={`删除歌单「${pl.name}」`}
                                  className="flex h-10 w-10 items-center justify-center rounded-full text-white/35 transition hover:bg-white/[0.08] hover:text-rose-300"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            </div>

                            {isExpanded && (
                              <div className="mt-4 flex flex-col gap-1.5 border-t border-white/[0.07] pt-3">
                                {pl.songs.length === 0 ? (
                                  <p className="py-5 text-center text-xs text-white/35">歌单内暂无歌曲</p>
                                ) : (
                                  pl.songs.map((ps, sIdx) => (
                                    <div
                                      key={ps.id}
                                      className="flex items-center justify-between gap-3 rounded-2xl px-3 py-2.5 transition hover:bg-white/[0.06]"
                                    >
                                      <button
                                        type="button"
                                        onClick={() => {
                                          onPlaySong(queue[sIdx], queue, sIdx);
                                          onClose();
                                        }}
                                        className="min-w-0 flex-1 text-left"
                                      >
                                        <div className="truncate text-sm font-medium text-white">{ps.name}</div>
                                        <div className="mt-0.5 truncate text-xs text-white/45">{ps.artists}</div>
                                      </button>
                                      <button
                                        type="button"
                                          disabled={sync.pendingActions.has(`playlist-song:${pl.id}:${ps.songId}`)}
                                          aria-label={`移除「${ps.name}」`}
                                          onClick={async () => {
                                            const result = await onRemoveSongFromPlaylist(pl.id, ps.songId);
                                            showToast(result.ok ? `${result.hidden ? "已隐藏" : "已移除"}「${ps.name}」` : result.message);
                                          }}
                                          className="rounded-full p-2 text-white/35 transition hover:bg-white/[0.08] hover:text-rose-300 disabled:opacity-50"
                                      >
                                        <X className="h-4 w-4" />
                                      </button>
                                    </div>
                                  ))
                                )}
                                {!!pl.hiddenSongs?.length && (
                                  <details className="px-3 py-2 text-xs text-white/70">
                                    <summary className="cursor-pointer">已隐藏 {pl.hiddenSongs.length} 首歌曲</summary>
                                    {pl.hiddenSongs.map(song => (
                                      <div key={song.id} className="flex items-center justify-between gap-3 py-1">
                                        <span className="truncate">{song.name}</span>
                                        <button type="button" aria-label={`恢复「${song.name}」`}
                                          disabled={sync.pendingActions.has(`playlist-song:${pl.id}:${song.songId}`)}
                                          className="min-h-10 shrink-0 rounded-full bg-white/10 px-3 disabled:opacity-50"
                                          onClick={async () => {
                                            const result = await sync.restorePlaylistSong(pl.id, song.songId);
                                            showToast(result.ok ? `已恢复「${song.name}」` : result.message);
                                          }}>
                                          恢复
                                        </button>
                                      </div>
                                    ))}
                                  </details>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* 3. 播放历史 */}
              {tab === "history" && (
                <div className="flex flex-col gap-2.5">
                  {history.length > 0 && (
                    <div className="mb-1 flex justify-end px-2">
                      <button
                        type="button"
                         disabled={sync.pendingActions.has("clear-history")}
                         onClick={event => setConfirmation({ type: "history", userId: user.id, trigger: event.currentTarget })}
                        className="rounded-full px-3 py-1 text-xs text-white/45 transition hover:bg-white/[0.07] hover:text-white"
                      >
                        清空历史
                      </button>
                    </div>
                  )}
                  {history.length === 0 ? (
                    <p className="py-20 text-center text-sm text-white/35">暂无播放历史</p>
                  ) : (
                    history.map((item, idx) => {
                      const queue = history.map(toSongMeta);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            onPlaySong(queue[idx], queue, idx);
                            onClose();
                          }}
                          className="flex w-full items-center gap-4 rounded-2xl px-3.5 py-3 text-left transition hover:bg-white/[0.06]"
                        >
                          <CoverImage
                            cover={item.cover} name={item.name}
                            alt={item.name}
                            className="h-14 w-14 shrink-0 rounded-2xl bg-white/[0.06] object-cover shadow-md"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[15px] font-semibold leading-snug text-white">
                              {item.name}
                            </div>
                            <div className="mt-1 truncate text-[13px] text-white/50">{item.artists}</div>
                          </div>
                          <span className="shrink-0 text-xs text-white/40">
                            {formatTime(item.duration / 1000)}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            {open && <LibrarySync key={user.id} email={user.email} sync={sync} />}
            {/* 最下方整合栏：左侧用户信息，右侧连接平台 */}
            <div className="flex shrink-0 items-center justify-between gap-2 border-t border-white/[0.07] px-4 py-4 sm:gap-3 sm:px-7">
              <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
                {avatar?.userId === user.id ? (
                  <img src={avatar.url} alt="" width={40} height={40} className="h-10 w-10 shrink-0 rounded-full bg-white/10" />
                ) : (
                  <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/10 text-sm font-bold text-white">
                    {user.username.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 max-[359px]:grid max-[359px]:grid-cols-[minmax(0,1fr)_auto] min-[380px]:flex-nowrap">
                    <span className="min-w-0 max-w-full truncate text-sm font-semibold text-white" title={user.username}>{user.username}</span>
                    <div className="flex min-w-0 max-w-full items-center gap-1 max-[359px]:contents min-[380px]:shrink-0">
                      <LibrarySyncStatus sync={sync} />
                      <button
                        type="button"
                        onClick={onLogout}
                        title="退出登录"
                        aria-label="退出登录"
                        className="shrink-0 rounded-full p-1 text-white/35 transition hover:bg-white/[0.08] hover:text-white"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="truncate text-[11px] text-white/40">{user.email}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={onOpenSyncModal}
                className={`flex shrink-0 items-center gap-1.5 rounded-full px-2 py-2 text-xs transition sm:px-3.5 ${
                  hasConnectedPlatform
                    ? "text-white/45 hover:bg-white/[0.06] hover:text-white/85"
                    : "bg-white/[0.08] text-white/80 hover:bg-white/[0.14]"
                }`}
              >
                <Settings2 className="h-3.5 w-3.5" />
                {hasConnectedPlatform ? (
                  <>
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400/80" />
                    <span>已连 {platformAccounts.length} 平台</span>
                  </>
                ) : (
                  <>
                    <span>连接平台</span>
                    <ChevronRight className="h-3.5 w-3.5 text-white/45" />
                  </>
                )}
              </button>
            </div>
          </>
        )}
      </aside>
      {activeConfirmation && (
        <ConfirmLibraryAction
          title={activeConfirmation.type === "playlist" ? `删除歌单「${activeConfirmation.playlist.name}」？` : "清空播放历史？"}
          description={activeConfirmation.type === "playlist"
            ? "从 Demo-Uta 曲库删除这张歌单。同一账号的其他设备也会同步删除。" + (activeConfirmation.playlist.origin?.platform === "netease" || activeConfirmation.playlist.origin?.platform === "qq"
              ? "原平台歌单会保留。后续同步会跳过它，直到你在音源与账号同步中主动重新导入。"
              : "")
            : "清空 Demo-Uta 的全部播放历史。此操作会同步到同一账号的其他设备，清空后无法恢复。"}
          actionLabel={activeConfirmation.type === "playlist" ? "删除歌单" : "清空历史"}
          trigger={activeConfirmation.trigger}
          focusFallback={focusFallback}
          onConfirm={() => activeConfirmation.type === "playlist"
            ? onDeletePlaylist(activeConfirmation.playlist.id)
            : onClearHistory()}
          onSuccess={() => {
            showToast(activeConfirmation.type === "playlist" ? "已删除歌单" : "已清空播放历史");
            setConfirmation(null);
          }}
          onClose={() => setConfirmation(null)}
        />
      )}
    </div>
  );
}
