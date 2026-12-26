using System;
using System.Drawing;
using System.Windows.Forms;

internal sealed class TrayService : IDisposable
{
    private readonly NotifyIcon icon;
    private readonly ContextMenuStrip menu = new ContextMenuStrip();
    private readonly ToolStripItem previous, toggle, next;

    public TrayService(Icon image, Action restore, Action exit, Action<string, double> command)
    {
        menu.ShowImageMargin = false;
        menu.ShowCheckMargin = false;
        bool custom = !SystemInformation.HighContrast;
        if (custom)
        {
            menu.Renderer = new TrayMenuRenderer();
            menu.SizeChanged += (s, e) => TrayMenuRenderer.RoundCorners(menu);
            menu.Opened += (s, e) => TrayMenuRenderer.RoundCorners(menu);
        }
        menu.Padding = new Padding(4, 6, 4, 6);
        menu.ShowItemToolTips = false;
        menu.Items.Add("显示 Demo-Uta", null, delegate { restore(); });
        menu.Items.Add(new ToolStripSeparator());
        previous = menu.Items.Add("上一曲", null, delegate { command("previous", 0); });
        toggle = menu.Items.Add("播放", null, delegate { command("toggle", 0); });
        next = menu.Items.Add("下一曲", null, delegate { command("next", 0); });
        previous.Enabled = toggle.Enabled = next.Enabled = false;
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("退出 Demo-Uta", null, delegate { exit(); });
        menu.Items[0].Tag = "\uE8A7";
        previous.Tag = "\uE892";
        toggle.Tag = "\uE768";
        next.Tag = "\uE893";
        menu.Items[6].Tag = "\uE7E8";
        int unit = (int)Math.Round(menu.Font.GetHeight() / 2);
        if (custom) menu.MinimumSize = new Size(unit * 20, 0);
        foreach (ToolStripItem item in menu.Items)
        {
            if (item is ToolStripMenuItem)
                item.Padding = new Padding(custom ? unit * 4 : unit, unit, unit * 2, unit);
        }
        icon = new NotifyIcon { Icon = image, Text = "Demo-Uta", ContextMenuStrip = menu };
        icon.MouseClick += (s, e) => { if (e.Button == MouseButtons.Left) restore(); };
        icon.Visible = true;
    }

    public void Update(PlaybackState state)
    {
        previous.Enabled = next.Enabled = state.Title.Length != 0;
        toggle.Enabled = state.Ready;
        toggle.Tag = state.Playing ? "\uE769" : "\uE768";
        toggle.Text = state.Playing ? "暂停" : "播放";
        string text = state.Title.Length == 0 ? "Demo-Uta" : state.Title;
        if (state.Artist.Length > 0) text += " · " + state.Artist;
        icon.Text = text.Length <= 63 ? text : text.Substring(0, char.IsHighSurrogate(text[61]) ? 61 : 62) + "…";
    }

    public void Dispose()
    {
        icon.Visible = false;
        icon.Dispose();
        menu.Dispose();
    }
}
