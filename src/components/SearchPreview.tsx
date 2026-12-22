import { useRef } from "react";
import { Disc3, Plus, X } from "lucide-react";
import { CoverImage } from "./CoverImage";
import { SongSourceIcon } from "./SongSourceIcon";
import { sections, type SearchActions } from "./SearchDetail";
import { formatTime } from "@/lib/client-utils";
import type { useSearch } from "@/hooks/useSearch";

interface Props extends Pick<SearchActions, "transitionToPlayer" | "handleEnqueueSong" | "setCatalogTarget"> {
  results: ReturnType<typeof useSearch>;
  section: number;
  setSection: (index: number) => void;
  setHeroResultsOpen: (open: boolean) => void;
  rememberCurrentSearch: () => void;
  updateHeroHoverWallpaper: (cover: string) => void;
  submit: () => void;
}

export function SearchPreview({ results, section, setSection, setHeroResultsOpen, rememberCurrentSearch,
  updateHeroHoverWallpaper, setCatalogTarget, transitionToPlayer, handleEnqueueSong, submit }: Props) {
  const gesture = useRef({ id: -1, x: 0, y: 0, moved: false });
  const wheelUntil = useRef(0);
  function changeSection(delta: number) {
    setSection(Math.min(sections.length - 1, Math.max(0, section + delta)));
  }
  const { items: heroResults, artists: heroArtists, albums: heroAlbums } = results.data;
  const heroSearching = results.loading;
  const searchError = results.error;
  const resultCount = [
    heroArtists.length + heroAlbums.length + heroResults.length,
    heroResults.length,
    heroArtists.length,
    heroAlbums.length,
  ][section];

  return (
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
      <div key={section} style={{ touchAction: "pan-y pinch-zoom" }} className="dock-content subtle-scroll min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-1 pb-1">
        {heroSearching ? (
          <div role="status" className="px-3 py-4 text-center text-sm text-white/55">
            <span className="max-md:sr-only">正在搜索…</span>
            <div aria-hidden className="search-skeleton md:hidden">{Array.from({length: 5}, (_, i) => <div key={i}/>)}</div>
          </div>
        ) : searchError || resultCount === 0 ? (
          <p role="status" className="py-6 text-center text-sm text-white/75">{searchError ? <button type="button" className="p-3" onClick={() => results.retry()}>搜索失败，点此重试</button> : "没有找到匹配的结果"}</p>
        ) : (
          <>
            {/* 歌手和专辑排在单曲之前。 */}
            {section !== 1 && (heroArtists.length > 0 || heroAlbums.length > 0) && (
              <div className="flex flex-col gap-2">
                {(section === 0 || section === 2) && heroArtists.length > 0 && (
                  <div className="grid grid-cols-2 gap-2 pb-0.5">
                    {heroArtists.slice(0, section === 0 ? 2 : 6).map((ar) => (
                      <button
                        data-candidate key={ar.id}
                        type="button"
                        onMouseEnter={() => ar.avatar && updateHeroHoverWallpaper(ar.avatar)}
                        onMouseLeave={() => updateHeroHoverWallpaper("")}
                        onClick={() => {
                          rememberCurrentSearch();
                          setHeroResultsOpen(false);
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
                          <div className="text-[10px] text-white/50">歌手</div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {(section === 0 || section === 3) && heroAlbums.length > 0 && (
                  <div className="grid grid-cols-2 gap-2 pb-0.5">
                    {heroAlbums.slice(0, section === 0 ? 2 : 6).map((al) => (
                      <button
                        data-candidate key={al.id}
                        type="button"
                        onMouseEnter={() => al.cover && updateHeroHoverWallpaper(al.cover)}
                        onMouseLeave={() => updateHeroHoverWallpaper("")}
                        onClick={() => {
                          rememberCurrentSearch();
                          setHeroResultsOpen(false);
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
                            <span className="truncate">{al.artistName || "专辑"}</span>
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
              {heroResults.slice(0, section === 0 ? 8 : 12).map((item, idx) => (
                <div
                  key={item.id}
                  onMouseEnter={() => item.cover && updateHeroHoverWallpaper(item.cover)}
                  onMouseLeave={() => updateHeroHoverWallpaper("")}
                  className="search-song group flex w-full items-center gap-2 rounded-2xl px-2 py-1.5 text-white/90 transition hover:bg-white/10 hover:text-white"
                >
                  <button
                    type="button"
                    data-candidate onClick={(ev) => {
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
                        {item.artists}{item.album && item.album !== item.name && <span className="md:hidden"> · {item.album}</span>}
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
            </>}
          </>
        )}
      </div>
      <button className="shrink-0 rounded-xl py-2 text-xs text-white/65 hover:bg-white/5 hover:text-white" onClick={submit}>
        查看全部搜索结果
      </button>
    </div>
  );
}
