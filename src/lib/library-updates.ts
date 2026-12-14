import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";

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
