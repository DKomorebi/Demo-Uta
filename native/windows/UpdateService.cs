using System;
using System.IO;
using System.Net.Http;
using System.Reflection;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

internal sealed class UpdateService : IDisposable
{
    private const string Endpoint = "https://api.github.com/repos/DKomorebi/Demo-Uta/releases?per_page=50&page=";
    private readonly Version current = Assembly.GetExecutingAssembly().GetName().Version;
    private readonly string file;
    private readonly HttpClient client = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false });
    private readonly JavaScriptSerializer json = new JavaScriptSerializer();
    private readonly Timer timer = new Timer { Interval = 10000 };
    private readonly Action<object> send;
    private Cache cache = new Cache();
    private bool checking, manual, disposed, remindersReady;
    private string status = "idle";

    public sealed class Cache
    {
        public string Installed;
        public string Available;
        public long Checked;
        public long Snoozed;
    }

    public sealed class Release
    {
        public string tag_name { get; set; }
        public bool draft { get; set; }
        public bool prerelease { get; set; }
        public Asset[] assets { get; set; }
    }

    public sealed class Asset
    {
        public string name { get; set; }
        public string state { get; set; }
    }

    public UpdateService(string home, Action<object> send)
    {
        this.send = send;
        file = Path.Combine(home, "updates.json");
        client.Timeout = TimeSpan.FromSeconds(12);
        client.MaxResponseContentBufferSize = json.MaxJsonLength;
        client.DefaultRequestHeaders.UserAgent.ParseAdd("Demo-Uta-Windows");
        try
        {
            if (File.Exists(file) && new FileInfo(file).Length < 4096)
                cache = json.Deserialize<Cache>(File.ReadAllText(file)) ?? new Cache();
        }
        catch (Exception e)
        {
            if (!(e is IOException || e is UnauthorizedAccessException || e is ArgumentException ||
                e is InvalidOperationException || e is FormatException || e is OverflowException)) throw;
        }
        if (cache.Installed != current.ToString() || (cache.Available != null && current.CompareTo(Parse(cache.Available)) >= 0))
            cache = new Cache { Installed = current.ToString() };
        timer.Tick += delegate {
            timer.Interval = 3600000;
            remindersReady = true;
            if (!Recent(cache.Checked)) Check(false);
            else Sync();
        };
        timer.Start();
    }

    private Version Parse(string value)
    {
        if (value == null || value.Length > 32) return null;
        var match = Regex.Match(value, @"\A(0|[1-9][0-9]{0,4})\.(0|[1-9][0-9]{0,4})\.(0|[1-9][0-9]{0,4})(?:-beta\.([1-9][0-9]{0,4}))?\z");
        if (!match.Success) return null;
        var parts = new int[4];
        for (int i = 0; i < 4; i++)
        {
            var group = match.Groups[i + 1];
            parts[i] = group.Success ? int.Parse(group.Value) : 65534;
            if (parts[i] > 65534 || (i == 3 && group.Success && parts[i] == 65534)) return null;
        }
        if (current.Revision == 65534 && parts[3] != 65534) return null;
        return new Version(parts[0], parts[1], parts[2], parts[3]);
    }

    private async Task<string> LatestAsync()
    {
        var best = current;
        string result = null;
        for (int page = 1; page <= 10; page++)
        {
            var text = await client.GetStringAsync(Endpoint + page).ConfigureAwait(false);
            var releases = new JavaScriptSerializer().Deserialize<Release[]>(text);
            foreach (var release in releases)
            {
                if (release.draft || release.tag_name == null || release.assets == null ||
                    !release.tag_name.StartsWith("windows-v", StringComparison.Ordinal)) continue;
                var name = release.tag_name.Substring("windows-v".Length);
                var version = Parse(name);
                if (version == null || version <= best || release.prerelease != (version.Revision != 65534)) continue;
                string prefix = "Demo-Uta-Windows-x64-" + name;
                if (!Array.Exists(release.assets, a => a.state == "uploaded" && a.name == prefix + "-Setup.exe") ||
                    !Array.Exists(release.assets, a => a.state == "uploaded" && a.name == prefix + "-Portable.zip")) continue;
                best = version;
                result = name;
            }
            if (releases.Length < 50) return result;
        }
        throw new InvalidDataException("Release list incomplete");
    }

    private static bool Recent(long ticks)
    {
        long now = DateTime.UtcNow.Ticks;
        return ticks <= now && ticks > now - TimeSpan.TicksPerDay;
    }

    private void Save()
    {
        try { File.WriteAllText(file, json.Serialize(cache)); }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }

    public void Sync()
    {
        if (!disposed) send(new { type = "update.state", status, version = cache.Available,
            notify = remindersReady && cache.Available != null && !Recent(cache.Snoozed) });
    }

    public void Snooze()
    {
        if (cache.Available == null) return;
        cache.Snoozed = DateTime.UtcNow.Ticks;
        Save();
        Sync();
    }

    public async void Check(bool requested)
    {
        manual |= requested;
        if (checking)
        {
            if (manual) { status = "checking"; Sync(); }
            return;
        }
        checking = true;
        if (manual) { status = "checking"; Sync(); }
        try
        {
            string next = await LatestAsync();
            if (disposed) return;
            if (cache.Available != next) cache.Snoozed = 0;
            cache.Available = next;
            cache.Checked = DateTime.UtcNow.Ticks;
            Save();
            status = manual && next == null ? "latest" : "idle";
        }
        catch (Exception)
        {
            status = manual ? "error" : "idle";
        }
        checking = manual = false;
        Sync();
    }

    public void Dispose()
    {
        disposed = true;
        timer.Dispose();
        client.Dispose();
    }
}
