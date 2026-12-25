package cn.anistart.uta

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.net.Uri
import androidx.media3.common.*
import androidx.media3.datasource.*
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.session.DefaultMediaNotificationProvider
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import java.io.IOException
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.collectLatest

internal const val OPEN_PLAYER = "cn.anistart.uta.OPEN_PLAYER"

internal fun Song.withDisplayInfo(detail: Song) =
    copy(
        name = name.ifBlank { detail.name },
        artists = artists.ifBlank { detail.artists },
        album = album.ifBlank { detail.album },
        cover = cover.ifBlank { detail.cover },
    )

data class Resolution(val song: Song, val lyricsId: String, val message: String)

object Playback {
    val guest = MutableStateFlow(emptyList<Song>())
    @Volatile var vocal = 1f
    // Read only on the main thread, where the session and UI both live.
    internal var positionFor: ((String) -> Long?)? = null
    val songs = ConcurrentHashMap<String, Song>()
    val resolved = MutableStateFlow<Resolution?>(null)
    val failure = MutableStateFlow("")
    val loop = MutableStateFlow<Loop?>(null)

    fun metadata(s: Song): MediaMetadata {
        val metadata =
            MediaMetadata.Builder()
                .setTitle(s.name)
                .setDisplayTitle(s.name)
                .setArtist(s.artists)
                .setSubtitle(s.artists)
                .setAlbumTitle(s.album)
                .setMediaType(MediaMetadata.MEDIA_TYPE_MUSIC)
                .setIsPlayable(true)
        if (s.cover.isNotEmpty()) metadata.setArtworkUri(Uri.parse(coverUrl(s.cover)))
        return metadata.build()
    }

    fun item(s: Song): MediaItem {
        songs[s.id] = s
        return MediaItem.Builder()
            .setMediaId(s.id)
            .setUri("uta://track/" + enc(s.id))
            .setMediaMetadata(metadata(s))
            .build()
    }
}

@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
class PlaybackService : MediaSessionService() {
    private lateinit var session: MediaSession
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val api by lazy { Api(this) }
    private val sources = ConcurrentHashMap<String, Pair<Long, Uri>>()
    private val results = ConcurrentHashMap<String, Resolution>()
    @Volatile private var current = ""

    // Media3 runs this on its loader thread. Keep signed URLs out of the queue and persistent
    // storage.
    private fun resolve(spec: DataSpec): DataSpec {
        if (spec.uri.scheme != "uta") return spec
        val id = spec.uri.lastPathSegment ?: throw IOException()
        val song = Playback.songs[id] ?: throw IOException()
        val now = android.os.SystemClock.elapsedRealtime()
        sources[id]?.let { if (now - it.first < 240000) return spec.withUri(it.second) }
        try {
            val data = runBlocking { api.track(song) }
            val audio = data.getJSONObject("audio")
            val url = audio.str("audioUrl")
            if (!audio.optBoolean("playable") || !url.startsWith("/api/audio-proxy?")) {
                if (id == current)
                    Playback.failure.value = audio.str("message").ifEmpty { "音源暂不可用" }
                throw IOException()
            }
            val result =
                Resolution(
                    data.optJSONObject("track")?.song() ?: song,
                    data.str("lyricsId").ifBlank { id },
                    if (audio.optDouble("previewSeconds", 0.0) > 0)
                        audio.str("message").ifBlank { "当前音源仅支持试听" }
                    else "",
                )
            results[id] = result
            if (current == id) Playback.resolved.value = result
            val uri = Uri.parse(HOST + url)
            sources[id] = now to uri
            return spec.withUri(uri)
        } catch (e: Exception) {
            throw IOException("Audio unavailable", e)
        }
    }

