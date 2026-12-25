import { Clock3, Heart, Minus, Play, Shuffle } from "lucide-react";
import type { useLibrary } from "@/hooks/useLibrary";
import type { PlaylistRecord, SongMeta } from "@/types/music";
import { formatTime } from "@/lib/client-utils";
import { historyToSongMeta } from "@/lib/home-songs";
import { CoverImage } from "./CoverImage";
import { PlaylistCover, playlistSource } from "./LibraryOverview";

interface DetailProps {
  guestHistory: SongMeta[];
  sync: ReturnType<typeof useLibrary>;
  selection: "favorites" | "history" | PlaylistRecord;
  currentTrack: SongMeta | null;
  isPlaying: boolean;
  adding: boolean;
  onPlayQueue: (queue: SongMeta[], start: number | "list" | "shuffle") => void;
  showToast: (message: string) => void;
}

export function LibraryDetail({ sync, guestHistory, selection, currentTrack, isPlaying, adding, onPlayQueue, showToast }: DetailProps) {
  const playlist = typeof selection === "object" ? selection : null;
  const favorite = selection === "favorites";
  const title = playlist?.name ?? (favorite ? "喜爱" : "最近播放");
  const records = playlist?.songs ?? (favorite ? sync.favorites : sync.history);
  const guest = !sync.user && selection === "history";
  const queue = guest ? guestHistory : records.map(historyToSongMeta);
  const source = playlist && playlistSource(playlist);
  const restoringAll = !!playlist && sync.pendingActions.has(`restore-all:${playlist.id}`);
  const changingSong = !!playlist && Array.from(sync.pendingActions).some(
    action => action.startsWith(`playlist-song:${playlist.id}:`),
  );

  async function remove(song: SongMeta) {
    if (playlist) {
      const result = await sync.handleRemoveSongFromPlaylist(playlist.id, song.id);
      showToast(result.ok ? `${result.hidden ? "已隐藏" : "已移除"}「${song.name}」` : result.message);
    } else if (favorite) {
      const result = await sync.toggleFavorite(song);
      showToast(result.ok ? "已取消喜爱" : result.message);
    }
  }

  return (
    <div className="px-5 pb-10 sm:px-8">
      <header className="mb-6 flex items-center gap-3 min-[400px]:gap-5">
        <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-2xl bg-surface/[.07] text-[var(--accent-lit)] min-[360px]:size-24 sm:size-28">
          {playlist ? <PlaylistCover playlist={playlist} /> : favorite ? <Heart size={32} /> : <Clock3 size={32} />}
        </div>
        <div className="min-w-0">
          <h2 className="line-clamp-2 break-words text-lg font-semibold" title={title}>{title}</h2>
          <p className="mt-1 text-xs text-content/50">{queue.length} 首{guest && " · 仅本次访问"}{source && ` · ${source}`}</p>
          <div className="mt-4 flex flex-wrap items-center gap-2 whitespace-nowrap text-xs">
            {!!queue.length && (
              <button className="flex items-center gap-1 rounded-pill bg-action px-2 py-2 [@media(pointer:coarse)]:min-h-11 text-on-action hover:bg-action/90 min-[400px]:gap-2 min-[400px]:px-4"
                onClick={() => onPlayQueue(queue, selection === "history" ? 0 : "list")}>
                <Play size={13} fill="currentColor" />播放全部
              </button>
            )}
            {selection !== "history" && queue.length > 1 && (
              <button type="button"
                className="flex items-center gap-1 rounded-pill bg-surface/[.07] px-2 py-2 [@media(pointer:coarse)]:min-h-11 transition hover:bg-surface/15 min-[400px]:gap-2 min-[400px]:px-4"
                onClick={() => onPlayQueue(queue, "shuffle")}>
                <Shuffle size={15} />随机播放
              </button>
            )}
          </div>
        </div>
      </header>
      {sync.warning && <p role="status" className="mb-3 text-xs text-warning">{sync.warning}</p>}
      {!queue.length && (
        <p className="py-16 text-center text-sm text-content/45">
          {playlist ? "歌单暂无歌曲" : favorite ? "暂无喜爱曲目" : "暂无播放历史"}
        </p>
      )}
      {queue.map((song, index) => {
        const active = song.id === currentTrack?.id;
        const action = playlist ? `playlist-song:${playlist.id}:${song.id}` : "favorite:" + song.id;
        return (
          <div key={song.id} className="group -mx-2 flex items-center rounded-2xl px-2 hover:bg-surface/[.05] focus-within:bg-surface/[.05]">
            <button className="flex min-w-0 flex-1 items-center gap-3 py-2 text-left" onClick={() => onPlayQueue(queue, index)}>
              <CoverImage name={song.name} cover={song.cover} loading="lazy" alt="" className="size-11 shrink-0 rounded-lg object-cover" />
              <span className="min-w-0 flex-1">
                <span className={`block truncate text-sm ${active ? "text-[var(--accent-lit)]" : ""}`}>{song.name}</span>
                <span className="mt-1 block truncate text-xs text-content/50">{song.artists}</span>
              </span>
              {active && (
                <span aria-hidden="true" data-playing={isPlaying} className="eq-indicator flex gap-[3px]">
                  <span className="eq-bar" /><span className="eq-bar" /><span className="eq-bar" />
                </span>
              )}
              <span className="text-xs tabular-nums text-content/45">{formatTime(song.duration / 1000)}</span>
            </button>
            {(playlist || favorite) && (
              <button className="library-icon library-remove ml-1" disabled={restoringAll || sync.pendingActions.has(action)}
                aria-label={`${favorite ? "取消喜爱" : "从歌单移除"}「${song.name}」`} onClick={() => remove(song)}>
                {favorite ? <Heart size={16} fill="currentColor" /> : <Minus size={17} />}
              </button>
            )}
          </div>
        );
      })}
      {playlist && !!playlist.hiddenSongs?.length && (
        <details className="relative mt-6 border-t border-line/10 pt-4 text-sm text-content/60">
          <summary className="cursor-pointer pr-20">已隐藏 {playlist.hiddenSongs.length} 首歌曲</summary>
          {playlist.hiddenSongs.length > 1 && (
            <button className="absolute right-0 top-2 p-2 text-[var(--accent-lit)]"
              disabled={restoringAll || changingSong || adding} aria-busy={restoringAll}
              onClick={async () => {
                const result = await sync.restoreAllPlaylistSongs(playlist.id);
                showToast(result.message ?? "已恢复全部隐藏歌曲");
              }}>
              {restoringAll ? "恢复中…" : "全部恢复"}
            </button>
          )}
          {playlist.hiddenSongs.map(song => (
            <div key={song.id} className="flex items-center gap-4 pt-3">
              <span className="flex-1 truncate">{song.name} · {song.artists}</span>
              <button className="p-2 text-[var(--accent-lit)]"
                disabled={restoringAll || sync.pendingActions.has(`playlist-song:${playlist.id}:${song.songId}`)}
                onClick={async () => {
                  const result = await sync.restorePlaylistSong(playlist.id, song.songId);
                  showToast(result.ok ? `已恢复「${song.name}」` : result.message);
                }}>恢复</button>
            </div>
          ))}
        </details>
      )}
    </div>
  );
}
