"use client";

import { SourceFilter, sourceNames } from "./SourceFilter";
import type { SearchSource } from "@/lib/search-utils";
import { CoverImage } from "./CoverImage";
import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { ArrowLeft, Check, Disc3, ListPlus, Play, Plus, X } from "lucide-react";
import type {
  AlbumDetailPayload,
  ArtistDetailPayload,
  PlaylistRecord,
  SongMeta,
  UserProfile,
} from "@/types/music";
import { formatTime } from "@/lib/client-utils";

gsap.registerPlugin(useGSAP);

export type CatalogTarget =
  | { type: "artist"; id: string; name?: string }
  | { type: "album"; id: string; name?: string; fromArtist?: { id: string; name?: string } }
  | null;

interface CatalogModalProps {
  target: CatalogTarget;
  user: UserProfile | null;
  playlists: PlaylistRecord[];
  onClose: () => void;
  onNavigate: (next: CatalogTarget) => void;
  onPlaySong: (song: SongMeta, queue: SongMeta[], index: number) => void;
  onEnqueueSong: (song: SongMeta) => void;
  onEnqueueAll: (songs: SongMeta[]) => void;
  onAddTrackToPlaylist: (playlistId: number, song: SongMeta) => Promise<boolean>;
  onRequireAuth: () => void;
}

