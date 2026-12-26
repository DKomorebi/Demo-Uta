// 由宿主仅在受信任的顶层页面注入。每次刷新都重新读取，避免使用过期快照。
const channel = window.chrome.webview;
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
