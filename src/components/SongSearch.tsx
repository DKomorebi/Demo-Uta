import { SEARCH_DEBOUNCE_MS } from "@/config/interaction";
import { phoneQuery } from "@/lib/mobile";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { ChevronLeft, ArrowRight, History, Search, X } from "lucide-react";
import { addSearchHistory, loadSearchHistory, removeSearchHistory, saveSearchHistory } from "@/lib/search-history";
import { searchTypes, type SearchSource } from "@/lib/search-utils";
import { useSearch } from "@/hooks/useSearch";
import { useSearchTransition } from "@/hooks/useSearchTransition";
import type { SongMeta } from "@/types/music";
import { SearchPreview } from "./SearchPreview";
import { SearchSourceMenu } from "./SearchSourceMenu";
import { SearchDetail, type SearchActions } from "./SearchDetail";

interface Props extends SearchActions {
  heroSearchInputRef: RefObject<HTMLInputElement | null>;
  heroResultsOpen: boolean;
  setHeroResultsOpen: (open: boolean) => void;
  suggestions: SongMeta[];
  onHome: boolean;
  hasActivePlayback: boolean;
  onBlankClick: () => void;
  updateHeroHoverWallpaper: (cover: string) => void;
  detail: boolean;
  setDetail: (open: boolean) => void;
  blocked: boolean;
  closeLayer: () => void;
  scope: string;
}

