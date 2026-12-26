import { preferenceStorage } from "../platform/preferences.ts";
import { useEffect, useMemo, useState } from "react";
import { User, ArrowDownUp, Check, Ellipsis, Pin, PinOff, Play, Shuffle, Trash2, ChevronRight, Clock3, Heart, Plus, Settings2, X } from "lucide-react";
import type { useLibrary } from "@/hooks/useLibrary";
import type { PlaylistRecord, SongMeta, UserProfile } from "@/types/music";
import { historyToSongMeta } from "@/lib/home-songs";
import { orderPlaylists, playlistOrders, readPlaylistPreferences, type PlaylistPreferences } from "@/lib/playlist-order";
import { PlaylistMenu } from "./PlaylistMenu";
import { CoverImage } from "./CoverImage";
import { LibrarySync, LibrarySyncStatus } from "./LibrarySync";

export function playlistSource(playlist: PlaylistRecord) {
  if (playlist.origin?.platform === "netease") return "网易云音乐";
  if (playlist.origin?.platform === "qq") return "QQ 音乐";
  return "";
}

export function PlaylistCover({ playlist }: { playlist: PlaylistRecord }) {
  const covers: string[] = [];
  if (playlist.cover) {
    covers.push(playlist.cover);
  } else {
    for (const song of playlist.songs) {
      if (song.cover && !covers.includes(song.cover)) covers.push(song.cover);
      if (covers.length === 4) break;
    }
  }
  if (covers.length < 4) {
    return <CoverImage cover={covers[0]} name={playlist.name} alt="" loading="lazy" className="size-full object-cover" />;
  }
  return (
    <span className="grid size-full grid-cols-2 grid-rows-2">
      {covers.map(cover => (
        <CoverImage key={cover} cover={cover} name={playlist.name} alt="" loading="lazy" className="size-full object-cover" />
      ))}
    </span>
  );
}

export function Avatar({ user }: { user: UserProfile }) {
  const userId = user.id;
  const [avatar, setAvatar] = useState<{ userId: number; url: string }>();
  useEffect(() => {
    if (avatar?.userId === userId) return;
    let active = true;
    import("@winkfold/avatars/doodles").then(({ renderDoodlesDataUri }) => {
      if (!active) return;
      setAvatar({ userId, url: renderDoodlesDataUri({
        name: `demo-uta:${userId}`,
        size: 56,
        shape: "circle",
        motion: "off",
        colors: ["#c9aa7c", "#bd9294", "#d4af98", "#bda496"],
      }) });
    }).catch(() => {});
    return () => { active = false; };
  }, [avatar?.userId, userId]);

  return avatar?.userId === userId
    ? <img src={avatar.url} alt="" className="size-14 shrink-0 rounded-full" />
    : <span className="grid size-14 shrink-0 place-items-center rounded-full bg-surface/10">{user.username.slice(0, 1).toUpperCase()}</span>;
}

export function GuestProfile({ onLogin }: { onLogin: () => void }) {
  return (
    <button className="flex w-full min-w-0 items-center gap-3 rounded-2xl pl-1 text-left sm:pl-2" onClick={onLogin}>
      <span className="grid size-14 shrink-0 place-items-center rounded-full bg-surface/10 text-content/75">
        <User size={24} strokeWidth={1.6} />
      </span>
      <span>
        <span className="block text-xl font-bold">未登录</span>
        <span className="text-xs text-content/55"><span className="text-[var(--accent-lit)]">点击登录</span>，同步曲库</span>
      </span>
    </button>
  );
}

export function LibraryProfile({ user, sync }: { user: UserProfile; sync: OverviewProps["sync"] }) {
  return (
    <header className="flex min-w-0 flex-1 items-center gap-3 pl-1 sm:pl-2">
      <Avatar user={user} />
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-3">
          <h2 className="truncate text-xl font-bold" title={user.username}>{user.username}</h2>
          <LibrarySyncStatus sync={sync} />
        </div>
        {user.username !== user.email && <p className="truncate text-xs text-content/50">{user.email}</p>}
      </div>
    </header>
  );
}

