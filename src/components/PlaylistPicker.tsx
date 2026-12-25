import { useEffect, useMemo, useRef, useState } from "react";
import { Check, LoaderCircle, Plus, Search, X } from "lucide-react";
import type { PlaylistRecord, SongMeta } from "@/types/music";
import type { LibraryActionResult } from "@/hooks/useLibrary";
import { CoverImage } from "./CoverImage";
import { PlaylistCover, playlistSource } from "./LibraryOverview";
import { orderPlaylists, readPlaylistPreferences } from "@/lib/playlist-order";

interface Props {
  userId: number;
  song: SongMeta;
  playlists: PlaylistRecord[];
  create: (name: string) => Promise<number | undefined>;
  add: (id: number, song: SongMeta) => Promise<LibraryActionResult>;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function PlaylistPicker({ userId, song, playlists, create, add, onClose, onSaved }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState<number | "new" | null>(null);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<{ id: number; name: string } | null>(null);
  const [preferences] = useState(() => readPlaylistPreferences(`demo-uta:playlist-order:${userId}`));
  const ordered = useMemo(() => orderPlaylists(playlists, preferences), [playlists, preferences]);
  const filtered = ordered.filter(pl => pl.name.toLowerCase().includes(query.trim().toLowerCase()));

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  async function save(target?: PlaylistRecord) {
    if (busy !== null || (!target && !name.trim())) return;
    setBusy(target?.id ?? "new");
    setError("");
    try {
      let destination = target ?? created;
      if (!destination) {
        const id = await create(name.trim());
        if (!id) {
          setError("创建歌单失败，请检查音乐库后重试");
          return;
        }
        // 创建和加入分两次写入，第二步失败后仅重试加入。
        destination = { id, name: name.trim() };
        setCreated(destination);
      }
      const result = await add(destination.id, song);
      if (!result.ok) {
        setError((target ? "" : "歌单已创建，") + result.message);
        return;
      }
      const restored = target?.hiddenSongs?.some(row => row.songId === song.id);
      onSaved((restored ? "已恢复至「" : "已加入「") + destination.name + "」");
    } finally {
      setBusy(null);
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="picker-title" aria-busy={busy !== null}
      className="playlist-picker m-auto w-[min(380px,calc(100vw-32px))] rounded-3xl border border-line/10 bg-picker/95 text-content surface-shadow backdrop-blur-xl backdrop:bg-scrim/40"
      onCancel={event => { event.preventDefault(); if (busy === null) onClose(); }}
      onClick={event => { if (event.target === event.currentTarget && busy === null) onClose(); }}>
      <div className="flex max-h-[min(560px,80dvh)] flex-col p-4">
        <div className="mb-3 flex shrink-0 items-center justify-between px-1">
          <h2 id="picker-title" className="text-base font-bold text-content">添加至歌单</h2>
          <button type="button" disabled={busy !== null} onClick={onClose} aria-label="关闭歌单选择"
            className="rounded-full p-1.5 text-content/55 transition hover:bg-surface/10 hover:text-content">
            <X size={16} />
          </button>
        </div>
        <div className="mb-4 flex shrink-0 items-center gap-2.5 px-1">
          <CoverImage cover={song.cover} name={song.name} alt="" className="size-11 shrink-0 rounded-xl object-cover" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold" title={song.name}>{song.name}</p>
            <p className="mt-1 truncate text-xs text-content/60" title={song.artists}>{song.artists}</p>
          </div>
        </div>
        {creating ? (
          <form onSubmit={event => { event.preventDefault(); void save(); }}>
            <input autoFocus maxLength={40} value={name} disabled={busy !== null || !!created}
              onChange={event => setName(event.target.value)} placeholder="歌单名称" aria-label="歌单名称"
              className="w-full rounded-xl bg-surface/10 px-3 py-2.5 text-sm outline-none focus:ring-1 focus:ring-line/30" />
            <div className="mt-4 flex justify-end gap-2 text-xs font-medium">
              <button type="button" disabled={busy !== null} className="dialog-action bg-surface/10"
                onClick={() => { setCreating(false); setError(""); setCreated(null); setName(""); }}>
                {created ? "返回" : "取消"}
              </button>
              <button disabled={!name.trim() || busy !== null} className="dialog-action bg-action text-on-action disabled:opacity-50">
                {busy !== null ? "正在保存…" : created ? "重试加入" : "创建并加入"}
              </button>
            </div>
          </form>
        ) : (
          <>
            <label className="mx-1 flex items-center gap-2 rounded-xl bg-surface/[.07] px-3 py-2.5 text-content/60">
              <Search size={16} />
              <input type="search" value={query} onChange={event => setQuery(event.target.value)}
                aria-label="搜索歌单" placeholder="搜索歌单" className="min-w-0 flex-1 bg-transparent text-sm text-content outline-none" />
            </label>
            <button type="button" disabled={busy !== null} onClick={() => { setCreating(true); setError(""); setName(query.trim().slice(0, 40)); }}
              className="mt-2 flex shrink-0 items-center gap-3 rounded-xl px-3 py-3 text-sm text-[var(--accent-lit)] hover:bg-surface/5">
              <Plus size={17} />新建歌单
            </button>
            <div className="subtle-scroll min-h-0 overflow-y-auto overscroll-contain">
              {filtered.map(pl => {
                const exists = pl.songs.some(row => row.songId === song.id);
                const hidden = pl.hiddenSongs?.some(row => row.songId === song.id);
                const source = playlistSource(pl);
                return (
                  <button key={pl.id} type="button" disabled={exists || busy !== null}
                    onClick={() => void save(pl)} className="flex w-full items-center gap-3 rounded-2xl p-2 text-left enabled:hover:bg-surface/10">
                    <span className="size-10 shrink-0 overflow-hidden rounded-lg"><PlaylistCover playlist={pl} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{pl.name}</span>
                      <span className="block text-xs text-content/50">{pl.songs.length} 首
                        {source && " · " + source}
                      </span>
                    </span>
                    {exists ? <Check aria-label="已添加" size={17} className="text-success" />
                      : busy === pl.id ? <LoaderCircle size={16} className="animate-spin" />
                      : hidden && <span className="text-xs text-content/60">恢复</span>}
                  </button>
                );
              })}
              {!filtered.length && <p className="py-6 text-center text-sm text-content/50">
                {playlists.length ? "没有找到歌单" : "暂无歌单"}
              </p>}
            </div>
          </>
        )}
        {error && <p role="alert" className="mt-3 px-1 text-xs text-warning">{error}</p>}
      </div>
    </dialog>
  );
}
