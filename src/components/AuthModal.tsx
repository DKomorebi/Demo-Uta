"use client";

import { useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { X, Disc3 } from "lucide-react";
import type { UserProfile } from "@/types/music";

gsap.registerPlugin(useGSAP);

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthSuccess: (user: UserProfile) => void;
}

export function AuthModal({ open, onClose, onAuthSuccess }: AuthModalProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);

  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [account, setAccount] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);

  useGSAP(
    () => {
      if (!backdropRef.current || !cardRef.current || !rootRef.current) return;
      if (open) {
        gsap.to(backdropRef.current, { autoAlpha: 1, duration: 0.25, ease: "power2.out" });
        gsap.fromTo(
          cardRef.current,
          { scale: 0.92, y: 18, autoAlpha: 0 },
          { scale: 1, y: 0, autoAlpha: 1, duration: 0.36, ease: "power3.out" }
        );
      } else {
        gsap.to(backdropRef.current, { autoAlpha: 0, duration: 0.2, ease: "power2.in" });
        gsap.to(cardRef.current, {
          scale: 0.94,
          y: 12,
          autoAlpha: 0,
          duration: 0.22,
          ease: "power2.in",
        });
      }
    },
    { dependencies: [open], scope: rootRef }
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    setAuthBusy(true);
    console.log(`[Client][Auth:${authMode}] 发起请求`, {
      account: authMode === "login" ? account.trim() : username.trim(),
    });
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
      console.log(`[Client][Auth:${authMode}] 响应结果`, {
        status: resp.status,
        ok: resp.ok,
        username: data.user?.username,
        message: data.message,
      });
      if (!resp.ok) {
        setAuthError(data.message || "操作失败，请检查输入");
      } else if (data.user) {
        setPassword("");
        onAuthSuccess(data.user);
        onClose();
      }
    } catch (err) {
      console.error(`[Client][Auth:${authMode}] 请求异常`, err);
      setAuthError("网络异常，请稍后重试");
    } finally {
      setAuthBusy(false);
    }
  };

  return (
    <div
      ref={rootRef}
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 pointer-events-none"
      inert={!open} style={{pointerEvents:open ? "auto" : "none"}} aria-hidden={!open}
    >
      <div
        ref={backdropRef}
        onClick={onClose}
        className="absolute inset-0 bg-black/55 opacity-0 backdrop-blur-[8px]"
      />
      <div
        ref={cardRef}
        className="thin-glass relative z-10 flex max-h-[calc(100dvh-32px)] overflow-y-auto w-full max-w-[400px] flex-col gap-5 rounded-[28px] p-7 opacity-0"
      >
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/15 bg-white/[0.08] text-white">
              <Disc3 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold tracking-tight text-white">Demo-Uta</h2>
              <p className="text-xs text-white/50">收藏、歌单和历史随账号同步</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭登录弹窗"
            className="rounded-full p-1.5 text-white/55 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 rounded-full bg-white/[0.06] p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setAuthMode("login");
              setAuthError("");
            }}
            className={`rounded-full py-2 transition ${
              authMode === "login" ? "bg-white text-[#0c101a] shadow" : "text-white/60 hover:text-white"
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
            className={`rounded-full py-2 transition ${
              authMode === "register" ? "bg-white text-[#0c101a] shadow" : "text-white/60 hover:text-white"
            }`}
          >
            注册
          </button>
        </div>

        <p className="text-xs leading-5 text-white/60">使用 uta.anistart.cn 账号。仅在旧版应用注册过？请用原邮箱注册云端账号，再到音乐库合并旧数据。</p>
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          {authMode === "login" ? (
            <input
              type="text"
              required
              value={account}
              onChange={(e) => setAccount(e.target.value)}
              placeholder="用户名或邮箱"
              className="w-full rounded-2xl border border-white/12 bg-white/[0.06] px-4 py-3 text-sm text-white placeholder:text-white/38 outline-none transition focus:border-white/40 focus:bg-white/[0.09]"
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
                className="w-full rounded-2xl border border-white/12 bg-white/[0.06] px-4 py-3 text-sm text-white placeholder:text-white/38 outline-none transition focus:border-white/40 focus:bg-white/[0.09]"
              />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="邮箱地址"
                className="w-full rounded-2xl border border-white/12 bg-white/[0.06] px-4 py-3 text-sm text-white placeholder:text-white/38 outline-none transition focus:border-white/40 focus:bg-white/[0.09]"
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
            className="w-full rounded-2xl border border-white/12 bg-white/[0.06] px-4 py-3 text-sm text-white placeholder:text-white/38 outline-none transition focus:border-white/40 focus:bg-white/[0.09]"
          />

          {authError && <p className="px-1 text-xs text-rose-300">{authError}</p>}

          <button
            type="submit"
            disabled={authBusy}
            className="mt-1 w-full rounded-full bg-white py-3 text-sm font-bold text-[#0c101a] transition hover:scale-[1.01] disabled:opacity-60"
          >
            {authBusy ? "处理中..." : authMode === "login" ? "立即登录" : "创建账号并登录"}
          </button>
        </form>
      </div>
    </div>
  );
}
