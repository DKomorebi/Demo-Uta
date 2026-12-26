using System;
using System.Diagnostics;
using System.IO;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

internal sealed class RuntimeService : IDisposable
{
    private readonly RuntimeJob job = new RuntimeJob();
    private Process service;
    public event EventHandler Exited;

    public async Task<Uri> StartAsync(string home)
    {
        var root = AppDomain.CurrentDomain.BaseDirectory;
        var launch = new ProcessStartInfo(Path.Combine(root, "node.exe"), "server.cjs \"" + home + "\"") {
            WorkingDirectory = Path.Combine(root, "runtime"),
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardInput = true,
            RedirectStandardOutput = true
        };
        foreach (string key in new[] { "NODE_OPTIONS", "NODE_PATH", "JWT_SECRET", "DATABASE_URL", "NETEASE_COOKIE", "SMTP_PASS", "SMTP_USER" })
            launch.EnvironmentVariables.Remove(key);

        service = Process.Start(launch);
        job.Attach(service);
        var ready = service.StandardOutput.ReadLineAsync();
        if (await Task.WhenAny(ready, Task.Delay(20000)) != ready)
            throw new TimeoutException("本机音乐服务启动超时");
        string address = await ready;
        if (service == null) throw new OperationCanceledException();
        Uri start;
        if (address == null || !Regex.IsMatch(address, @"\Ahttp://127\.0\.0\.1:[1-9]\d{0,4}/open/[a-f0-9]{64}\z") ||
            !Uri.TryCreate(address, UriKind.Absolute, out start))
            throw new IOException("本机音乐服务未返回有效的启动地址");

        service.Exited += OnExit;
        service.EnableRaisingEvents = true;
        return start;
    }

    private void OnExit(object sender, EventArgs args)
    {
        var handler = Exited;
        if (handler != null) handler(this, args);
    }

    public void Dispose()
    {
        try
        {
            if (service == null) return;
            service.Exited -= OnExit;
            if (service.HasExited) return;
            try { service.StandardInput.Close(); }
            catch (IOException) { }
            if (!service.WaitForExit(1600))
            {
                try { service.Kill(); }
                catch (InvalidOperationException) { }
            }
        }
        finally
        {
            job.Dispose();
            if (service != null) service.Dispose();
            service = null;
        }
    }
}
