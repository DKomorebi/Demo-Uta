import { Heart, ListPlus, Plus } from "lucide-react";
import type { SongMeta } from "@/types/music";

export interface SongActions {
  favoriteIds: ReadonlySet<string>;
  pending: ReadonlySet<string>;
  favorite: (song: SongMeta) => void;
  enqueue: (songs: SongMeta[]) => void;
  pick: (song: SongMeta) => void;
}

export function SongButtons({ song, actions, onAction }: {
  song: SongMeta;
  actions: SongActions;
  onAction?: () => void;
}) {
  const liked = actions.favoriteIds.has(song.id);
  const label = liked ? "取消喜爱" : "喜爱";
  return (
    <div className="song-buttons flex shrink-0" onClick={onAction}>
      <button type="button" title={label} aria-label={label + "：" + song.name} aria-pressed={liked}
        disabled={actions.pending.has("favorite:" + song.id)} onClick={() => actions.favorite(song)}>
        <Heart size={16} fill={liked ? "currentColor" : "none"} />
      </button>
      <button type="button" title="加入播放队列" aria-label={"加入播放队列：" + song.name}
        onClick={() => actions.enqueue([song])}>
        <Plus size={18} />
      </button>
      <button type="button" title="添加至歌单" aria-label={"添加至歌单：" + song.name}
        aria-haspopup="dialog" onClick={() => actions.pick(song)}>
        <ListPlus size={17} />
      </button>
    </div>
  );
}
