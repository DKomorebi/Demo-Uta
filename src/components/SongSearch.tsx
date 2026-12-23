import { SourceFilter, sourceNames } from "./SourceFilter";
import type { SearchSource } from "@/lib/search-utils";
import { phoneQuery } from "@/lib/mobile";
import { CoverImage } from "./CoverImage";
import { SongSourceIcon } from "./SongSourceIcon";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { ChevronLeft, ArrowRight, Disc3, History, Plus, Search, X } from "lucide-react";
import { formatTime } from "@/lib/client-utils";
import { addSearchHistory, loadSearchHistory, removeSearchHistory, saveSearchHistory } from "@/lib/search-history";
import type { AlbumMeta, ArtistMeta, SongMeta } from "@/types/music";
import type { CatalogTarget } from "./CatalogModal";

function sourceLabel(row: { id: string; source?: "netease" | "qq" }) {
  return sourceNames[row.source ?? (row.id.startsWith("qq:") ? "qq" : "netease")];
}

const sections = ["综合", "单曲", "歌手", "专辑"];

interface Props {
  heroSearchInputRef: RefObject<HTMLInputElement | null>;
  heroResultsOpen: boolean;
  setHeroResultsOpen: (open: boolean) => void;
  suggestions: SongMeta[];
  onHome: boolean;
  hasActivePlayback: boolean;
  updateHeroHoverWallpaper: (cover: string) => void;
  setCatalogTarget: (target: CatalogTarget) => void;
  transitionToPlayer: (track: SongMeta, songs: SongMeta[], idx: number, image: HTMLImageElement | null) => void;
  handleEnqueueSong: (song: SongMeta) => void;
}