interface OverviewProps {
  user: UserProfile | null;
  guestHistoryCount: number;
  onLogin: (resume?: () => void) => void;
  sync: ReturnType<typeof useLibrary>;
  creating: boolean;
  setCreating: (value: boolean) => void;
  onOpenSyncModal: () => void;
  onPlayQueue: (queue: SongMeta[], mode: "list" | "shuffle") => void;
  onDelete: (playlist: PlaylistRecord, trigger: HTMLButtonElement) => void;
  onNavigate: (page: "favorites" | "history" | number, trigger: HTMLButtonElement) => void;
  showToast: (message: string) => void;
}

export function LibraryOverview({
  user, sync, guestHistoryCount, onLogin, creating, setCreating, onOpenSyncModal, onNavigate, onPlayQueue, onDelete, showToast,
}: OverviewProps) {
  const storageKey = `demo-uta:playlist-order:${user?.id ?? "guest"}`;
  const [preferences, setPreferences] = useState(() => readPlaylistPreferences(storageKey));
  const playlists = useMemo(() => orderPlaylists(sync.playlists, preferences), [sync.playlists, preferences]);

  function requireUser(action: () => void) {
    if (user) action();
    else onLogin(action);
  }

  function save(next: PlaylistPreferences) {
    setPreferences(next);
    try {
      preferenceStorage().setItem(storageKey, JSON.stringify(next));
    } catch {
      showToast("浏览器无法保存偏好，本次打开期间有效");
    }
  }

  function togglePin(id: number) {
    const available = new Set(sync.playlists.map(item => item.id));
    const pinned = preferences.pinned.filter(item => item !== id && available.has(item));
    if (!preferences.pinned.includes(id)) pinned.unshift(id);
    save({ ...preferences, pinned });
  }

  const [saving, setSaving] = useState(false);
  const count = sync.platformAccounts.length;

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name")).trim();
    if (!name || saving) return;
    setSaving(true);
    try {
      if (await sync.createPlaylist(name)) {
        setCreating(false);
        showToast(`已创建歌单「${name}」`);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="px-5 pb-10 sm:px-8">
      <div className="-mx-5 mt-4 sm:-mx-8">{user && <LibrarySync sync={sync} email={user.email} />}</div>
      <button className="library-link" onClick={() => requireUser(onOpenSyncModal)}>
        <Settings2 size={18} />音源与账号同步
        <span className="ml-auto text-xs text-content/55">{count ? `已连接 ${count} 个平台` : "连接平台"}</span>
        <ChevronRight size={16} />
      </button>
      <div className="mb-6 mt-3 grid grid-cols-2 gap-3">
        <button className="library-shortcut" onClick={({ currentTarget }) => requireUser(() => onNavigate("favorites", currentTarget))}>
          <Heart size={18} className="text-error" />
          喜爱
          {user && <span className="text-xs tabular-nums text-content/55">{sync.favorites.length}<span className="max-[399px]:sr-only"> 首</span></span>}
        </button>
        <button className="library-shortcut" onClick={event => onNavigate("history", event.currentTarget)}>
          <Clock3 size={18} className="text-[var(--accent-lit)]" />
          最近播放
          <span className="text-xs tabular-nums text-content/55">{user ? sync.history.length : guestHistoryCount}<span className="max-[399px]:sr-only"> 首</span></span>
        </button>
      </div>
      <div className="mb-3 flex items-center gap-2">
        <h3 className="font-semibold">我的歌单</h3>
        {user && <span className="text-xs text-content/50">{sync.playlists.length}</span>}
        {user && <PlaylistMenu className="relative ml-auto" label={`歌单排序：${playlistOrders[preferences.order]}`} icon={<ArrowDownUp size={17} />}>
          {() => (Object.keys(playlistOrders) as PlaylistPreferences["order"][]).map(order => (
            <button key={order} aria-pressed={preferences.order === order} onClick={() => save({ ...preferences, order })}>
              <span className="w-4">{preferences.order === order && <Check size={16} />}</span>
              {playlistOrders[order]}
            </button>
          ))}
        </PlaylistMenu>}
        <button className={user ? "library-icon" : "library-icon ml-auto"} aria-label={creating ? "取消新建" : "新建歌单"}
          disabled={saving} aria-expanded={creating} onClick={() => requireUser(() => setCreating(!creating))}>
          {creating ? <X size={18} /> : <Plus size={19} />}
        </button>
      </div>
      {user && creating && (
        <form className="mb-4 flex gap-2 text-sm" onSubmit={create}>
          <input autoFocus required name="name" aria-label="歌单名称" placeholder="歌单名称" readOnly={saving}
            className="min-w-0 flex-1 rounded-xl bg-surface/[.07] px-4 py-3" />
          <button disabled={saving} className="px-2 text-[var(--accent-lit)]">{saving ? "创建中" : "创建"}</button>
        </form>
      )}
      {!user ? (
        <div className="py-10 text-center text-sm text-content/55">
          <p>登录后创建歌单，或从音乐平台导入</p>
          <button className="mt-4 rounded-pill bg-action px-7 py-2.5 font-medium text-on-action" onClick={() => onLogin()}>登录</button>
        </div>
      ) : !sync.playlists.length && !creating && <p className="py-10 text-center text-sm text-content/45">暂无歌单</p>}
      <div className="grid grid-cols-2 gap-x-4 gap-y-6 min-[520px]:grid-cols-3">
        {playlists.map(playlist => {
          const pinned = preferences.pinned.includes(playlist.id);
          const source = playlistSource(playlist);
          function playPlaylist(mode: "list" | "shuffle") {
            const queue = playlist.songs.map(historyToSongMeta);
            if (queue.length) onPlayQueue(queue, mode);
          }
          return (
            <div key={playlist.id} className="group relative min-w-0">
              <button className="block w-full text-left" title={playlist.name}
                onClick={event => onNavigate(playlist.id, event.currentTarget)}>
                <span className="block aspect-square overflow-hidden rounded-2xl bg-surface/5 motion-safe:transition-transform motion-safe:hover:scale-[1.03]">
                  <PlaylistCover playlist={playlist} />
                </span>
                <span className="mt-2 flex items-center gap-1">
                  {pinned && <Pin aria-label="已置顶" size={13} className="shrink-0 text-[var(--accent-lit)]" />}
                  <span className="truncate text-sm font-medium">{playlist.name}</span>
                </span>
                <span className="block truncate pt-1 text-xs text-content/45">
                  {playlist.songs.length} 首{source && ` · ${source}`}
                </span>
              </button>
              {!!playlist.songs.length && (
                <div className="playlist-play pointer-events-none absolute inset-x-0 top-0 aspect-square place-items-end p-2">
                  <button onClick={() => playPlaylist("list")} aria-label={`播放歌单「${playlist.name}」`}
                    className="grid size-11 place-items-center rounded-full bg-scrim/55 text-content backdrop-blur-sm hover:bg-scrim/70">
                    <Play size={18} fill="currentColor" />
                  </button>
                </div>
              )}
              <PlaylistMenu className="playlist-actions absolute right-1 top-1" label={`歌单操作「${playlist.name}」`} icon={<Ellipsis size={17} />}>
                {trigger => (
                  <>
                    <button onClick={() => togglePin(playlist.id)}>
                      {pinned ? <PinOff size={15} /> : <Pin size={15} />}
                      {pinned ? "取消置顶" : "置顶歌单"}
                    </button>
                    <button disabled={!playlist.songs.length} onClick={() => playPlaylist("list")}>
                      <Play size={15} />播放全部
                    </button>
                    {playlist.songs.length > 1 && (
                      <button onClick={() => playPlaylist("shuffle")}>
                        <Shuffle size={15} />随机播放
                      </button>
                    )}
                    <button disabled={sync.pendingActions.has("playlist:" + playlist.id)} onClick={() => onDelete(playlist, trigger)}>
                      <Trash2 size={15} />删除歌单
                    </button>
                  </>
                )}
              </PlaylistMenu>
            </div>
          );
        })}
      </div>
    </div>
  );
}
