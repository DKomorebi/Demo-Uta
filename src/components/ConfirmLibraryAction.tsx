"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import type { LibraryActionResult } from "@/hooks/useLibrary";

interface Props {
  title: string;
  description: string;
  actionLabel: string;
  trigger: HTMLElement;
  focusFallback: () => HTMLElement | null;
  onConfirm: () => Promise<LibraryActionResult>;
  onSuccess: () => void;
  onClose: () => void;
}

export function ConfirmLibraryAction({
  title, description, actionLabel, trigger, focusFallback, onConfirm, onSuccess, onClose,
}: Props) {
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const mounted = useRef(false);
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    mounted.current = true;
    dialog.showModal();
    cancelRef.current?.focus();
    return () => {
      mounted.current = false;
      dialog.close();
      // 删除后原按钮可能已随列表项卸载，此时将焦点交回仍可操作的控件。
      const target = trigger.isConnected && !trigger.matches(":disabled") ? trigger : focusFallback();
      if (target?.isConnected && !target.closest("[inert], [aria-hidden='true']")) target.focus();
    };
  }, [trigger, focusFallback]);

  function cancel() {
    if (!submitting.current) onClose();
  }

  async function submit() {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await onConfirm();
      if (!mounted.current) return;
      if (result.ok) onSuccess();
      else setError(result.message);
    } finally {
      submitting.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-description`}
      onCancel={event => { event.preventDefault(); cancel(); }}
      onKeyDown={event => {
        event.stopPropagation();
        if (event.key === "Escape") {
          event.preventDefault();
          cancel();
        }
      }}
      className="m-auto max-h-[85dvh] w-[calc(100%_-_2rem)] max-w-sm overflow-y-auto rounded-2xl border border-white/15 bg-[#171d2a] p-5 text-white surface-shadow backdrop:bg-black/65"
    >
      <h2 id={`${id}-title`} className="break-words text-lg font-bold">{title}</h2>
      <p id={`${id}-description`} className="mt-2 text-sm leading-relaxed text-white/75">{description}</p>
      {error && <p role="alert" className="mt-3 text-sm text-rose-200">{error}</p>}
      {busy && <p role="status" className="mt-3 text-sm text-white/75">正在处理…</p>}
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button ref={cancelRef} type="button" aria-disabled={busy} onClick={cancel}
          className="min-h-9 rounded-lg bg-white/10 px-4 text-sm hover:bg-white/15 aria-disabled:opacity-50 [@media(pointer:coarse)]:min-h-11">
          取消
        </button>
        <button type="button" aria-disabled={busy} onClick={() => void submit()}
          className="min-h-9 rounded-lg bg-rose-700 px-4 text-sm font-semibold hover:bg-rose-600 aria-disabled:opacity-50 [@media(pointer:coarse)]:min-h-11">
          {actionLabel}
        </button>
      </div>
    </dialog>
  );
}
