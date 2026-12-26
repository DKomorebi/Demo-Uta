using System;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Windows.Forms;

internal sealed partial class MainWindow
{
    private const int HTCAPTION = 2, HTSYSMENU = 3, HTMINBUTTON = 8, HTMAXBUTTON = 9;
    private const int HTLEFT = 10, HTRIGHT = 11, HTTOP = 12, HTTOPLEFT = 13, HTTOPRIGHT = 14;
    private const int HTBOTTOM = 15, HTBOTTOMLEFT = 16, HTBOTTOMRIGHT = 17, HTCLOSE = 20;
    private const int HTSETTINGS = 21; // 使用 Windows 预留的标题栏帮助按钮区域
    private const int WM_NCCALCSIZE = 0x83, WM_NCHITTEST = 0x84, WM_NCACTIVATE = 0x86;
    private const int WM_NCMOUSEMOVE = 0xA0, WM_NCLBUTTONDOWN = 0xA1, WM_NCMOUSELEAVE = 0x2A2;
    private const int WM_DPICHANGED = 0x02E0, WM_DISPLAYCHANGE = 0x7E, WM_SETTINGCHANGE = 0x1A;
    private const int WM_WINDOWPOSCHANGED = 0x47;
    private readonly Bitmap settingsIcon = new Bitmap(typeof(MainWindow), "settings.png");
    private int dpi = 96;
    private int hover, pressed;
    private bool maximized;
    private bool initialized;
    private bool updatingWindowPosition;
    private Rectangle normalBounds;

    [StructLayout(LayoutKind.Sequential)]
    private struct NativeRect
    {
        public int Left, Top, Right, Bottom;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MouseTracking
    {
        public int Size, Flags;
        public IntPtr Window;
        public int Time;
    }

    [DllImport("user32.dll")]
    private static extern bool TrackMouseEvent(ref MouseTracking tracking);

    [DllImport("user32.dll")]
    private static extern int GetDpiForWindow(IntPtr window);

    [DllImport("user32.dll")]
    private static extern bool IsZoomed(IntPtr window);

    [DllImport("user32.dll")]
    private static extern int GetSystemMetricsForDpi(int index, int dpi);

    private int ScaleDip(int value) { return (value * dpi + 48) / 96; }
    private int TitleHeight { get { return ScaleDip(36); } }
    private int ButtonWidth { get { return ScaleDip(46); } }

    protected override void SetBoundsCore(int x, int y, int width, int height, BoundsSpecified specified)
    {
        // 系统已还原外框。忽略 WinForms 在同一条位置通知内按标准标题栏重复换算的尺寸。
        if (updatingWindowPosition && specified == BoundsSpecified.All && WindowState == FormWindowState.Normal)
            return;
        base.SetBoundsCore(x, y, width, height, specified);
    }

    private void ApplyScale(int newDpi, Rectangle area)
    {
        dpi = newDpi;
        MinimumSize = WindowPlacement.Minimum(dpi, area);
        Padding = new Padding(0, TitleHeight, 0, 0);
        Invalidate();
    }

    protected override void OnLoad(EventArgs e)
    {
        var saved = WindowPlacement.Read(home);
        var target = saved.Restore();
        var screen = Screen.FromRectangle(target);
        ApplyScale(WindowPlacement.MonitorDpi(screen), screen.WorkingArea);
        Bounds = target;
        normalBounds = target;
        initialized = true;
        if (saved.Maximized) WindowState = FormWindowState.Maximized;
        base.OnLoad(e);
    }

    private void CheckWorkingArea()
    {
        if (closing || WindowState == FormWindowState.Minimized) return;
        var screen = Screen.FromHandle(Handle);
        ApplyScale(GetDpiForWindow(Handle), screen.WorkingArea);
        if (WindowState == FormWindowState.Normal)
            Bounds = WindowPlacement.Fit(Bounds, screen.WorkingArea, dpi);
    }

