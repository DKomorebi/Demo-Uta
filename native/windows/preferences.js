// 由宿主仅在受信任的顶层页面注入。每次刷新都重新读取，避免使用过期快照。
const channel = window.chrome.webview;
channel.addEventListener("message", ({ data }) => {
  if (data === "settings.toggle") window.dispatchEvent(new Event("demo-uta:settings"));
});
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
window.demoUtaPreferencesReady = new Promise(resolve => {
  const timer = setTimeout(finish, 3000);

  function finish() {
    clearTimeout(timer);
    channel.removeEventListener("message", receive);
    resolve();
  }

  function receive({ data }) {
    if (data?.type !== "preferences.loaded") return;
    const values = new Map(Object.entries(data.values));
    window.demoUtaPreferences = {
      getItem(key) {
        return values.get(key) ?? null;
      },
      setItem(key, value) {
        values.set(key, value);
        channel.postMessage({ type: "preferences.set", key, value });
      },
    };
    finish();
  }

  channel.addEventListener("message", receive);
  channel.postMessage({ type: "preferences.load" });
});

// Windows 按钮已有读屏名称。保留截断文本的全文提示，避免扫描歌词等高频更新区域。
document.addEventListener("pointerover", event => {
  const control = event.target.closest("button[aria-label], a[aria-label], [role=button][aria-label]");
  if (control?.hasAttribute("title")) control.removeAttribute("title");
}, true);
