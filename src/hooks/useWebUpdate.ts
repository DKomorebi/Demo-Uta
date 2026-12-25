import { useEffect, useState } from "react";

interface WebBuild {
  version: string;
  commit?: string;
  channel: string;
  buildTime: string;
}

export const webBuild: WebBuild | undefined = process.env.NEXT_PUBLIC_WEB_BUILD
  ? JSON.parse(process.env.NEXT_PUBLIC_WEB_BUILD)
  : undefined;

export const shortCommit = (commit?: string) => commit?.slice(0, 7);

export function differentBuild(other: Pick<WebBuild, "version" | "commit">) {
  return webBuild && (other.version !== webBuild.version || other.commit !== webBuild.commit);
}

export function useWebUpdate() {
  const [available, setAvailable] = useState<WebBuild>();
  useEffect(() => {
    if (!webBuild) return;
    let lastCheck = 0;
    let pending: AbortController | undefined;
    async function check() {
      if (document.hidden || pending || Date.now() - lastCheck < 60_000) return;
      lastCheck = Date.now();
      const controller = pending = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 8000);
      try {
        const response = await fetch("/version.json", { cache: "no-store", signal: controller.signal });
        if (!response.ok) return;
        const data: WebBuild = await response.json();
        if (typeof data.version !== "string" || !/^\d+\.\d+\.\d+/.test(data.version) ||
            !data.commit || !/^[a-f0-9]{40}$/.test(data.commit) || controller.signal.aborted) return;
        setAvailable(differentBuild(data) ? data : undefined);
      } catch {
        // 离线或部署切换期间保留播放器状态，下次检查再试。
      } finally {
        clearTimeout(timeout);
        pending = undefined;
      }
    }
    void check();
    const interval = window.setInterval(check, 15 * 60_000);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      pending?.abort();
      clearInterval(interval);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  return available;
}
