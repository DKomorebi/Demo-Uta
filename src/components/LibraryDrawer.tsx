"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { BackToTop } from "./BackToTop";
import { useGSAP } from "@gsap/react";
import { ChevronLeft, Ellipsis, Plus, Settings, Trash2, X } from "lucide-react";
import { AboutPage } from "./about/AboutPage";
import { titles, type Page as AboutSection } from "./about/AboutContent";
import { DesktopSettings } from "./DesktopSettings";
import { AccountSettings } from "./AccountSettings";
import type { LibraryActionResult, useLibrary } from "@/hooks/useLibrary";
import type { PlaylistRecord, SongMeta } from "@/types/music";
import { ConfirmLibraryAction } from "./ConfirmLibraryAction";
import { GuestProfile, LibraryOverview, LibraryProfile } from "./LibraryOverview";
import { CoverImage } from "./CoverImage";
import { LibraryDetail } from "./LibraryDetail";

gsap.registerPlugin(useGSAP);

interface LibraryDrawerProps {
  desktopSettings: React.ReactNode;
  backgroundSelector: React.ReactNode;
  sync: ReturnType<typeof useLibrary>;
  open: boolean;
  currentTrack: SongMeta | null;
  isPlaying: boolean;
  onClose: () => void;
  onOpenSyncModal: () => void;
  guestHistory: SongMeta[];
  onLogin: (resume?: () => void) => void;
  onPlayQueue: (queue: SongMeta[], start: number | "list" | "shuffle") => void;
  onClearHistory: () => Promise<LibraryActionResult>;
}

type Page = "overview" | "settings" | "about" | "favorites" | "history" | number;

type Confirmation = { userId: number; trigger: HTMLButtonElement } & (
  { type: "history" } | { type: "playlist"; playlist: PlaylistRecord }
);

