import { useState } from "react";
import { Cloud, CloudOff } from "lucide-react";
import type { useLibrary } from "@/hooks/useLibrary";

type Sync = Pick<ReturnType<typeof useLibrary>, "online" | "warning" | "canImport" | "refreshUserLibrary" | "mergeLegacy">;

export function LibrarySyncStatus({ sync }: { sync: Pick<Sync, "online" | "refreshUserLibrary"> }) {
  const Icon = sync.online ? Cloud : CloudOff;
  return (
    <button type="button"
      className={`flex min-h-8 min-w-0 items-center gap-1.5 rounded-md text-left text-[11px] leading-tight transition hover:text-content max-[359px]:order-last max-[359px]:col-span-2 ${sync.online ? "text-content/60" : "text-warning"}`}
      aria-description="刷新云端曲库"
      onClick={() => void sync.refreshUserLibrary()}>
      <Icon size={13} aria-hidden="true" className={`shrink-0 ${sync.online ? "text-success/75" : ""}`} />
      <span aria-live="polite">{sync.online ? "云端同步已开启" : "连接中断，正在重试"}</span>
    </button>
  );
}

export function LibrarySync({ sync, email }: { sync: Sync; email: string }) {
  const [show,setShow] = useState(false);
  const [busy,setBusy] = useState(false);
  const [note,setNote] = useState("");
  if (!sync.canImport && !sync.warning && !note) return null;
  return <div className="shrink-0 px-7 pb-3 text-xs text-content/65">
    {sync.canImport && <button type="button" className="py-2 hover:text-content" aria-expanded={show}
      onClick={() => { setShow(!show); setNote(""); }}>{show ? "取消" : "合并旧版曲库"}</button>}
    {sync.canImport && show && <form className="space-y-2 rounded-xl bg-surface/[.06] p-3" onSubmit={async event=>{
      event.preventDefault();
      const form = event.currentTarget;
      const password = String(new FormData(form).get("password"));
      form.reset();
      setBusy(true);
      const message = await sync.mergeLegacy(password);
      setBusy(false);
      if (message) { setNote(message); setShow(false); }
    }}>
      <p className="break-words leading-5">将这台设备上 {email} 的旧收藏、歌单和历史合并到当前账号。旧密码仅在本机验证。</p>
      <div className="flex gap-2">
        <input type="password" name="password" autoComplete="off" required aria-label="旧版本机密码"
          placeholder="旧版本机密码" className="min-w-0 flex-1 rounded-lg bg-scrim/20 px-3 text-content"/>
        <button type="submit" disabled={busy} className="rounded-lg bg-action px-3 py-2 text-on-import">{busy?"合并中":"确认合并"}</button>
      </div>
    </form>}
    {(sync.warning || note) && <p role="status" className="text-warning">{sync.warning || note}</p>}
  </div>;
}
