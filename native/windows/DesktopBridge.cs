using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;

internal sealed class DesktopBridge
{
    private const int MaxFileSize = 512 * 1024;
    private readonly JavaScriptSerializer json = new JavaScriptSerializer { RecursionLimit = 6 };
    private readonly Dictionary<string, string> values = new Dictionary<string, string>();
    private readonly string file;
    private readonly string page;

    private CoreWebView2 browser;
    public UpdateService Updates { get; private set; }
    public event Action<string, bool> WindowCommand;
    public event Action<PlaybackState> PlaybackChanged;

    public bool CloseToTray
    {
        get
        {
            string value;
            return !values.TryGetValue("desktop:close-to-tray", out value) || value != "false";
        }
    }

    public DesktopBridge(string home, string page)
    {
        this.page = page;
        file = Path.Combine(home, "settings.json");
        if (!File.Exists(file)) return;
        try
        {
            if (new FileInfo(file).Length > MaxFileSize) return;
            var stored = json.Deserialize<Dictionary<string, string>>(File.ReadAllText(file));
            if (stored == null) return;
            foreach (var item in stored)
                if (Valid(item.Key, item.Value)) values[item.Key] = item.Value;
        }
        catch (Exception e)
        {
            if (!(e is ArgumentException || e is InvalidOperationException || e is IOException || e is UnauthorizedAccessException)) throw;
            // 配置损坏不阻止启动。下次保存时重建。
        }
    }

    public async Task AttachAsync(CoreWebView2 browser)
    {
        this.browser = browser;
        Updates = new UpdateService(Path.GetDirectoryName(file), SendUpdate);
        string script;
        using (var reader = new StreamReader(Assembly.GetExecutingAssembly().GetManifestResourceStream("preferences.js")))
            script = reader.ReadToEnd();
        browser.WebMessageReceived += Receive;
        await browser.AddScriptToExecuteOnDocumentCreatedAsync(
            "if (window === window.top && location.href === " + json.Serialize(page) + ") {\n" + script + "\n}");
    }

    private void SendUpdate(object state)
    {
        try
        {
            if (browser.Source == page) browser.PostWebMessageAsJson(json.Serialize(state));
        }
        catch (InvalidOperationException) { }
        catch (System.Runtime.InteropServices.COMException) { }
    }

    public void SendWindowState(bool fullscreen, bool startup, bool error)
    {
        if (browser == null || browser.Source != page) return;
        browser.PostWebMessageAsJson(json.Serialize(new { type = "window.state", fullscreen, startup, error }));
    }

    public void ToggleSettings()
    {
        if (browser == null || browser.Source != page) return;
        browser.PostWebMessageAsString("settings.toggle");
    }

    public void SendCommand(string command, double position)
    {
        if (browser == null || browser.Source != page) return;
        browser.PostWebMessageAsJson(json.Serialize(new { type = "media.command", command, position }));
    }

    private bool Valid(string key, string value)
    {
        if (key == null || key.Length > 64 || value == null || value.Length > 16384) return false;
        if (key == "desktop:close-to-tray") return value == "true" || value == "false";
        if (key == "utabi:player-background")
            return value == "soft" || value == "focus" || value == "immersive";
        if (key == "demo-uta:search-history")
        {
            var terms = json.DeserializeObject(value) as object[];
            if (terms == null || terms.Length > 10) return false;
            foreach (var term in terms) if (!(term is string)) return false;
            return true;
        }
        if (!Regex.IsMatch(key, @"\Ademo-uta:playlist-order:(guest|[0-9]{1,16})\z")) return false;
        var order = json.DeserializeObject(value) as Dictionary<string, object>;
        object mode, pinned;
        if (order == null || order.Count != 2 || !order.TryGetValue("order", out mode) ||
            !order.TryGetValue("pinned", out pinned) || !(pinned is object[])) return false;
        foreach (var id in (object[])pinned) if (!(id is int) || (int)id < 1) return false;
        return Array.IndexOf(new[] { "balanced", "recent", "netease", "qq" }, mode as string) >= 0;
    }

    private void Receive(object sender, CoreWebView2WebMessageReceivedEventArgs args)
    {
        var browser = (CoreWebView2)sender;
        if (args.Source != page || browser.Source != page) return;
        string raw = args.WebMessageAsJson;
        if (raw.Length > 131072) return;
        bool saving = false;
        try
        {
            var message = json.DeserializeObject(raw) as Dictionary<string, object>;
            object type, key, value;
            if (message == null || !message.TryGetValue("type", out type)) return;
            var command = type as string;
            if (message.Count == 1 && command == "update.check") { Updates.Check(true); return; }
            if (message.Count == 1 && command == "update.snooze") { Updates.Snooze(); return; }
            if (command == "window.sync" && message.Count == 1)
            {
                Updates.Sync();
                if (WindowCommand != null) WindowCommand(command, false);
                return;
            }
            if (command == "window.fullscreen" || command == "settings.visible" || command == "startup.set")
            {
                if (message.Count == 2 && message.TryGetValue("enabled", out value) && value is bool && WindowCommand != null)
                    WindowCommand(command, (bool)value);
                return;
            }
            if (type as string == "media.state")
            {
                var state = PlaybackState.Parse(message);
                if (state != null && PlaybackChanged != null) PlaybackChanged(state);
                return;
            }
            if (type as string == "preferences.load" && message.Count == 1)
            {
                browser.PostWebMessageAsJson(json.Serialize(new { type = "preferences.loaded", values }));
                return;
            }
            if (type as string != "preferences.set" || message.Count != 3 ||
                !message.TryGetValue("key", out key) || !message.TryGetValue("value", out value) ||
                !(key is string) || !(value is string)) return;
            saving = true;
            if (!Valid((string)key, (string)value)) throw new ArgumentException();

            var next = new Dictionary<string, string>(values);
            next[(string)key] = (string)value;
            string content = json.Serialize(next);
            if (System.Text.Encoding.UTF8.GetByteCount(content) > MaxFileSize) throw new IOException();
            // 只读目录仍允许本次会话使用偏好，同时通知界面保存失败。
            values[(string)key] = (string)value;
            File.WriteAllText(file + ".tmp", content);
            if (File.Exists(file)) File.Replace(file + ".tmp", file, null);
            else File.Move(file + ".tmp", file);
        }
        catch (Exception e)
        {
            if (!(e is ArgumentException || e is InvalidOperationException || e is IOException || e is UnauthorizedAccessException)) throw;
            if (saving) browser.PostWebMessageAsString("preferences.failed");
        }
    }
}