export function LibraryDrawer({
  desktopSettings, backgroundSelector, sync, open, currentTrack, isPlaying, onClose, onOpenSyncModal, guestHistory, onLogin, onPlayQueue, onClearHistory,
}: LibraryDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const overviewRef = useRef<HTMLDivElement>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const originRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const focusFallback = useCallback(() => closeRef.current, []);
  const [mounted, setMounted] = useState(false);
  const [creating, setCreating] = useState(false);
  const [menu, setMenu] = useState(false);
  const [addingTo, setAddingTo] = useState<number | null>(null);
  const quick = Boolean(desktopSettings);
  const rootPage = quick ? "settings" : "overview";
  const [page, setPage] = useState<Page>(rootPage);
  const [aboutSection, setAboutSection] = useState<AboutSection>("home");
  const returnTo = useRef<string | null>(null);
  const { user } = sync;
  const playlist = typeof page === "number" ? sync.playlists.find(item => item.id === page) : null;
  const selection = typeof page === "number" ? playlist : page === "favorites" && !user ? null : page;
  const settings = selection === "settings";
  const about = selection === "about";
  const title = settings ? "设置" : about ? titles[aboutSection] : "";
  const backLabel = about ? (aboutSection === "home" ? "返回设置" : "返回关于首页") : "返回音乐库";

  function back() {
    if (about) {
      returnTo.current = aboutSection === "home" ? "about" : aboutSection;
      if (aboutSection === "home") setPage("settings");
      else setAboutSection("home");
    } else {
      setPage("overview");
    }
  }

  const overview = !selection || selection === "overview";
  const [feedbackMsg, setFeedbackMsg] = useState("");
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const userId = user?.id;
  const activeConfirmation = open && confirmation?.userId === userId ? confirmation : null;

  useEffect(() => {
    if (!open || confirmation?.userId !== userId) setConfirmation(null);
  }, [open, userId, confirmation]);
  useEffect(() => {
    if (!userId) setCreating(false);
    setFeedbackMsg("");
    setMenu(false);
  }, [userId]);
  useEffect(() => () => {
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
  }, []);

  useGSAP(() => {
    const dialog = dialogRef.current;
    const panel = panelRef.current;
    const backdrop = backdropRef.current;
    if (!dialog || !panel || !backdrop || (!open && !dialog.open)) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (open && !dialog.open) {
      setMounted(true);
      dialog.showModal();
      closeRef.current?.focus({ preventScroll: true });
    }
    if (open) {
      gsap.set(panel, { xPercent: quick ? 0 : 100, y: quick ? -6 : 0, opacity: 0 });
    }
    gsap.to(backdrop, { opacity: open && !quick ? 1 : 0, duration: reduced ? 0 : 0.25, overwrite: true });
    gsap.to(panel, {
      xPercent: open || quick ? 0 : 100,
      y: open || !quick ? 0 : -6,
      opacity: open ? 1 : 0,
      duration: reduced ? 0 : quick ? 0.18 : open ? 0.36 : 0.28,
      ease: open ? "power3.out" : "power2.in",
      overwrite: true,
      onComplete: () => {
        if (open) return;
        dialog.close();
        setMounted(false);
        setCreating(false);
        originRef.current = null;
        returnTo.current = null;
        setPage(rootPage);
        setAboutSection("home");
        setMenu(false);
        setFeedbackMsg("");
      },
    });
  }, { dependencies: [open, quick], scope: dialogRef });

  useGSAP(() => {
    if (!open) return;
    if (!selection) setPage("overview");
    if (overview && !originRef.current) return;
    const target = overview ? overviewRef.current : detailRef.current;
    if (!target) return;
    if (overview) {
      const origin = originRef.current;
      (origin?.isConnected ? origin : closeRef.current)?.focus({ preventScroll: true });
      originRef.current = null;
    } else {
      target.scrollTop = 0;
      const button = returnTo.current && target.querySelector<HTMLButtonElement>(`[data-page="${returnTo.current}"]`);
      returnTo.current = null;
      if (button) button.focus();
      else target.focus({ preventScroll: true });
    }
    if (!quick && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      gsap.fromTo(target, { x: overview ? -18 : 18, opacity: 0 },
        { x: 0, opacity: 1, duration: 0.25, ease: "power2.out", clearProps: "transform,opacity" });
    }
  }, { dependencies: [page, aboutSection, overview, open, quick], revertOnUpdate: true });

  const showToast = useCallback((msg: string) => {
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    setFeedbackMsg(msg);
    feedbackTimer.current = setTimeout(() => setFeedbackMsg(""), 4000);
  }, []);

  useEffect(() => {
    if (!open || !window.demoUtaPreferences) return;
    const failed = () => showToast("偏好未能保存到本机");
    const startupError = () => showToast("无法修改开机自启动，请检查权限或其他安装版本");
    const editing = () => showToast("请先完成或取消新建歌单");
    window.addEventListener("demo-uta:save-error", failed);
    window.addEventListener("demo-uta:startup-error", startupError);
    window.addEventListener("demo-uta:editing", editing);
    return () => {
      window.removeEventListener("demo-uta:save-error", failed);
      window.removeEventListener("demo-uta:startup-error", startupError);
      window.removeEventListener("demo-uta:editing", editing);
    };
  }, [open, showToast]);

  function playFromLibrary(queue: SongMeta[], start: number | "list" | "shuffle") {
    onClose();
    onPlayQueue(queue, start);
  }

  const showMenu = !!playlist || (page === "history" && sync.history.length > 0);
  const alreadyAdded = playlist?.songs.some(song => song.songId === currentTrack?.id);

  async function addCurrent() {
    if (!playlist || !currentTrack || addingTo !== null || alreadyAdded) return;
    setMenu(false);
    menuRef.current?.focus();
    setAddingTo(playlist.id);
    try {
      if (await sync.handleAddTrackToPlaylist(playlist.id, currentTrack)) {
        showToast(`已添加「${currentTrack.name}」`);
      }
    } finally {
      setAddingTo(null);
    }
  }

  return (
    <>
      <dialog ref={dialogRef} data-side-panel data-quick={quick || undefined} aria-label={quick ? "应用设置" : "音乐库"} onCancel={event => {
        event.preventDefault();
        if (menu) {
          setMenu(false);
          menuRef.current?.focus();
        } else if (quick) onClose();
        else if (!overview) back();
        else if (creating) setCreating(false);
        else onClose();
      }} className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-clip border-0 bg-transparent p-0 text-content backdrop:bg-transparent">
        <div ref={backdropRef} onClick={onClose} className="absolute inset-0 bg-scrim/30 opacity-0 backdrop-blur-sm" />
        <div ref={panelRef} inert={!open} className="library-panel absolute inset-y-0 right-0 isolate flex w-full max-w-[560px] flex-col overflow-hidden sm:inset-y-4 sm:right-4 sm:rounded-3xl">
          {!quick && mounted && currentTrack?.cover && (
            <div className="library-atmosphere" aria-hidden="true">
              <CoverImage cover={currentTrack.cover} name={currentTrack.name} alt="" className="size-full object-cover" />
            </div>
          )}
          {!quick && <div className={`library-header relative z-10 flex shrink-0 items-center gap-1 px-4 pt-7 sm:px-6 ${overview ? "pb-1" : "pb-4"}`}>
            {overview ? (
              <>
                <div className="min-w-0 flex-1">
                  {mounted && (user
                    ? <LibraryProfile user={user} sync={sync} />
                    : <GuestProfile onLogin={() => onLogin()} />)}
                </div>
                <button className="library-icon" aria-label="设置" onClick={event => {
                  originRef.current = event.currentTarget;
                  setPage("settings");
                }}>
                  <Settings size={18} />
                </button>
              </>
            ) : (
              <>
                <button className="library-icon" aria-label={backLabel} onClick={back}>
                  <ChevronLeft size={21} />
                </button>
                <div className="flex-1">{title && <h2 className="text-center font-semibold">{title}</h2>}</div>
              </>
            )}
            {showMenu && (
              <div className="relative" onBlur={event => {
                if (!event.currentTarget.contains(event.relatedTarget)) setMenu(false);
              }}>
                <button ref={menuRef} aria-label="更多操作" aria-expanded={menu} className="library-icon" onClick={() => setMenu(!menu)}>
                  <Ellipsis size={20} />
                </button>
                {menu && (
                  <div className="playlist-popup absolute right-0 top-full w-max rounded-xl border border-line/10 bg-menu p-1 text-sm">
                    {playlist && currentTrack && (
                      <button type="button" onClick={addCurrent} aria-description={currentTrack.name}
                        disabled={addingTo !== null || alreadyAdded || sync.pendingActions.has(`restore-all:${playlist.id}`)}>
                        <Plus size={15} />
                        {alreadyAdded ? "当前歌曲已在歌单中" : "添加当前歌曲"}
                      </button>
                    )}
                    <button
                      disabled={sync.pendingActions.has(playlist ? "playlist:" + playlist.id : "clear-history")}
                      onClick={() => {
                        setMenu(false);
                        if (!user || !menuRef.current) return;
                        const trigger = menuRef.current;
                        setConfirmation(playlist
                          ? { type: "playlist", playlist, userId: user.id, trigger }
                          : { type: "history", userId: user.id, trigger });
                      }}>
                      <Trash2 size={15} />
                      {playlist ? "删除歌单" : "清空历史"}
                    </button>
                  </div>
                )}
              </div>
            )}
            <button ref={closeRef} className="library-icon" aria-label="关闭曲库" onClick={onClose}><X size={20} /></button>
          </div>}
          {/* 详情打开时保留概览节点，返回时沿用原滚动位置。 */}
          <div ref={overviewRef} hidden={!overview} className="no-scrollbar flex-1 overflow-y-auto overscroll-contain">
            {mounted && !quick && (
              <LibraryOverview key={user?.id ?? "guest"} guestHistoryCount={guestHistory.length} onLogin={onLogin} user={user} sync={sync} showToast={showToast}
                onPlayQueue={playFromLibrary}
                onDelete={(playlist, trigger) => user && setConfirmation({ type: "playlist", playlist, userId: user.id, trigger })}
                creating={creating} setCreating={setCreating}
                onOpenSyncModal={onOpenSyncModal} onNavigate={(next, trigger) => {
                  originRef.current = trigger;
                  setPage(next);
                }} />
            )}
          </div>
          {!overview && (
            <div ref={detailRef} tabIndex={-1} className="no-scrollbar flex-1 overflow-y-auto overscroll-contain outline-none">
              {quick ? (
                mounted && <DesktopSettings>{desktopSettings}</DesktopSettings>
              ) : selection === "settings" ? (
                <AccountSettings key={user?.id ?? "guest"} sync={sync} showToast={showToast}
                  onAbout={() => setPage("about")}
                  onLogout={async () => {
                    if (await sync.logout()) setPage("overview");
                    else showToast("退出失败，请检查网络");
                  }} />
              ) : selection === "about" ? (
                <AboutPage backgroundSelector={backgroundSelector} page={aboutSection} setPage={setAboutSection} />
              ) : (
                <LibraryDetail selection={selection} sync={sync} guestHistory={guestHistory} currentTrack={currentTrack} isPlaying={isPlaying}
                  adding={addingTo === playlist?.id} showToast={showToast} onPlayQueue={playFromLibrary} />
              )}
            </div>
          )}
          <BackToTop key={overview ? "overview" : "detail"} target={overview ? overviewRef : detailRef} />
          {feedbackMsg && (
            <p role="status" className="pointer-events-none absolute inset-x-5 bottom-6 mx-auto w-fit max-w-[90%] rounded-pill bg-scrim/90 px-5 py-3 text-sm">
              {feedbackMsg}
            </p>
          )}
        </div>
      </dialog>
      {activeConfirmation && (
        <ConfirmLibraryAction
          title={activeConfirmation.type === "playlist" ? `删除歌单「${activeConfirmation.playlist.name}」？` : "清空播放历史？"}
          description={activeConfirmation.type === "playlist"
            ? "从 Demo-Uta 曲库删除这张歌单。同一账号的其他设备也会同步删除。" + (activeConfirmation.playlist.origin?.platform === "netease" || activeConfirmation.playlist.origin?.platform === "qq"
              ? "原平台歌单会保留。后续同步会跳过它，直到你在音源与账号同步中主动重新导入。"
              : "")
            : "清空 Demo-Uta 的全部播放历史。此操作会同步到同一账号的其他设备，清空后无法恢复。"}
          actionLabel={activeConfirmation.type === "playlist" ? "删除歌单" : "清空历史"}
          trigger={activeConfirmation.trigger}
          focusFallback={focusFallback}
          onConfirm={() => activeConfirmation.type === "playlist"
            ? sync.handleDeletePlaylist(activeConfirmation.playlist.id)
            : onClearHistory()}
          onSuccess={() => {
            if (activeConfirmation.type === "playlist") setPage("overview");
            showToast(activeConfirmation.type === "playlist" ? "已删除歌单" : "已清空播放历史");
            setConfirmation(null);
          }}
          onClose={() => setConfirmation(null)}
        />
      )}
    </>
  );
}
