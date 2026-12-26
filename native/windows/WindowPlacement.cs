using System;
using System.Drawing;
using Microsoft.Win32;
using System.IO;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;
using System.Windows.Forms;

// 保存工作区相对位置与当时的 DPI，允许副屏使用负桌面坐标。
internal sealed class WindowPlacement
{
    public string Display { get; set; }
    public int Dpi { get; set; }
    public int Left { get; set; }
    public int Top { get; set; }
    public int Width { get; set; }
    public int Height { get; set; }
    public bool Maximized { get; set; }

    [DllImport("user32.dll")]
    private static extern IntPtr MonitorFromPoint(Point point, uint flags);

    [DllImport("shcore.dll")]
    private static extern int GetDpiForMonitor(IntPtr monitor, int type, out uint x, out uint y);

    public static int MonitorDpi(Screen screen)
    {
        uint x, y;
        var monitor = MonitorFromPoint(screen.WorkingArea.Location, 2);
        return GetDpiForMonitor(monitor, 0, out x, out y) == 0 ? (int)x : 96;
    }

    // WebView2 的 CSS 像素还会跟随 Windows 辅助功能中的文字缩放。
    public static int TextScale()
    {
        try
        {
            object scale = Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Accessibility", "TextScaleFactor", 100);
            if (scale is int) return Math.Max(100, Math.Min(225, (int)scale));
        }
        catch (System.Security.SecurityException) { }
        catch (UnauthorizedAccessException) { }
        catch (IOException) { }
        return 100;
    }

    public static Size Minimum(int dpi, Rectangle area)
    {
        // 预留非客户区边框，避免 WebView 进入 768px 以下的手机布局。
        double scale = dpi * TextScale() / 9600.0;
        int width = Math.Min((int)Math.Ceiling(800 * scale), area.Width);
        int height = Math.Min((int)Math.Ceiling(560 * scale), area.Height);
        return new Size(width, Math.Min(height, MaxHeight(width)));
    }

    // 普通窗口最窄为 4:3，最大化、贴靠和全屏由系统分配可用空间。
    public static int MaxHeight(int width) { return width * 3 / 4; }

    public static Rectangle Fit(Rectangle bounds, Rectangle area, int dpi)
    {
        Size min = Minimum(dpi, area);
        int width = Math.Max(min.Width, Math.Min(area.Width, bounds.Width));
        int height = Math.Max(min.Height, Math.Min(MaxHeight(width), Math.Min(area.Height, bounds.Height)));
        int x = Math.Max(area.Left, Math.Min(bounds.Left, area.Right - width));
        int y = Math.Max(area.Top, Math.Min(bounds.Top, area.Bottom - height));
        return new Rectangle(x, y, width, height);
    }

    public Rectangle Restore()
    {
        var screen = Array.Find(Screen.AllScreens, item => item.DeviceName == Display);
        bool center = screen == null;
        screen = screen ?? Screen.PrimaryScreen;
        var area = screen.WorkingArea;
        int dpi = MonitorDpi(screen);
        double ratio = (double)dpi / Dpi;
        int width = (int)Math.Round(Width * ratio);
        int height = (int)Math.Round(Height * ratio);
        int x = center ? (area.Width - width) / 2 : (int)Math.Round(Left * ratio);
        int y = center ? (area.Height - height) / 2 : (int)Math.Round(Top * ratio);
        return Fit(new Rectangle(area.Left + x, area.Top + y, width, height), area, dpi);
    }

    public static WindowPlacement Read(string home)
    {
        string file = Path.Combine(home, "window.json");
        try
        {
            if (File.Exists(file) && new FileInfo(file).Length <= 4096)
            {
                var saved = new JavaScriptSerializer().Deserialize<WindowPlacement>(File.ReadAllText(file));
                if (saved != null && saved.Dpi >= 72 && saved.Dpi <= 960 &&
                    saved.Width > 0 && saved.Width <= 65535 && saved.Height > 0 && saved.Height <= 65535 &&
                    Math.Abs((long)saved.Left) <= 65535 && Math.Abs((long)saved.Top) <= 65535) return saved;
            }
        }
        catch (Exception e)
        {
            if (!(e is IOException || e is UnauthorizedAccessException || e is ArgumentException ||
                  e is InvalidOperationException || e is FormatException || e is OverflowException)) throw;
        }
        return new WindowPlacement { Width = 1260, Height = 840, Dpi = 96 };
    }

    public static void Save(string home, Rectangle bounds, bool maximized)
    {
        if (bounds.Width <= 0 || bounds.Height <= 0) return;
        var screen = Screen.FromRectangle(bounds);
        var saved = new WindowPlacement {
            Display = screen.DeviceName, Dpi = MonitorDpi(screen), Maximized = maximized,
            Width = bounds.Width, Height = bounds.Height,
            Left = bounds.Left - screen.WorkingArea.Left, Top = bounds.Top - screen.WorkingArea.Top
        };
        string file = Path.Combine(home, "window.json");
        try
        {
            File.WriteAllText(file + ".tmp", new JavaScriptSerializer().Serialize(saved));
            if (File.Exists(file)) File.Replace(file + ".tmp", file, null);
            else File.Move(file + ".tmp", file);
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }
}
