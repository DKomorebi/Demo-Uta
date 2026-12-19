using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

class DemoUta : Form {
    private Process service;
    private readonly WebView2 web = new WebView2();
    private readonly bool test;
    private readonly string home;
    private string origin;

    [STAThread]
    static void Main(string[] args) {
        bool testing = args.Length == 1 && args[0] == "--smoke";
        using (var mutex = new Mutex(false, testing ? "DemoUtaAppTest" : "DemoUtaApp")) {
            try { if (!mutex.WaitOne(0)) return; } catch (AbandonedMutexException) {}
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new DemoUta(testing));
        }
    }

    DemoUta(bool testing) {
        test = testing;
        home = test ? Path.Combine(Path.GetTempPath(), "DemoUta-" + Guid.NewGuid().ToString("N")) :
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Demo-Uta");
        Text = "Demo-Uta  ·  でも、歌";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = Color.FromArgb(16,19,33);
        StartPosition = FormStartPosition.CenterScreen;
        AutoScaleMode = AutoScaleMode.Dpi;
        MinimumSize = new Size(400,460);
        ClientSize = new Size(Math.Min(1260,Screen.PrimaryScreen.WorkingArea.Width-60), Math.Min(804,Screen.PrimaryScreen.WorkingArea.Height-86));
        if (test) { Opacity = 0; ShowInTaskbar = false; }
        web.Dock = DockStyle.Fill;
        web.DefaultBackgroundColor = BackColor;
        Controls.Add(web);
        Shown += async delegate { await Start(); };
    }

    async Task Start() {
        try {
            Directory.CreateDirectory(home);
            string root = AppDomain.CurrentDomain.BaseDirectory;
            var launch = new ProcessStartInfo(Path.Combine(root,"node.exe"), "server.cjs \"" + home + "\"");
            launch.WorkingDirectory = Path.Combine(root,"runtime");
            launch.UseShellExecute = false;
            launch.CreateNoWindow = true;
            launch.RedirectStandardInput = true;
            launch.RedirectStandardOutput = true;
            launch.EnvironmentVariables.Remove("NODE_OPTIONS");
            service = Process.Start(launch);
            var ready = service.StandardOutput.ReadLineAsync();
            if (await Task.WhenAny(ready,Task.Delay(20000)) != ready) throw new Exception("本机音乐服务启动超时");
            var start = new Uri(await ready);
            if (start.Host != "127.0.0.1") throw new Exception("服务地址无效");
            origin = start.GetLeftPart(UriPartial.Authority) + "/";
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(home,"Browser"));
            await web.EnsureCoreWebView2Async(env);
            var browser = web.CoreWebView2;
            browser.Settings.AreDevToolsEnabled = false;
            browser.Settings.IsStatusBarEnabled = false;
            browser.Settings.AreDefaultContextMenusEnabled = false;
            browser.Settings.IsWebMessageEnabled = false;
            browser.NavigationStarting += (s,e) => { e.Cancel = !e.Uri.StartsWith(origin,StringComparison.Ordinal); };
            browser.NewWindowRequested += (s,e) => {
                e.Handled = true;
                if (e.Uri.StartsWith(origin+"api/download/",StringComparison.Ordinal)) browser.Navigate(e.Uri);
            };
            browser.PermissionRequested += (s,e) => { e.State = CoreWebView2PermissionState.Deny; };
            browser.Navigate(start.AbsoluteUri);
            if (test) {
                for (int i=0;i<60;i++) {
                    await Task.Delay(250);
                    if ((await browser.ExecuteScriptAsync("!!document.querySelector('audio') && !!document.querySelector('input[type=search]')")) == "true") {
                        Environment.ExitCode = 0; Close(); return;
                    }
                }
                throw new Exception("界面加载失败");
            }
        } catch(Exception e) {
            Environment.ExitCode = 1;
            if (!test) MessageBox.Show("请确认已安装 Microsoft Edge WebView2 运行时。\n" + e.Message,"Demo-Uta");
            else Console.Error.WriteLine(e.Message);
            Close();
        }
    }

    protected override void OnFormClosed(FormClosedEventArgs e) {
        web.Dispose();
        if (service != null) {
            if (!service.HasExited) {
                // 关闭标准输入通知本机服务退出，超时后才强制结束进程。
                service.StandardInput.Close();
                if (!service.WaitForExit(1600)) service.Kill();
            }
            service.Dispose();
        }
        base.OnFormClosed(e);
    }
}
