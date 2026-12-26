using System;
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
    private bool exiting;
    private TrayService tray;
    private DesktopBridge bridge;
    private SystemMedia media;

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
            WindowState = maximized ? FormWindowState.Maximized : FormWindowState.Normal;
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
                if (!closing && bridge != null) bridge.SendCommand(command, position);
            }));
        }
        catch (InvalidOperationException) { /* 窗口已释放 */ }
    }

    private void UpdatePlayback(PlaybackState state)
    {
        if (tray != null) tray.Update(state);
        if (media == null) return;
        try { media.Update(state); }
        catch (System.Runtime.InteropServices.COMException)
        {
            media.Dispose();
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
            browser.Settings.AreDefaultContextMenusEnabled = false;
            browser.Settings.AreHostObjectsAllowed = false;
            browser.Settings.IsWebMessageEnabled = true;
            browser.NavigationStarting += (s, e) => {
                e.Cancel = !e.Uri.StartsWith(page, StringComparison.Ordinal);
            };
            browser.NewWindowRequested += (s, e) => {
                e.Handled = true;
                if (e.Uri.StartsWith(page + "api/download/", StringComparison.Ordinal)) browser.Navigate(e.Uri);
            };
            browser.PermissionRequested += (s, e) => { e.State = CoreWebView2PermissionState.Deny; };
            browser.ProcessFailed += (s, e) => {
                if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited ||
                    e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited)
                    Fail("WebView2 界面进程意外退出");
            };
            step = "加载桌面偏好";
            bridge = new DesktopBridge(home, page);
            bridge.PlaybackChanged += UpdatePlayback;
            await bridge.AttachAsync(browser);
            if (closing) return;
            if (!smoke) tray = new TrayService(Icon, RestoreWindow, ExitApplication, SendPlaybackCommand);
            browser.NavigationStarting += (s, e) => {
                if (!e.Cancel && e.Uri == page) UpdatePlayback(new PlaybackState { Title = "", Artist = "" });
            };
            step = "加载应用界面";
            browser.Navigate(start.AbsoluteUri);
            if (smoke) await CheckPageAsync(browser);
        }
        catch (Exception e)
        {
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
                "!!window.demoUtaPreferences && !!document.querySelector('audio') && !!document.querySelector('input[type=search]')");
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
        try { BeginInvoke(new Action(() => Fail("本机音乐服务意外退出"))); }
        catch (InvalidOperationException) { }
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
        runtime.Exited -= RuntimeExited;
        try
        {
            if (tray != null) tray.Dispose();
            if (media != null) media.Dispose();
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
