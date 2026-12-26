using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;

// 保留原生菜单的焦点、方向键和系统高对比度支持。
internal sealed class TrayMenuRenderer : ToolStripProfessionalRenderer
{
    private static readonly Color Surface = Color.FromArgb(27, 30, 40);
    private static readonly Color Secondary = Color.FromArgb(139, 145, 158);

    public TrayMenuRenderer()
    {
        RoundedEdges = false;
    }

    protected override void OnRenderToolStripBackground(ToolStripRenderEventArgs e)
    {
        e.Graphics.Clear(Surface);
    }

    private static GraphicsPath RoundedBox(Rectangle box, int radius)
    {
        int d = Math.Min(radius * 2, Math.Min(box.Width, box.Height));
        var path = new GraphicsPath();
        path.AddArc(box.Left, box.Top, d, d, 180, 90);
        path.AddArc(box.Right - d, box.Top, d, d, 270, 90);
        path.AddArc(box.Right - d, box.Bottom - d, d, d, 0, 90);
        path.AddArc(box.Left, box.Bottom - d, d, d, 90, 90);
        path.CloseFigure();
        return path;
    }

    public static void RoundCorners(ContextMenuStrip menu)
    {
        if (!menu.IsHandleCreated || menu.Width < 2 || menu.Height < 2) return;
        using (var graphics = menu.CreateGraphics())
        using (var path = RoundedBox(menu.ClientRectangle, (int)(12 * graphics.DpiX / 96)))
            menu.Region = new Region(path);
    }

    protected override void OnRenderToolStripBorder(ToolStripRenderEventArgs e)
    {
        var bounds = new Rectangle(0, 0, e.ToolStrip.Width - 1, e.ToolStrip.Height - 1);
        var state = e.Graphics.Save();
        e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
        using (var path = RoundedBox(bounds, (int)(12 * e.Graphics.DpiX / 96)))
        using (var pen = new Pen(Color.FromArgb(58, 61, 70)))
            e.Graphics.DrawPath(pen, path);
        e.Graphics.Restore(state);
    }

    protected override void OnRenderMenuItemBackground(ToolStripItemRenderEventArgs e)
    {
        if (!e.Item.Selected || !e.Item.Enabled) return;
        int inset = (int)(5 * e.Graphics.DpiX / 96);
        var box = new Rectangle(inset, 1, e.ToolStrip.Width - 2 * inset, e.Item.Height - 2);
        var state = e.Graphics.Save();
        e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
        using (var path = RoundedBox(box, (int)(7 * e.Graphics.DpiX / 96)))
        using (var fill = new SolidBrush(Color.FromArgb(49, 52, 62)))
            e.Graphics.FillPath(fill, path);
        e.Graphics.Restore(state);
    }

    protected override void OnRenderSeparator(ToolStripSeparatorRenderEventArgs e)
    {
        int y = e.Item.Height / 2;
        using (var pen = new Pen(Color.FromArgb(54, 57, 68)))
            e.Graphics.DrawLine(pen, 14, y, e.Item.Width - 14, y);
    }

    protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs e)
    {
        Color color = e.Item.Enabled ? Color.WhiteSmoke : Secondary;
        int unit = (int)(e.Graphics.DpiX / 96 * 14);
        using (var symbols = new Font("Segoe MDL2 Assets", unit, FontStyle.Regular, GraphicsUnit.Pixel))
        {
            var box = new Rectangle(unit, 0, unit + 4, e.Item.Height);
            TextRenderer.DrawText(e.Graphics, (string)e.Item.Tag, symbols, box, color,
                TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding);
        }
        var text = new Rectangle(unit * 3, 0, e.Item.Width - unit * 3, e.Item.Height);
        TextRenderer.DrawText(e.Graphics, e.Text, e.TextFont, text, color,
            TextFormatFlags.VerticalCenter | TextFormatFlags.NoPrefix | TextFormatFlags.NoPadding);
    }
}
