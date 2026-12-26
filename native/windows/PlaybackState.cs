using System;
using System.Collections.Generic;

internal sealed class PlaybackState
{
    public string Title, Artist, Album;
    public bool Ready, Playing;
    public double Position, Duration, Rate;

    private static double Number(Dictionary<string, object> fields, string key)
    {
        object value;
        if (!fields.TryGetValue(key, out value) ||
            !(value is int || value is long || value is double || value is decimal)) return -1;
        return Convert.ToDouble(value);
    }

    private static string Text(Dictionary<string, object> fields, string key)
    {
        object value;
        if (!fields.TryGetValue(key, out value)) return null;
        var text = value as string;
        if (text == null || text.Length > 4096) return null;
        return text.Replace('\0', ' ').Replace('\r', ' ').Replace('\n', ' ');
    }

    public static PlaybackState Parse(Dictionary<string, object> fields)
    {
        object ready, playing;
        if (fields.Count != 9 || !fields.TryGetValue("ready", out ready) || !(ready is bool) ||
            !fields.TryGetValue("playing", out playing) || !(playing is bool)) return null;
        var state = new PlaybackState {
            Title = Text(fields, "title"), Artist = Text(fields, "artist"), Album = Text(fields, "album"),
            Ready = (bool)ready, Playing = (bool)playing,
            Duration = Number(fields, "duration"), Position = Number(fields, "position"), Rate = Number(fields, "rate")
        };
        if (state.Title == null || state.Artist == null || state.Album == null ||
            !(state.Duration >= 0 && state.Duration <= 864000 && state.Position >= 0 &&
              state.Position <= 864000 && state.Rate > 0 && state.Rate <= 16)) return null;
        return state;
    }
}