export function CatalogModal({
  target,
  user,
  playlists,
  onClose,
  onNavigate,
  onPlaySong,
  onEnqueueSong,
  onEnqueueAll,
  onAddTrackToPlaylist,
  onRequireAuth,
}: CatalogModalProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);

  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [artistData, setArtistData] = useState<ArtistDetailPayload | null>(null);
  const [albumData, setAlbumData] = useState<AlbumDetailPayload | null>(null);
  const [pickerSong, setPickerSong] = useState<SongMeta | null>(null);
  const [toast, setToast] = useState("");

  const origin = target?.id.startsWith("qq:") ? "qq" : "netease";
  const [alternate, setAlternate] = useState<CatalogTarget>(null);
  const choosing = target !== null && alternate === target;
  const other = origin === "qq" ? "netease" : "qq";
  const [matches, setMatches] = useState<{ id: string; name: string; artistName?: string; alias?: string }[] | null>(null);
  const [failed, setFailed] = useState(false);
  const keyword = target?.name || (target?.type === "artist" ? artistData?.artist.name : albumData?.album.name);
  useEffect(() => {
    if (!choosing || !keyword) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ keyword, source: other, limit: "6" });
    fetch("/api/search?" + params, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw Error();
        return response.json();
      })
      .then(data => {
        if (!controller.signal.aborted) setMatches(data[target.type === "artist" ? "artists" : "albums"] ?? []);
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [choosing, keyword, target, other]);

  const switchSource = (source: SearchSource) => {
    setMatches(null);
    setFailed(false);
    setAlternate(source === origin ? null : target);
  };

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2200);
  };

  useGSAP(
    () => {
      if (!backdropRef.current || !sheetRef.current || !rootRef.current) return;
      if (target) {
        gsap.set(rootRef.current, { pointerEvents: "auto" });
        gsap.to(backdropRef.current, { autoAlpha: 1, duration: 0.28, ease: "power2.out" });
        gsap.fromTo(
          sheetRef.current,
          { y: 28, scale: 0.96, autoAlpha: 0 },
          { y: 0, scale: 1, autoAlpha: 1, duration: 0.4, ease: "power3.out" }
        );
      } else {
        gsap.to(backdropRef.current, { autoAlpha: 0, duration: 0.2, ease: "power2.in" });
        gsap.to(sheetRef.current, {
          y: 18,
          scale: 0.97,
          autoAlpha: 0,
          duration: 0.24,
          ease: "power2.in",
          onComplete: () => {
            if (rootRef.current) gsap.set(rootRef.current, { pointerEvents: "none" });
          },
        });
      }
    },
    { dependencies: [Boolean(target)], scope: rootRef }
  );

  const albumRequest = useRef<AbortController | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [albumStatus, setAlbumStatus] = useState<"idle" | "loading" | "error">("idle");

  async function showAllAlbums() {
    if (!artistData || albumRequest.current) return;
    setExpanded(true);
    const request = new AbortController();
    albumRequest.current = request;
    setAlbumStatus("loading");
    const albums = new Map(artistData.albums.map(album => [album.id, album]));
    let offset = artistData.nextAlbumOffset;
    try {
      while (offset != null) {
        const response = await fetch(
          `/api/artist/${encodeURIComponent(artistData.artist.id)}?offset=${offset}`,
          { signal: request.signal }
        );
        if (!response.ok) throw new Error("Album request failed");
        const page: Pick<ArtistDetailPayload, "albums" | "nextAlbumOffset"> = await response.json();
        if (request.signal.aborted) return;
        const previousSize = albums.size;
        for (const album of page.albums) albums.set(album.id, album);
        const next = page.nextAlbumOffset;
        if (next != null && (next <= offset || albums.size === previousSize)) {
          throw new Error("Album pagination stalled");
        }
        offset = next;
        setArtistData({ ...artistData, albums: Array.from(albums.values()), nextAlbumOffset: offset });
      }
      setAlbumStatus("idle");
    } catch {
      if (!request.signal.aborted) setAlbumStatus("error");
    } finally {
      if (albumRequest.current === request) albumRequest.current = null;
    }
  }

  useEffect(() => {
    setAlternate(null);
    if (!target) return;
    setExpanded(false);
    setAlbumStatus("idle");
    let alive = true;
    setLoading(true);
    setLoadFailed(false);
    setPickerSong(null);
    const endpoint =
      target.type === "artist"
        ? `/api/artist/${encodeURIComponent(target.id)}`
        : `/api/album/${encodeURIComponent(target.id)}`;

    fetch(endpoint)
      .then(async (r) => {
        if (!r.ok) throw new Error("加载详情失败");
        return r.json();
      })
      .then((d) => {
        if (!alive) return;
        if (target.type === "artist") {
          setArtistData(d.artist ? (d as ArtistDetailPayload) : null);
          setAlbumData(null);
        } else {
          setAlbumData(d.album ? (d as AlbumDetailPayload) : null);
          setArtistData(null);
        }
      })
      .catch(() => {
        if (!alive) return;
        setArtistData(null);
        setAlbumData(null);
        setLoadFailed(true);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    return () => {
      alive = false;
      albumRequest.current?.abort();
      albumRequest.current = null;
    };
  }, [target, reloadKey]);

  const formatYear = (ts?: number) => {
    if (!ts) return "";
    const d = new Date(ts);
    return Number.isNaN(d.getTime()) ? "" : `${d.getFullYear()} 年`;
  };

  return (
    <div
      ref={rootRef}
      className="fixed inset-0 z-[75] flex items-center justify-center p-4 md:p-8 pointer-events-none"
      aria-hidden={!target}
    >
      <div
        ref={backdropRef}
        onClick={onClose}
        className="absolute inset-0 bg-black/55 opacity-0 backdrop-blur-[10px]"
      />

      <div
        ref={sheetRef}
        className="thin-glass relative z-10 flex h-[min(84vh,820px)] w-full max-w-[920px] flex-col overflow-hidden rounded-[30px] opacity-0"
      >
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-2">
            {target?.type === "album" && target.fromArtist && (
              <button
                type="button"
                onClick={() => onNavigate({ type: "artist", id: target.fromArtist!.id, name: target.fromArtist!.name })}
                className="flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white/85 transition hover:bg-white/20"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>返回歌手</span>
              </button>
            )}
            <span className="text-xs font-semibold tracking-wider text-white/50">
              {target?.type === "artist" ? "歌手详情" : "专辑详情"}
            </span>
          </div>

          <div className="flex items-center gap-3">
            {toast && <span className="rounded-full bg-white/15 px-3 py-1 text-xs text-white">{toast}</span>}
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭详情页"
              className="rounded-full p-1.5 text-white/60 transition hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {target && keyword && <div className="pt-3">
          <SourceFilter value={choosing ? other : origin} includeAll={false} onChange={switchSource} />
        </div>}
        <div key={target?.id + String(choosing)} className="subtle-scroll flex-1 overflow-y-auto px-6 py-6 md:px-8">
          {choosing ? (
            <div className="mx-auto max-w-lg space-y-2 text-sm text-white/65">
              <p role="status" className="py-2 text-center">
                {failed ? "音源暂不可用" : !matches ? "搜索中…" : matches.length ? sourceNames[other] + " · " + keyword : "未找到匹配结果"}
              </p>
              {matches?.map(row => (
                <button type="button" key={row.id} className="flex w-full flex-col rounded-2xl bg-white/5 px-4 py-3 text-left transition hover:bg-white/10"
                  onClick={() => onNavigate({ type: target.type, id: row.id, name: row.name })}>
                  <span className="font-semibold text-white">{row.name}</span>
                  {row.artistName || row.alias}
                </button>
              ))}
            </div>
          ) : loading ? (
            <div className="flex h-full items-center justify-center text-sm text-white/55">加载中...</div>
          ) : target?.type === "artist" && artistData ? (
            <div className="flex flex-col gap-8">
              {/* 歌手信息 */}
              <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-center">
                <CoverImage
                  cover={artistData.artist.avatar} name={artistData.artist.name}
                  alt={artistData.artist.name}
                  className="h-28 w-28 shrink-0 rounded-full border border-white/20 object-cover shadow-[0_20px_48px_rgba(0,0,0,0.5)] md:h-32 md:w-32"
                />
                <div className="min-w-0 flex-1">
                  <h2 className="text-2xl font-extrabold tracking-tight text-white md:text-3xl">
                    {artistData.artist.name}
                  </h2>
                  {artistData.artist.alias && (
                    <p className="mt-1 text-sm text-white/55">{artistData.artist.alias}</p>
                  )}
                  <div className="mt-4 flex flex-wrap items-center gap-2.5">
                    {artistData.hotSongs.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          onPlaySong(artistData.hotSongs[0], artistData.hotSongs, 0);
                          onClose();
                        }}
                        className="flex items-center gap-1.5 rounded-full bg-white px-5 py-2 text-xs font-bold text-[#0c101a] transition hover:scale-[1.03]"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                        <span>播放热门歌曲</span>
                      </button>
                    )}
                    {artistData.hotSongs.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          onEnqueueAll(artistData.hotSongs);
                          showToast(`已将 ${artistData.hotSongs.length} 首热门加入队列`);
                        }}
                        className="flex items-center gap-1.5 rounded-full bg-white/[0.09] px-4 py-2 text-xs font-medium text-white transition hover:bg-white/18"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>全部加入队列</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* 专辑列表 */}
              {(artistData.albums.length > 0 || artistData.nextAlbumOffset != null) && (
                <section className="flex flex-col gap-3">
                  <h3 className="text-sm font-bold text-white/90">专辑</h3>
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
                    {artistData.albums.slice(0, expanded ? undefined : 12).map((al) => (
                      <button
                        key={al.id}
                        type="button"
                        onClick={() =>
                          onNavigate({
                            type: "album",
                            id: al.id,
                            name: al.name,
                            fromArtist: { id: artistData.artist.id, name: artistData.artist.name },
                          })
                        }
                        title={al.name}
                        className="group flex min-w-0 flex-col gap-2 rounded-2xl p-2 text-left transition hover:bg-white/[0.07]"
                      >
                        <div className="aspect-square w-full overflow-hidden rounded-xl border border-white/10 bg-white/5">
                          <CoverImage
                            loading="lazy" cover={al.cover} name={al.name}
                            alt={al.name}
                            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                          />
                        </div>
                        <div className="w-full min-w-0">
                          <div className="truncate text-xs font-semibold text-white">{al.name}</div>
                          <div className="truncate text-[11px] text-white/50">{formatYear(al.publishTime)}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                  {(artistData.nextAlbumOffset != null || artistData.albums.length > 12) && (
                    <button type="button" disabled={albumStatus === "loading"}
                      onClick={() => expanded && artistData.nextAlbumOffset == null ? setExpanded(false) : void showAllAlbums()}
                      className="mx-auto block rounded-full bg-white/10 px-5 py-2 text-sm text-white/85 transition hover:bg-white/20 disabled:opacity-60">
                      {albumStatus === "loading" ? "正在加载专辑…" : albumStatus === "error" || artistData.nextAlbumOffset === 0
                        ? "重试加载专辑" : expanded ? "收起专辑" : "显示更多"}
                    </button>
                  )}
                </section>
              )}

              {/* 热门歌曲 */}
              <section className="flex flex-col gap-2">
                <h3 className="text-sm font-bold text-white/90">热门歌曲</h3>
                <div className="flex flex-col gap-1">
                  {artistData.hotSongs.map((song, idx) => (
                    <div
                      key={song.id}
                      className="group flex items-center gap-3 rounded-2xl px-3 py-2 transition hover:bg-white/[0.08]"
                    >
                      <span className="w-5 shrink-0 text-center text-xs text-white/40">{idx + 1}</span>
                      <button
                        type="button"
                        onClick={() => {
                          onPlaySong(song, artistData.hotSongs, idx);
                          onClose();
                        }}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <CoverImage
                          cover={song.cover} name={song.name}
                          alt=""
                          className="h-10 w-10 shrink-0 rounded-xl bg-white/10 object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-semibold text-white">{song.name}</div>
                          <div className="truncate text-xs text-white/55">{song.album || song.artists}</div>
                        </div>
                      </button>
                      <div className="flex items-center gap-1 opacity-75 transition group-hover:opacity-100">
                        <button
                          type="button"
                          onClick={() => {
                            onEnqueueSong(song);
                            showToast(`已加入队列：${song.name}`);
                          }}
                          title="加入播放队列"
                          className="rounded-full p-2 text-white/65 transition hover:bg-white/12 hover:text-white"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (!user) {
                              onRequireAuth();
                              return;
                            }
                            setPickerSong(pickerSong?.id === song.id ? null : song);
                          }}
                          title="添加至歌单"
                          className="rounded-full p-2 text-white/65 transition hover:bg-white/12 hover:text-white"
                        >
                          <ListPlus className="h-4 w-4" />
                        </button>
                        <span className="w-11 text-right text-xs text-white/45">
                          {formatTime(song.duration / 1000)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          ) : target?.type === "album" && albumData ? (
            <div className="flex flex-col gap-7">
              {/* 专辑信息 */}
              <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-center">
                <CoverImage
                  cover={albumData.album.cover} name={albumData.album.name}
                  alt={albumData.album.name}
                  className="h-32 w-32 shrink-0 rounded-2xl border border-white/15 object-cover shadow-[0_20px_50px_rgba(0,0,0,0.55)] md:h-36 md:w-36"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs text-white/50">
                    <Disc3 className="h-3.5 w-3.5" />
                    <span>{formatYear(albumData.album.publishTime)}</span>
                    <span>· {albumData.songs.length} 首</span>
                  </div>
                  <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-white md:text-3xl">
                    {albumData.album.name}
                  </h2>
                  <p className="mt-1 text-sm font-medium text-white/70">{albumData.album.artistName}</p>
                  <div className="mt-4 flex flex-wrap items-center gap-2.5">
                    {albumData.songs.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          onPlaySong(albumData.songs[0], albumData.songs, 0);
                          onClose();
                        }}
                        className="flex items-center gap-1.5 rounded-full bg-white px-5 py-2 text-xs font-bold text-[#0c101a] transition hover:scale-[1.03]"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                        <span>播放专辑</span>
                      </button>
                    )}
                    {albumData.songs.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          onEnqueueAll(albumData.songs);
                          showToast(`已将整张专辑加入队列`);
                        }}
                        className="flex items-center gap-1.5 rounded-full bg-white/[0.09] px-4 py-2 text-xs font-medium text-white transition hover:bg-white/18"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>全部加入队列</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* 专辑曲目 */}
              <div className="flex flex-col gap-1">
                {albumData.songs.map((song, idx) => (
                  <div
                    key={song.id}
                    className="group flex items-center gap-3 rounded-2xl px-3 py-2.5 transition hover:bg-white/[0.08]"
                  >
                    <span className="w-6 shrink-0 text-center text-xs text-white/40">{idx + 1}</span>
                    <button
                      type="button"
                      onClick={() => {
                        onPlaySong(song, albumData.songs, idx);
                        onClose();
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="truncate text-sm font-semibold text-white">{song.name}</div>
                      <div className="truncate text-xs text-white/55">{song.artists}</div>
                    </button>
                    <div className="flex items-center gap-1 opacity-75 transition group-hover:opacity-100">
                      <button
                        type="button"
                        onClick={() => {
                          onEnqueueSong(song);
                          showToast(`已加入队列：${song.name}`);
                        }}
                        title="加入播放队列"
                        className="rounded-full p-2 text-white/65 transition hover:bg-white/12 hover:text-white"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!user) {
                            onRequireAuth();
                            return;
                          }
                          setPickerSong(pickerSong?.id === song.id ? null : song);
                        }}
                        title="添加至歌单"
                        className="rounded-full p-2 text-white/65 transition hover:bg-white/12 hover:text-white"
                      >
                        <ListPlus className="h-4 w-4" />
                      </button>
                      <span className="w-11 text-right text-xs text-white/45">
                        {formatTime(song.duration / 1000)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-sm text-white/45">
              <span>{loadFailed ? "加载失败，请稍后重试" : "暂无详情数据"}</span>
              {loadFailed && (
                <button
                  type="button"
                  onClick={() => setReloadKey((key) => key + 1)}
                  className="rounded-full bg-white/10 px-4 py-1.5 text-xs font-medium text-white/85 transition hover:bg-white/20"
                >
                  重新加载
                </button>
              )}
            </div>
          )}
        </div>

        {/* 歌单选择栏 */}
        {pickerSong && (
          <div className="border-t border-white/10 bg-[#101624]/90 px-6 py-3 backdrop-blur-xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="truncate text-xs font-medium text-white/80">
                将「{pickerSong.name}」添加到歌单：
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {playlists.length === 0 ? (
                  <span className="text-xs text-white/45">请先在我的曲库中新建歌单</span>
                ) : (
                  playlists.map((pl) => {
                    const exists = pl.songs.some((s) => s.songId === pickerSong.id);
                    return (
                      <button
                        key={pl.id}
                        type="button"
                        onClick={async () => {
                          if (!await onAddTrackToPlaylist(pl.id, pickerSong)) return;
                          showToast(`已加入「${pl.name}」`);
                          setPickerSong(null);
                        }}
                        className="flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 text-xs text-white transition hover:bg-white/20"
                      >
                        {exists && <Check className="h-3 w-3 text-emerald-300" />}
                        <span>{pl.name}</span>
                      </button>
                    );
                  })
                )}
                <button
                  type="button"
                  onClick={() => setPickerSong(null)}
                  className="rounded-full p-1 text-white/50 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