export function SongSearch({ heroSearchInputRef, heroResultsOpen, setHeroResultsOpen,
  onHome, suggestions, hasActivePlayback, updateHeroHoverWallpaper, setCatalogTarget, transitionToPlayer, handleEnqueueSong }: Props) {
  const [source, setSource] = useState<SearchSource>("all");
  const lastQuery = useRef("");
  const [section, setSection] = useState(0);
  const gesture = useRef({ id: -1, x: 0, y: 0, moved: false });
  const wheelUntil = useRef(0);

  function changeSection(delta: number) {
    setSection(index => Math.min(sections.length - 1, Math.max(0, index + delta)));
  }
  const [heroQuery, setHeroQuery] = useState("");
  const [heroResults, setHeroResults] = useState<SongMeta[]>([]);
  const [heroArtists, setHeroArtists] = useState<ArtistMeta[]>([]);
  const [heroAlbums, setHeroAlbums] = useState<AlbumMeta[]>([]);
  const [heroSearching, setHeroSearching] = useState(false);
  const [searchHovered, setSearchHovered] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const [pageOpen, setPageOpen] = useState(false);
  const closeSearch = useCallback(() => {
    request.current?.abort();
    if (searchTimer.current) clearTimeout(searchTimer.current);
    setPageOpen(false);
    setHeroResultsOpen(false);
    setSearchFocused(false);
    setSearchHovered(false);
    setHeroQuery("");
    heroSearchInputRef.current?.blur();
  }, [heroSearchInputRef, setHeroResultsOpen]);

  useEffect(() => {
    if (!onHome && pageOpen) closeSearch();
  }, [onHome, pageOpen, closeSearch]);

  useEffect(() => {
    if (!pageOpen) return;
    const key = "demoUtaSearch";
    const media = window.matchMedia(phoneQuery);
    const back = () => closeSearch();
    if (!window.history.state?.[key]) {
      window.history.pushState({ ...window.history.state, [key]: true }, "");
    }
    window.addEventListener("popstate", back);
    media.addEventListener("change", back);
    return () => {
      window.removeEventListener("popstate", back);
      media.removeEventListener("change", back);
      if (window.history.state?.[key]) window.history.back();
    };
  }, [pageOpen, closeSearch]);

  const searchExpanded = pageOpen || searchHovered || searchFocused || heroQuery.trim().length > 0 || heroResultsOpen;
  const request = useRef<AbortController | null>(null);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [searchError, setSearchError] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [searchedKeyword, setSearchedKeyword] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const historyRef = useRef<string[]>([]);
  const resultsRef = useRef<SongMeta[]>([]);
  const resultCacheRef = useRef<Map<string, {
    items: SongMeta[];
    artists: ArtistMeta[];
    albums: AlbumMeta[];
    hasMore: boolean;
  }>>(new Map());

  useEffect(() => {
    const loaded = loadSearchHistory();
    historyRef.current = loaded;
    setHistory(loaded);
    return () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
      request.current?.abort();
    };
  }, []);

  const rememberKeyword = useCallback((keyword: string) => {
    const next = addSearchHistory(historyRef.current, keyword);
    const unchanged =
      next.length === historyRef.current.length &&
      next.every((item, index) => item === historyRef.current[index]);
    if (unchanged) return;
    historyRef.current = next;
    setHistory(next);
    saveSearchHistory(next);
  }, []);

  const executeSearch = useCallback(async (
    rawKeyword: string,
    targetPage: number,
    append: boolean,
    saveHistory: boolean
  ) => {
    const kw = rawKeyword.trim();
    if (!kw) return;
    if (saveHistory) rememberKeyword(kw);
    if (!append && targetPage === 1) {
      if (lastQuery.current !== kw) setSection(0);
      lastQuery.current = kw;
      const hit = resultCacheRef.current.get(source + ":" + kw);
      if (hit) {
        request.current?.abort();
        request.current = null;
        setSearchError(false);
        setLoadMoreError(false);
        setLoadingMore(false);
        setSearchedKeyword(kw);
        setHeroSearching(false);
        resultsRef.current = hit.items;
        setHeroArtists(hit.artists);
        setHeroAlbums(hit.albums);
        setHeroResults(hit.items);
        setPage(1);
        setHasMore(hit.hasMore);
        setHeroResultsOpen(true);
        return;
      }
    }
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setSearchError(false);
    setLoadMoreError(false);
    setSearchedKeyword(kw);
    if (append) {
      setLoadingMore(true);
    } else {
      resultsRef.current = [];
      setHeroSearching(true);
      setLoadingMore(false);
      setHeroResultsOpen(true);
      setHeroArtists([]);
      setHeroAlbums([]);
      setHeroResults([]);
      setPage(1);
      setHasMore(false);
    }
    try {
      const resp = await fetch(
        `/api/search?keyword=${encodeURIComponent(kw)}&page=${targetPage}&limit=18&source=${source}`,
        { signal: controller.signal }
      );
      if (!resp.ok) throw new Error("搜索失败");
      const d = await resp.json();
      if (controller.signal.aborted) return;
      const items = (d.items || []) as SongMeta[];
      const artists = (d.artists || []) as ArtistMeta[];
      const albums = (d.albums || []) as AlbumMeta[];
      if (append) {
        const existing = resultsRef.current;
        const seen = new Set(existing.map((item) => item.id));
        const merged = [...existing, ...items.filter((item) => !seen.has(item.id))];
        const added = merged.length - existing.length;
        resultsRef.current = merged;
        setHeroResults(merged);
        setHeroArtists((prev) => {
          const seenArtists = new Set(prev.map((item) => item.id));
          return [...prev, ...artists.filter((item) => !seenArtists.has(item.id))];
        });
        setHeroAlbums((prev) => {
          const seenAlbums = new Set(prev.map((item) => item.id));
          return [...prev, ...albums.filter((item) => !seenAlbums.has(item.id))];
        });
        setPage(targetPage);
        setHasMore(Boolean(d.hasMore) && added > 0);
      } else {
        const hasMore = Boolean(d.hasMore) && items.length > 0;
        resultsRef.current = items;
        setHeroArtists(artists);
        setHeroAlbums(albums);
        setHeroResults(items);
        setPage(1);
        setHasMore(hasMore);
        if (!d.partial) {
          const cache = resultCacheRef.current;
          if (cache.size >= 30) {
            const oldest = cache.keys().next().value;
            if (oldest !== undefined) cache.delete(oldest);
          }
          cache.set(source + ":" + kw, { items, artists, albums, hasMore });
        }
      }
    } catch {
      if (controller.signal.aborted) return;
      if (append) {
        setHasMore(false);
        setLoadMoreError(true);
      } else {
        resultsRef.current = [];
        setHeroArtists([]);
        setHeroAlbums([]);
        setHeroResults([]);
        setSearchError(true);
      }
    } finally {
      if (!controller.signal.aborted) {
        setHeroSearching(false);
        setLoadingMore(false);
      }
    }
  }, [rememberKeyword, setHeroResultsOpen, source]);

  useEffect(() => {
    const kw = heroQuery.trim();
    if (searchTimer.current) clearTimeout(searchTimer.current);
    if (!kw) {
      request.current?.abort();
      resultsRef.current = [];
      setHeroSearching(false);
      setLoadingMore(false);
      setSearchError(false);
      setLoadMoreError(false);
      setHeroArtists([]);
      setHeroAlbums([]);
      setHeroResults([]);
      setPage(1);
      setSearchedKeyword("");
      setHasMore(false);
      setHeroResultsOpen(false);
      return;
    }
    if (kw === searchedKeyword) return;
    setSearchedKeyword("");
    request.current?.abort();
    resultsRef.current = [];
    setHeroSearching(true);
    setLoadingMore(false);
    setHeroResultsOpen(true);
    setSearchError(false);
    setLoadMoreError(false);
    setHeroArtists([]);
    setHeroAlbums([]);
    setHeroResults([]);
    setPage(1);
    setHasMore(false);
    searchTimer.current = setTimeout(() => {
      void executeSearch(kw, 1, false, false);
    }, 250);
    return () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    };
  }, [heroQuery, searchedKeyword, executeSearch, setHeroResultsOpen]);

  const handleHeroSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const kw = heroQuery.trim();
    if (!kw) return;
    if (searchTimer.current) clearTimeout(searchTimer.current);
    if (window.matchMedia(phoneQuery).matches) heroSearchInputRef.current?.blur();
    if (kw === searchedKeyword && !request.current?.signal.aborted && heroResultsOpen && !searchError) { rememberKeyword(kw); return; }
    void executeSearch(kw, 1, false, true);
  };

  const handleHistoryClick = (term: string) => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    setHeroQuery(term);
    if (pageOpen) heroSearchInputRef.current?.blur();
    else setSearchFocused(true);
    void executeSearch(term, 1, false, true);
  };

  const updateHistory = useCallback((next: string[]) => {
    historyRef.current = next;
    setHistory(next);
    saveSearchHistory(next);
  }, []);

  useEffect(() => {
    if (!heroResultsOpen && searchedKeyword) rememberKeyword(searchedKeyword);
  }, [heroResultsOpen, searchedKeyword, rememberKeyword]);

  const handleRemoveHistory = (term: string) => {
    updateHistory(removeSearchHistory(historyRef.current, term));
  };

  const clearHistory = () => {
    updateHistory([]);
  };

  const handleLoadMore = () => {
    if (!searchedKeyword || loadingMore || heroSearching) return;
    if (searchTimer.current) clearTimeout(searchTimer.current);
    void executeSearch(searchedKeyword, page + 1, true, false);
  };

  const rememberCurrentSearch = () => {
    if (searchedKeyword) rememberKeyword(searchedKeyword);
  };

  const resultCount = [
    heroArtists.length + heroAlbums.length + heroResults.length,
    heroResults.length,
    heroArtists.length,
    heroAlbums.length,
  ][section];
  const showHistoryPanel = (pageOpen || searchFocused) && !heroQuery.trim() && !heroResultsOpen && history.length > 0;

  return (
    <div
      data-search-page={pageOpen}
      data-stop-stage-click
      className="hero-anim-in relative z-20 flex w-full max-w-[640px] flex-col items-center"
    >
      {pageOpen && <button className="search-back md:hidden" aria-label="退出搜索" type="button" onClick={closeSearch}><ChevronLeft size={23}/></button>}
      <form
        role="search"
        onMouseEnter={() => setSearchHovered(true)}
        onMouseLeave={() => setSearchHovered(false)}
        onSubmit={handleHeroSearch}
        onClick={() => {
          if (!searchFocused) heroSearchInputRef.current?.focus();
        }}
        className={`search-command-shell flex h-[56px] items-center gap-3 overflow-hidden rounded-full cursor-text ${
          searchExpanded
            ? "is-expanded w-full pl-5 pr-2.5"
            : `w-[210px] pl-[56px] pr-2.5 ${hasActivePlayback ? "is-dimmed" : ""}`
        }`}
      >
        <Search className="h-[18px] w-[18px] shrink-0 text-white/80" strokeWidth={2} />
        <div className="relative min-w-0 flex-1 text-[15px] font-medium">
          <span aria-hidden="true" className="search-label pointer-events-none absolute inset-y-0 left-0 flex items-center whitespace-nowrap text-white/80">
            听点什么
          </span>
          <input
            ref={heroSearchInputRef}
            type="search"
            placeholder="搜索歌曲、歌手或专辑"
            value={heroQuery}
            onFocus={() => {
              setSearchFocused(true);
              if (window.matchMedia(phoneQuery).matches) setPageOpen(true);
            }}
            onKeyDown={e => {
              if (pageOpen && e.key === "Escape") { e.stopPropagation(); closeSearch(); }
            }}
            onBlur={() => {
              setSearchFocused(false);
              if (searchedKeyword) rememberKeyword(searchedKeyword);
            }}
            onChange={(e) => setHeroQuery(e.target.value)}
            aria-label="搜索歌曲、歌手或专辑"
            className="block w-full bg-transparent text-white placeholder:text-white/60 outline-none"
          />
        </div>
        {searchExpanded && heroQuery && (
          <button
            type="button"
            aria-label="清空搜索"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setHeroQuery("");
              heroSearchInputRef.current?.focus();
            }}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/45 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          type="submit"
          aria-label="执行搜索"
          tabIndex={searchExpanded ? 0 : -1}
          className="search-submit flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15 text-white hover:scale-105 hover:bg-white/25"
        >
          <ArrowRight className="h-4 w-4" strokeWidth={2.2} />
        </button>
      </form>

      {pageOpen && !heroQuery.trim() && !history.length && (
        <div className="search-suggestions">
          {[...new Set(suggestions.map(song => song.artists).filter(Boolean))].slice(0, 6).map(artist =>
            <button key={artist} onClick={() => handleHistoryClick(artist)}>{artist}</button>)}
        </div>
      )}
      {showHistoryPanel && (
        <div className="search-history thin-glass absolute left-0 right-0 top-[calc(100%+14px)] overflow-hidden rounded-[26px] p-3">
          <div className="flex items-center justify-between px-2 pb-2">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-white/45">
              <History className="h-3.5 w-3.5" />
              搜索历史
            </span>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={clearHistory}
              className="rounded-full px-2 py-0.5 text-[11px] text-white/50 transition hover:bg-white/10 hover:text-white"
            >
              清空
            </button>
          </div>
          <div className="subtle-scroll flex max-h-[260px] flex-col gap-0.5 overflow-y-auto px-1">
            {history.map((term) => (
              <div
                key={term}
                className="group flex w-full items-center gap-1 rounded-xl pr-1 transition hover:bg-white/10"
              >
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleHistoryClick(term)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 px-2 py-2 text-left text-sm text-white/80 transition hover:text-white"
                >
                  <History className="h-3.5 w-3.5 shrink-0 text-white/40" />
                  <span className="truncate">{term}</span>
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleRemoveHistory(term)}
                  aria-label={`删除搜索历史 ${term}`}
                  className="rounded-full p-1 text-white/35 opacity-0 transition hover:bg-white/10 hover:text-white group-hover:opacity-100"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 搜索结果 */}
      {heroResultsOpen && (
        <div className="search-results thin-glass absolute left-0 right-0 top-[calc(100%+14px)] flex h-[min(54dvh,460px)] flex-col gap-2 overflow-hidden rounded-[26px] p-3"
          data-stop-stage-click style={{ touchAction: "pan-y pinch-zoom" }}
          onMouseLeave={() => updateHeroHoverWallpaper("")}
          onPointerDown={e => {
            if (!e.isPrimary || e.button !== 0) return;
            gesture.current = { id:e.pointerId, x:e.clientX, y:e.clientY, moved:false };
          }}
          onPointerMove={e => {
            const g = gesture.current;
            if (g.id !== e.pointerId) return;
            const dx = Math.abs(e.clientX - g.x), dy = Math.abs(e.clientY - g.y);
            if (!g.moved && dy > 12 && dy > dx) g.id = -1;
            else if (!g.moved && dx > 12 && dx > dy * 1.3) {
              g.moved = true;
              e.currentTarget.setPointerCapture(e.pointerId);
            }
          }}
          onPointerUp={e => {
            const g = gesture.current;
            if (g.id !== e.pointerId) return;
            g.id = -1;
            const dx = e.clientX - g.x;
            if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(e.clientY - g.y) * 1.3) {
              g.moved = true;
              changeSection(dx < 0 ? 1 : -1);
            }
          }}
          onPointerCancel={() => { gesture.current.id = -1; }}
          onClickCapture={e => {
            if (gesture.current.moved && e.detail) { e.preventDefault(); e.stopPropagation(); }
          }}
          onDragStart={e => e.preventDefault()}
          onWheel={e => {
            const dx = e.shiftKey ? e.deltaY : e.deltaX;
            if (Math.abs(dx) < 10 || (!e.shiftKey && Math.abs(dx) <= Math.abs(e.deltaY))) return;
            const now = performance.now();
            if (now > wheelUntil.current) changeSection(Math.sign(dx));
            wheelUntil.current = now + 220;
          }}>
          <div role="group" aria-label="搜索分类" className="flex shrink-0 items-center gap-1">
            {sections.map((label, i) => <button key={label} type="button" aria-pressed={section === i}
              className="h-9 flex-1 rounded-full text-sm font-medium text-white/60 transition-colors hover:bg-white/10 aria-pressed:bg-white/15 aria-pressed:text-white"
              onClick={() => setSection(i)}>{label}</button>)}
            <button type="button" aria-label="关闭结果" className="grid h-9 w-9 place-items-center rounded-full text-white/60 hover:bg-white/10"
              onClick={() => setHeroResultsOpen(false)}><X size={16} /></button>
          </div>
          <SourceFilter value={source} onChange={next => {
            request.current?.abort();
            setSearchedKeyword("");
            setSource(next);
          }} />
          <div key={source + section} style={{ touchAction: "pan-y pinch-zoom" }} className="dock-content subtle-scroll min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-1 pb-1">
            {heroSearching ? (
              <div role="status" className="px-3 py-4 text-center text-sm text-white/55">
                <span className="max-md:sr-only">正在搜索…</span>
                <div aria-hidden className="search-skeleton md:hidden">{Array.from({length: 5}, (_, i) => <div key={i}/>)}</div>
              </div>
            ) : searchError || resultCount === 0 ? (
              <p role="status" className="py-6 text-center text-sm text-white/75">{searchError ? <button type="button" className="p-3" onClick={() => void executeSearch(heroQuery, 1, false, false)}>搜索失败，点此重试</button> : "没有找到匹配的结果"}</p>
            ) : (
              <>
                {/* 歌手和专辑排在单曲之前。 */}
                {section !== 1 && (heroArtists.length > 0 || heroAlbums.length > 0) && (
                  <div className="flex flex-col gap-2">
                    {(section === 0 || section === 2) && heroArtists.length > 0 && (
                      <div className="grid grid-cols-2 gap-2 pb-0.5">
                        {heroArtists.slice(0, section === 0 ? 2 : undefined).map((ar) => (
                          <button
                            key={ar.id}
                            type="button"
                            onMouseEnter={() => ar.avatar && updateHeroHoverWallpaper(ar.avatar)}
                            onMouseLeave={() => updateHeroHoverWallpaper("")}
                            onClick={() => {
                              rememberCurrentSearch();
                              if (!pageOpen) setHeroResultsOpen(false);
                              setCatalogTarget({ type: "artist", id: ar.id, name: ar.name });
                            }}
                            className="flex min-w-0 items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.06] px-3 py-2 text-left transition hover:border-white/25 hover:bg-white/[0.12]"
                          >
                            <CoverImage
                              cover={ar.avatar} name={ar.name}
                              alt={ar.name}
                              className="h-10 w-10 shrink-0 rounded-full object-cover"
                            />
                            <div className="min-w-0 max-w-[140px]">
                              <div className="flex min-w-0 items-center gap-1 text-xs font-bold text-white">
                                <SongSourceIcon source={ar.source} className="h-[12px] w-[12px]" />
                                <span className="truncate">{ar.name}</span>
                              </div>
                              <div className="text-[10px] text-white/60">{sourceLabel(ar)} · 歌手</div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}

                    {(section === 0 || section === 3) && heroAlbums.length > 0 && (
                      <div className="grid grid-cols-2 gap-2 pb-0.5">
                        {heroAlbums.slice(0, section === 0 ? 2 : undefined).map((al) => (
                          <button
                            key={al.id}
                            type="button"
                            onMouseEnter={() => al.cover && updateHeroHoverWallpaper(al.cover)}
                            onMouseLeave={() => updateHeroHoverWallpaper("")}
                            onClick={() => {
                              rememberCurrentSearch();
                              if (!pageOpen) setHeroResultsOpen(false);
                              setCatalogTarget({ type: "album", id: al.id, name: al.name });
                            }}
                            className="flex min-w-0 items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.05] px-2.5 py-2 text-left transition hover:border-white/25 hover:bg-white/[0.11]"
                          >
                            <CoverImage
                              cover={al.cover} name={al.name}
                              alt={al.name}
                              className="h-10 w-10 shrink-0 rounded-xl object-cover"
                            />
                            <div className="min-w-0 max-w-[160px]">
                              <div className="flex min-w-0 items-center gap-1 text-xs font-semibold text-white">
                                <SongSourceIcon source={al.source} className="h-[12px] w-[12px]" />
                                <span className="truncate">{al.name}</span>
                              </div>
                              <div className="flex items-center gap-1 truncate text-[10px] text-white/50">
                                <Disc3 className="h-2.5 w-2.5 shrink-0" />
                                <span className="truncate">{sourceLabel(al)} · {al.artistName || "专辑"}</span>
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {(section === 0 || section === 1) && <>
                <div className="flex flex-col gap-0.5">
                  {heroResults.map((item, idx) => (
                    <div
                      key={item.id}
                      onMouseEnter={() => item.cover && updateHeroHoverWallpaper(item.cover)}
                      onMouseLeave={() => updateHeroHoverWallpaper("")}
                      className="search-song group flex w-full items-center gap-2 rounded-2xl px-2 py-1.5 text-white/90 transition hover:bg-white/10 hover:text-white"
                    >
                      <button
                        type="button"
                        onClick={(ev) => {
                          rememberCurrentSearch();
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
                          <div className="flex min-w-0 items-center gap-1.5 text-sm font-semibold">
                            <SongSourceIcon source={item.source} />
                            <span className="truncate">
                              {item.tns ? `${item.name} (${item.tns})` : item.name}
                            </span>
                          </div>
                          <div className="truncate text-xs text-white/60">
                            {source === "all" && sourceLabel(item) + " · "}{item.artists}{item.album && item.album !== item.name && <span className="md:hidden"> · {item.album}</span>}
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          rememberCurrentSearch();
                          handleEnqueueSong(item);
                        }}
                        title="加入播放列表" aria-label={`加入播放列表：${item.name}`}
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

                {(hasMore || loadingMore || loadMoreError) && (
                  <div className="flex flex-col items-center gap-1 pb-1 pt-1">
                    {loadMoreError && (
                      <span role="status" className="text-[11px] text-white/50">加载更多失败</span>
                    )}
                    <button
                      type="button"
                      disabled={loadingMore}
                      onClick={handleLoadMore}
                      className="rounded-full bg-white/10 px-4 py-1.5 text-xs font-medium text-white/80 transition hover:bg-white/20 hover:text-white disabled:cursor-wait disabled:opacity-60"
                    >
                      {loadingMore ? "加载中…" : loadMoreError ? "重试加载更多" : "加载更多"}
                    </button>
                  </div>
                )}
                </>}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
