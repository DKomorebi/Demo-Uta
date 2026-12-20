import { useLayoutEffect, useRef, useState } from "react";
import { ChevronRight, Eye, EyeOff, LogOut, X } from "lucide-react";
import type { useLibrary } from "@/hooks/useLibrary";
import type { UserProfile } from "@/types/music";
import { Avatar } from "./LibraryOverview";

type Editor = "username" | "password";
interface Props {
  user: UserProfile;
  sync: ReturnType<typeof useLibrary>;
  onLogout: () => void;
  showToast: (message: string) => void;
}

function PasswordField({ name, label }: { name: string; label: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input name={name} required type={visible ? "text" : "password"} aria-label={label} placeholder={label}
        autoComplete={name === "currentPassword" ? "current-password" : "new-password"}
        className="w-full rounded-xl bg-white/[.07] py-3 pl-4 pr-12" />
      <button type="button" className="library-icon absolute right-1 top-1/2 -translate-y-1/2"
        aria-label={(visible ? "隐藏" : "显示") + label} onClick={() => setVisible(!visible)}>
        {visible ? <EyeOff size={17} /> : <Eye size={17} />}
      </button>
    </div>
  );
}

function AccountEditModal({ user, sync, mode, close, showToast }: Omit<Props, "onLogout"> & {
  mode: Editor;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const busy = sync.pendingActions.has("account");
  const rename = mode === "username";
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? "");
    const username = value("username").trim();
    if (rename && username === user.username) return close();
    setError("");
    const result = await sync.updateAccount(rename ? { username } : {
      currentPassword: value("currentPassword"),
      newPassword: value("newPassword"),
      confirmPassword: value("confirmPassword"),
    });
    if (!result.ok) return setError(result.message);
    close();
    showToast(rename ? "用户名已更新" : "密码已修改，其他设备需重新登录");
  }

  return (
    <dialog ref={ref} aria-labelledby="account-edit-title" className="m-auto w-[calc(100%_-_2rem)] max-w-sm rounded-3xl border border-white/10 bg-[#1b1e28] p-5 text-sm text-white backdrop:bg-black/50"
      onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
      <form onSubmit={submit}>
        <div className="mb-4 flex items-center justify-between">
          <h3 id="account-edit-title" className="text-base font-semibold">{rename ? "修改用户名" : "修改密码"}</h3>
          <button type="button" className="library-icon" aria-label="关闭" disabled={busy} onClick={close}><X size={18} /></button>
        </div>
        <fieldset disabled={busy} className="space-y-3">
          {rename ? (
            <input name="username" autoComplete="username" aria-label="用户名" required minLength={2} maxLength={24}
              defaultValue={user.username === user.email ? "" : user.username} placeholder="输入新用户名"
              className="w-full rounded-xl bg-white/[.07] px-4 py-3" />
          ) : (
            <>
              <input type="hidden" name="username" autoComplete="username" value={user.username} />
              <PasswordField name="currentPassword" label="当前密码" />
              <PasswordField name="newPassword" label="新密码" />
              <PasswordField name="confirmPassword" label="确认新密码" />
            </>
          )}
          <p className="text-xs leading-5 text-white/60">
            {rename ? "修改后可用新用户名或邮箱登录。" : "新密码至少 6 位。修改后其他设备需重新登录。"}
          </p>
          {error && <p role="alert" className="text-rose-300">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="rounded-full bg-white/10 px-4 py-1 [@media(pointer:coarse)]:py-2" onClick={close}>取消</button>
            <button className="rounded-full bg-white px-4 py-1 text-black [@media(pointer:coarse)]:py-2">{busy ? "保存中…" : "保存"}</button>
          </div>
        </fieldset>
      </form>
    </dialog>
  );
}

const settingRow = "grid w-full grid-cols-[auto_minmax(0,1fr)_1rem] items-center gap-2 rounded-xl px-2 py-4 text-left sm:px-4";

export function AccountSettings({ user, sync, onLogout, showToast }: Props) {
  const [editor, setEditor] = useState<Editor | null>(null);
  return (
    <section className="flex min-h-full flex-col px-5 pb-5 text-sm sm:px-8">
      <header className="flex flex-col items-center gap-3 pb-8">
        <Avatar user={user} />
        <h2 className="text-lg font-semibold">账号设置</h2>
      </header>
      <button className={`${settingRow} hover:bg-white/[.06]`} onClick={() => setEditor("username")}>
        用户名<span className="truncate text-right text-white/60" title={user.username}>{user.username}</span>
        <ChevronRight size={16} className="text-white/55" />
      </button>
      <div className={settingRow}>
        邮箱<span className="col-span-2 truncate text-right text-white/60" title={user.email}>{user.email}</span>
      </div>
      <div className={settingRow}>
        注册时间<span className="col-span-2 text-right text-white/60">{new Date(user.createdAt).toLocaleDateString("zh-CN")}</span>
      </div>
      <button className={`${settingRow} my-6 hover:bg-white/[.06]`} onClick={() => setEditor("password")}>
        修改密码<ChevronRight className="col-start-3 text-white/55" size={16} />
      </button>
      <button className="mt-auto flex min-h-11 items-center gap-2 self-start rounded-xl px-2 text-white/60 transition hover:bg-white/[.06] hover:text-rose-300 sm:px-4"
        onClick={onLogout}><LogOut size={16} />退出登录</button>
      {editor && <AccountEditModal user={user} sync={sync} mode={editor} close={() => setEditor(null)} showToast={showToast} />}
    </section>
  );
}