    override fun onCreate() {
        super.onCreate()
        val http =
            DefaultHttpDataSource.Factory().setConnectTimeoutMs(15000).setReadTimeoutMs(30000)
        val data = ResolvingDataSource.Factory(http, ::resolve)
        val player =
            ExoPlayer.Builder(this, PracticeRenderers(this))
                .setMediaSourceFactory(DefaultMediaSourceFactory(data))
                .setAudioAttributes(AudioAttributes.DEFAULT, true)
                .setHandleAudioBecomingNoisy(true)
                .setWakeMode(C.WAKE_MODE_LOCAL)
                .build()
        val channelId = "demo_uta_playback"
        val channel =
            NotificationChannel(
                    channelId,
                    getString(R.string.playback_channel),
                    NotificationManager.IMPORTANCE_LOW,
                )
                .apply {
                    lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                    setShowBadge(false)
                    setSound(null, null)
                }
        getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        val provider =
            DefaultMediaNotificationProvider.Builder(this)
                .setChannelId(channelId)
                .setChannelName(R.string.playback_channel)
                .build()
        provider.setSmallIcon(R.drawable.ic_playback)
        setMediaNotificationProvider(provider)
        val launch =
            Intent(this, MainActivity::class.java).apply {
                action = OPEN_PLAYER
                flags = Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            }
        val pending =
            PendingIntent.getActivity(
                this,
                42,
                launch,
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
        session = MediaSession.Builder(this, player).setSessionActivity(pending).build()
        // Enrich the active session without replacing the audio URI, queue or playback position.
        scope.launch {
            Playback.resolved.collectLatest { resolution ->
                val item = player.currentMediaItem ?: return@collectLatest
                val original = Playback.songs[item.mediaId] ?: return@collectLatest
                if (resolution == null || results[item.mediaId] !== resolution) return@collectLatest
                val display = original.withDisplayInfo(resolution.song)
                val metadata = Playback.metadata(display)
                if (
                    item.mediaMetadata != metadata &&
                        player.currentMediaItem?.mediaId == item.mediaId
                ) {
                    player.replaceMediaItem(
                        player.currentMediaItemIndex,
                        item.buildUpon().setMediaMetadata(metadata).build(),
                    )
                }
            }
        }
        Playback.positionFor = { id ->
            if (player.currentMediaItem?.mediaId == id) player.currentPosition else null
        }
        player.repeatMode = Player.REPEAT_MODE_ALL
        var logged = ""
        player.addListener(
            object : Player.Listener {
                override fun onMediaItemTransition(item: MediaItem?, reason: Int) {
                    if (reason == Player.MEDIA_ITEM_TRANSITION_REASON_REPEAT) return
                    current = item?.mediaId.orEmpty()
                    Playback.loop.value = null
                    Playback.failure.value = ""
                    Playback.resolved.value = results[current]
                    logged = ""
                }

                override fun onRepeatModeChanged(repeatMode: Int) {
                    player.pauseAtEndOfMediaItems = repeatMode == Player.REPEAT_MODE_OFF
                }

                override fun onPlayerError(error: PlaybackException) {
                    sources.remove(current)
                    if (Playback.failure.value.isEmpty()) Playback.failure.value = "播放失败，点播放重试"
                }

                override fun onIsPlayingChanged(isPlaying: Boolean) {
                    if (!isPlaying) return
                    Playback.failure.value = ""
                    if (logged == current) return
                    logged = current
                    val song = Playback.songs[current] ?: return
                    if (!api.signedIn) Playback.guest.value = addRecent(Playback.guest.value, song)
                    else scope.launch { runCatching { api.call("history", song.body()) } }
                }
            }
        )
        scope.launch {
            while (isActive) {
                val loop = Playback.loop.value
                if (loop != null && player.isPlaying && player.currentPosition >= loop.b - 12)
                    player.seekTo(loop.a)
                delay(if (loop != null && player.isPlaying) 20 else 180)
            }
        }
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo) = session

    override fun onDestroy() {
        scope.cancel()
        Playback.positionFor = null
        session.player.release()
        session.release()
        Playback.songs.clear()
        Playback.loop.value = null
        Playback.resolved.value = null
        super.onDestroy()
    }
}
