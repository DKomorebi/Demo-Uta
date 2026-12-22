import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Heart, Play, Plus } from "lucide-react";
import type { AlbumMeta, ArtistMeta, SongMeta } from "@/types/music";
import { searchOverview, type SearchSource } from "@/lib/search-utils";
import type { useSearch } from "@/hooks/useSearch";
import type { CatalogTarget } from "./CatalogModal";
import { formatTime } from "@/lib/client-utils";
import { CoverImage } from "./CoverImage";
import { SongSourceIcon } from "./SongSourceIcon";

export const sections = ["综合", "单曲", "歌手", "专辑"];

function CatalogCover({ item, className }: { item: ArtistMeta | AlbumMeta; className: string }) {
  const [avatar, setAvatar] = useState("");
  const cover = "avatar" in item ? item.avatar : item.cover;
  const missingArtist = "avatar" in item && !cover && item.source === "netease";
  useEffect(() => {
    if (!missingArtist || !item.id) return;
    const controller = new AbortController();
    async function loadAvatar() {
      try {
        const response = await fetch(`/api/artist/${encodeURIComponent(item.id)}`, { signal: controller.signal });
        if (!response.ok) return;
        const { artist } = await response.json();
        if (!controller.signal.aborted && artist?.avatar) setAvatar(artist.avatar);
      } catch {
        // 头像不可用时沿用默认封面，不影响搜索结果和详情入口。
      }
    }
    void loadAvatar();
    return () => controller.abort();
  }, [missingArtist, item.id]);
  return <CoverImage cover={cover || avatar} name={item.name} alt="" className={className} />;
}

export interface SearchActions {
  setCatalogTarget: (target: CatalogTarget) => void;
  transitionToPlayer: (track: SongMeta, songs: SongMeta[], idx: number, image: HTMLImageElement | null) => void;
  handleEnqueueSong: (song: SongMeta) => void;
  favoriteIds: ReadonlySet<string>;
  toggleFavorite: (song: SongMeta) => void;
  currentId?: string;
  playing: boolean;
}

interface Props extends SearchActions {
  results: ReturnType<typeof useSearch>;
  keyword: string;
  section: number;
  select: (index: number) => void;
  source: SearchSource;
}