    protected override void OnResize(EventArgs e)
    {
        base.OnResize(e);
        if (!initialized || WindowState == FormWindowState.Minimized) return;
        maximized = WindowState == FormWindowState.Maximized;
        if (!maximized) normalBounds = Bounds;
        Invalidate();
    }

    protected override void OnMove(EventArgs e)
    {
        base.OnMove(e);
        if (initialized && WindowState == FormWindowState.Normal && !IsZoomed(Handle))
            normalBounds = Bounds;
    }

    private int HitTest(Point point)
    {
        int width = ClientSize.Width;
        if (!IsZoomed(Handle))
        {
            bool left = point.X < 0;
            bool right = point.X >= width;
            int corner = ScaleDip(10);
            if (point.Y < ScaleDip(5))
                return point.X < corner ? HTTOPLEFT : point.X >= width - corner ? HTTOPRIGHT : HTTOP;
            if (point.Y >= ClientSize.Height)
                return point.X < corner ? HTBOTTOMLEFT : point.X >= width - corner ? HTBOTTOMRIGHT : HTBOTTOM;
            if (left || right)
            {
                if (point.Y < corner) return left ? HTTOPLEFT : HTTOPRIGHT;
                if (point.Y >= ClientSize.Height - corner) return left ? HTBOTTOMLEFT : HTBOTTOMRIGHT;
                return left ? HTLEFT : HTRIGHT;
            }
        }
        if (point.Y >= TitleHeight) return 1; // HTCLIENT
        if (point.X >= width - ButtonWidth) return HTCLOSE;
        if (point.X >= width - ButtonWidth * 2) return HTMAXBUTTON;
        if (point.X >= width - ButtonWidth * 3) return HTMINBUTTON;
        if (point.X >= width - ButtonWidth * 4) return HTSETTINGS;
        return point.X < ScaleDip(36) ? HTSYSMENU : HTCAPTION;
    }

    private static bool IsButton(int hit)
    {
        return hit == HTSETTINGS || hit == HTMINBUTTON || hit == HTMAXBUTTON || hit == HTCLOSE;
    }

    private void SetHover(int hit)
    {
        int next = IsButton(hit) ? hit : 0;
        if (hover == next) return;
        hover = next;
        Invalidate(new Rectangle(0, 0, ClientSize.Width, TitleHeight));
    }

    protected override void WndProc(ref Message m)
    {
        switch (m.Msg)
        {
            case WM_WINDOWPOSCHANGED:
                bool previous = updatingWindowPosition;
                updatingWindowPosition = true;
                try { base.WndProc(ref m); }
                finally { updatingWindowPosition = previous; }
                return;
            case WM_NCCALCSIZE:
                // 保留系统左右、底部缩放边框和最大化时的工作区补偿，只收回标题栏。
                int top = Marshal.ReadInt32(m.LParam, 4);
                base.WndProc(ref m);
                if (IsZoomed(Handle))
                {
                    int scale = GetDpiForWindow(Handle);
                    top += GetSystemMetricsForDpi(33, scale) + GetSystemMetricsForDpi(92, scale);
                }
                Marshal.WriteInt32(m.LParam, 4, top);
                m.Result = IntPtr.Zero;
                return;
            case WM_NCACTIVATE:
                m.LParam = new IntPtr(-1);
                break;
            case WM_NCHITTEST:
                int packed = unchecked((int)m.LParam.ToInt64());
                var screenPoint = new Point((short)packed, (short)(packed >> 16));
                m.Result = new IntPtr(HitTest(PointToClient(screenPoint)));
                return;
            case WM_NCMOUSEMOVE:
                int hit = m.WParam.ToInt32();
                if (IsButton(hit) && hover == 0)
                {
                    var tracking = new MouseTracking {
                        Size = Marshal.SizeOf(typeof(MouseTracking)), Window = Handle, Flags = 0x12
                    };
                    TrackMouseEvent(ref tracking);
                }
                SetHover(hit);
                break;
            case WM_NCMOUSELEAVE:
                SetHover(0);
                break;
            case WM_NCLBUTTONDOWN:
                if (!IsButton(m.WParam.ToInt32())) break;
                pressed = m.WParam.ToInt32();
                Capture = true;
                Invalidate();
                return;
            case WM_DPICHANGED:
                var rect = (NativeRect)Marshal.PtrToStructure(m.LParam, typeof(NativeRect));
                var bounds = Rectangle.FromLTRB(rect.Left, rect.Top, rect.Right, rect.Bottom);
                ApplyScale(m.WParam.ToInt32() & 0xffff, Screen.FromRectangle(bounds).WorkingArea);
                if (initialized) Bounds = bounds;
                return;
            case WM_DISPLAYCHANGE:
            case WM_SETTINGCHANGE:
                if (initialized && (m.Msg == WM_DISPLAYCHANGE || m.WParam.ToInt32() == 47))
                    BeginInvoke(new Action(CheckWorkingArea));
                break;
        }
        base.WndProc(ref m);
    }

