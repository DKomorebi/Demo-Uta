"use client";

import { useState } from "react";
import { useWebUpdate, webBuild } from "@/hooks/useWebUpdate";

function isFeatureUpgrade(current: string, target: string) {
  const [major, minor] = current.split(".").map(Number);
  const [nextMajor, nextMinor] = target.split(".").map(Number);
  return nextMajor > major || (nextMajor === major && nextMinor > minor);
}

export function WebUpdateNotice({ playing }: { playing: boolean }) {
  const available = useWebUpdate();
  const [dismissed, setDismissed] = useState("");
  if (!available || !webBuild) return null;
  const key = available.version + ":" + available.commit;
  if (key === dismissed) return null;
  const showVersions = isFeatureUpgrade(webBuild.version, available.version);

  return <aside aria-label="网页更新" className="fixed inset-x-4 top-[max(1rem,env(safe-area-inset-top))] z-toast mx-auto max-w-sm rounded-2xl border border-line/10 bg-toast/95 p-4 text-content surface-shadow backdrop-blur-lg">
    <div role="status">
      <p className="text-sm font-medium">{showVersions ? "发现新版本" : "网页有更新"}</p>
      {showVersions && (
        <p className="my-3 flex flex-wrap items-center justify-center gap-3 text-base font-medium tabular-nums [overflow-wrap:anywhere]">
          <span className="text-content/70">v{webBuild.version}</span>
          <span className="text-content/50">→</span>
          <span className="text-[var(--accent-lit)]">v{available.version}</span>
        </p>
      )}
      <p className="mt-1 text-xs text-content/70">
        {playing ? "刷新会中断当前播放。" : "刷新后即可使用最新版本。"}
      </p>
    </div>
    <div className="mt-3 flex flex-wrap items-center gap-1 text-xs">
      <a href={`https://github.com/DKomorebi/Demo-Uta/blob/${available.commit}/CHANGELOG.md`} target="_blank" rel="noopener noreferrer" className="mr-auto py-2 text-content/80 hover:text-content hover:underline">查看更新记录</a>
      <button className="dialog-action hover:bg-surface/10" onClick={() => setDismissed(key)}>稍后</button>
      <button className="dialog-action bg-action text-on-action" onClick={() => window.location.reload()}>立即刷新</button>
    </div>
  </aside>;
}
