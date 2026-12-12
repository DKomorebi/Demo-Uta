import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FavoriteRecord, HistoryRecord, PlatformAccountInfo, PlaylistRecord, SongMeta, UserProfile } from "@/types/music";

type Section = "favorites" | "playlists" | "history" | "platforms";
const all: Section[] = ["favorites", "playlists", "history", "platforms"];
function songBody(song: SongMeta) {
  const { id, name, artists, album, cover, duration } = song;
  return { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ songId: id, name, artists, album, cover, duration }) };
}

export function useLibrary() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [favorites, setFavorites] = useState<FavoriteRecord[]>([]);
  const [playlists, setPlaylists] = useState<PlaylistRecord[]>([]);
  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const [platformAccounts, setPlatformAccounts] = useState<PlatformAccountInfo[]>([]);
  const favoriteIds = useMemo(() => new Set(favorites.map((f) => f.songId)), [favorites]);
  const requests = useRef(new Map<Section, AbortController>());
  const epoch = useRef(0);

  const invalidate = useCallback(() => {
    epoch.current++;
    requests.current.forEach(c => c.abort());
    requests.current.clear();
  }, []);

  const refreshUserLibrary = useCallback(async (sections = all) => {
    const setters = { favorites: setFavorites, playlists: setPlaylists, history: setHistory, platforms: setPlatformAccounts };
    await Promise.all(sections.map(async section => {
      requests.current.get(section)?.abort();
      const controller = new AbortController();
      requests.current.set(section, controller);
      try {
        const res = await fetch("/api/" + section, { signal: controller.signal });
        if (!res.ok) return;
        const data = await res.json();
        if (!controller.signal.aborted) setters[section](data.items ?? []);
      } catch {
        if (!controller.signal.aborted) console.warn("曲库暂时无法更新", section);
      }
    }));
  }, []);

  useEffect(() => {
    const generation = epoch.current;
    fetch("/api/auth/me").then(r => r.json()).then(d => {
      if (d.user && generation === epoch.current) {
        setUser(d.user);
        void refreshUserLibrary();
      }
    }).catch(() => {});
    return invalidate;
  }, [refreshUserLibrary, invalidate]);

  const recordPlayback = useCallback(async (song: SongMeta) => {
    if (!user) return;
    const generation = epoch.current;
    try {
      const res = await fetch("/api/history", songBody(song));
      if (res.status !== 201) return;
      const { item } = await res.json();
      if (generation !== epoch.current) return;
      requests.current.get("history")?.abort();
      setHistory(items => [item, ...items.filter(i => i.songId !== song.id)].slice(0, 50));
    } catch { console.warn("播放历史未保存"); }
  }, [user]);

  async function toggleFavorite(song: SongMeta) {
    const removing = favoriteIds.has(song.id);
    const res = removing
      ? await fetch("/api/favorites?songId=" + encodeURIComponent(song.id), { method: "DELETE" })
      : await fetch("/api/favorites", songBody(song));
    if (res.ok) await refreshUserLibrary(["favorites"]);
  }

  async function createPlaylist(name: string) {
    const res = await fetch("/api/playlists", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }),
    });
    if (!res.ok) return undefined;
    const { item } = await res.json();
    setPlaylists(items => [item, ...items.filter(p => p.id !== item.id)]);
    return item.id as number;
  }

  async function handleDeletePlaylist(id: number) {
    const res = await fetch("/api/playlists/" + id, { method: "DELETE" });
    if (res.ok) setPlaylists(items => items.filter(p => p.id !== id));
  }

  async function handleAddTrackToPlaylist(id: number, song: SongMeta) {
    const res = await fetch("/api/playlists/" + id + "/songs", songBody(song));
    if (!res.ok) return;
    const { item } = await res.json();
    setPlaylists(items => items.map(p => p.id === id ? {
      ...p, cover: song.cover || p.cover, songs: [item, ...p.songs.filter(s => s.songId !== song.id)],
    } : p));
  }

  async function handleRemoveSongFromPlaylist(id: number, songId: string) {
    const res = await fetch("/api/playlists/" + id + "/songs?songId=" + encodeURIComponent(songId), { method: "DELETE" });
    if (res.ok) setPlaylists(items => items.map(p => p.id === id
      ? { ...p, songs: p.songs.filter(s => s.songId !== songId) } : p));
  }

  async function handleClearHistory() {
    const res = await fetch("/api/history", { method: "DELETE" });
    if (res.ok) {
      requests.current.get("history")?.abort();
      setHistory([]);
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    invalidate();
    setUser(null);
    setFavorites([]);
    setPlaylists([]);
    setHistory([]);
    setPlatformAccounts([]);
  }

  return { user, setUser, favorites, playlists, history, platformAccounts, favoriteIds, refreshUserLibrary,
    recordPlayback, toggleFavorite, createPlaylist, handleDeletePlaylist, handleAddTrackToPlaylist,
    handleRemoveSongFromPlaylist, handleClearHistory, logout };
}
