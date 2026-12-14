import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FavoriteRecord, HistoryRecord, PlatformAccountInfo, PlaylistRecord, SongMeta, UserProfile } from "@/types/music";

type Library = {
  user: UserProfile | null;
  favorites: FavoriteRecord[];
  playlists: PlaylistRecord[];
  history: HistoryRecord[];
  platforms: PlatformAccountInfo[];
  version: string;
  canImport: boolean;
};
const empty: Library = { user:null, favorites:[], playlists:[], history:[], platforms:[], version:"", canImport:false };
function fields(song: SongMeta) {
  const {id:songId, name, artists, album, cover, duration} = song;
  return {songId, name, artists, album, cover, duration};
}

export function useLibrary() {
  const [library, setLibrary] = useState(empty);
  const [online, setOnline] = useState(true);
  const [warning, setWarning] = useState("");
  const current = useRef(empty);
  const sessions = useRef<BroadcastChannel | null>(null);
  const pending = useRef<AbortController | null>(null);
  const retry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const epoch = useRef(0);
  const favoriteIds = useMemo(() => new Set(library.favorites.map(f => f.songId)), [library.favorites]);

  const stop = useCallback(() => {
    pending.current?.abort();
    clearTimeout(retry.current);
  }, []);

  const replace = useCallback((next:Library) => {
    if (current.current.user?.id !== next.user?.id) {
      epoch.current++;
      setWarning("");
    }
    current.current = next;
    setLibrary(next);
  }, []);

  // Only one read can be live. Every wake-up gets a fresh snapshot before waiting again.
  const refreshUserLibrary = useCallback(async function refresh(wait = false): Promise<void> {
    stop();
    if (document.hidden) return;
    const controller = new AbortController();
    pending.current = controller;
    const version = wait && current.current.version;
    try {
      const res = await fetch("/api/library" + (version ? "?after=" + encodeURIComponent(version) : ""), {
        cache:"no-store", signal:AbortSignal.any([controller.signal,AbortSignal.timeout(35000)]),
      });
      if (!res.ok) throw Error();
      const data = res.status === 204 ? null : await res.json();
      if (controller.signal.aborted) return;
      if (data) replace(data.user ? {...data,canImport:res.headers.get("x-uta-legacy")==="1"} : empty);
      setOnline(true);
      if (current.current.user) retry.current = setTimeout(() => void refresh(true), 200);
    } catch {
      if (controller.signal.aborted) return;
      setOnline(false);
      retry.current = setTimeout(() => void refresh(), 6000);
    }
  }, [replace,stop]);

  useEffect(() => {
    const wake = () => void refreshUserLibrary();
    // Session cookies are shared by browser tabs. Never send a token or profile on this channel.
    const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("uta-session") : null;
    sessions.current = channel;
    if (channel) channel.onmessage = () => {
      stop();
      replace(empty);
      wake();
    };
    wake();
    document.addEventListener("visibilitychange",wake);
    window.addEventListener("focus",wake);
    window.addEventListener("online",wake);
    return () => {
      stop();
      channel?.close();
      sessions.current = null;
      document.removeEventListener("visibilitychange",wake);
      window.removeEventListener("focus",wake);
      window.removeEventListener("online",wake);
    };
  }, [refreshUserLibrary,replace,stop]);

  function signedIn(user:UserProfile) {
    stop();
    replace({...empty,user});
    sessions.current?.postMessage("changed");
    void refreshUserLibrary();
  }

  async function save(path:string, data?:object) {
    const owner = library.user?.id;
    if (!owner || owner !== current.current.user?.id) return;
    const generation = epoch.current;
    try {
      const res = await fetch("/api/"+path, {
        method:data ? "POST":"DELETE",
        headers:{"Content-Type":"application/json","X-Uta-User":String(owner)},
        body:data && JSON.stringify(data),
        signal:AbortSignal.timeout(45000),
      });
      const result = await res.json();
      if (epoch.current !== generation) return;
      if (!res.ok) {
        if (res.status===401) void refreshUserLibrary();
        setWarning(result.message || "未能保存，请重试");
        return;
      }
      setWarning("");
      // The outstanding read wakes on writes. Recover immediately after reconnecting.
      if (!online) void refreshUserLibrary();
      return result as {item?:{id:number};message?:string};
    } catch {
      if (epoch.current === generation) setWarning("保存结果未确认，请联网后刷新曲库");
    }
  }
  async function logout() {
    stop();
    try {
      const res = await fetch("/api/auth/logout",{method:"POST",signal:AbortSignal.timeout(10000)});
      if (!res.ok) throw Error();
      stop();
      replace(empty);
      sessions.current?.postMessage("changed");
      return true;
    } catch {
      setWarning("退出失败，请检查网络");
      void refreshUserLibrary();
      return false;
    }
  }
  return {
    ...library, platformAccounts:library.platforms, favoriteIds, online, warning, signedIn,
    refreshUserLibrary, logout,
    async recordPlayback(song:SongMeta) { await save("history",fields(song)); },
    async toggleFavorite(song:SongMeta) {
      if (favoriteIds.has(song.id)) await save("favorites?songId="+encodeURIComponent(song.id));
      else await save("favorites",fields(song));
    },
    async createPlaylist(name:string) { return (await save("playlists",{name}))?.item?.id; },
    async handleDeletePlaylist(id:number) { await save("playlists/"+id); },
    async handleAddTrackToPlaylist(id:number,song:SongMeta) { return Boolean(await save("playlists/"+id+"/songs",fields(song))); },
    async handleRemoveSongFromPlaylist(id:number,songId:string) {
      await save("playlists/"+id+"/songs?songId="+encodeURIComponent(songId));
    },
    async handleClearHistory() { await save("history"); },
    async mergeLegacy(password:string) { return (await save("library/import",{password}))?.message; },
  };
}
