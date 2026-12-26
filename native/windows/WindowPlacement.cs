using System;
using System.Drawing;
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

    public static Size Minimum(int dpi, Rectangle area)
    {
        return new Size(Math.Min(400 * dpi / 96, area.Width), Math.Min(460 * dpi / 96, area.Height));
    }

    public static Rectangle Fit(Rectangle bounds, Rectangle area, int dpi)
    {
        Size min = Minimum(dpi, area);
        int width = Math.Max(min.Width, Math.Min(area.Width, bounds.Width));
        int height = Math.Max(min.Height, Math.Min(area.Height, bounds.Height));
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
