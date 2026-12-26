import { useEffect, useState, type ReactNode } from "react";
import { Maximize, Minimize } from "lucide-react";
import { preferenceStorage } from "@/platform/preferences";
import { DesktopUpdateRow } from "./DesktopUpdate";

declare global {
  interface Window {
    demoUtaWindow?: {
      fullscreen: boolean;
      startup: boolean;
      toggleFullscreen(): void;
      setStartup(enabled: boolean): void;
      settingsVisible(visible: boolean): void;
    };
  }
}

function SwitchRow({ label, enabled, change }: {
  label: string;
  enabled: boolean;
  change: (value: boolean) => void;
}) {
  return (
    <button type="button" role="switch" aria-checked={enabled}
      className="flex min-h-8 w-full items-center justify-between gap-2 rounded-lg px-2 hover:bg-surface/[.06]"
      onClick={() => change(!enabled)}>
      {label}
      <span className={`flex h-4 w-7 shrink-0 items-center rounded-full p-0.5 transition-colors ${enabled ? "bg-action" : "bg-surface/20"}`}>
        <span className={`size-3 rounded-full transition-transform ${enabled ? "translate-x-3 bg-canvas" : "bg-content"}`} />
      </span>
    </button>
  );
}

export function DesktopSettings({ children }: { children: ReactNode }) {
  const store = preferenceStorage();
  const host = window.demoUtaWindow;
  const [tray, setTray] = useState(() => store.getItem("desktop:close-to-tray") !== "false");
  const [startup, setStartup] = useState(!!host?.startup);
  const [fullscreen, setFullscreen] = useState(!!host?.fullscreen);

  useEffect(() => {
    function refresh() {
      setTray(store.getItem("desktop:close-to-tray") !== "false");
      setStartup(!!host?.startup);
      setFullscreen(!!host?.fullscreen);
    }
    window.addEventListener("demo-uta:preferences-ready", refresh);
    window.addEventListener("demo-uta:window", refresh);
    host?.settingsVisible(true);
    return () => {
      host?.settingsVisible(false);
      window.removeEventListener("demo-uta:preferences-ready", refresh);
      window.removeEventListener("demo-uta:window", refresh);
    };
  }, [host, store]);

  const FullscreenIcon = fullscreen ? Minimize : Maximize;
  return (
    <div className="desktop-settings flex flex-col p-2 text-xs">
      <div className="mb-1 flex items-center gap-1.5">
        <div className="flex-1">{children}</div>
        <button type="button" aria-label={fullscreen ? "退出全屏" : "全屏"} aria-pressed={fullscreen}
          className="grid size-8 place-items-center rounded-[10px] bg-surface/[.06] text-content/75 hover:bg-surface/10 hover:text-content"
          onClick={() => host?.toggleFullscreen()}>
          <FullscreenIcon size={14} />
        </button>
      </div>
      <SwitchRow label="关闭时最小化到托盘" enabled={tray} change={value => {
        store.setItem("desktop:close-to-tray", String(value));
        setTray(value);
      }} />
      <SwitchRow label="开机自启动" enabled={startup} change={value => host?.setStartup(value)} />
      <DesktopUpdateRow compact />
    </div>
  );
}

export function FullscreenExit() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!window.demoUtaWindow) return;
    const sync = () => setVisible(!!window.demoUtaWindow?.fullscreen);
    sync();
    window.addEventListener("demo-uta:window", sync);
    return () => window.removeEventListener("demo-uta:window", sync);
  }, []);
  if (!visible) return null;
  return (
    <button className="fullscreen-exit fixed left-1/2 top-0 z-toast grid size-11 -translate-x-1/2 place-items-center rounded-pill bg-scrim/60 text-content"
      aria-label="退出全屏" onClick={() => window.demoUtaWindow?.toggleFullscreen()}>
      <Minimize size={18} />
    </button>
  );
}
