"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { X } from "lucide-react";
import type { UserProfile } from "@/types/music";

gsap.registerPlugin(useGSAP);

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthSuccess: (user: UserProfile) => void;
}

export function AuthModal({ open, onClose, onAuthSuccess }: AuthModalProps) {
  const rootRef = useRef<HTMLDialogElement | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  // 退场完成后卸载表单，快速重开时也用新 key 清空非受控的密码和验证码。
  const [formKey, setFormKey] = useState(0);

  useGSAP(
    () => {
      if (!backdropRef.current || !cardRef.current || !rootRef.current) return;
      gsap.killTweensOf([backdropRef.current, cardRef.current]);
      if (open) {
        if (!rootRef.current.open) rootRef.current.showModal();
        resetForm();
        setFormKey(key => key + 1);
        gsap.to(backdropRef.current, { autoAlpha: 1, duration: 0.25, ease: "power2.out" });
        gsap.fromTo(
          cardRef.current,
          { scale: 0.92, y: 18, autoAlpha: 0 },
          { scale: 1, y: 0, autoAlpha: 1, duration: 0.36, ease: "power3.out" }
        );
      } else {
        pending.current?.abort();
        pending.current = null;
        gsap.to(backdropRef.current, { autoAlpha: 0, duration: 0.2, ease: "power2.in" });
        gsap.to(cardRef.current, {
          scale: 0.94,
          y: 12,
          autoAlpha: 0,
          duration: 0.22,
          ease: "power2.in",
          onComplete: () => {
            rootRef.current?.close();
            setFormKey(0);
            resetForm();
          },
        });
      }
    },
    { dependencies: [open], scope: rootRef }
  );

  const [mode, setMode] = useState<"login" | "register" | "reset">("login");
  const [email, setEmail] = useState("");
  const [account, setAccount] = useState("");
  const [busy, setBusy] = useState<"send" | "submit" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [deadlines, setDeadlines] = useState<Record<string, number>>({});
  const [now, setNow] = useState(Date.now);
  const cooldownKey = mode + ":" + email.trim().toLowerCase();
  const seconds = Math.max(0, Math.ceil(((deadlines[cooldownKey] ?? 0) - now) / 1000));
  const counting = open && seconds > 0;
  const emailRef = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController | null>(null);
  const login = mode === "login";
  const reset = mode === "reset";
  const title = login ? "登录" : reset ? "重置密码" : "注册";
  const input = "min-w-0 w-full rounded-2xl border border-line/10 bg-surface/[0.06] px-4 py-3 text-base placeholder:text-content/45 outline-none transition focus:border-line/40 focus:bg-surface/10 sm:text-sm";

  useEffect(() => {
    if (!counting) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [counting]);

  function resetForm() {
    setBusy(null);
    setMode("login");
    setEmail("");
    setAccount("");
    setError("");
    setNotice("");
  }

  function switchMode(next: typeof mode) {
    if (busy) return;
    if (next === "reset" && account.includes("@")) setEmail(account);
    setMode(next);
    setError("");
    setNotice("");
  }

  async function submit(event?: React.FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (busy) return;
    const sending = !event;
    if (sending && !emailRef.current?.reportValidity()) return;
    const body: Record<string, FormDataEntryValue> = event ? Object.fromEntries(new FormData(event.currentTarget)) : { email, purpose: mode };
    setNotice("");
    setError("");
    if (!sending && !login && body.password !== body.confirmPassword) {
      setError("两次输入的密码不一致");
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setBusy(sending ? "send" : "submit");
    try {
      const response = await fetch("/api/auth/" + (sending ? "code" : mode), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body), signal: controller.signal,
      });
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok) setError(data.message || "请稍后重试");
      else if (sending) {
        const time = Date.now();
        setNow(time);
        setDeadlines(prev => ({ ...prev, [cooldownKey]: time + 60000 }));
        setNotice(data.message);
      } else if (reset) {
        setAccount(email);
        setMode("login");
        setNotice("密码已重置，请重新登录");
      } else if (data.user) {
        onAuthSuccess(data.user);
        onClose();
      }
    } catch {
      if (!controller.signal.aborted) setError("网络异常，请重试");
    } finally {
      if (!controller.signal.aborted) setBusy(null);
    }
  }

  return (
    <dialog
      ref={rootRef}
      aria-labelledby="auth-title"
      onCancel={event => { event.preventDefault(); onClose(); }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none border-0 bg-transparent p-4 text-content open:flex open:items-center open:justify-center backdrop:bg-transparent"
    >
      <div
        ref={backdropRef}
        onClick={onClose}
        className="absolute inset-0 bg-scrim/55 opacity-0 backdrop-blur-[8px]"
      />
      <div
        ref={cardRef}
        className="thin-glass no-scrollbar relative z-10 flex max-h-[calc(100dvh-32px)] overflow-y-auto w-full max-w-[400px] flex-col gap-5 rounded-modal p-7 opacity-0"
      >
        <div className="flex items-center justify-between">
          <h2 id="auth-title" className="text-xl font-bold">{title}</h2>
          <button aria-label="关闭登录弹窗" className="rounded-pill p-2 text-content/60 hover:bg-surface/10 hover:text-content" onClick={onClose}><X size={18}/></button>
        </div>
        {formKey > 0 && <form key={`${formKey}-${mode}`} onSubmit={submit} className="flex flex-col gap-4">
          {login ? (
            <input className={input} required name="account" aria-label="用户名或邮箱" placeholder="用户名或邮箱"
              autoComplete="username" value={account} onChange={e => setAccount(e.target.value)} />
          ) : <>
            {!reset && <input className={input} minLength={2} maxLength={24} name="username"
              aria-label="用户名（选填，默认使用邮箱）" placeholder="用户名（选填，默认使用邮箱）" autoComplete="username" />}
            <div className="flex flex-col gap-2">
              <input ref={emailRef} className={input} type="email" required name="email" autoComplete="email"
                aria-label="邮箱" placeholder="邮箱" value={email} readOnly={!!busy}
                onChange={e => { setEmail(e.target.value); setNotice(""); }} />
              <div className="flex gap-2">
                <input key={email} className={input} required name="code" aria-label="邮箱验证码" placeholder="6 位验证码"
                  autoComplete="one-time-code" inputMode="numeric" maxLength={6} pattern="[0-9]{6}" />
                <button type="button" disabled={!!busy || !!seconds} onClick={() => void submit()}
                  className="min-w-24 shrink-0 rounded-2xl bg-surface/10 px-3 text-sm hover:bg-surface/20 disabled:opacity-50">
                  {busy === "send" ? "发送中…" : seconds ? seconds + " 秒" : "获取验证码"}
                </button>
              </div>
            </div>
          </>}
          <div className="flex flex-col gap-2">
            <input className={input} type="password" required minLength={6} name="password"
              aria-label={reset ? "新密码" : "密码"} placeholder={login ? "密码" : (reset ? "新密码" : "密码") + "（至少 6 位）"}
              autoComplete={login ? "current-password" : "new-password"} />
            {!login && <input className={input} type="password" name="confirmPassword" required minLength={6}
              autoComplete="new-password" aria-label="确认密码" placeholder="确认密码" />}
          </div>
          {error && <p role="alert" className="-mt-2 px-1 text-sm text-error">{error}</p>}
          {notice && <p role="status" className="-mt-2 px-1 text-sm text-content/75">{notice}</p>}
          <button type="submit" disabled={!!busy} className="mt-1 rounded-pill bg-action py-3 text-sm font-bold text-on-play transition active:scale-[.98] disabled:opacity-60">
            {busy === "submit" ? "处理中…" : title}
          </button>
        </form>}
        <div className="flex justify-between text-sm text-content/70">
          {login ? <>
            <button disabled={!!busy} className="hover:text-content" onClick={() => switchMode("reset")}>忘记密码？</button>
            <button disabled={!!busy} className="hover:text-content" onClick={() => switchMode("register")}>注册账号</button>
          </> : <button disabled={!!busy} className="mx-auto hover:text-content" onClick={() => switchMode("login")}>返回登录</button>}
        </div>
      </div>
    </dialog>
  );
}
