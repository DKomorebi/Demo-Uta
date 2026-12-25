"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { PlatformQrLogin } from "./PlatformQrLogin";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { ChevronDown, KeyRound, QrCode, RefreshCw, Trash2, X } from "lucide-react";
import { ConfirmLibraryAction } from "./ConfirmLibraryAction";
import type { LibraryActionResult } from "@/hooks/useLibrary";
import type { PlatformAccountInfo, SkippedPlaylistInfo } from "@/types/music";

gsap.registerPlugin(useGSAP);

interface PlatformSyncModalProps {
  open: boolean;
  userId?: number;
  platformAccounts: PlatformAccountInfo[];
  skippedPlaylists: SkippedPlaylistInfo[];
  onUnbind: (account: PlatformAccountInfo) => Promise<LibraryActionResult>;
  onClose: () => void;
  onRefreshLibrary: (synced?: boolean) => Promise<void>;
}

export function PlatformSyncModal({
  open,
  userId,
  platformAccounts,
  skippedPlaylists,
  onUnbind,
  onClose,
  onRefreshLibrary,
}: PlatformSyncModalProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const focusFallback = useCallback(() => closeRef.current, []);

  const [activePlatform, setActivePlatform] = useState<"netease" | "qq">("netease");
  const [keepQrMounted, setKeepQrMounted] = useState(open);
  const [neteaseLoginTab, setNeteaseLoginTab] = useState<"qr" | "account">("qr");
  const [neteasePhone, setNeteasePhone] = useState("");
  const [neteasePass, setNeteasePass] = useState("");
  const [neteaseAuthBusy, setNeteaseAuthBusy] = useState(false);

  const [showManualCookie, setShowManualCookie] = useState(false);
  const [selectedPlatform, setSelectedPlatform] = useState<"netease" | "qq">("qq");
  const [cookieInput, setCookieInput] = useState("");
  const [platformBusy, setPlatformBusy] = useState(false);
  const [syncingPlatform, setSyncingPlatform] = useState<PlatformAccountInfo["platform"] | null>(null);
  const [restoringId, setRestoringId] = useState<number | null>(null);
  const syncInFlight = useRef(false);
  const [toast, setToast] = useState("");
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [confirmation, setConfirmation] = useState<{
    account: PlatformAccountInfo;
    userId: number;
    trigger: HTMLButtonElement;
  } | null>(null);
  const activeConfirmation = open && confirmation?.userId === userId ? confirmation : null;
  const platformName = activeConfirmation?.account.platform === "qq" ? "QQ 音乐" : "网易云音乐";

  useEffect(() => {
    if (!open || confirmation?.userId !== userId) setConfirmation(null);
  }, [open, userId, confirmation]);
  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  const showToast = useCallback((msg: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = setTimeout(() => setToast(""), 3200);
  }, []);

  useGSAP(
    () => {
      if (!backdropRef.current || !cardRef.current || !rootRef.current) return;
      gsap.killTweensOf([backdropRef.current, cardRef.current]);
      if (open) {
        setKeepQrMounted(true);
        gsap.set(rootRef.current, { pointerEvents: "auto" });
        gsap.to(backdropRef.current, { autoAlpha: 1, duration: 0.25, ease: "power2.out" });
        gsap.fromTo(
          cardRef.current,
          { scale: 0.93, y: 16, autoAlpha: 0 },
          { scale: 1, y: 0, autoAlpha: 1, duration: 0.34, ease: "power3.out" }
        );
      } else {
        gsap.to(backdropRef.current, { autoAlpha: 0, duration: 0.2, ease: "power2.in" });
        gsap.to(cardRef.current, {
          scale: 0.95,
          y: 10,
          autoAlpha: 0,
          duration: 0.22,
          ease: "power2.in",
          onComplete: () => {
            setKeepQrMounted(false);
            if (rootRef.current) gsap.set(rootRef.current, { pointerEvents: "none" });
          },
        });
      }
    },
    { dependencies: [open], scope: rootRef }
  );

  const handleNeteaseAccountLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!neteasePhone.trim() || !neteasePass) return;
    setNeteaseAuthBusy(true);
    try {
      const resp = await fetch("/api/platforms/netease/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: neteasePhone.trim(), password: neteasePass }),
      });
      const data = await resp.json();
      if (!resp.ok) showToast(data.message || "登录失败");
      else {
        setNeteasePass("");
        await onRefreshLibrary();
        showToast("已登录并保存 Cookie");
      }
    } catch {
      showToast("请求异常");
    } finally {
      setNeteaseAuthBusy(false);
    }
  };

  const handleBindPlatform = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cookieInput.trim()) return;
    setPlatformBusy(true);
    try {
      const resp = await fetch("/api/platforms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform: selectedPlatform, cookie: cookieInput.trim() }),
      });
      const data = await resp.json();
      if (!resp.ok) showToast(data.message || "保存失败");
      else {
        setCookieInput("");
        await onRefreshLibrary();
        showToast("Cookie 已保存");
      }
    } catch {
      showToast("保存失败");
    } finally {
      setPlatformBusy(false);
    }
  };

  const handleSyncPlaylists = async (platform: "netease" | "qq", restoreId?: number) => {
    if (syncInFlight.current || !userId) return;
    syncInFlight.current = true;
    setSyncingPlatform(platform);
    setRestoringId(restoreId ?? null);
    try {
      const resp = await fetch("/api/platforms/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Uta-User": String(userId) },
        body: JSON.stringify({ platform, restoreId }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        showToast(data.message || "同步失败");
        if ([401, 404, 409].includes(resp.status)) await onRefreshLibrary();
      }
      else {
        await onRefreshLibrary(true);
        showToast(data.message || "同步完成");
      }
    } catch {
      showToast("同步异常");
    } finally {
      syncInFlight.current = false;
      setSyncingPlatform(null);
      setRestoringId(null);
    }
  };

  const neteaseBound = platformAccounts.find((a) => a.platform === "netease");
  const qqBound = platformAccounts.find((a) => a.platform === "qq");
  const availableSkippedPlaylists = skippedPlaylists.filter(playlist =>
    platformAccounts.some(account => account.platform === playlist.platform && account.externalUid === playlist.accountId),
  );

  return (
    <div
      ref={rootRef}
      className="fixed inset-0 z-sync flex items-center justify-center p-4 pointer-events-none"
      aria-hidden={!open}
    >
      <div
        ref={backdropRef}
        onClick={onClose}
        className="absolute inset-0 bg-scrim/55 opacity-0 backdrop-blur-[8px]"
      />
      <div
        ref={cardRef}
        className="thin-glass relative z-10 flex max-h-[86vh] w-full max-w-[440px] flex-col gap-4 overflow-y-auto rounded-modal p-4 sm:p-6 opacity-0 subtle-scroll"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-content">音源与账号同步</h3>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="关闭音源同步"
            className="rounded-full p-1.5 text-content/55 transition hover:bg-surface/10 hover:text-content"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {toast && (
          <div role="status" className="rounded-xl bg-surface/12 px-3 py-1.5 text-xs text-content/95">{toast}</div>
        )}

        {/* 账号状态 */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-line/10 bg-surface/[0.04] px-4 py-3">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-content">网易云音乐</div>
              <div className="mt-1 truncate text-xs text-content/50">{neteaseBound ? neteaseBound.nickname : "未登录"}</div>
            </div>
            {neteaseBound && (
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  disabled={syncingPlatform !== null}
                  aria-label="同步网易云音乐歌单"
                  aria-busy={syncingPlatform === "netease" && restoringId === null}
                  onClick={() => handleSyncPlaylists("netease")}
                  className="flex items-center gap-1 rounded-pill bg-surface/15 px-3 py-1.5 [@media(pointer:coarse)]:min-h-10 text-xs font-medium text-content transition hover:bg-surface/25 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${syncingPlatform === "netease" && restoringId === null ? "animate-spin" : ""}`} />
                  <span>{syncingPlatform === "netease" && restoringId === null ? "同步中…" : "同步歌单"}</span>
                </button>
                <button
                  type="button"
                  disabled={!userId || syncingPlatform !== null}
                  onClick={event => userId && setConfirmation({ account: neteaseBound, userId, trigger: event.currentTarget })}
                  className="p-1.5 text-content/45 hover:text-error"
                  title="解绑"
                  aria-label="解绑网易云音乐"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 rounded-2xl border border-line/10 bg-surface/[0.04] px-4 py-3">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-content">QQ 音乐</div>
              <div className="mt-1 truncate text-xs text-content/50">{qqBound ? qqBound.nickname : "未登录"}</div>
            </div>
            {qqBound && (
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  disabled={syncingPlatform !== null}
                  aria-label="同步 QQ 音乐歌单"
                  aria-busy={syncingPlatform === "qq" && restoringId === null}
                  onClick={() => handleSyncPlaylists("qq")}
                  className="flex items-center gap-1 rounded-pill bg-surface/15 px-3 py-1.5 [@media(pointer:coarse)]:min-h-10 text-xs font-medium text-content transition hover:bg-surface/25 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${syncingPlatform === "qq" && restoringId === null ? "animate-spin" : ""}`} />
                  <span>{syncingPlatform === "qq" && restoringId === null ? "同步中…" : "同步歌单"}</span>
                </button>
                <button
                  type="button"
                  disabled={!userId || syncingPlatform !== null}
                  onClick={event => userId && setConfirmation({ account: qqBound, userId, trigger: event.currentTarget })}
                  className="p-1.5 text-content/45 hover:text-error"
                  title="解绑"
                  aria-label="解绑 QQ 音乐"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        {availableSkippedPlaylists.length > 0 && (
          <details className="rounded-2xl border border-line/10 bg-surface/[0.04] px-4 py-3 text-sm">
            <summary className="cursor-pointer">已跳过的歌单</summary>
            {availableSkippedPlaylists.map(playlist => (
              <div key={playlist.id} className="mt-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate">{playlist.name}</div>
                  <div className="text-xs text-content/60">{playlist.platform === "qq" ? "QQ 音乐" : "网易云音乐"}</div>
                </div>
                <button type="button" disabled={syncingPlatform !== null}
                  aria-busy={restoringId === playlist.id}
                  aria-label={`重新导入「${playlist.name}」`}
                  onClick={() => handleSyncPlaylists(playlist.platform === "qq" ? "qq" : "netease", playlist.id)}
                  className="shrink-0 rounded-pill bg-surface/15 px-3 py-1.5 text-xs font-medium text-content transition hover:bg-surface/25 disabled:opacity-50 [@media(pointer:coarse)]:min-h-10">
                  {restoringId === playlist.id ? "导入中…" : "重新导入"}
                </button>
              </div>
            ))}
          </details>
        )}

        {/* 扫码登录 */}
        <div className="flex flex-col gap-3 rounded-2xl border border-line/10 bg-surface/[0.03] p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex gap-1 rounded-full bg-surface/[0.06] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setActivePlatform("netease")}
                className={`rounded-pill px-3 py-1 font-medium transition ${
                  activePlatform === "netease" ? "bg-action text-on-sync" : "text-content/65 hover:text-content"
                }`}
              >
                网易云
              </button>
              <button
                type="button"
                onClick={() => setActivePlatform("qq")}
                className={`rounded-pill px-3 py-1 font-medium transition ${
                  activePlatform === "qq" ? "bg-action text-on-sync" : "text-content/65 hover:text-content"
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
                  className={`flex items-center gap-1 rounded-pill px-2 py-1 transition ${
                    neteaseLoginTab === "qr" ? "bg-surface/18 text-content" : "text-content/50 hover:text-content"
                  }`}
                >
                  <QrCode className="h-3 w-3" />
                  <span>扫码</span>
                </button>
                <button
                  type="button"
                  onClick={() => setNeteaseLoginTab("account")}
                  className={`flex items-center gap-1 rounded-pill px-2 py-1 transition ${
                    neteaseLoginTab === "account" ? "bg-surface/18 text-content" : "text-content/50 hover:text-content"
                  }`}
                >
                  <KeyRound className="h-3 w-3" />
                  <span>账密</span>
                </button>
              </div>
            )}
          </div>

          {activePlatform === "netease" && neteaseLoginTab === "account" ? (
            <form onSubmit={handleNeteaseAccountLogin} className="flex flex-col gap-2">
              <input
                type="tel"
                required
                value={neteasePhone}
                onChange={(e) => setNeteasePhone(e.target.value)}
                placeholder="手机号"
                className="w-full rounded-xl border border-line/12 bg-surface/[0.06] px-3 py-2 text-xs text-content placeholder:text-content/38 outline-none focus:border-line/35"
              />
              <input
                type="password"
                required
                value={neteasePass}
                onChange={(e) => setNeteasePass(e.target.value)}
                placeholder="密码"
                className="w-full rounded-xl border border-line/12 bg-surface/[0.06] px-3 py-2 text-xs text-content placeholder:text-content/38 outline-none focus:border-line/35"
              />
              <button
                type="submit"
                disabled={neteaseAuthBusy}
                className="w-full rounded-pill bg-action/90 py-2 text-xs font-bold text-on-sync transition hover:bg-action disabled:opacity-50"
              >
                {neteaseAuthBusy ? "登录中..." : "登录"}
              </button>
            </form>
          ) : keepQrMounted && (
            <PlatformQrLogin key={activePlatform} platform={activePlatform} active={open}
              onLinked={() => {
                showToast(activePlatform === "netease" ? "网易云已登录" : "QQ 音乐已登录");
                void onRefreshLibrary();
              }} />
          )}
        </div>

        {/* 手动输入 Cookie */}
        <div className="rounded-2xl border border-line/10 bg-surface/[0.02]">
          <button
            type="button"
            onClick={() => setShowManualCookie((v) => !v)}
            className="flex w-full items-center justify-between px-4 py-3 text-xs text-content/55 transition hover:text-content"
          >
            <span>手动填入 Cookie</span>
            <ChevronDown className={`h-4 w-4 transition-transform ${showManualCookie ? "rotate-180" : ""}`} />
          </button>
          {showManualCookie && (
            <form onSubmit={handleBindPlatform} className="flex flex-col gap-2 border-t border-line/10 p-4">
              <div className="flex gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setSelectedPlatform("qq")}
                  className={`rounded-pill px-3 py-1 font-medium transition ${
                    selectedPlatform === "qq" ? "bg-action text-on-sync" : "bg-surface/10 text-content/70"
                  }`}
                >
                  QQ 音乐
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPlatform("netease")}
                  className={`rounded-pill px-3 py-1 font-medium transition ${
                    selectedPlatform === "netease" ? "bg-action text-on-sync" : "bg-surface/10 text-content/70"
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
                className="w-full resize-none rounded-xl border border-line/12 bg-surface/[0.06] p-2.5 text-xs text-content placeholder:text-content/35 outline-none focus:border-line/35"
              />
              <button
                type="submit"
                disabled={platformBusy}
                className="w-full rounded-pill bg-action/90 py-2 text-xs font-bold text-on-sync transition hover:bg-action disabled:opacity-50"
              >
                {platformBusy ? "保存中..." : "保存"}
              </button>
            </form>
          )}
        </div>

        <p className="px-1 text-[11px] text-content/40">
          绑定后，平台登录凭据将保存在云端，供此账号的设备使用。每次最多导入 8 个歌单，按平台可见范围获取全部歌曲。
        </p>
      </div>
      {activeConfirmation && (
        <ConfirmLibraryAction
          title={`解绑${platformName}？`}
          description="已导入 Demo-Uta 的歌单会保留。解绑后，原平台账号和歌单仍可在平台使用。再次同步歌单或使用该账号授权的音源时，需要重新绑定。"
          actionLabel="解绑"
          trigger={activeConfirmation.trigger}
          focusFallback={focusFallback}
          onConfirm={() => onUnbind(activeConfirmation.account)}
          onSuccess={() => {
            showToast(`已解绑${platformName}`);
            setConfirmation(null);
          }}
          onClose={() => setConfirmation(null)}
        />
      )}
    </div>
  );
}
