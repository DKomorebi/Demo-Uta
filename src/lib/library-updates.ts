import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";

// 版本号仅在当前进程内有效。重启或缓存淘汰后生成新值，客户端会重新获取完整曲库。
const versions = new Map<number, string>();
const events = new EventEmitter();

export function libraryVersion(id: number) {
  let version = versions.get(id);
  if (!version) {
    version = randomUUID();
    if (versions.size >= 10000) versions.delete(versions.keys().next().value!);
    versions.set(id, version);
  }
  return version;
}

export function libraryChanged(id: number) {
  versions.delete(id);
  events.emit(String(id));
}

export function waitForChange(id: number, after: string, signal: AbortSignal) {
  if (after !== libraryVersion(id) || signal.aborted) return Promise.resolve();
  return new Promise<void>(resolve => {
    const key = String(id);
    const timer = setTimeout(done, 20000);
    // 曲库更新、请求中断和超时共用清理逻辑，避免反复轮询累积监听器。
    function done() {
      clearTimeout(timer);
      events.off(key, done);
      signal.removeEventListener("abort", done);
      resolve();
    }
    events.once(key, done);
    signal.addEventListener("abort", done, { once: true });
  });
}
