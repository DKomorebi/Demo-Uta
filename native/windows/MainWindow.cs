using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed partial class MainWindow : Form
{
    private readonly WebView2 web = new WebView2();
    private readonly RuntimeService runtime = new RuntimeService();
    private readonly bool smoke;
    private readonly string home;
    private bool closing;
    private bool failed;
    internal System.Diagnostics.Stopwatch RecoveryClock { private get; set; }
    internal bool RestartRequested { get; private set; }
    private CoreWebView2 activeBrowser;
    private bool lowMemory;
    private bool exiting;
    private TrayService tray;
    private DesktopBridge bridge;
    private SystemMedia media;

    private static bool IsGitHubLink(string address)
    {
        Uri uri;
        return Uri.TryCreate(address, UriKind.Absolute, out uri)
            && uri.Scheme == Uri.UriSchemeHttps && uri.Host == "github.com"
            && uri.IsDefaultPort && uri.UserInfo.Length == 0;
    }

    private void OpenGitHubLink(string address)
    {
        if (closing) return;
        try
        {
            var browser = Process.Start(new ProcessStartInfo(address) { UseShellExecute = true });
            if (browser != null) browser.Dispose();
        }
        catch (System.ComponentModel.Win32Exception)
        {
            MessageBox.Show(this, "无法打开链接，请检查系统默认浏览器设置。", "Demo-Uta",
                MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
    }

    internal MainWindow(bool smoke)
    {
        this.smoke = smoke;
        home = smoke ? Path.Combine(Path.GetTempPath(), "DemoUta-" + Guid.NewGuid().ToString("N")) :
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Demo-Uta");
        Text = "Demo-Uta  ·  でも、歌";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = Color.FromArgb(18, 23, 36);
        DoubleBuffered = true;
        StartPosition = FormStartPosition.Manual;
        AutoScaleMode = AutoScaleMode.None;
        if (smoke)
        {
            Opacity = 0;
            ShowInTaskbar = false;
        }
        web.Dock = DockStyle.Fill;
        web.DefaultBackgroundColor = BackColor;
        Controls.Add(web);
        Shown += async delegate { await StartAsync(); };
    }

    internal void RestoreWindow()
    {
        if (closing || smoke) return;
        Show();
        if (WindowState == FormWindowState.Minimized)
            WindowState = maximized && !fullscreen ? FormWindowState.Maximized : FormWindowState.Normal;
        if (fullscreen) Bounds = Screen.FromHandle(Handle).Bounds;
        Activate();
    }

    private void ExitApplication()
    {
        exiting = true;
        Close();
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        if (e.CloseReason == CloseReason.UserClosing && !exiting && !failed && !smoke &&
            tray != null && bridge != null && bridge.CloseToTray)
        {
            e.Cancel = true;
            // 单独 Hide 不一定触发 WebView2 的 visibilitychange，先最小化让背景停止绘制。
            WindowState = FormWindowState.Minimized;
            Hide();
        }
        base.OnFormClosing(e);
    }

    private void SendPlaybackCommand(string command, double position)
    {
        // SMTC 从系统线程回调，所有 WebView2 操作都回到主窗口线程。
        try
        {
            BeginInvoke(new Action(() => {
                if (closing || bridge == null) return;
                try { bridge.SendCommand(command, position); }
                catch (InvalidOperationException) { Recover("播放界面已断开"); }
                catch (System.Runtime.InteropServices.COMException) { Recover("播放界面已断开"); }
            }));
        }
        catch (InvalidOperationException) { /* 窗口已释放 */ }
    }

    private void UpdateMemoryTarget()
    {
        if (closing || activeBrowser == null) return;
        bool minimized = WindowState == FormWindowState.Minimized;
        if (minimized == lowMemory) return;
        try
        {
            activeBrowser.MemoryUsageTargetLevel = minimized
                ? CoreWebView2MemoryUsageTargetLevel.Low
                : CoreWebView2MemoryUsageTargetLevel.Normal;
            lowMemory = minimized;
        }
        catch (NotImplementedException) { /* 旧版 WebView2 */ }
        catch (InvalidOperationException) { /* 浏览器正在退出 */ }
        catch (System.Runtime.InteropServices.COMException) { }
    }

    private void UpdatePlayback(PlaybackState state)
    {
        if (tray != null) tray.Update(state);
        if (media == null) return;
        try { media.Update(state); }
        catch (System.Runtime.InteropServices.COMException)
        {
            try { media.Dispose(); }
            catch (System.Runtime.InteropServices.COMException) { }
            media = null;
        }
    }

    private async Task StartAsync()
    {
        string step = "初始化用户目录";
        try
        {
            Directory.CreateDirectory(home);
            step = "启动本机音乐服务";
            runtime.Exited += RuntimeExited;
            var start = await runtime.StartAsync(home);
            if (closing) return;
            step = "初始化 WebView2";
            if (!smoke)
            {
                try { media = new SystemMedia(Handle, SendPlaybackCommand); }
                catch (System.Runtime.InteropServices.COMException) { }
                catch (InvalidCastException) { }
            }
            // 原生媒体会话接管按键时避免 Chromium 同时响应一次。
            var options = new CoreWebView2EnvironmentOptions();
            if (media != null) options.AdditionalBrowserArguments = "--disable-features=HardwareMediaKeyHandling";
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(home, "Browser"), options);
            if (closing) return;
            await web.EnsureCoreWebView2Async(env);
            if (closing) return;
            var browser = web.CoreWebView2;
            string page = start.GetLeftPart(UriPartial.Authority) + "/";
            browser.Settings.AreDevToolsEnabled = false;
            browser.Settings.IsStatusBarEnabled = false;
            browser.Settings.IsZoomControlEnabled = false;
            browser.Settings.IsPinchZoomEnabled = false;
            browser.Settings.AreDefaultContextMenusEnabled = false;
            browser.Settings.AreHostObjectsAllowed = false;
            browser.Settings.IsWebMessageEnabled = true;
            browser.NavigationStarting += (s, e) => {
                e.Cancel = !e.Uri.StartsWith(page, StringComparison.Ordinal);
            };
            browser.NewWindowRequested += (s, e) => {
                e.Handled = true;
                if (e.Uri.StartsWith(page + "api/download/", StringComparison.Ordinal)) browser.Navigate(e.Uri);
                else if (e.IsUserInitiated && IsGitHubLink(e.Uri))
                {
                    string address = e.Uri;
                    BeginInvoke(new Action(() => OpenGitHubLink(address)));
                }
            };
            browser.PermissionRequested += (s, e) => { e.State = CoreWebView2PermissionState.Deny; };
            browser.ProcessFailed += (s, e) => {
                if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited ||
                    e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited)
                    Recover("WebView2 界面进程意外退出");
            };
            step = "加载桌面偏好";
            bridge = new DesktopBridge(home, page);
            bridge.PlaybackChanged += UpdatePlayback;
            bridge.WindowCommand += WindowCommand;
            await bridge.AttachAsync(browser);
            if (closing) return;
            if (!smoke) tray = new TrayService(Icon, RestoreWindow, ExitApplication, SendPlaybackCommand);
            browser.NavigationStarting += (s, e) => {
                if (!e.Cancel && e.Uri == page) UpdatePlayback(new PlaybackState { Title = "", Artist = "" });
            };
            activeBrowser = browser;
            FitDesktopViewport();
            UpdateMemoryTarget();
            step = "加载应用界面";
            browser.Navigate(start.AbsoluteUri);
            if (smoke) await CheckPageAsync(browser);
        }
        catch (Exception e)
        {
            if (e is WebView2RuntimeNotFoundException)
            {
                Fail("未检测到 Microsoft Edge WebView2 运行时，请安装后重试。\nhttps://developer.microsoft.com/microsoft-edge/webview2/");
                return;
            }
            Fail(step + "失败\n" + e.Message);
        }
    }

    private async Task CheckPageAsync(CoreWebView2 browser)
    {
        for (int i = 0; i < 60; i++)
        {
            await Task.Delay(250);
            if (closing) return;
            string result = await browser.ExecuteScriptAsync(
                "!!window.demoUtaPreferences && !!window.demoUtaUpdates && !!document.querySelector('audio') && !!document.querySelector('input[type=search]')");
            if (result == "true")
            {
                Close();
                return;
            }
        }
        throw new TimeoutException("未检测到播放器或桌面偏好接口");
    }

    private void RuntimeExited(object sender, EventArgs args)
    {
        try { BeginInvoke(new Action(() => Recover("本机音乐服务意外退出"))); }
        catch (InvalidOperationException) { }
    }

    // 延后到宿主消息循环，避免在 WebView2 回调中关闭控件或弹出模态框。
    private void Recover(string message)
    {
        if (closing || failed || RestartRequested || exiting) return;
        activeBrowser = null;
        bridge = null;
        BeginInvoke(new Action(() => {
            if (closing || failed || exiting) return;
            bool repeated = RecoveryClock != null && RecoveryClock.IsRunning &&
                RecoveryClock.Elapsed < TimeSpan.FromMinutes(2);
            if (smoke || repeated || tray == null)
            {
                Fail(message);
                return;
            }
            RestartRequested = true;
            ExitApplication();
        }));
    }

    private void Fail(string message)
    {
        if (closing || failed) return;
        failed = true;
        Environment.ExitCode = 1;
        if (smoke) Console.Error.WriteLine(message);
        else
        {
            RestoreWindow();
            MessageBox.Show(this, message + "\n请重新启动应用。", "Demo-Uta", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
        Close();
    }

    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        closing = true;
        if (bridge != null && bridge.Updates != null) bridge.Updates.Dispose();
        runtime.Exited -= RuntimeExited;
        try
        {
            if (tray != null) tray.Dispose();
            try { if (media != null) media.Dispose(); }
            catch (System.Runtime.InteropServices.COMException) { }
            if (!smoke && initialized && !failed) WindowPlacement.Save(home, normalBounds, maximized);
            web.Dispose();
        }
        finally { runtime.Dispose(); }
        base.OnFormClosed(e);
    }

    protected override void Dispose(bool disposing)
    {
        // WebView2 和窗口句柄销毁期间仍可能重绘标题栏。
        base.Dispose(disposing);
        if (disposing) settingsIcon.Dispose();
    }
}
