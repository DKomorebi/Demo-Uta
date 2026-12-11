"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import {
  X,
  Heart,
  ListMusic,
  History,
  Link2,
  Plus,
  Trash2,
  LogOut,
  Play,
  RefreshCw,
  QrCode,
  KeyRound,
  ChevronDown,
} from "lucide-react";
import type {
  FavoriteRecord,
  HistoryRecord,
  PlatformAccountInfo,
  PlaylistRecord,
  SongMeta,
  UserProfile,
} from "@/types/music";
import { formatTime, getProxiedCoverUrl, makeFallbackCover } from "@/lib/client-utils";

gsap.registerPlugin(useGSAP);

export type LibraryTab = "favorites" | "playlists" | "history" | "platforms";

interface LibraryDrawerProps {
  open: boolean;
  initialTab: LibraryTab;
  user: UserProfile | null;
  favorites: FavoriteRecord[];
  playlists: PlaylistRecord[];
  history: HistoryRecord[];
  platformAccounts: PlatformAccountInfo[];
  currentTrack: SongMeta | null;
  onClose: () => void;
  onAuthSuccess: (user: UserProfile) => void;
  onLogout: () => void;
  onPlaySong: (song: SongMeta, queue: SongMeta[], index: number) => void;
  onToggleFavorite: (song: SongMeta) => Promise<void>;
  onCreatePlaylist: (name: string) => Promise<boolean>;
  onDeletePlaylist: (playlistId: number) => Promise<void>;
  onAddTrackToPlaylist: (playlistId: number, song: SongMeta) => Promise<void>;
  onRemoveSongFromPlaylist: (playlistId: number, songId: string) => Promise<void>;
  onClearHistory: () => Promise<void>;
  onRefreshLibrary: () => Promise<void>;
}

