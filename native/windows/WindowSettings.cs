using System;
using System.Drawing;
using System.Windows.Forms;
using Microsoft.Win32;

internal sealed partial class MainWindow
{
    private const string StartupKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    private const string StartupName = "Demo-Uta";
    private bool fullscreen;
    private bool settingsVisible;
    private bool changingMode;

    private void WindowCommand(string command, bool enabled)
    {
        if (closing || bridge == null) return;
        if (command == "startup.set" && !settingsVisible) return;
        if (command == "settings.visible" || command == "window.sync")
        {
            settingsVisible = command == "settings.visible" && enabled;
            Invalidate(new Rectangle(0, 0, ClientSize.Width, TitleHeight));
            if (command == "settings.visible" && !enabled) return;
        }
        if (command == "window.fullscreen" && enabled != fullscreen)
            SetFullscreen(enabled);

        // 只允许注册本进程的固定路径，不接受来自页面的路径或启动参数。
        string executable = "\"" + Application.ExecutablePath + "\"";
        try
        {
            using (var key = command == "startup.set" && enabled
                ? Registry.CurrentUser.CreateSubKey(StartupKey)
                : Registry.CurrentUser.OpenSubKey(StartupKey, command == "startup.set"))
            {
                object current = key == null ? null : key.GetValue(StartupName);
                bool startup = String.Equals(current as string, executable, StringComparison.OrdinalIgnoreCase);
                if (command == "startup.set" && enabled != startup)
                {
                    if (key == null || (enabled && current != null))
                    {
                        bridge.SendWindowState(fullscreen, startup, true);
                        return;
                    }
                    if (enabled) key.SetValue(StartupName, executable, RegistryValueKind.String);
                    else key.DeleteValue(StartupName, false);
                    startup = enabled;
                }
                bridge.SendWindowState(fullscreen, startup, false);
            }
        }
        catch (Exception e)
        {
            if (!(e is UnauthorizedAccessException || e is System.Security.SecurityException ||
                e is System.IO.IOException)) throw;
            bridge.SendWindowState(fullscreen, false, true);
        }
    }

    private void SetFullscreen(bool enabled)
    {
        var screen = Screen.FromHandle(Handle);
        changingMode = true;
        try
        {
            if (enabled)
            {
                WindowState = FormWindowState.Normal;
                fullscreen = true;
                Padding = Padding.Empty;
                Bounds = screen.Bounds;
            }
            else
            {
                fullscreen = false;
                ApplyScale(GetDpiForWindow(Handle), screen.WorkingArea);
                Bounds = WindowPlacement.Fit(normalBounds, screen.WorkingArea, dpi);
                if (maximized) WindowState = FormWindowState.Maximized;
            }
            SetHover(0);
            Invalidate();
        }
        finally { changingMode = false; }
    }
}
