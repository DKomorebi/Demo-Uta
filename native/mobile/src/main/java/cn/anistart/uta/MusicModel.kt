package cn.anistart.uta

import android.app.Application
import android.content.ComponentName
import androidx.compose.runtime.*
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.media3.common.*
import androidx.media3.session.*
import kotlinx.coroutines.*
import org.json.JSONObject

class MusicModel(app: Application) : AndroidViewModel(app) {
    val api = Api(app)
    internal val catalog = LibraryCatalog(api, app)
    private val controller =
        MediaController.Builder(
                app,
                SessionToken(app, ComponentName(app, PlaybackService::class.java)),
            )
            .buildAsync()
    var player by mutableStateOf<MediaController?>(null)
    var queue by mutableStateOf(emptyList<Song>())
    var track by mutableStateOf<Song?>(null)
    var playing by mutableStateOf(false)
    var loading by mutableStateOf(false)
    var time by mutableLongStateOf(0L)
    var length by mutableLongStateOf(0L)
    var rate by mutableFloatStateOf(1f)
    var pitch by mutableIntStateOf(0)
    var mode by mutableIntStateOf(0)
    var mark by mutableStateOf<Long?>(null)
    var library by mutableStateOf(JSONObject())
    val user
        get() = library.optJSONObject("user")?.str("username").orEmpty()

    var picks by mutableStateOf(emptyList<Song>())
    var message by mutableStateOf("")
    var full by mutableStateOf(false)
    var lyrics by mutableStateOf(false)
    var lastTouch = androidx.compose.ui.geometry.Offset.Unspecified
    var menuOrigin = lastTouch
    private var panel by mutableStateOf("")
    var sheet: String
        get() = panel
        set(value) {
            if (value.isNotEmpty() && panel != value) menuOrigin = lastTouch
            panel = value
        }

    var managed by mutableStateOf<Page?>(null)
        private set

    var saving by mutableStateOf(false)
        private set

    fun manage(page: Page) {
        if (page.playlist <= 0 || saving) return
        managed = page
        sheet = "管理歌单"
    }

    fun savePlaylist(page: Page, newName: String?) {
        if (saving || page != managed || page.playlist <= 0) return
        val dialog = sheet
        saving = true
        task {
            try {
                val path = "playlists/${page.playlist}"
                if (newName == null) api.call(path, method = "DELETE")
                else api.call(path, json("name" to newName.trim()), "PATCH")
                if (managed == page && sheet == dialog) sheet = ""
                managed = null
                message = if (newName == null) "歌单已删除" else "歌单已重命名"
                refresh()
            } finally {
                saving = false
            }
        }
    }

    var selected by mutableStateOf<Song?>(null)
    var tab by mutableIntStateOf(0)
    var kana by mutableStateOf(true)
    var chinese by mutableStateOf(true)
    internal var searchSource by mutableStateOf(Source.All)
    var query by mutableStateOf("")
    val pages = mutableStateListOf<Page>()
    val prefs = app.getSharedPreferences("ui", 0)
    internal val updates = AppUpdates(app, this, viewModelScope)
    var searches by
        mutableStateOf(prefs.getString("search", "").orEmpty().lines().filter { it.isNotBlank() })
    private var generation = 0

    init {
        kana = prefs.getBoolean("kana", true)
        chinese = prefs.getBoolean("cn", true)
        controller.addListener(
            {
                val p = runCatching { controller.get() }.getOrNull()
                if (p == null) message = "无法启动播放器"
                else {
                    player = p
                    p.addListener(
                        object : Player.Listener {
                            override fun onEvents(player: Player, events: Player.Events) {
                                syncPlayer(p)
                            }
                        }
                    )
                    syncPlayer(p)
                    viewModelScope.launch {
                        while (isActive) {
                            if (p.isPlaying && !full) time = p.currentPosition
                            delay(300)
                        }
                    }
                }
            },
            app.mainExecutor,
        )
        task { picks = api.call("featured").songs("items") }
    }

    private fun syncPlayer(p: MediaController) {
        val song = Playback.songs[p.currentMediaItem?.mediaId.orEmpty()]
        if (track?.id != song?.id) mark = null
        track = song
        queue =
            (0 until p.mediaItemCount).mapNotNull { Playback.songs[p.getMediaItemAt(it).mediaId] }
        playing = p.isPlaying
        loading = p.playbackState == Player.STATE_BUFFERING
        time = p.currentPosition
        length = p.duration.takeIf { it > 0 } ?: song?.duration ?: 0L
        rate = p.playbackParameters.speed
        pitch =
            Math.round(12 * Math.log(p.playbackParameters.pitch.toDouble()) / Math.log(2.0)).toInt()
        mode =
            when {
                p.shuffleModeEnabled -> 2
                p.repeatMode == Player.REPEAT_MODE_ONE -> 1
                p.repeatMode == Player.REPEAT_MODE_ALL -> 0
                else -> 3
            }
    }

