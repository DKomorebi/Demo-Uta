"use client";

import { useCallback, useId, useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, QrCode } from "lucide-react";
import type { PlatformAccountInfo } from "@/types/music";

const platforms = {
  netease: { label: "网易云音乐", prompt: "用网易云音乐 App 扫码", sessionParam: "key", lifetime: 5 * 60_000 },
  qq: { label: "QQ 音乐", prompt: "用手机 QQ 扫码", sessionParam: "sessionId", lifetime: 10 * 60_000 },
} as const;

type Phase = "closed" | "loading" | "scanning" | "complete" | "retry";
interface QrState {
  phase: Phase;
  message: string;
  image?: string;
}

const closed: QrState = { phase: "closed", message: "" };
const pollInterval = 2500;

export function PlatformQrLogin({ platform, active, onLinked }: {
  platform: PlatformAccountInfo["platform"];
  active: boolean;
  onLinked: () => void;
}) {
  const panelId = useId();
  const [state, setState] = useState<QrState>(closed);
  const request = useRef<AbortController | null>(null);
  const pollTimer = useRef<number | undefined>(undefined);
  const config = platforms[platform];
  const endpoint = `/api/platforms/${platform}/qr`;
  const expanded = state.phase !== "closed";

  const stop = useCallback(() => {
    window.clearTimeout(pollTimer.current);
    request.current?.abort();
    request.current = null;
  }, []);

  useLayoutEffect(() => {
    if (!active) return;
    // 退场时只停止请求，快速重开时再重置上一次的二维码。
    setState(closed);
    return stop;
  }, [active, stop]);

  async function start() {
    if (!active || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    setState({ phase: "loading", message: "正在生成二维码…" });

    function finish(phase: "complete" | "retry", message: string) {
      stop();
      setState({ phase, message });
    }

    const fetchQr = (url: string) => fetch(url, {
      cache: "no-store",
      signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
    });

    let statusUrl: string;
    let expiresAt: number;
    try {
      const response = await fetchQr(endpoint);
      const data = await response.json();
      if (signal.aborted) return;
      const session = data[config.sessionParam];
      if (!response.ok || typeof session !== "string" || !session || typeof data.qrImage !== "string" || !data.qrImage) {
        finish("retry", data.message || "无法生成二维码，请重试");
        return;
      }
      statusUrl = `${endpoint}?${new URLSearchParams({ [config.sessionParam]: session })}`;
      expiresAt = Date.now() + config.lifetime;
      setState({ phase: "scanning", message: config.prompt, image: data.qrImage });
    } catch {
      if (!signal.aborted) finish("retry", "获取二维码失败，请重试");
      return;
    }

    async function poll() {
      if (signal.aborted) return;
      if (Date.now() >= expiresAt) {
        finish("retry", "二维码已过期，请重新生成");
        return;
      }
      try {
        const response = await fetchQr(statusUrl);
        const data = await response.json();
        if (signal.aborted) return;
        if (response.ok && data.code === 803 && data.item) {
          finish("complete", "已绑定账号");
          onLinked();
          return;
        }
        if (data.code === 800) {
          finish("retry", "二维码已过期，请重新生成");
          return;
        }
        if (data.code === 804 || data.code === 502 || response.status === 401 || response.status === 403) {
          finish("retry", data.message || "扫码登录未完成，请重新生成二维码");
          return;
        }
        if (data.message) setState(current => ({ ...current, message: data.message }));
      } catch {
        if (!signal.aborted) setState(current => ({ ...current, message: "扫码状态暂时无法获取，正在重试" }));
      }
      // 本次查询结束后再计时，避免慢请求导致同一会话并发轮询。
      if (!signal.aborted) pollTimer.current = window.setTimeout(poll, pollInterval);
    }

    pollTimer.current = window.setTimeout(poll, pollInterval);
  }

  return (
    <div className="flex flex-col items-center gap-2 py-1">
      <button type="button" aria-expanded={expanded} aria-controls={panelId}
        className="flex min-h-9 items-center gap-2 rounded-pill bg-surface/10 px-4 text-xs text-content/85 transition hover:bg-surface/20"
        onClick={() => {
          if (expanded) {
            stop();
            setState(closed);
          } else {
            void start();
          }
        }}>
        <QrCode size={14} aria-hidden="true" />
        {expanded ? "收起二维码" : "显示二维码"}
        <ChevronDown size={14} aria-hidden="true" className={`transition-transform ${expanded ? "rotate-180" : ""}`} />
      </button>
      <div id={panelId} hidden={!expanded}>
        <div className="flex flex-col items-center gap-2 text-center">
          {state.image && (
            <div className="rounded-2xl bg-white p-2 surface-shadow">
              <img src={state.image} alt={`${config.label}登录二维码`} className="block h-36 w-36" />
            </div>
          )}
          <p role="status" className="text-xs text-content/70">{state.message}</p>
          {state.phase === "retry" && (
            <button type="button" onClick={() => void start()}
              className="min-h-9 rounded-pill bg-surface/10 px-4 text-xs text-content/85 transition hover:bg-surface/20">
              重新生成
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
