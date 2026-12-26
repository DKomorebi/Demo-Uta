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
        menu.Items.Add("显示 Demo-Uta", null, delegate { restore(); });
        menu.Items.Add(new ToolStripSeparator());
        previous = menu.Items.Add("上一曲", null, delegate { command("previous", 0); });
        toggle = menu.Items.Add("播放", null, delegate { command("toggle", 0); });
        next = menu.Items.Add("下一曲", null, delegate { command("next", 0); });
        previous.Enabled = toggle.Enabled = next.Enabled = false;
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("退出 Demo-Uta", null, delegate { exit(); });
        icon = new NotifyIcon { Icon = image, Text = "Demo-Uta", ContextMenuStrip = menu };
        icon.MouseClick += (s, e) => { if (e.Button == MouseButtons.Left) restore(); };
        icon.Visible = true;
    }

    public void Update(PlaybackState state)
    {
        previous.Enabled = next.Enabled = state.Title.Length != 0;
        toggle.Enabled = state.Ready;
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
