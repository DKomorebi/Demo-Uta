import { useSyncExternalStore } from "react";
import { ArrowUpRight, RefreshCw } from "lucide-react";

type UpdateState = {
  status: "idle" | "checking" | "latest" | "error";
  version: string | null;
  notify: boolean;
};

declare global {
  interface Window {
    demoUtaUpdates?: {
      state: UpdateState;
      check(): void;
      snooze(): void;
    };
  }
}

function subscribe(refresh: () => void) {
  if (!window.demoUtaUpdates) return () => {};
  window.addEventListener("demo-uta:update", refresh);
  return () => window.removeEventListener("demo-uta:update", refresh);
}

function useUpdate() {
  return useSyncExternalStore(subscribe, () => window.demoUtaUpdates?.state, () => undefined);
}

function release(version: string) {
  return "https://github.com/DKomorebi/Demo-Uta/releases/tag/windows-v" + version;
}

const labels = {
  idle: "检查更新",
  checking: "正在检查…",
  latest: "已是最新版本",
  error: "检查失败，重试",
};

export function DesktopUpdateRow({ compact = false }: { compact?: boolean }) {
  const state = useUpdate();
  if (!state) return null;
  const { status, version } = state;
  const style = compact ? "flex min-h-8 w-full items-center gap-2 rounded-lg px-2 hover:bg-surface/[.06]" : "";
  if (version) {
    return <a href={release(version)} target="_blank" rel="noopener noreferrer" className={style}
      onClick={() => window.demoUtaUpdates?.snooze()}>
      <span className="mr-auto">发现新版本</span>
      <span className="text-[var(--accent-lit)]">{version}</span>
      <ArrowUpRight size={14} />
    </a>;
  }
  return <>
    <button type="button" className={style} disabled={status === "checking"}
      onClick={() => window.demoUtaUpdates?.check()}>
      {!compact && <RefreshCw size={17} />}
      <span aria-live="polite">{labels[status]}</span>
    </button>
    {status === "error" && <a className={style} target="_blank" rel="noopener noreferrer"
      href="https://github.com/DKomorebi/Demo-Uta/releases?q=windows-v">
      <span className="mr-auto">查看发布页</span><ArrowUpRight size={14} />
    </a>}
  </>;
}

export function DesktopUpdateNotice({ playing }: { playing: boolean }) {
  const state = useUpdate();
  if (playing || !state?.notify || !state.version) return null;
  const snooze = () => window.demoUtaUpdates?.snooze();
  return <aside aria-label="Windows 更新" className="fixed inset-x-4 top-4 z-toast mx-auto flex w-fit items-center gap-2 rounded-2xl border border-line/10 bg-toast/95 p-2 pl-4 text-xs text-content surface-shadow backdrop-blur-lg">
    <span role="status">发现新版本 v{state.version}</span>
    <button className="dialog-action hover:bg-surface/10" onClick={snooze}>稍后提醒</button>
    <a className="dialog-action bg-action text-on-action" href={release(state.version)}
      target="_blank" rel="noopener noreferrer" onClick={snooze}>查看更新</a>
  </aside>;
}
