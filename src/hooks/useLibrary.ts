import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FavoriteRecord, HistoryRecord, PlatformAccountInfo, PlaylistRecord, SkippedPlaylistInfo, SongMeta, UserProfile } from "@/types/music";

type Library = {
  user: UserProfile | null;
  favorites: FavoriteRecord[];
  playlists: PlaylistRecord[];
  history: HistoryRecord[];
  platforms: PlatformAccountInfo[];
  skippedPlaylists: SkippedPlaylistInfo[];
  version: string;
  canImport: boolean;
};
const empty: Library = { user:null, favorites:[], playlists:[], history:[], platforms:[], skippedPlaylists:[], version:"", canImport:false };
export type LibraryActionResult = { ok: true } | { ok: false; message: string };
type WriteResult = { ok: true; item?: { id: number }; message?: string; hidden?: boolean } | Extract<LibraryActionResult, { ok: false }>;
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
  const activeActions = useRef(new Map<string, symbol>());
  const [pendingActions, setPendingActions] = useState<ReadonlySet<string>>(new Set());
  const favoriteIds = useMemo(() => new Set(library.favorites.map(f => f.songId)), [library.favorites]);

  const stop = useCallback(() => {
    pending.current?.abort();
    clearTimeout(retry.current);
  }, []);

  const replace = useCallback((next:Library) => {
    if (current.current.user?.id !== next.user?.id) {
      // 切换账号后忽略上一会话未完成的操作结果。
      epoch.current++;
      activeActions.current.clear();
      setPendingActions(new Set());
      setWarning("");
    }
    current.current = next;
    setLibrary(next);
  }, []);

  // 同一时间只保留一个读取请求。页面唤醒时先获取最新数据，再按版本号长轮询。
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
      if (data) replace(data.user ? {...empty,...data,canImport:res.headers.get("x-uta-legacy")==="1"} : empty);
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
    // 浏览器标签页共享会话 Cookie，此通道只通知状态变化，不传递凭据或用户资料。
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

  async function write(path: string, data?: object, action?: string, method = data ? "POST" : "DELETE"): Promise<WriteResult> {
    // 账号编辑弹窗自行展示错误，不覆盖曲库同步提示。
    const reportToLibrary = action !== "account";
    const owner = library.user?.id;
    if (!owner || owner !== current.current.user?.id) {
      return { ok: false, message: "登录状态已变更，请重新打开曲库" };
    }
    const generation = epoch.current;
    const token = Symbol();
    if (action) {
      if (activeActions.current.has(action)) return { ok: false, message: "该操作正在处理" };
      activeActions.current.set(action, token);
      setPendingActions(new Set(activeActions.current.keys()));
    }
    try {
      const res = await fetch("/api/"+path, {
        method,
        headers:{"Content-Type":"application/json","X-Uta-User":String(owner)},
        body:data && JSON.stringify(data),
        signal:AbortSignal.timeout(45000),
      });
      const result = await res.json().catch(() => null);
      if (epoch.current !== generation) return { ok: false, message: "登录状态已变更，请重新打开曲库" };
      if (!res.ok) {
        if (res.status === 401 || res.status === 404 || res.status === 409) void refreshUserLibrary();
        const message = result?.message || "未能保存，请重试";
        if (reportToLibrary) setWarning(message);
        return { ok: false, message };
      }
      if (!result) throw new Error("Missing library response");
      if (reportToLibrary) setWarning("");
      if (action) await refreshUserLibrary();
      else if (!online) void refreshUserLibrary();
      if (epoch.current !== generation) return { ok: false, message: "登录状态已变更，请重新打开曲库" };
      return { ok: true, item: result.item, message: result.message, hidden: result.hidden };
    } catch {
      const message = "操作结果未确认，请联网后刷新曲库再试";
      if (epoch.current === generation) {
        if (reportToLibrary) setWarning(message);
        void refreshUserLibrary();
      }
      return { ok: false, message };
    } finally {
      if (action && activeActions.current.get(action) === token) {
        activeActions.current.delete(action);
        setPendingActions(new Set(activeActions.current.keys()));
      }
    }
  }

  async function save(path: string, data?: object) {
    const result = await write(path, data);
    return result.ok ? result : undefined;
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
  async function addTrack(id: number, song: SongMeta) {
    const playlist = current.current.playlists.find(pl => pl.id === id);
    if (playlist?.songs.some(row => row.songId === song.id)) {
      return { ok: false as const, message: "歌曲已在歌单中" };
    }
    const key = `playlist-song:${id}:${song.id}`;
    if (playlist?.hiddenSongs?.some(row => row.songId === song.id)) {
      return write(`playlists/${id}/songs?songId=${encodeURIComponent(song.id)}`, undefined, key, "PATCH");
    }
    return write("playlists/" + id + "/songs", fields(song), key);
  }

  return {
    ...library, platformAccounts:library.platforms, favoriteIds, online, warning, signedIn, pendingActions, addTrack,
    refreshUserLibrary, logout,
    async recordPlayback(song:SongMeta) {
      if (current.current.user) {
        const record: HistoryRecord = {
          id: -Date.now(),
          ...fields(song),
          playedAt: new Date().toISOString(),
        };
        replace({
          ...current.current,
          history: [record, ...current.current.history.filter(item => item.songId !== song.id)].slice(0, 50),
        });
      }
      await save("history",fields(song));
    },
    async toggleFavorite(song:SongMeta) {
      const action = "favorite:" + song.id;
      if (current.current.favorites.some(favorite => favorite.songId === song.id)) {
        return write("favorites?songId=" + encodeURIComponent(song.id), undefined, action);
      }
      return write("favorites", fields(song), action);
    },
    async createPlaylist(name:string) { return (await save("playlists",{name}))?.item?.id; },
    async updateAccount(change: { username: string } | { currentPassword: string; newPassword: string; confirmPassword: string }) {
      const path = "username" in change ? "auth/me" : "auth/password";
      // 避免旧会话的长轮询在新 Cookie 写入前返回未登录状态。
      stop();
      const result = await write(path, change, "account", "PATCH");
      if (!result.ok) void refreshUserLibrary();
      else if (path === "auth/password") sessions.current?.postMessage("changed");
      return result;
    },
    async handleDeletePlaylist(id:number) { return write("playlists/" + id, undefined, "playlist:" + id); },
    async handleAddTrackToPlaylist(id:number,song:SongMeta) { return (await addTrack(id, song)).ok; },
    async handleRemoveSongFromPlaylist(id:number,songId:string) {
      return write("playlists/" + id + "/songs?songId=" + encodeURIComponent(songId), undefined, `playlist-song:${id}:${songId}`);
    },
    async restoreAllPlaylistSongs(id: number) {
      return write(`playlists/${id}/songs?restoreAll=true`, undefined, `restore-all:${id}`, "PATCH");
    },
    async restorePlaylistSong(id: number, songId: string) {
      return write("playlists/" + id + "/songs?songId=" + encodeURIComponent(songId), undefined, `playlist-song:${id}:${songId}`, "PATCH");
    },
    async handleClearHistory() { return write("history", undefined, "clear-history"); },
    async unbindPlatform(account: PlatformAccountInfo) {
      const params = new URLSearchParams({ platform: account.platform, updatedAt: account.updatedAt });
      return write("platforms?" + params, undefined, "platform:" + account.platform);
    },
    async mergeLegacy(password:string) { return (await save("library/import",{password}))?.message; },
  };
}
