import { useCallback, useEffect, useState } from "react";

export function useSidePanel(closeDock: () => void) {
  // 退出动画结束前保留当前面板内容。
  const [panel, setPanel] = useState({ open: false, desktop: false });
  const openLibrary = useCallback(() => {
    closeDock();
    setPanel({ open: true, desktop: false });
  }, [closeDock]);
  const closePanel = useCallback(() => setPanel(current => ({ ...current, open: false })), []);

  useEffect(() => {
    if (!window.demoUtaPreferences) return;
    function toggle() {
      // 不打断正在编辑的表单或二次确认。
      if (document.querySelector("dialog[open]:not([data-side-panel])")) return;
      closeDock();
      setPanel(current => ({ open: !(current.open && current.desktop), desktop: true }));
    }
    window.addEventListener("demo-uta:settings", toggle);
    return () => window.removeEventListener("demo-uta:settings", toggle);
  }, [closeDock]);

  return { drawerOpen: panel.open, desktop: panel.desktop, openLibrary, closePanel };
}
