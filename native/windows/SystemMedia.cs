using System;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.WindowsRuntime;
using Windows.Media;

internal sealed class SystemMedia : IDisposable
{
    [ComImport, Guid("ddb0472d-c911-4a1f-86d9-dc3d71a95f5a"), InterfaceType(ComInterfaceType.InterfaceIsIInspectable)]
    private interface IControlsInterop
    {
        [return: MarshalAs(UnmanagedType.IInspectable)]
        object GetForWindow(IntPtr handle, ref Guid iid);
    }

    private readonly SystemMediaTransportControls controls;

    private readonly Action<string, double> command;
    private PlaybackState previous;

    public SystemMedia(IntPtr handle, Action<string, double> command)
    {
        this.command = command;
        var factory = (IControlsInterop)WindowsRuntimeMarshal.GetActivationFactory(typeof(SystemMediaTransportControls));
        // GetForWindow 需要 ISystemMediaTransportControls 的 IID，而非 WinRT 类的 GUID。
        var iid = new Guid("99fa3ff4-1742-42a6-902e-087d41f965ec");
        controls = (SystemMediaTransportControls)factory.GetForWindow(handle, ref iid);
        controls.IsEnabled = false;
        controls.ButtonPressed += OnButton;
        controls.PlaybackPositionChangeRequested += OnSeek;
    }

    private void OnButton(SystemMediaTransportControls sender, SystemMediaTransportControlsButtonPressedEventArgs e)
    {
        switch (e.Button)
        {
            case SystemMediaTransportControlsButton.Play: command("play", 0); break;
            case SystemMediaTransportControlsButton.Pause: command("pause", 0); break;
            case SystemMediaTransportControlsButton.Next: command("next", 0); break;
            case SystemMediaTransportControlsButton.Previous: command("previous", 0); break;
        }
    }

    private void OnSeek(SystemMediaTransportControls sender, PlaybackPositionChangeRequestedEventArgs e)
    {
        command("seek", e.RequestedPlaybackPosition.TotalSeconds);
    }

    public void Update(PlaybackState state)
    {
        if (state.Title.Length == 0)
        {
            controls.IsEnabled = false;
            previous = null;
            return;
        }
        if (previous == null || previous.Title != state.Title || previous.Artist != state.Artist || previous.Album != state.Album)
        {
            var display = controls.DisplayUpdater;
            display.Type = MediaPlaybackType.Music;
            display.MusicProperties.Title = state.Title;
            display.MusicProperties.Artist = state.Artist;
            display.MusicProperties.AlbumTitle = state.Album;
            display.Update();
        }
        controls.IsNextEnabled = controls.IsPreviousEnabled = true;
        controls.IsPlayEnabled = controls.IsPauseEnabled = state.Ready;
        controls.PlaybackRate = state.Rate;
        controls.PlaybackStatus = state.Playing ? MediaPlaybackStatus.Playing :
            state.Ready ? MediaPlaybackStatus.Paused : MediaPlaybackStatus.Stopped;
        var duration = TimeSpan.FromSeconds(state.Duration);
        controls.UpdateTimelineProperties(new SystemMediaTransportControlsTimelineProperties {
            StartTime = TimeSpan.Zero, MinSeekTime = TimeSpan.Zero,
            EndTime = duration, MaxSeekTime = duration,
            Position = TimeSpan.FromSeconds(Math.Min(state.Position, state.Duration))
        });
        controls.IsEnabled = true;
        previous = state;
    }

    public void Dispose()
    {
        controls.ButtonPressed -= OnButton;
        controls.PlaybackPositionChangeRequested -= OnSeek;
        controls.IsEnabled = false;
    }
}
