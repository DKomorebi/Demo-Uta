using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

internal static class Program
{
    [DllImport("user32.dll")]
    private static extern bool AllowSetForegroundWindow(int processId);

    [STAThread]
    private static int Main(string[] args)
    {
        bool smoke = args.Length == 1 && args[0] == "--smoke";
        string name = smoke ? "DemoUtaAppTest" : "DemoUtaApp";
        using (var wake = new EventWaitHandle(false, EventResetMode.AutoReset, name + ".Activate"))
        using (var mutex = new Mutex(false, name))
        {
            bool owns;
            try { owns = mutex.WaitOne(0); }
            catch (AbandonedMutexException) { owns = true; }
            if (!owns)
            {
                if (smoke) return 1;
                using (var current = Process.GetCurrentProcess())
                {
                    foreach (var peer in Process.GetProcessesByName(current.ProcessName))
                    using (peer)
                    {
                        if (peer.Id != current.Id && peer.SessionId == current.SessionId)
                            AllowSetForegroundWindow(peer.Id);
                    }
                }
                wake.Set();
                return 0;
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            // 保持单实例锁。完整释放旧窗口和本机服务后才重新创建，短时间内只自动恢复一次。
            var recoveryClock = new Stopwatch();
            while (true)
            {
                using (var window = new MainWindow(smoke))
                {
                    window.RecoveryClock = recoveryClock;
                    RunWindow(window, wake);
                    if (!window.RestartRequested) break;
                    recoveryClock.Restart();
                }
            }
            return Environment.ExitCode;
        }
    }

    private static void RunWindow(MainWindow window, EventWaitHandle wake)
    {
        var handle = window.Handle;
        var wait = ThreadPool.RegisterWaitForSingleObject(wake, delegate {
            try { window.BeginInvoke(new Action(window.RestoreWindow)); }
            catch (InvalidOperationException) { /* 窗口已经退出 */ }
        }, null, Timeout.Infinite, false);
        try { Application.Run(window); }
        finally { wait.Unregister(null); }
    }
}
