import { CoverImage } from "./CoverImage";
import { useEffect, useRef, useState, type RefObject } from "react";
import { ArrowRight, Disc3, Plus, Search, X } from "lucide-react";
import { formatTime } from "@/lib/client-utils";
import type { AlbumMeta, ArtistMeta, SongMeta } from "@/types/music";
import type { CatalogTarget } from "./CatalogModal";

interface Props {
  heroSearchInputRef: RefObject<HTMLInputElement | null>;
  heroResultsOpen: boolean;
  setHeroResultsOpen: (open: boolean) => void;
  hasActivePlayback: boolean;
  updateHeroHoverWallpaper: (cover: string) => void;
  setCatalogTarget: (target: CatalogTarget) => void;
  transitionToPlayer: (track: SongMeta, songs: SongMeta[], idx: number, image: HTMLImageElement | null) => void;
  handleEnqueueSong: (song: SongMeta) => void;
}

export function SongSearch({ heroSearchInputRef, heroResultsOpen, setHeroResultsOpen,
  hasActivePlayback, updateHeroHoverWallpaper, setCatalogTarget, transitionToPlayer, handleEnqueueSong }: Props) {
  const [heroQuery, setHeroQuery] = useState("");
  const [heroResults, setHeroResults] = useState<SongMeta[]>([]);
  const [heroArtists, setHeroArtists] = useState<ArtistMeta[]>([]);
  const [heroAlbums, setHeroAlbums] = useState<AlbumMeta[]>([]);
  const [heroSearching, setHeroSearching] = useState(false);
  const [searchHovered, setSearchHovered] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const searchExpanded = searchHovered || searchFocused || heroQuery.trim().length > 0 || heroResultsOpen;
  const request = useRef<AbortController | null>(null);
  const [searchError, setSearchError] = useState(false);
  useEffect(() => () => request.current?.abort(), []);
  const handleHeroSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const kw = heroQuery.trim();
    if (!kw) return;
    setHeroResultsOpen(true);
    setHeroSearching(true);
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setSearchError(false);
    try {
      const resp = await fetch(`/api/search?keyword=${encodeURIComponent(kw)}&limit=18`, {
        signal: controller.signal,
      });
      if (!resp.ok) throw new Error("搜索失败");
      const d = await resp.json();
      if (controller.signal.aborted) return;
      setHeroArtists(d.artists || []);
      setHeroAlbums(d.albums || []);
      setHeroResults(d.items || []);
    } catch {
      if (!controller.signal.aborted) setSearchError(true);
    } finally {
      if (!controller.signal.aborted) setHeroSearching(false);
    }
  };

  return (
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
            "width 780ms cubic-bezier(0.22, 1, 0.36, 1), padding 680ms cubic-bezier(0.22, 1, 0.36, 1), background-color 420ms ease, box-shadow 500ms ease",
        }}
        className={`search-command-shell flex h-[56px] items-center overflow-hidden rounded-full cursor-text ${
          searchExpanded
            ? "is-expanded w-full gap-3 pl-5 pr-2.5"
            : `w-[210px] justify-center gap-3 px-6 ${hasActivePlayback ? "is-dimmed" : ""}`
        }`}
      >
        <Search className="h-[18px] w-[18px] shrink-0 text-white/80" strokeWidth={2} />
        {!searchExpanded && <span className="whitespace-nowrap text-sm text-white/80">搜索音乐</span>}
        <input
          ref={heroSearchInputRef}
          type="search"
          placeholder="搜索歌曲、歌手或专辑"
          value={heroQuery}
          onFocus={() => setSearchFocused(true)}
          onBlur={() => setSearchFocused(false)}
          onChange={(e) => setHeroQuery(e.target.value)}
          aria-label="搜索歌曲、歌手或专辑"
          className={`bg-transparent text-[15px] font-medium text-white outline-none transition-all duration-500 ${
            searchExpanded
              ? "min-w-0 flex-1 opacity-100"
              : "w-0 min-w-0 flex-none opacity-0 pointer-events-none"
          }`}
        />
        {heroQuery && <button type="button" aria-label="清空搜索" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-white/65 hover:bg-white/10 hover:text-white"
          onClick={() => {
            request.current?.abort();
            setHeroQuery("");
            setHeroSearching(false);
            setHeroResultsOpen(false);
            heroSearchInputRef.current?.focus();
          }}>
          <X size={17} strokeWidth={2} />
        </button>}
        <button
          type="submit"
          aria-label="执行搜索"
          tabIndex={searchExpanded ? 0 : -1}
          className={`flex shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition-all duration-500 hover:scale-105 hover:bg-white/25 ${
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
              <div className="px-3 py-6 text-center text-sm text-white/55">正在搜索…</div>
            ) : searchError || !(heroArtists.length || heroAlbums.length || heroResults.length) ? (
              <p role="status" className="py-6 text-center text-sm text-white/75">{searchError ? "搜索失败，请重试" : "没有找到匹配的结果"}</p>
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
                            <CoverImage
                              cover={ar.avatar} name={ar.name}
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
                            <CoverImage
                              cover={al.cover} name={al.name}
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
                        <CoverImage
                          cover={item.cover} name={item.name}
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
  );
}