export function SongSearch({ heroSearchInputRef, heroResultsOpen, setHeroResultsOpen, onHome, suggestions,
  hasActivePlayback, onBlankClick, updateHeroHoverWallpaper, detail, setDetail, blocked, closeLayer, scope, ...actions }: Props) {
  const [section, setSection] = useState(0);
  const [source, setSource] = useState<SearchSource>("all");
  const [heroQuery, setHeroQuery] = useState("");
  const [keyword, setKeyword] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [searchHovered, setSearchHovered] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const [formFocused, setFormFocused] = useState(false);
  const [pageOpen, setPageOpen] = useState(false);
  const host = useSearchTransition(detail);
  const searchExpanded = detail || pageOpen || searchHovered || formFocused || !!heroQuery || heroResultsOpen;
  const [history, setHistory] = useState<string[]>([]);
  const historyRef = useRef<string[]>([]);
  useEffect(() => {
    historyRef.current = loadSearchHistory();
    setHistory(historyRef.current);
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

  const updateHistory = useCallback((next: string[]) => {
    historyRef.current = next;
    setHistory(next);
    saveSearchHistory(next);
  }, []);

  const handleRemoveHistory = (term: string) => {
    updateHistory(removeSearchHistory(historyRef.current, term));
  };

  const clearHistory = () => {
    updateHistory([]);
  };


  const draft = heroQuery.trim();
  useEffect(() => {
    if (draft === keyword) return;
    const timer = window.setTimeout(() => setKeyword(draft), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [draft, keyword]);

  // 首页预览直接升级为详情，继续编辑时单独查询草稿，避免覆盖当前结果和滚动位置。
  const results = useSearch(detail ? submitted : keyword, source, searchTypes[section], scope);
  const editing = detail && keyword !== submitted && heroResultsOpen;
  const suggestionsQuery = useSearch(editing ? keyword : "", source, searchTypes[section], scope);
  const preview = editing ? suggestionsQuery : results;

  function edit(value: string) {
    setHeroQuery(value);
    setHeroResultsOpen(!!value.trim());
    if (!value.trim()) {
      setSection(0);
      setKeyword("");
    }
  }

  function submit(value: string) {
    const term = value.trim();
    if (!term) return;
    rememberKeyword(term);
    setKeyword(term);
    setSubmitted(term);
    setHeroQuery(term);
    setHeroResultsOpen(false);
    setDetail(true);
    if (window.matchMedia(phoneQuery).matches) setPageOpen(true);
    heroSearchInputRef.current?.blur();
  }

  const back = useCallback(() => {
    if (window.history.state?.utaSearch) window.history.back();
    setHeroResultsOpen(false);
    setSearchFocused(false);
    setSearchHovered(false);
    heroSearchInputRef.current?.blur();
    if (detail) {
      setDetail(false);
      setHeroQuery(submitted);
      setKeyword(submitted);
    } else if (pageOpen) {
      setHeroQuery("");
      setKeyword("");
      setSection(0);
    }
    setPageOpen(false);
  }, [detail, submitted, pageOpen, heroSearchInputRef, setHeroResultsOpen, setDetail]);

  const searching = pageOpen || detail;
  // 小窗与详情共享一次浏览器历史，先退出覆盖搜索的播放器或弹窗。
  useEffect(() => {
    if (!searching) return;
    const push = () => window.history.pushState({ ...window.history.state, utaSearch: true }, "");
    if (!window.history.state?.utaSearch) push();
    function pop() {
      if (!onHome || blocked) {
        push();
        closeLayer();
      } else {
        back();
      }
    }
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, [searching, onHome, blocked, back, closeLayer]);

  useEffect(() => {
    const media = window.matchMedia(phoneQuery);
    const resize = () => {
      if (!media.matches && pageOpen && !detail && window.history.state?.utaSearch) window.history.back();
      setPageOpen(media.matches && (detail || searchFocused || heroResultsOpen));
    };
    media.addEventListener("change", resize);
    return () => media.removeEventListener("change", resize);
  }, [detail, pageOpen, searchFocused, heroResultsOpen]);

  useEffect(() => {
    if (!onHome || blocked) return;
    function closePreview() {
      setHeroResultsOpen(false);
      heroSearchInputRef.current?.blur();
      if (detail) {
        setHeroQuery(submitted);
        setKeyword(submitted);
      }
    }
    function outside(e: PointerEvent) {
      if (!host.current?.contains(e.target as Node) || e.target === host.current) closePreview();
    }
    function escape(e: KeyboardEvent) {
      if (e.key !== "Escape" || e.isComposing || e.defaultPrevented) return;
      if ((heroResultsOpen && !pageOpen) || (detail && searchFocused && !draft)) closePreview();
      else if (detail || pageOpen) back();
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [onHome, blocked, detail, pageOpen, submitted, back, heroResultsOpen, setHeroResultsOpen, heroSearchInputRef, host, searchFocused, draft]);

  const showHistoryPanel = (pageOpen || searchFocused) && !draft && !heroResultsOpen && history.length > 0;
  return (
    <div ref={host} data-search-page={pageOpen} data-search-visible={onHome}
      data-has-playback={hasActivePlayback} data-stop-stage-click
      className="search-host hero-anim-in relative z-20 flex w-full max-w-[var(--search-max-width)] flex-col items-center"
      onClick={event => {
        if (!detail || heroResultsOpen || showHistoryPanel) return;
        const target = event.target as Element;
        if (target.closest("button,a,input,textarea,select,form,[role='slider'],.search-results,.search-history,.search-track,.search-catalog")) return;
        onBlankClick();
      }}
      onKeyDown={e => {
        if (e.nativeEvent.isComposing) { e.stopPropagation(); return; }
        if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
        const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("[data-candidate]"));
        if (!buttons.length) return;
        e.preventDefault();
        const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const next = current + (e.key === "ArrowDown" ? 1 : -1);
        (buttons[next] ?? heroSearchInputRef.current)?.focus();
      }}>
      {(detail || pageOpen) && <button className="search-back" aria-label="退出搜索" type="button" onClick={back}><ChevronLeft size={23} /></button>}
      <form
        role="search"
        onFocus={() => setFormFocused(true)}
        onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setFormFocused(false); }}
        onMouseEnter={() => setSearchHovered(true)}
        onMouseLeave={() => setSearchHovered(false)}
        onSubmit={event => { event.preventDefault(); submit(heroQuery); }}
        onClick={event => {
          if (!(event.target as Element).closest("button") && !searchFocused) heroSearchInputRef.current?.focus();
        }}
        className={`search-command-shell flex h-[56px] items-center gap-3 rounded-full cursor-text ${
          searchExpanded
            ? "is-expanded w-full pl-5 pr-2.5"
            : `w-[var(--search-width)] pl-[56px] pr-2.5 ${hasActivePlayback ? "is-dimmed" : ""}`
        }`}
      >
        <Search className="h-[18px] w-[18px] shrink-0 text-content/80" strokeWidth={2} />
        <div className="relative min-w-0 flex-1 text-[15px] font-medium">
          <span aria-hidden="true" className="search-label pointer-events-none absolute inset-y-0 left-0 flex items-center whitespace-nowrap text-content/80">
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
              if (heroQuery.trim() && !detail) setHeroResultsOpen(true);
            }}
            onBlur={() => setSearchFocused(false)}
            onChange={e => edit(e.target.value)}
            aria-label="搜索歌曲、歌手或专辑"
            className="block w-full bg-transparent text-content placeholder:text-content/60 outline-none"
          />
        </div>
        {searchExpanded && heroQuery && (
          <button
            type="button"
            aria-label="清空搜索"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              edit("");
              heroSearchInputRef.current?.focus();
            }}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-content/45 transition hover:bg-surface/10 hover:text-content"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
        {searchExpanded && <SearchSourceMenu source={source} detail={detail} change={value => {
          setSource(value);
          if (!detail) {
            heroSearchInputRef.current?.focus();
            setHeroResultsOpen(!!draft);
          }
        }} />}
        <button
          type="submit"
          aria-label="执行搜索"
          tabIndex={searchExpanded ? 0 : -1}
          className="search-submit flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface/15 text-content hover:scale-105 hover:bg-surface/25"
        >
          <ArrowRight className="h-4 w-4" strokeWidth={2.2} />
        </button>
      </form>

      {pageOpen && !detail && !heroQuery.trim() && !history.length && (
        <div className="search-suggestions">
          {[...new Set(suggestions.map(song => song.artists).filter(Boolean))].slice(0, 6).map(artist =>
            <button key={artist} onClick={() => submit(artist)}>{artist}</button>)}
        </div>
      )}
      {showHistoryPanel && (
        <div className="search-history thin-glass absolute left-0 right-0 top-[calc(100%+14px)] overflow-hidden rounded-panel p-3">
          <div className="flex items-center justify-between px-2 pb-2">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-content/45">
              <History className="h-3.5 w-3.5" />
              搜索历史
            </span>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={clearHistory}
              className="rounded-pill px-2 py-0.5 text-[11px] text-content/50 transition hover:bg-surface/10 hover:text-content"
            >
              清空
            </button>
          </div>
          <div className="subtle-scroll flex max-h-[260px] flex-col gap-0.5 overflow-y-auto px-1">
            {history.map((term) => (
              <div
                key={term}
                className="group flex w-full items-center gap-1 rounded-xl pr-1 transition hover:bg-surface/10"
              >
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => submit(term)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 px-2 py-2 text-left text-sm text-content/80 transition hover:text-content"
                >
                  <History className="h-3.5 w-3.5 shrink-0 text-content/40" />
                  <span className="truncate">{term}</span>
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleRemoveHistory(term)}
                  aria-label={`删除搜索历史 ${term}`}
                  className="rounded-pill p-1 text-content/35 opacity-0 transition hover:bg-surface/10 hover:text-content group-hover:opacity-100"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}


      {heroResultsOpen && draft && (
        <SearchPreview results={draft === keyword ? preview : { ...preview, loading: true }}
          section={section} setSection={setSection} setHeroResultsOpen={setHeroResultsOpen}
          rememberCurrentSearch={() => rememberKeyword(draft)} updateHeroHoverWallpaper={updateHeroHoverWallpaper}
          {...actions} submit={() => submit(draft)} />
      )}
      {detail && (
        <div className="search-detail-body" inert={heroResultsOpen || showHistoryPanel}>
          <SearchDetail key={results.key} results={results} section={section} source={source}
            keyword={submitted} select={setSection} {...actions} />
        </div>
      )}
    </div>
  );
}