    fun task(block: suspend () -> Unit) =
        viewModelScope.launch {
            try {
                block()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                message =
                    when (e) {
                        is IllegalStateException -> e.message ?: "请求失败"
                        is java.net.UnknownHostException -> "无法连接 uta.anistart.cn，请检查网络"
                        is java.net.SocketTimeoutException -> "服务器响应超时，请重试"
                        is javax.net.ssl.SSLException -> "安全连接失败，请检查设备时间和网络"
                        else -> "连接失败，请稍后重试"
                    }
            }
        }

    suspend fun signIn(result: JSONObject) {
        val profile = result.optJSONObject("user") ?: error("登录响应缺少账号信息")
        ++generation
        val verified = api.call("auth/me").optJSONObject("user")
        if (verified == null || verified.str("id") != profile.str("id")) {
            api.logout()
            error("登录会话无效，请重新登录")
        }
        library = json("user" to verified)
        sheet = ""
        try {
            refresh()
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            message = "已登录，曲库稍后自动同步"
        }
    }

    suspend fun refresh() {
        val n = ++generation
        val result = api.call("library")
        if (generation == n) {
            library = result
            if (user.isNotBlank()) updates.checkVersion()
        }
    }

    fun update(
        path: String,
        data: JSONObject? = null,
        method: String = "POST",
        done: () -> Unit = {},
    ) {
        task {
            val reply = api.call(path, data, method)
            done()
            if (reply.str("message").isNotEmpty()) message = reply.str("message")
            refresh()
        }
    }

    fun play(list: List<Song>, index: Int = 0, random: Boolean = false, expand: Boolean = true) {
        if (list.isEmpty()) return
        val p = player ?: return
        sheet = ""
        lyrics = false
        full = expand
        track = list[index]
        mark = null
        Playback.loop.value = null
        Playback.failure.value = ""
        p.setMediaItems(list.map { Playback.item(it) }, index, 0L)
        if (random) changeMode(2)
        p.prepare()
        p.play()
    }

    fun toggle() {
        val p = player ?: return
        if (p.isPlaying || loading && p.playWhenReady) p.pause()
        else {
            if (p.playbackState == Player.STATE_IDLE) {
                Playback.failure.value = ""
                p.prepare()
            }
            if (p.playbackState == Player.STATE_ENDED) p.seekTo(0L)
            p.play()
        }
    }

    fun step(next: Boolean) {
        val p = player ?: return
        if (next && p.hasNextMediaItem()) p.seekToNextMediaItem()
        else if (!next && p.hasPreviousMediaItem()) p.seekToPreviousMediaItem()
        else if (queue.isNotEmpty()) p.seekTo(if (next) 0 else queue.lastIndex, 0)
        p.play()
    }

    fun changeMode(value: Int) {
        player?.shuffleModeEnabled = value == 2
        player?.repeatMode =
            when (value) {
                1 -> Player.REPEAT_MODE_ONE
                3 -> Player.REPEAT_MODE_OFF
                else -> Player.REPEAT_MODE_ALL
            }
    }

    fun tune(speed: Float = rate, key: Int = pitch) {
        player?.playbackParameters = PlaybackParameters(speed.coerceIn(.5f, 2f), pitchRatio(key))
    }

    fun seek(to: Long) {
        time = to.coerceIn(0L, length.coerceAtLeast(0))
        player?.seekTo(time)
    }

    fun loop(value: Loop?) {
        mark = null
        Playback.loop.value = value
        if (value != null) seek(value.a)
    }

    fun favorite(s: Song) {
        if (user.isEmpty()) {
            sheet = "账号"
            return
        }
        if (library.songs("favorites").any { it.id == s.id })
            update("favorites?songId=" + enc(s.id), method = "DELETE")
        else update("favorites", s.body())
    }

    fun options(s: Song) {
        selected = s
        sheet = "歌曲"
    }

    fun detail(path: String, title: String, cached: JSONObject? = null) {
        sheet = ""
        task {
            val data = cached ?: api.call(path)
            val artist = data.optJSONObject("artist")
            val item = artist ?: data.optJSONObject("album") ?: JSONObject()
            pages.add(
                Page(
                    item.str("name").ifBlank { title },
                    data.songs(if (artist == null) "songs" else "hotSongs"),
                    item.link().image,
                    item.str("briefDesc").ifEmpty { item.str("description") },
                    data.rows("albums").map { it.link() },
                    path,
                    data.optInt("nextAlbumOffset", -1),
                )
            )
            full = false
        }
    }

    override fun onCleared() {
        MediaController.releaseFuture(controller)
    }
}

data class Page(
    val title: String,
    val songs: List<Song>,
    val cover: String = "",
    val info: String = "",
    val albums: List<Link> = emptyList(),
    val path: String = "",
    val next: Int = -1,
    val playlist: Int = 0,
    val directory: LibraryDirectory? = null,
    val group: LibraryGroup? = null,
)
