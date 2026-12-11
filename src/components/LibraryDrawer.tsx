"use client";

import { useState, useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import {
  X,
  Heart,
  ListMusic,
  History,
  Plus,
  Trash2,
  LogOut,
  Play,
  Settings2,
} from "lucide-react";
import type {
  FavoriteRecord,
  HistoryRecord,
  PlatformAccountInfo,
  PlaylistRecord,
  SongMeta,
  UserProfile,
} from "@/types/music";
import { formatTime, getProxiedCoverUrl, makeFallbackCover } from "@/lib/client-utils";

gsap.registerPlugin(useGSAP);

export type LibraryTab = "favorites" | "playlists" | "history";

interface LibraryDrawerProps {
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
  onToggleFavorite: (song: SongMeta) => Promise<void>;
  onCreatePlaylist: (name: string) => Promise<boolean>;
  onDeletePlaylist: (playlistId: number) => Promise<void>;
  onAddTrackToPlaylist: (playlistId: number, song: SongMeta) => Promise<void>;
  onRemoveSongFromPlaylist: (playlistId: number, songId: string) => Promise<void>;
  onClearHistory: () => Promise<void>;
}

export function LibraryDrawer({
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

  const [tab, setTab] = useState<LibraryTab>(initialTab);
  const [newPlaylistName, setNewPlaylistName] = useState("");
  const [expandedPlaylistId, setExpandedPlaylistId] = useState<number | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState("");

  useGSAP(
    () => {
      if (!panelRef.current || !backdropRef.current) return;
      if (open) {
        setTab(initialTab);
        gsap.set(rootRef.current, { pointerEvents: "auto" });
        gsap.to(backdropRef.current, { autoAlpha: 1, duration: 0.26, ease: "power2.out" });
        gsap.fromTo(
          panelRef.current,
          { xPercent: 106, autoAlpha: 0.5 },
          { xPercent: 0, autoAlpha: 1, duration: 0.4, ease: "power3.out" }
        );
      } else {
        gsap.to(backdropRef.current, { autoAlpha: 0, duration: 0.22, ease: "power2.in" });
        gsap.to(panelRef.current, {
          xPercent: 106,
          autoAlpha: 0,
          duration: 0.28,
          ease: "power2.in",
          onComplete: () => {
            if (rootRef.current) gsap.set(rootRef.current, { pointerEvents: "none" });
          },
        });
      }
    },
    { dependencies: [open, initialTab], scope: rootRef }
  );

  const showToast = (msg: string) => {
    setFeedbackMsg(msg);
    setTimeout(() => setFeedbackMsg(""), 2800);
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

  return (
    <div ref={rootRef} className="fixed inset-0 z-[80] pointer-events-none" aria-hidden={!open}>
      <div
        ref={backdropRef}
        onClick={onClose}
        className="absolute inset-0 bg-black/42 opacity-0 backdrop-blur-[5px]"
      />

      <aside
        ref={panelRef}
        className="thin-glass absolute right-4 top-4 bottom-4 flex w-[min(420px,calc(100vw-32px))] flex-col rounded-[28px] p-5 opacity-0"
      >
        {/* 顶部用户栏 */}
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          {user ? (
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-white/25 to-white/5 text-sm font-bold text-white ring-1 ring-white/20">
                {user.username.slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-base font-bold tracking-tight text-white">{user.username}</h2>
                <p className="truncate text-xs text-white/45">{user.email}</p>
              </div>
            </div>
          ) : (
            <div>
              <h2 className="text-base font-bold text-white">我的音乐库</h2>
              <p className="text-xs text-white/45">登录后解锁收藏、歌单与同步</p>
            </div>
          )}

          <div className="flex items-center gap-1">
            {user && (
              <button
                type="button"
                onClick={onLogout}
                title="退出登录"
                className="rounded-full p-2 text-white/50 transition hover:bg-white/10 hover:text-white"
              >
                <LogOut className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭曲库"
              className="rounded-full p-2 text-white/60 transition hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {!user ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
            <p className="max-w-[240px] text-sm text-white/60">
              登录 Demo-Uta 账号，管理你的喜爱歌曲、自建歌单与平台同步。
            </p>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAuth();
              }}
              className="rounded-full bg-white px-7 py-2.5 text-sm font-bold text-[#0c101a] transition hover:scale-[1.03]"
            >
              登录 / 注册
            </button>
          </div>
        ) : (
          <>
            {/* 三段式分段胶囊导航 */}
            <div className="mt-3.5 grid grid-cols-3 rounded-2xl bg-white/[0.06] p-1 text-xs font-medium">
              <button
                type="button"
                onClick={() => setTab("favorites")}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 transition ${
                  tab === "favorites" ? "bg-white/16 text-white shadow-sm" : "text-white/55 hover:text-white"
                }`}
              >
                <Heart className="h-3.5 w-3.5" />
                <span>喜爱 {favorites.length}</span>
              </button>
              <button
                type="button"
                onClick={() => setTab("playlists")}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 transition ${
                  tab === "playlists" ? "bg-white/16 text-white shadow-sm" : "text-white/55 hover:text-white"
                }`}
              >
                <ListMusic className="h-3.5 w-3.5" />
                <span>歌单 {playlists.length}</span>
              </button>
              <button
                type="button"
                onClick={() => setTab("history")}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 transition ${
                  tab === "history" ? "bg-white/16 text-white shadow-sm" : "text-white/55 hover:text-white"
                }`}
              >
                <History className="h-3.5 w-3.5" />
                <span>历史 {history.length}</span>
              </button>
            </div>

            {feedbackMsg && (
              <div className="mt-2 rounded-xl bg-white/12 px-3 py-1.5 text-xs text-white/95">
                {feedbackMsg}
              </div>
            )}

            <div className="subtle-scroll mt-3 flex-1 overflow-y-auto pr-1">
              {tab === "favorites" && (
                <div className="flex flex-col gap-1">
                  {favorites.length === 0 ? (
                    <p className="py-14 text-center text-sm text-white/40">暂无喜爱曲目</p>
                  ) : (
                    favorites.map((fav, idx) => {
                      const queue = favorites.map(toSongMeta);
                      return (
                        <div
                          key={fav.id}
                          className="group flex items-center gap-3 rounded-2xl p-2 transition hover:bg-white/[0.08]"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onPlaySong(queue[idx], queue, idx);
                              onClose();
                            }}
                            className="flex min-w-0 flex-1 items-center gap-3 text-left"
                          >
                            <img
                              src={getProxiedCoverUrl(fav.cover) || makeFallbackCover(fav.name)}
                              alt={fav.name}
                              className="h-11 w-11 shrink-0 rounded-xl bg-white/10 object-cover"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-sm font-semibold text-white">{fav.name}</div>
                              <div className="truncate text-xs text-white/55">{fav.artists}</div>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleFavorite(queue[idx])}
                            title="取消喜爱"
                            className="rounded-full p-2 text-rose-300/80 transition hover:scale-110 hover:text-rose-300"
                          >
                            <Heart className="h-4 w-4 fill-current" />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {tab === "playlists" && (
                <div className="flex flex-col gap-3">
                  <form onSubmit={handleCreatePlaylist} className="flex gap-2">
                    <input
                      type="text"
                      value={newPlaylistName}
                      onChange={(e) => setNewPlaylistName(e.target.value)}
                      placeholder="新建歌单..."
                      className="min-w-0 flex-1 rounded-xl border border-white/12 bg-white/[0.06] px-3.5 py-2 text-sm text-white placeholder:text-white/38 outline-none focus:border-white/35"
                    />
                    <button
                      type="submit"
                      className="flex items-center gap-1 rounded-xl bg-white/90 px-3.5 py-2 text-xs font-bold text-[#0c101a] transition hover:bg-white"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>新建</span>
                    </button>
                  </form>

                  {playlists.length === 0 ? (
                    <p className="py-12 text-center text-sm text-white/40">暂无歌单</p>
                  ) : (
                    playlists.map((pl) => {
                      const isExpanded = expandedPlaylistId === pl.id;
                      const queue = pl.songs.map(toSongMeta);
                      return (
                        <div key={pl.id} className="rounded-2xl border border-white/[0.08] bg-white/[0.035] p-3">
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setExpandedPlaylistId(isExpanded ? null : pl.id)}
                              className="flex min-w-0 flex-1 items-center gap-3 text-left"
                            >
                              <img
                                src={getProxiedCoverUrl(pl.cover) || makeFallbackCover(pl.name)}
                                alt={pl.name}
                                className="h-11 w-11 shrink-0 rounded-xl bg-white/10 object-cover"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-sm font-semibold text-white">{pl.name}</div>
                                <div className="text-xs text-white/50">{pl.songs.length} 首歌曲</div>
                              </div>
                            </button>

                            <div className="flex items-center gap-1">
                              {currentTrack && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await onAddTrackToPlaylist(pl.id, currentTrack);
                                    showToast(`已加入「${pl.name}」`);
                                  }}
                                  className="rounded-full px-2.5 py-1 text-xs text-white/75 transition hover:bg-white/12 hover:text-white"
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
                                  className="rounded-full p-2 text-white/75 transition hover:scale-110 hover:text-white"
                                >
                                  <Play className="h-4 w-4 fill-current" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onDeletePlaylist(pl.id)}
                                title="删除歌单"
                                className="rounded-full p-2 text-white/40 transition hover:text-rose-300"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="mt-2.5 flex flex-col gap-1 border-t border-white/10 pt-2">
                              {pl.songs.length === 0 ? (
                                <p className="py-3 text-center text-xs text-white/40">歌单内暂无歌曲</p>
                              ) : (
                                pl.songs.map((ps, sIdx) => (
                                  <div
                                    key={ps.id}
                                    className="flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 hover:bg-white/[0.07]"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onPlaySong(queue[sIdx], queue, sIdx);
                                        onClose();
                                      }}
                                      className="min-w-0 flex-1 text-left"
                                    >
                                      <div className="truncate text-xs font-medium text-white">{ps.name}</div>
                                      <div className="truncate text-[11px] text-white/50">{ps.artists}</div>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onRemoveSongFromPlaylist(pl.id, ps.songId)}
                                      className="p-1 text-white/35 hover:text-rose-300"
                                    >
                                      <X className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                ))
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {tab === "history" && (
                <div className="flex flex-col gap-1">
                  {history.length > 0 && (
                    <div className="mb-1 flex justify-end">
                      <button
                        type="button"
                        onClick={onClearHistory}
                        className="text-xs text-white/45 transition hover:text-white"
                      >
                        清空历史
                      </button>
                    </div>
                  )}
                  {history.length === 0 ? (
                    <p className="py-14 text-center text-sm text-white/40">暂无播放历史</p>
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
                          className="flex w-full items-center gap-3 rounded-2xl p-2 text-left transition hover:bg-white/[0.08]"
                        >
                          <img
                            src={getProxiedCoverUrl(item.cover) || makeFallbackCover(item.name)}
                            alt={item.name}
                            className="h-11 w-11 shrink-0 rounded-xl bg-white/10 object-cover"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-semibold text-white">{item.name}</div>
                            <div className="truncate text-xs text-white/55">{item.artists}</div>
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

            {/* 底部低调音源同步入口（已完成至少一个平台登录后视觉弱化） */}
            <div className="mt-3 border-t border-white/10 pt-3">
              <button
                type="button"
                onClick={onOpenSyncModal}
                className={`flex w-full items-center justify-between rounded-2xl px-3.5 py-2.5 text-xs transition ${
                  hasConnectedPlatform
                    ? "text-white/45 hover:bg-white/[0.06] hover:text-white/80"
                    : "border border-white/12 bg-white/[0.05] text-white/80 hover:bg-white/[0.10]"
                }`}
              >
                <span className="flex items-center gap-2">
                  <Settings2 className="h-3.5 w-3.5" />
                  <span>音源与账号同步</span>
                </span>
                <span className="flex items-center gap-1.5 text-[11px]">
                  {hasConnectedPlatform ? (
                    <>
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400/75" />
                      <span>已连接 {platformAccounts.length} 平台</span>
                    </>
                  ) : (
                    <span className="text-white/55">去登录</span>
                  )}
                </span>
              </button>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
