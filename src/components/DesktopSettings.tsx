import { useState, type ReactNode } from "react";
import { ChevronRight, Info } from "lucide-react";
import { preferenceStorage } from "@/platform/preferences";

function CloseToTraySetting() {
  const store = preferenceStorage();
  const [enabled, setEnabled] = useState(() => store.getItem("desktop:close-to-tray") !== "false");
  return (
    <button type="button" role="switch" aria-checked={enabled}
      className="flex w-full items-center justify-between gap-3 rounded-xl px-2 py-4 hover:bg-surface/[.06] sm:px-4"
      onClick={() => {
        store.setItem("desktop:close-to-tray", String(!enabled));
        setEnabled(!enabled);
      }}>
      关闭窗口时最小化到托盘
      <span className={`flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${enabled ? "bg-action" : "bg-surface/20"}`}>
        <span className={`h-4 w-4 rounded-full transition-transform ${enabled ? "translate-x-4 bg-canvas" : "bg-content"}`} />
      </span>
    </button>
  );
}

function SettingsGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 px-2 text-xs font-medium text-content/50 sm:px-4">{title}</h3>
      {children}
    </section>
  );
}

export function DesktopSettings({ children, onAbout }: { children: ReactNode; onAbout: () => void }) {
  return (
    <div className="flex min-h-full flex-col gap-6 px-5 pb-5 pt-2 text-sm sm:px-8">
      <SettingsGroup title="外观">
        <div className="flex flex-wrap items-center justify-between gap-3 px-2 py-4 sm:px-4">
          背景模式
          <div className="w-48 max-w-full">{children}</div>
        </div>
      </SettingsGroup>
      <SettingsGroup title="窗口">
        <CloseToTraySetting />
      </SettingsGroup>
      <button data-page="about" className="library-link mt-auto bg-surface/5" onClick={onAbout}>
        <Info size={18} />关于 Demo-Uta<ChevronRight className="ml-auto" size={16} />
      </button>
    </div>
  );
}
