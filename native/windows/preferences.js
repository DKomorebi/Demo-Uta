// 由宿主仅在受信任的顶层页面注入。每次刷新都重新读取，避免使用过期快照。
const channel = window.chrome.webview;
window.demoUtaUpdates = {
  state: { status: "idle", version: null, notify: false },
  check: () => channel.postMessage({ type: "update.check" }),
  snooze: () => channel.postMessage({ type: "update.snooze" }),
};
channel.addEventListener("message", ({ data }) => {
  if (data?.type === "update.state") {
    window.demoUtaUpdates.state = data;
    window.dispatchEvent(new Event("demo-uta:update"));
  }
  if (data === "settings.toggle") window.dispatchEvent(new Event("demo-uta:settings"));
});
const controls = window.demoUtaWindow = {
  fullscreen: false,
  startup: false,
  toggleFullscreen() {
    channel.postMessage({ type: "window.fullscreen", enabled: !controls.fullscreen });
  },
  setStartup(enabled) {
    channel.postMessage({ type: "startup.set", enabled });
  },
  settingsVisible(enabled) {
    channel.postMessage({ type: "settings.visible", enabled });
  },
};
channel.addEventListener("message", ({ data }) => {
  if (data?.type !== "window.state") return;
  controls.startup = data.startup;
  document.documentElement?.toggleAttribute("data-fullscreen", data.fullscreen);
  controls.fullscreen = data.fullscreen;
  window.dispatchEvent(new Event("demo-uta:window"));
  if (data.error) window.dispatchEvent(new Event("demo-uta:startup-error"));
});
document.addEventListener("DOMContentLoaded", () => channel.postMessage({ type: "window.sync" }), { once: true });
window.addEventListener("keydown", event => {
  if (event.key !== "F11" && !(controls.fullscreen && event.key === "Escape" && !document.querySelector("dialog[open]"))) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (!event.repeat) controls.toggleFullscreen();
}, true);
window.demoUtaMedia = {
  subscribe(handler) {
    function receive({ data }) {
      if (data?.type === "media.command") handler(data.command, data.position);
    }
    channel.addEventListener("message", receive);
    return () => channel.removeEventListener("message", receive);
  },
  update(state) {
    channel.postMessage({ ...state, type: "media.state" });
  },
};
// 即使宿主首条响应延迟，也保留设置入口。迟到的快照不能覆盖用户刚修改的值。
const values = new Map();
window.demoUtaPreferences = {
  getItem(key) {
    return values.get(key) ?? null;
  },
  setItem(key, value) {
    values.set(key, value);
    channel.postMessage({ type: "preferences.set", key, value });
  },
};
channel.addEventListener("message", ({ data }) => {
  if (data === "preferences.failed") window.dispatchEvent(new Event("demo-uta:save-error"));
});
window.demoUtaPreferencesReady = new Promise(resolve => {
  const load = () => channel.postMessage({ type: "preferences.load" });
  const retry = setTimeout(load, 1200);
  const deadline = setTimeout(resolve, 3000);
  function receive({ data }) {
    if (data?.type !== "preferences.loaded") return;
    for (const [key, value] of Object.entries(data.values)) {
      if (!values.has(key)) values.set(key, value);
    }
    clearTimeout(retry);
    clearTimeout(deadline);
    channel.removeEventListener("message", receive);
    window.dispatchEvent(new Event("demo-uta:preferences-ready"));
    resolve();
  }
  channel.addEventListener("message", receive);
  load();
});

// 只观察鼠标所在的控件，播放状态切换后 React 可能再次设置 title。
const suppressTitle = control => control.removeAttribute("title");
const observer = new MutationObserver(records => {
  for (const record of records) suppressTitle(record.target);
});
document.addEventListener("pointerover", event => {
  observer.disconnect();
  const control = event.target.closest("button[aria-label], a[aria-label], [role=button][aria-label]");
  if (!control) return;
  suppressTitle(control);
  observer.observe(control, { attributes: true, attributeFilter: ["title"] });
}, true);