export function LibraryDrawer({
  open,
  initialTab,
  user,
  favorites,
  playlists,
  history,
  platformAccounts,
  currentTrack,
  onClose,
  onAuthSuccess,
  onLogout,
  onPlaySong,
  onToggleFavorite,
  onCreatePlaylist,
  onDeletePlaylist,
  onAddTrackToPlaylist,
  onRemoveSongFromPlaylist,
  onClearHistory,
  onRefreshLibrary,
}: LibraryDrawerProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);

  const [tab, setTab] = useState<LibraryTab>(initialTab);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [account, setAccount] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);

  const [newPlaylistName, setNewPlaylistName] = useState("");
  const [expandedPlaylistId, setExpandedPlaylistId] = useState<number | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState("");

  // 平台自动登录与抓取 Cookie 状态
  const [activePlatform, setActivePlatform] = useState<"netease" | "qq">("netease");
  const [neteaseLoginTab, setNeteaseLoginTab] = useState<"qr" | "account">("qr");
  const [neteasePhone, setNeteasePhone] = useState("");
  const [neteasePass, setNeteasePass] = useState("");
  const [neteaseAuthBusy, setNeteaseAuthBusy] = useState(false);

  // 网易云扫码状态
  const [qrKey, setQrKey] = useState("");
  const [qrImage, setQrImage] = useState("");
  const [qrStatusText, setQrStatusText] = useState("");
  const [qrLoading, setQrLoading] = useState(false);

  // QQ 音乐扫码状态
  const [qqSessionId, setQqSessionId] = useState("");
  const [qqQrImage, setQqQrImage] = useState("");
  const [qqQrStatusText, setQqQrStatusText] = useState("");
  const [qqQrLoading, setQqQrLoading] = useState(false);

  // 折叠式高级手动 Cookie 选项
  const [showManualCookie, setShowManualCookie] = useState(false);
  const [selectedPlatform, setSelectedPlatform] = useState<"netease" | "qq">("qq");
  const [cookieInput, setCookieInput] = useState("");
  const [platformBusy, setPlatformBusy] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);

  useGSAP(
    () => {
      if (!panelRef.current || !backdropRef.current) return;
      if (open) {
        setTab(initialTab);
        gsap.set(rootRef.current, { pointerEvents: "auto" });
        gsap.to(backdropRef.current, { autoAlpha: 1, duration: 0.28, ease: "power2.out" });
        gsap.fromTo(
          panelRef.current,
          { xPercent: 108, autoAlpha: 0.4 },
          { xPercent: 0, autoAlpha: 1, duration: 0.42, ease: "power3.out" }
        );
      } else {
        gsap.to(backdropRef.current, { autoAlpha: 0, duration: 0.24, ease: "power2.in" });
        gsap.to(panelRef.current, {
          xPercent: 108,
          autoAlpha: 0,
          duration: 0.3,
          ease: "power2.in",
          onComplete: () => {
            if (rootRef.current) gsap.set(rootRef.current, { pointerEvents: "none" });
          },
        });
      }
    },
    { dependencies: [open, initialTab], scope: rootRef }
  );

  const showToast = useCallback((msg: string) => {
    setFeedbackMsg(msg);
    setTimeout(() => setFeedbackMsg(""), 3600);
  }, []);

  // 网易云账密直登 -> 后端代填并自动提取 Cookie 写入数据库
  const handleNeteaseAccountLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!neteasePhone.trim() || !neteasePass) return;
    const maskedPhone = neteasePhone.trim().replace(/^(\d{3})\d*(\d{4})$/, "$1****$2");
    console.log("[Client][Netease:AccountLogin] 发起网易云账密登录", { phone: maskedPhone });
    setNeteaseAuthBusy(true);
    try {
      const resp = await fetch("/api/platforms/netease/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: neteasePhone.trim(), password: neteasePass }),
      });
      const data = await resp.json();
      console.log("[Client][Netease:AccountLogin] 登录响应", { status: resp.status, ok: resp.ok, message: data.message, nickname: data.item?.nickname });
      if (!resp.ok) {
        showToast(data.message || "网易云登录失败");
      } else {
        setNeteasePass("");
        await onRefreshLibrary();
        showToast(data.message || "已自动登录并保存 Cookie");
      }
    } catch (err) {
      console.error("[Client][Netease:AccountLogin] 请求异常", err);
      showToast("网易云登录请求失败");
    } finally {
      setNeteaseAuthBusy(false);
    }
  };

  // 生成网易云官方登录二维码
  const handleGenerateNeteaseQr = useCallback(async () => {
    console.log("[Client][Netease:QrLogin] 请求生成二维码");
    setQrLoading(true);
    setQrStatusText("正在生成二维码...");
    try {
      const resp = await fetch("/api/platforms/netease/qr");
      const data = await resp.json();
      console.log("[Client][Netease:QrLogin] 二维码响应", { status: resp.status, hasKey: Boolean(data.key), hasImage: Boolean(data.qrImage) });
      if (!resp.ok || !data.key) {
        setQrStatusText(data.message || "生成二维码失败");
        setQrKey("");
        setQrImage("");
      } else {
        setQrKey(data.key);
        setQrImage(data.qrImage || "");
        setQrStatusText("请使用网易云音乐 App 扫码登录");
      }
    } catch (err) {
      console.error("[Client][Netease:QrLogin] 获取二维码异常", err);
      setQrStatusText("网络异常，无法获取二维码");
    } finally {
      setQrLoading(false);
    }
  }, []);

  // 生成 QQ 音乐官方扫码二维码
  const handleGenerateQqQr = useCallback(async () => {
    console.log("[Client][QQ:QrLogin] 请求生成二维码");
    setQqQrLoading(true);
    setQqQrStatusText("生成中...");
    try {
      const resp = await fetch("/api/platforms/qq/qr");
      const data = await resp.json();
      console.log("[Client][QQ:QrLogin] 二维码响应", { status: resp.status, hasSession: Boolean(data.sessionId), hasImage: Boolean(data.qrImage) });
      if (!resp.ok || !data.sessionId) {
        setQqQrStatusText(data.message || "获取二维码失败");
        setQqSessionId("");
        setQqQrImage("");
      } else {
        setQqSessionId(data.sessionId);
        setQqQrImage(data.qrImage || "");
        setQqQrStatusText("手机 QQ 扫码确认");
      }
    } catch (err) {
      console.error("[Client][QQ:QrLogin] 获取二维码异常", err);
      setQqQrStatusText("获取二维码失败");
    } finally {
      setQqQrLoading(false);
    }
  }, []);

  // 打开音源同步时自动加载当前选中平台的二维码
  useEffect(() => {
    if (!open || !user || tab !== "platforms") return;
    if (activePlatform === "netease" && neteaseLoginTab === "qr" && !qrImage && !qrLoading) {
      handleGenerateNeteaseQr();
    } else if (activePlatform === "qq" && !qqQrImage && !qqQrLoading) {
      handleGenerateQqQr();
    }
  }, [
    open,
    user,
    tab,
    activePlatform,
    neteaseLoginTab,
    qrImage,
    qrLoading,
    qqQrImage,
    qqQrLoading,
    handleGenerateNeteaseQr,
    handleGenerateQqQr,
  ]);

  // 轮询网易云二维码状态
  useEffect(() => {
    if (!open || !user || tab !== "platforms" || activePlatform !== "netease" || neteaseLoginTab !== "qr" || !qrKey) {
      return;
    }
    let active = true;
    const timer = window.setInterval(async () => {
      try {
        const resp = await fetch(`/api/platforms/netease/qr?key=${encodeURIComponent(qrKey)}`);
        const data = await resp.json();
        if (!active) return;
        console.log("[Client][Netease:QrLogin] 轮询结果", { code: data.code, message: data.message });
        if (data.code === 803) {
          window.clearInterval(timer);
          setQrKey("");
          setQrStatusText("已登录并保存 Cookie");
          await onRefreshLibrary();
          showToast("网易云已登录");
        } else if (data.code === 800) {
          window.clearInterval(timer);
          setQrKey("");
          setQrStatusText("二维码已过期，请刷新");
        } else if (data.message) {
          setQrStatusText(data.message);
        }
      } catch {
        // 忽略单次轮询抖动
      }
    }, 2500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [open, user, tab, activePlatform, neteaseLoginTab, qrKey, onRefreshLibrary, showToast]);

  // 轮询 QQ 音乐二维码状态
  useEffect(() => {
    if (!open || !user || tab !== "platforms" || activePlatform !== "qq" || !qqSessionId) return;
    let active = true;
    const timer = window.setInterval(async () => {
      try {
        const resp = await fetch(`/api/platforms/qq/qr?sessionId=${encodeURIComponent(qqSessionId)}`);
        const data = await resp.json();
        if (!active) return;
        console.log("[Client][QQ:QrLogin] 轮询结果", { code: data.code, message: data.message });
        if (data.code === 803) {
          window.clearInterval(timer);
          setQqSessionId("");
          setQqQrStatusText("已登录并保存 Cookie");
          await onRefreshLibrary();
          showToast("QQ 音乐已登录");
        } else if (data.code === 800) {
          window.clearInterval(timer);
          setQqSessionId("");
          setQqQrStatusText("二维码已过期，请刷新");
        } else if (data.message) {
          setQqQrStatusText(data.message);
        }
      } catch {
        // 忽略单次轮询抖动
      }
    }, 2500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [open, user, tab, activePlatform, qqSessionId, onRefreshLibrary, showToast]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    setAuthBusy(true);
    console.log(`[Client][Auth:${authMode}] 发起请求`, { account: authMode === "login" ? account.trim() : username.trim() });
    try {
      const endpoint = authMode === "login" ? "/api/auth/login" : "/api/auth/register";
      const payload =
        authMode === "login"
          ? { account: account.trim(), password }
          : { username: username.trim(), email: email.trim(), password };
      const resp = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await resp.json();
      console.log(`[Client][Auth:${authMode}] 响应结果`, { status: resp.status, ok: resp.ok, username: data.user?.username, message: data.message });
      if (!resp.ok) {
        setAuthError(data.message || "操作失败，请检查输入");
      } else if (data.user) {
        setPassword("");
        onAuthSuccess(data.user);
      }
    } catch (err) {
      console.error(`[Client][Auth:${authMode}] 请求异常`, err);
      setAuthError("网络异常，请稍后重试");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newPlaylistName.trim();
    if (!trimmed) return;
    const ok = await onCreatePlaylist(trimmed);
    if (ok) {
      setNewPlaylistName("");
      showToast(`已创建歌单「${trimmed}」`);
    }
  };

  const handleBindPlatform = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cookieInput.trim()) return;
    console.log("[Client][Platform:ManualCookie] 提交手动 Cookie", { platform: selectedPlatform, cookieLength: cookieInput.trim().length });
    setPlatformBusy(true);
    try {
      const resp = await fetch("/api/platforms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform: selectedPlatform, cookie: cookieInput.trim() }),
      });
      const data = await resp.json();
      console.log("[Client][Platform:ManualCookie] 保存响应", { status: resp.status, ok: resp.ok, nickname: data.item?.nickname, message: data.message });
      if (!resp.ok) {
        showToast(data.message || "绑定失败");
      } else {
        setCookieInput("");
        await onRefreshLibrary();
        showToast(`已绑定：${data.item?.nickname || selectedPlatform}`);
      }
    } catch (err) {
      console.error("[Client][Platform:ManualCookie] 请求异常", err);
      showToast("绑定请求失败");
    } finally {
      setPlatformBusy(false);
    }
  };

  const handleUnbindPlatform = async (platform: "netease" | "qq") => {
    await fetch(`/api/platforms?platform=${platform}`, { method: "DELETE" });
    await onRefreshLibrary();
    showToast("已解绑平台凭证");
  };

  const handleSyncPlatformPlaylists = async (platform: "netease" | "qq") => {
    setSyncBusy(true);
    try {
      const resp = await fetch("/api/platforms/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        showToast(data.message || "同步失败");
      } else {
        await onRefreshLibrary();
        showToast(data.message || "同步完成");
        setTab("playlists");
      }
    } catch {
      showToast("歌单同步异常");
    } finally {
      setSyncBusy(false);
    }
  };

  const toSongMeta = (r: {
    songId: string;
    name: string;
    artists: string;
    album: string;
    cover: string;
    duration: number;
  }): SongMeta => ({
    id: r.songId,
    name: r.name,
    artists: r.artists,
    album: r.album,
    cover: r.cover,
    coverProxy: r.cover ? getProxiedCoverUrl(r.cover) : "",
    duration: r.duration,
    source: r.songId.startsWith("qq:") ? "qq" : "netease",
  });

  const neteaseBound = platformAccounts.find((a) => a.platform === "netease");
  const qqBound = platformAccounts.find((a) => a.platform === "qq");

  return (
    <div ref={rootRef} className="fixed inset-0 z-[80] pointer-events-none" aria-hidden={!open}>
      <div
        ref={backdropRef}
        onClick={onClose}
        className="absolute inset-0 bg-black/40 opacity-0 backdrop-blur-[4px]"
      />

      <aside
        ref={panelRef}
        className="thin-glass absolute right-4 top-4 bottom-4 flex w-[min(440px,calc(100vw-32px))] flex-col rounded-3xl p-5 opacity-0"
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-white">
              {user ? user.username : authMode === "login" ? "登录" : "注册"}
            </h2>
            <p className="mt-0.5 text-xs text-white/55">
              {user ? user.email : "收藏曲目、管理歌单、同步网易云与 QQ 音乐音源"}
            </p>
          </div>
          <div className="flex items-center gap-1">
            {user && (
              <button
                type="button"
                onClick={onLogout}
                title="退出登录"
                className="rounded-full p-2 text-white/60 transition hover:scale-105 hover:text-white"
              >
                <LogOut className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭抽屉"
              className="rounded-full p-2 text-white/65 transition hover:scale-105 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {!user ? (
          <div className="flex flex-1 flex-col justify-center gap-5 py-6">
            <div className="flex gap-6 border-b border-white/10 pb-2 text-sm">
              <button
                type="button"
                onClick={() => {
                  setAuthMode("login");
                  setAuthError("");
                }}
                className={`pb-1 font-semibold transition ${
                  authMode === "login" ? "border-b-2 border-white text-white" : "text-white/50 hover:text-white/80"
                }`}
              >
                登录
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode("register");
                  setAuthError("");
                }}
                className={`pb-1 font-semibold transition ${
                  authMode === "register" ? "border-b-2 border-white text-white" : "text-white/50 hover:text-white/80"
                }`}
              >
                注册
              </button>
            </div>

            <form onSubmit={handleAuthSubmit} className="flex flex-col gap-3.5">
              {authMode === "login" ? (
                <input
                  type="text"
                  required
                  value={account}
                  onChange={(e) => setAccount(e.target.value)}
                  placeholder="用户名或邮箱"
                  className="w-full rounded-xl border border-white/12 bg-white/[0.07] px-4 py-3 text-sm text-white placeholder:text-white/40 outline-none transition focus:border-white/40"
                />
              ) : (
                <>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={24}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="用户名（2~24 位）"
                    className="w-full rounded-xl border border-white/12 bg-white/[0.07] px-4 py-3 text-sm text-white placeholder:text-white/40 outline-none transition focus:border-white/40"
                  />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="邮箱地址"
                    className="w-full rounded-xl border border-white/12 bg-white/[0.07] px-4 py-3 text-sm text-white placeholder:text-white/40 outline-none transition focus:border-white/40"
                  />
                </>
              )}

              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="密码（至少 6 位）"
                className="w-full rounded-xl border border-white/12 bg-white/[0.07] px-4 py-3 text-sm text-white placeholder:text-white/40 outline-none transition focus:border-white/40"
              />

              {authError && <p className="text-xs text-rose-300">{authError}</p>}

              <button
                type="submit"
                disabled={authBusy}
                className="mt-1 w-full rounded-full bg-white py-3 text-sm font-bold text-[#0c101a] transition hover:scale-[1.01] disabled:opacity-60"
              >
                {authBusy ? "处理中..." : authMode === "login" ? "立即登录" : "创建账号并登录"}
              </button>
            </form>
          </div>
        ) : (
          <>
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setTab("favorites")}
                className={`flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                  tab === "favorites" ? "bg-white/16 text-white" : "text-white/55 hover:text-white"
                }`}
              >
                <Heart className="h-3.5 w-3.5" />
                <span>收藏 ({favorites.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setTab("playlists")}
                className={`flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                  tab === "playlists" ? "bg-white/16 text-white" : "text-white/55 hover:text-white"
                }`}
              >
                <ListMusic className="h-3.5 w-3.5" />
                <span>歌单 ({playlists.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setTab("history")}
                className={`flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                  tab === "history" ? "bg-white/16 text-white" : "text-white/55 hover:text-white"
                }`}
              >
                <History className="h-3.5 w-3.5" />
                <span>历史 ({history.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setTab("platforms")}
                className={`flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                  tab === "platforms" ? "bg-white/16 text-white" : "text-white/55 hover:text-white"
                }`}
              >
                <Link2 className="h-3.5 w-3.5" />
                <span>音源同步</span>
              </button>
            </div>

            {feedbackMsg && (
              <div className="mt-2 rounded-xl bg-white/10 px-3 py-1.5 text-xs text-white/90">
                {feedbackMsg}
              </div>
            )}

            <div className="subtle-scroll mt-3 flex-1 overflow-y-auto pr-1">
              {/* 1. 收藏 */}
              {tab === "favorites" && (
                <div className="flex flex-col gap-1">
                  {favorites.length === 0 ? (
                    <p className="py-12 text-center text-sm text-white/45">暂无收藏曲目</p>
                  ) : (
                    favorites.map((fav, idx) => {
                      const queue = favorites.map(toSongMeta);
                      return (
                        <div
                          key={fav.id}
                          className="flex items-center gap-3 rounded-2xl p-2 transition hover:bg-white/[0.08]"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onPlaySong(queue[idx], queue, idx);
                              onClose();
                            }}
                            className="flex min-w-0 flex-1 items-center gap-3 text-left"
                          >
                            <img
                              src={getProxiedCoverUrl(fav.cover) || makeFallbackCover(fav.name)}
                              alt={fav.name}
                              className="h-11 w-11 shrink-0 rounded-xl bg-white/10 object-cover"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-sm font-semibold text-white">{fav.name}</div>
                              <div className="truncate text-xs text-white/60">{fav.artists}</div>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleFavorite(queue[idx])}
                            title="取消收藏"
                            className="rounded-full p-2 text-rose-300/80 transition hover:scale-110 hover:text-rose-300"
                          >
                            <Heart className="h-4 w-4 fill-current" />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* 2. 歌单 */}
              {tab === "playlists" && (
                <div className="flex flex-col gap-3">
                  <form onSubmit={handleCreatePlaylist} className="flex gap-2">
                    <input
                      type="text"
                      value={newPlaylistName}
                      onChange={(e) => setNewPlaylistName(e.target.value)}
                      placeholder="新建歌单名称..."
                      className="min-w-0 flex-1 rounded-xl border border-white/12 bg-white/[0.07] px-3.5 py-2 text-sm text-white placeholder:text-white/40 outline-none focus:border-white/35"
                    />
                    <button
                      type="submit"
                      className="flex items-center gap-1 rounded-xl bg-white/90 px-3.5 py-2 text-xs font-bold text-[#0c101a] transition hover:scale-[1.02]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>新建</span>
                    </button>
                  </form>

                  {playlists.length === 0 ? (
                    <p className="py-10 text-center text-sm text-white/45">
                      暂无歌单，可新建或在「音源同步」中同步网易云歌单
                    </p>
                  ) : (
                    playlists.map((pl) => {
                      const isExpanded = expandedPlaylistId === pl.id;
                      const queue = pl.songs.map(toSongMeta);
                      return (
                        <div key={pl.id} className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-3">
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setExpandedPlaylistId(isExpanded ? null : pl.id)}
                              className="flex min-w-0 flex-1 items-center gap-3 text-left"
                            >
                              <img
                                src={getProxiedCoverUrl(pl.cover) || makeFallbackCover(pl.name)}
                                alt={pl.name}
                                className="h-11 w-11 shrink-0 rounded-xl bg-white/10 object-cover"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-sm font-semibold text-white">{pl.name}</div>
                                <div className="text-xs text-white/55">{pl.songs.length} 首歌曲</div>
                              </div>
                            </button>

                            <div className="flex items-center gap-1">
                              {currentTrack && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await onAddTrackToPlaylist(pl.id, currentTrack);
                                    showToast(`已将「${currentTrack.name}」加入「${pl.name}」`);
                                  }}
                                  className="rounded-full px-2.5 py-1 text-xs text-white/80 transition hover:bg-white/12"
                                >
                                  + 当前曲
                                </button>
                              )}
                              {queue.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onPlaySong(queue[0], queue, 0);
                                    onClose();
                                  }}
                                  title="播放歌单"
                                  className="rounded-full p-2 text-white/75 transition hover:scale-110 hover:text-white"
                                >
                                  <Play className="h-4 w-4 fill-current" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onDeletePlaylist(pl.id)}
                                title="删除歌单"
                                className="rounded-full p-2 text-white/45 transition hover:text-rose-300"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="mt-2.5 flex flex-col gap-1 border-t border-white/10 pt-2">
                              {pl.songs.length === 0 ? (
                                <p className="py-3 text-center text-xs text-white/45">歌单内暂无歌曲</p>
                              ) : (
                                pl.songs.map((ps, sIdx) => (
                                  <div
                                    key={ps.id}
                                    className="flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 hover:bg-white/[0.07]"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onPlaySong(queue[sIdx], queue, sIdx);
                                        onClose();
                                      }}
                                      className="min-w-0 flex-1 text-left"
                                    >
                                      <div className="truncate text-xs font-medium text-white">{ps.name}</div>
                                      <div className="truncate text-[11px] text-white/55">{ps.artists}</div>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onRemoveSongFromPlaylist(pl.id, ps.songId)}
                                      className="p-1 text-white/40 hover:text-rose-300"
                                    >
                                      <X className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                ))
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* 3. 播放历史 */}
              {tab === "history" && (
                <div className="flex flex-col gap-1">
                  {history.length > 0 && (
                    <div className="mb-1 flex justify-end">
                      <button
                        type="button"
                        onClick={onClearHistory}
                        className="text-xs text-white/50 transition hover:text-white"
                      >
                        清空历史
                      </button>
                    </div>
                  )}
                  {history.length === 0 ? (
                    <p className="py-12 text-center text-sm text-white/45">暂无播放历史</p>
                  ) : (
                    history.map((item, idx) => {
                      const queue = history.map(toSongMeta);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            onPlaySong(queue[idx], queue, idx);
                            onClose();
                          }}
                          className="flex w-full items-center gap-3 rounded-2xl p-2 text-left transition hover:bg-white/[0.08]"
                        >
                          <img
                            src={getProxiedCoverUrl(item.cover) || makeFallbackCover(item.name)}
                            alt={item.name}
                            className="h-11 w-11 shrink-0 rounded-xl bg-white/10 object-cover"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-semibold text-white">{item.name}</div>
                            <div className="truncate text-xs text-white/60">{item.artists}</div>
                          </div>
                          <span className="shrink-0 text-xs text-white/45">
                            {formatTime(item.duration / 1000)}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              )}

              {/* 4. 音源同步（极简界面） */}
              {tab === "platforms" && (
                <div className="flex flex-col gap-3.5 py-1">
                  {/* 已绑定状态 */}
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5">
                      <div>
                        <div className="text-sm font-semibold text-white">网易云音乐</div>
                        <div className="text-xs text-white/50">
                          {neteaseBound ? neteaseBound.nickname : "未登录"}
                        </div>
                      </div>
                      {neteaseBound && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={syncBusy}
                            onClick={() => handleSyncPlatformPlaylists("netease")}
                            className="flex items-center gap-1 rounded-full bg-white/15 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-white/25 disabled:opacity-50"
                          >
                            <RefreshCw className={`h-3 w-3 ${syncBusy ? "animate-spin" : ""}`} />
                            <span>同步歌单</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUnbindPlatform("netease")}
                            className="p-1.5 text-white/45 hover:text-rose-300"
                            title="解绑"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5">
                      <div>
                        <div className="text-sm font-semibold text-white">QQ 音乐</div>
                        <div className="text-xs text-white/50">
                          {qqBound ? qqBound.nickname : "未登录"}
                        </div>
                      </div>
                      {qqBound && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={syncBusy}
                            onClick={() => handleSyncPlatformPlaylists("qq")}
                            className="flex items-center gap-1 rounded-full bg-white/15 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-white/25 disabled:opacity-50"
                          >
                            <RefreshCw className={`h-3 w-3 ${syncBusy ? "animate-spin" : ""}`} />
                            <span>同步歌单</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUnbindPlatform("qq")}
                            className="p-1.5 text-white/45 hover:text-rose-300"
                            title="解绑"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 自动登录抓取 Cookie */}
                  <div className="flex flex-col gap-3 rounded-2xl border border-white/12 bg-white/[0.04] p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex gap-1 rounded-full bg-white/[0.06] p-0.5 text-xs">
                        <button
                          type="button"
                          onClick={() => setActivePlatform("netease")}
                          className={`rounded-full px-3 py-1 font-medium transition ${
                            activePlatform === "netease" ? "bg-white text-[#0b101d]" : "text-white/65 hover:text-white"
                          }`}
                        >
                          网易云
                        </button>
                        <button
                          type="button"
                          onClick={() => setActivePlatform("qq")}
                          className={`rounded-full px-3 py-1 font-medium transition ${
                            activePlatform === "qq" ? "bg-white text-[#0b101d]" : "text-white/65 hover:text-white"
                          }`}
                        >
                          QQ 音乐
                        </button>
                      </div>

                      {activePlatform === "netease" && (
                        <div className="flex gap-1 text-[11px]">
                          <button
                            type="button"
                            onClick={() => setNeteaseLoginTab("qr")}
                            className={`flex items-center gap-1 rounded-full px-2 py-1 transition ${
                              neteaseLoginTab === "qr" ? "bg-white/18 text-white" : "text-white/50 hover:text-white"
                            }`}
                          >
                            <QrCode className="h-3 w-3" />
                            <span>扫码</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setNeteaseLoginTab("account")}
                            className={`flex items-center gap-1 rounded-full px-2 py-1 transition ${
                              neteaseLoginTab === "account" ? "bg-white/18 text-white" : "text-white/50 hover:text-white"
                            }`}
                          >
                            <KeyRound className="h-3 w-3" />
                            <span>账密</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {activePlatform === "netease" ? (
                      neteaseLoginTab === "qr" ? (
                        <div className="flex flex-col items-center gap-2.5 py-1">
                          {qrImage ? (
                            <div className="overflow-hidden rounded-2xl bg-white p-2 shadow-lg">
                              <img src={qrImage} alt="网易云扫码登录二维码" className="h-36 w-36 block" />
                            </div>
                          ) : (
                            <div className="flex h-36 w-36 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.05] text-xs text-white/45">
                              {qrLoading ? "生成中..." : "点击刷新"}
                            </div>
                          )}
                          <p className="text-xs text-white/70">{qrStatusText || "网易云 App 扫码登录"}</p>
                          <button
                            type="button"
                            disabled={qrLoading}
                            onClick={handleGenerateNeteaseQr}
                            className="flex items-center gap-1 rounded-full bg-white/12 px-3 py-1 text-xs text-white transition hover:bg-white/20 disabled:opacity-50"
                          >
                            <RefreshCw className={`h-3 w-3 ${qrLoading ? "animate-spin" : ""}`} />
                            <span>刷新</span>
                          </button>
                        </div>
                      ) : (
                        <form onSubmit={handleNeteaseAccountLogin} className="flex flex-col gap-2.5">
                          <input
                            type="tel"
                            required
                            value={neteasePhone}
                            onChange={(e) => setNeteasePhone(e.target.value)}
                            placeholder="手机号"
                            className="w-full rounded-xl border border-white/12 bg-white/[0.06] px-3 py-2 text-xs text-white placeholder:text-white/38 outline-none focus:border-white/35"
                          />
                          <input
                            type="password"
                            required
                            value={neteasePass}
                            onChange={(e) => setNeteasePass(e.target.value)}
                            placeholder="密码"
                            className="w-full rounded-xl border border-white/12 bg-white/[0.06] px-3 py-2 text-xs text-white placeholder:text-white/38 outline-none focus:border-white/35"
                          />
                          <button
                            type="submit"
                            disabled={neteaseAuthBusy}
                            className="w-full rounded-full bg-white/90 py-2 text-xs font-bold text-[#0b101d] transition hover:bg-white disabled:opacity-50"
                          >
                            {neteaseAuthBusy ? "登录中..." : "登录"}
                          </button>
                        </form>
                      )
                    ) : (
                      <div className="flex flex-col items-center gap-2.5 py-1">
                        {qqQrImage ? (
                          <div className="overflow-hidden rounded-2xl bg-white p-2 shadow-lg">
                            <img src={qqQrImage} alt="QQ音乐扫码登录二维码" className="h-36 w-36 block" />
                          </div>
                        ) : (
                          <div className="flex h-36 w-36 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.05] text-xs text-white/45">
                            {qqQrLoading ? "生成中..." : "点击刷新"}
                          </div>
                        )}
                        <p className="text-xs text-white/70">{qqQrStatusText || "手机 QQ 扫码登录"}</p>
                        <button
                          type="button"
                          disabled={qqQrLoading}
                          onClick={handleGenerateQqQr}
                          className="flex items-center gap-1 rounded-full bg-white/12 px-3 py-1 text-xs text-white transition hover:bg-white/20 disabled:opacity-50"
                        >
                          <RefreshCw className={`h-3 w-3 ${qqQrLoading ? "animate-spin" : ""}`} />
                          <span>刷新</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* 折叠：手动 Cookie */}
                  <div className="rounded-2xl border border-white/10 bg-white/[0.025]">
                    <button
                      type="button"
                      onClick={() => setShowManualCookie((v) => !v)}
                      className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs text-white/60 transition hover:text-white"
                    >
                      <span>手动填入 Cookie</span>
                      <ChevronDown
                        className={`h-4 w-4 transition-transform ${showManualCookie ? "rotate-180" : ""}`}
                      />
                    </button>

                    {showManualCookie && (
                      <form onSubmit={handleBindPlatform} className="flex flex-col gap-2.5 border-t border-white/10 p-3.5">
                        <div className="flex gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => setSelectedPlatform("qq")}
                            className={`rounded-full px-3 py-1 font-medium transition ${
                              selectedPlatform === "qq" ? "bg-white text-[#0b101d]" : "bg-white/10 text-white/70"
                            }`}
                          >
                            QQ 音乐
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedPlatform("netease")}
                            className={`rounded-full px-3 py-1 font-medium transition ${
                              selectedPlatform === "netease" ? "bg-white text-[#0b101d]" : "bg-white/10 text-white/70"
                            }`}
                          >
                            网易云
                          </button>
                        </div>

                        <textarea
                          rows={2}
                          value={cookieInput}
                          onChange={(e) => setCookieInput(e.target.value)}
                          placeholder={selectedPlatform === "netease" ? "MUSIC_U=..." : "uin=...; qqmusic_key=..."}
                          className="w-full resize-none rounded-xl border border-white/12 bg-white/[0.06] p-2.5 text-xs text-white placeholder:text-white/35 outline-none focus:border-white/35"
                        />

                        <button
                          type="submit"
                          disabled={platformBusy}
                          className="w-full rounded-full bg-white/90 py-2 text-xs font-bold text-[#0b101d] transition hover:bg-white disabled:opacity-50"
                        >
                          {platformBusy ? "保存中..." : "保存"}
                        </button>
                      </form>
                    )}
                  </div>

                  <p className="px-1 text-[11px] text-white/45">
                    登录后自动保存 Cookie，点击上方「同步歌单」导入曲库。
                  </p>
                </div>
              )}
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
