"use client";

import { useState } from "react";
import { shortCommit, useWebUpdate, webBuild } from "@/hooks/useWebUpdate";

export function WebUpdateNotice() {
  const available = useWebUpdate();
  const [dismissed, setDismissed] = useState("");
  if (!available || !webBuild) return null;
  const key = available.version + ":" + available.commit;
  if (key === dismissed) return null;
  const target = available.version === webBuild.version
    ? `v${available.version} · ${shortCommit(available.commit)}`
    : `v${webBuild.version} → v${available.version}`;

  return <aside aria-label="网页更新" className="fixed inset-x-4 top-[max(1rem,env(safe-area-inset-top))] z-[9999] mx-auto max-w-sm rounded-2xl border border-white/10 bg-zinc-900/95 p-4 text-sm text-white shadow-xl backdrop-blur-lg">
    <p role="status">网页已更新 · {target}</p>
    <p className="mt-1 text-xs text-white/70">刷新会中断当前播放。</p>
    <div className="mt-3 flex items-center gap-4 text-xs">
      <a href={`https://github.com/DKomorebi/Demo-Uta/blob/${available.commit}/CHANGELOG.md`} target="_blank" rel="noopener noreferrer" className="mr-auto hover:underline">查看更新记录</a>
      <button className="py-2" onClick={() => setDismissed(key)}>稍后</button>
      <button className="rounded-pill bg-white px-4 py-2 text-zinc-900" onClick={() => window.location.reload()}>立即刷新</button>
    </div>
  </aside>;
}