export function SearchDetail({ results, keyword, section, select, source, setCatalogTarget,
  transitionToPlayer, handleEnqueueSong, favoriteIds, toggleFavorite, currentId, playing }: Props) {
  const { items, hasMore, partial } = results.data;
  const all = section === 0;
  const overview = useMemo(() => all ? searchOverview(results.data, keyword) : null, [all, results.data, keyword]);
  const artistGroup = overview?.artistGroup;
  const albumGroup = overview?.albumGroup;
  const hasMatches = Boolean(artistGroup?.matches.length || albumGroup?.matches.length);
  const artists = artistGroup ? [...artistGroup.matches, ...artistGroup.remaining] : results.data.artists;
  const albums = albumGroup ? [...albumGroup.matches, ...albumGroup.remaining] : results.data.albums;
  const empty = !items.length && !artists.length && !albums.length && !hasMatches;
  const [albumError, setAlbumError] = useState("");
  const albumRequest = useRef<AbortController | null>(null);
  const bottom = useRef<HTMLButtonElement>(null);
  useEffect(() => () => albumRequest.current?.abort(), []);
  useEffect(() => {
    const button = bottom.current;
    if (!button || results.error || results.loading || partial) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) results.more();
    }, { rootMargin: "100px" });
    observer.observe(button);
    return () => observer.disconnect();
  }, [results, partial]);

  async function playAlbum(album: AlbumMeta) {
    albumRequest.current?.abort();
    const controller = new AbortController();
    albumRequest.current = controller;
    setAlbumError("");
    try {
      const response = await fetch("/api/album/" + encodeURIComponent(album.id), { signal: controller.signal });
      if (!response.ok) throw new Error();
      const { songs } = await response.json();
      if (!songs?.length) throw new Error();
      if (!controller.signal.aborted) transitionToPlayer(songs[0], songs, 0, null);
    } catch {
      if (!controller.signal.aborted) setAlbumError("暂时无法播放这张专辑，请稍后重试");
    }
  }

  function heading(index: number) {
    return all && <button className="mb-4 flex items-center gap-1 text-lg font-semibold hover:text-[var(--accent-lit)]"
      onClick={() => select(index)}>{sections[index]}<ChevronRight size={17} /></button>;
  }

  function catalog(item: ArtistMeta | AlbumMeta, compact = false) {
    const artist = "avatar" in item;
    const type = artist ? "artist" : "album";
    const year = !artist && item.publishTime ? new Date(item.publishTime).getFullYear() : null;
    return (
      <div key={type + item.id} className="group relative min-w-0">
        <button className={compact ? "flex w-full items-center gap-2 rounded-xl bg-white/[.06] p-2 text-left hover:bg-white/10 md:gap-3 md:p-2.5"
          : `block w-full ${artist ? "text-center" : "text-left"}`}
          onClick={() => setCatalogTarget({ type, id: item.id, name: item.name })}>
          <CatalogCover item={item}
            className={`object-cover motion-safe:transition-transform motion-safe:group-hover:scale-[1.03] ${artist ? "rounded-full" : "rounded-2xl"} ${compact ? "size-10 shrink-0 md:size-12" : "mb-3 aspect-square w-full"}`} />
          <span className="block min-w-0">
            <span className={`flex items-center gap-1.5 text-sm font-semibold ${artist && !compact ? "justify-center" : ""}`}>
              {source === "all" && <SongSourceIcon source={item.source} className="size-3.5" />}
              <span className="truncate">{item.name}</span>
            </span>
            <span className="mt-1 block truncate text-xs text-white/55">
              {artist ? [compact && "歌手", item.alias].filter(Boolean).join(" · ")
                : [compact && "专辑", item.artistName, year].filter(Boolean).join(" · ")}
            </span>
          </span>
        </button>
        {!artist && !compact && (
          <button aria-label={`播放专辑：${item.name}`} onClick={() => playAlbum(item)}
            className="search-action absolute right-2 top-2 grid size-9 place-items-center rounded-full bg-black/55">
            <Play size={15} fill="currentColor" />
          </button>
        )}
      </div>
    );
  }

  return (
    <>
      <div className="search-detail-tabs flex shrink-0 gap-8" role="group" aria-label="详情分类">
        {sections.map((label, i) => <button key={label} aria-pressed={section === i} onClick={() => select(i)}>{label}</button>)}
      </div>
      <div className="search-detail-list subtle-scroll min-h-0 flex-1 space-y-9 overflow-y-auto overscroll-contain">
        {partial && all && !results.loading && !results.error && <button className="text-sm text-white/60" onClick={results.retry}>部分结果暂不可用，点击重试</button>}
        {albumError && <p role="alert">{albumError}</p>}
        {empty && !partial && !results.loading && !results.error && <p className="py-20 text-center text-sm text-white/55">没有找到匹配的结果</p>}
        {hasMatches && <section>
          <h2 className="mb-4 text-lg font-semibold">最佳匹配</h2>
          <div className="grid gap-2 md:gap-3">
            {[artistGroup, albumGroup].map(group => group?.matches.length ? (
              <div key={group === artistGroup ? "artists" : "albums"}
                className="search-matches grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 md:gap-3 min-[1080px]:grid-cols-4">
                {group.matches.map(item => catalog(item, true))}
              </div>
            ) : null)}
          </div>
        </section>}
        {!!items.length && <section>
          {heading(1)}
          {!all && <button className="mb-4 flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-medium text-black"
            onClick={() => transitionToPlayer(items[0], items, 0, null)}><Play size={14} fill="currentColor" />播放全部</button>}
          <div className="search-track search-columns text-xs text-white/45">
            <span>#</span><span>歌曲名</span><span>歌手</span><span>专辑</span><span>时长</span>
          </div>
          {items.map((song, index) => {
            const active = song.id === currentId;
            const liked = favoriteIds.has(song.id);
            const play = () => transitionToPlayer(song, items, index, null);
            return (
              <div key={song.id} className="search-track group rounded-xl text-sm hover:bg-white/[.065] focus-within:bg-white/[.065]">
                <button className="search-index grid place-items-center text-xs text-white/50" onClick={play} aria-label={`播放：${song.name}`}>
                  {active ? <span className="eq-indicator flex gap-[3px]" data-playing={playing}>
                    <span className="eq-bar" /><span className="eq-bar" /><span className="eq-bar" />
                  </span> : <><span className="group-hover:hidden">{index + 1}</span><Play size={14} className="hidden group-hover:block" /></>}
                </button>
                <div className="flex min-w-0 items-center gap-1">
                  <button onClick={e => transitionToPlayer(song, items, index, e.currentTarget.querySelector("img"))}
                    className="flex min-w-0 flex-1 items-center gap-3 py-2 text-left">
                    <CoverImage name={song.name} cover={song.cover} alt="" loading="lazy" className="size-11 shrink-0 rounded-lg object-cover" />
                    <span className="min-w-0">
                      <span className={`flex items-center gap-1.5 ${active ? "text-[var(--accent-lit)]" : ""}`}>
                        {source === "all" && <SongSourceIcon source={song.source} />}
                        <span className="truncate">{song.name}</span>
                      </span>
                      <span className="mt-1 block truncate text-xs text-white/50 md:hidden">{song.artists}</span>
                    </span>
                  </button>
                  <div className="search-action flex">
                    <button className="library-icon" aria-label={liked ? "取消喜爱" : "喜爱"} aria-pressed={liked} onClick={() => toggleFavorite(song)}>
                      <Heart size={16} fill={liked ? "currentColor" : "none"} />
                    </button>
                    <button className="library-icon" aria-label="加入播放列表" onClick={() => handleEnqueueSong(song)}><Plus size={18} /></button>
                  </div>
                </div>
                <div className="hidden truncate text-white/60 md:block">
                  {song.artistLinks?.length ? song.artistLinks.map((artist, i) => (
                    <span key={i}>{i > 0 && " / "}<button disabled={!artist.id} className="enabled:hover:text-white"
                      onClick={() => setCatalogTarget({ type: "artist", ...artist })}>{artist.name}</button></span>
                  )) : song.artists}
                </div>
                <button className="hidden truncate text-left text-white/60 enabled:hover:text-white md:block" disabled={!song.albumId}
                  onClick={() => song.albumId && setCatalogTarget({ type: "album", id: song.albumId, name: song.album })}>{song.album}</button>
                <span className="text-xs tabular-nums text-white/50">{formatTime(song.duration / 1000)}</span>
              </div>
            );
          })}
        </section>}
        {!!artists.length && <section>{heading(2)}<div className="search-catalog">{artists.map(item => catalog(item))}</div></section>}
        {!!albums.length && <section>{heading(3)}<div className="search-catalog">{albums.map(item => catalog(item))}</div></section>}
        {results.loading && <div role="status" className="py-8 text-center text-sm text-white/55">正在搜索…</div>}
        {results.error ? <button className="w-full py-5 text-sm" onClick={results.retry}>加载失败，点击重试</button>
          : !results.loading && !all && <>
            {partial && <button className="w-full py-4 text-sm text-white/60" onClick={results.retry}>部分结果暂不可用，点击重试</button>}
            {hasMore && <button className="w-full py-4 text-sm text-white/60" ref={bottom} onClick={results.more}>加载更多</button>}
          </>}
      </div>
    </>
  );
}