    protected override void OnMouseMove(MouseEventArgs e)
    {
        if (pressed != 0) SetHover(HitTest(e.Location));
        base.OnMouseMove(e);
    }

    protected override void OnMouseCaptureChanged(EventArgs e)
    {
        pressed = 0;
        SetHover(0);
        base.OnMouseCaptureChanged(e);
    }

    protected override void OnMouseUp(MouseEventArgs e)
    {
        int button = pressed;
        Capture = false;
        base.OnMouseUp(e);
        if (e.Button != MouseButtons.Left || button == 0 || HitTest(e.Location) != button) return;
        if (button == HTSETTINGS)
        {
            if (bridge != null) bridge.ToggleSettings();
        }
        else if (button == HTCLOSE) Close();
        else if (button == HTMINBUTTON) WindowState = FormWindowState.Minimized;
        else WindowState = maximized ? FormWindowState.Normal : FormWindowState.Maximized;
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        if (closing || Disposing || IsDisposed) return;
        base.OnPaint(e);
        int icon = ScaleDip(18);
        e.Graphics.DrawIcon(Icon, new Rectangle(ScaleDip(12), (TitleHeight - icon) / 2, icon, icon));
        using (var font = new Font("Segoe UI", ScaleDip(13), FontStyle.Regular, GraphicsUnit.Pixel))
            TextRenderer.DrawText(e.Graphics, "Demo-Uta", font,
                new Rectangle(ScaleDip(37), 0, ClientSize.Width - 4 * ButtonWidth - ScaleDip(37), TitleHeight),
                Color.FromArgb(215, 220, 232), TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding);
        using (var symbols = new Font("Segoe MDL2 Assets", ScaleDip(10), FontStyle.Regular, GraphicsUnit.Pixel))
        {
            DrawButton(e.Graphics, symbols, 4, HTSETTINGS, null);
            DrawButton(e.Graphics, symbols, 3, HTMINBUTTON, "\uE921");
            DrawButton(e.Graphics, symbols, 2, HTMAXBUTTON, maximized ? "\uE923" : "\uE922");
            DrawButton(e.Graphics, symbols, 1, HTCLOSE, "\uE8BB");
        }
    }

    private void DrawButton(Graphics graphics, Font font, int column, int hit, string glyph)
    {
        var box = new Rectangle(ClientSize.Width - column * ButtonWidth, 0, ButtonWidth, TitleHeight);
        if (hover == hit)
        {
            var color = hit == HTCLOSE ? Color.FromArgb(198, 48, 59) : Color.FromArgb(pressed == hit ? 42 : 25, Color.White);
            using (var brush = new SolidBrush(color)) graphics.FillRectangle(brush, box);
        }
        if (hit == HTSETTINGS)
        {
            int size = ScaleDip(16);
            var target = new Rectangle(box.X + (box.Width - size) / 2, (box.Height - size) / 2, size, size);
            var state = graphics.Save();
            graphics.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
            graphics.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.Half;
            graphics.DrawImage(settingsIcon, target);
            graphics.Restore(state);
            return;
        }
        TextRenderer.DrawText(graphics, glyph, font, box, Color.White,
            TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding);
    }
}
