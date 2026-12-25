package cn.anistart.uta

import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.shape.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.*
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.*
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.*
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.platform.*
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.*
import kotlin.math.abs
import kotlinx.coroutines.*

enum class PlaybackMotion {
    Toggle,
    Previous,
    Next,
    Heart,
    Mode,
}

@Composable
fun PlayerAction(
    icon: ImageVector,
    label: String,
    size: Int,
    motion: PlaybackMotion,
    tint: Color = White,
    action: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val impulse = remember { Animatable(0f) }
    val color by animateColorAsState(tint, spring(.75f, 380f), label = "按钮色")
    Box(
        Modifier.size(maxOf(48, size + 10).dp).pressable(shape = CircleShape, scale = 1.04f) {
            scope.launch { impulse.animateTo(0f, spring(.54f, 420f), initialVelocity = 36f) }
            action()
        },
        contentAlignment = Alignment.Center,
    ) {
        AnimatedContent(
            icon,
            transitionSpec = {
                (fadeIn(spring(.94f, 580f)) +
                    scaleIn(spring(.65f, 420f), initialScale = .62f)) togetherWith
                    (fadeOut(spring(.9f, 620f)) + scaleOut(spring(.9f, 550f), targetScale = .65f))
            },
            modifier =
                Modifier.graphicsLayer {
                    val p = impulse.value
                    when (motion) {
                        PlaybackMotion.Previous,
                        PlaybackMotion.Next -> {
                            translationX =
                                if (motion == PlaybackMotion.Next) 8.dp.toPx() * p
                                else -8.dp.toPx() * p
                            scaleX = 1f + .13f * p
                        }
                        PlaybackMotion.Mode -> rotationZ = 36f * p
                        PlaybackMotion.Toggle,
                        PlaybackMotion.Heart -> {
                            scaleX = 1f + p * (if (motion == PlaybackMotion.Heart) .38f else .17f)
                            scaleY = scaleX
                        }
                    }
                },
            label = "播放动作",
        ) { symbol ->
            Icon(symbol, label, Modifier.size(size.dp), tint = color)
        }
    }
}

@Composable
fun Play(vm: MusicModel, size: Int) {
    if (vm.loading)
        Box(
            Modifier.size(maxOf(48, size + 10).dp).pressable { vm.toggle() },
            contentAlignment = Alignment.Center,
        ) {
            CircularProgressIndicator(
                Modifier.size((size * .7).dp),
                color = White,
                strokeWidth = 2.dp,
            )
        }
    else
        PlayerAction(
            if (vm.playing) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
            if (vm.playing) "暂停" else "播放",
            size,
            PlaybackMotion.Toggle,
        ) {
            vm.toggle()
        }
}

// The progress track claims its pointer before page navigation decides the axis.
internal class SeekGate {
    var returnPointer: PointerId? = null
    var pointer: PointerId? = null
}

internal val LocalSeekGate = staticCompositionLocalOf<SeekGate?> { null }

// One spring owns entry, an interrupted drag, and the final settle.
@Composable
fun PlayerOverlay(vm: MusicModel, song: Song?, open: Boolean) {
    if (song == null) return
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val height = constraints.maxHeight.toFloat()
        var offset by remember(height) { mutableFloatStateOf(height) }
        var speed by remember(height) { mutableFloatStateOf(0f) }
        var motion by remember { mutableStateOf<Job?>(null) }
        val scope = rememberCoroutineScope()
        fun settle(target: Float) {
            motion?.cancel()
            motion =
                scope.launch {
                    animate(offset, target, speed, spring(.88f, 360f)) { value, velocity ->
                        offset = value
                        speed = velocity
                    }
                    speed = 0f
                }
        }
        val reading = vm.lyrics
        val target =
            when {
                !open -> height
                reading -> -height
                else -> 0f
            }
        LaunchedEffect(target) { settle(target) }
        val density = LocalDensity.current.density
        val gate = remember { SeekGate() }
        val vertical =
            Modifier.pointerInput(height, reading, open) {
                if (!open) return@pointerInput
                awaitEachGesture {
                    val first = awaitFirstDown(false, PointerEventPass.Initial)
                    awaitPointerEvent(PointerEventPass.Final)
                    if (gate.pointer == first.id) return@awaitEachGesture
                    if (reading && gate.returnPointer != first.id) return@awaitEachGesture
                    val tracker = VelocityTracker()
                    tracker.addPosition(first.uptimeMillis, first.position)
                    var captured = false
                    var velocity = 0f
                    val start = if (reading) -height else 0f
                    try {
                        while (true) {
                            val event = awaitPointerEvent(PointerEventPass.Initial)
                            val p = event.changes.firstOrNull { it.id == first.id } ?: break
                            if (!p.pressed) {
                                tracker.addPosition(p.uptimeMillis, p.position)
                                velocity = tracker.calculateVelocity().y
                                break
                            }
                            if (event.changes.size != 1 || p.isConsumed) break
                            tracker.addPosition(p.uptimeMillis, p.position)
                            val delta = p.position - first.position
                            if (!captured) {
                                if (delta.getDistance() < viewConfiguration.touchSlop) continue
                                if (abs(delta.x) >= abs(delta.y)) break
                                if (
                                    reading &&
                                        (delta.y <= 0 ||
                                            p.uptimeMillis - first.uptimeMillis >=
                                                viewConfiguration.longPressTimeoutMillis)
                                )
                                    break
                                captured = true
                                motion?.cancel()
                                speed = 0f
                            }
                            p.consume()
                            offset =
                                (offset + p.position.y - p.previousPosition.y).coerceIn(
                                    -height,
                                    if (reading) 0f else height,
                                )
                        }
                    } finally {
                        if (captured) {
                            speed = velocity
                            val direction =
                                pageDirection((offset - start) / density, velocity / density)
                            when {
                                reading && direction > 0 -> vm.lyrics = false
                                !reading && direction < 0 -> vm.lyrics = true
                                !reading && direction > 0 -> vm.full = false
                                else -> settle(start)
                            }
                        }
                    }
                }
            }
        val render by remember(open, height) { derivedStateOf { open || offset < height - 1 } }
        if (render)
            Box(
                Modifier.fillMaxSize()
                    .then(if (vm.sheet.isEmpty() && vm.screen.isEmpty()) vertical else Modifier)
                    .graphicsLayer {
                        translationY = offset.coerceAtLeast(0f)
                        alpha = (1f - offset / height).coerceIn(0f, 1f)
                    }
            ) {
                CompositionLocalProvider(LocalSeekGate provides gate) {
                    FrostHost { NowPlaying(vm, song) { (-offset / height).coerceIn(0f, 1f) } }
                }
            }
    }
}

@Composable
private fun NowPlaying(vm: MusicModel, s: Song, phase: () -> Float) {
    val reading = vm.lyrics
    LaunchedEffect(s.id, vm.playing) {
        while (vm.playing && isActive) {
            withFrameMillis {
                val position = Playback.positionFor?.invoke(s.id)
                if (position != null) vm.time = position
            }
        }
    }
    val audio by Playback.resolved.collectAsState()
    val failure by Playback.failure.collectAsState()
    val current = audio?.takeIf { it.song.id == s.id }
    val song =
        current?.song?.let {
            it.copy(
                artist = it.artist ?: s.artist,
                albumId = it.albumId.ifEmpty { s.albumId },
                cover = it.cover.ifBlank { s.cover },
            )
        } ?: s
    val source = current?.lyricsId ?: s.id
    var lyrics by remember(s.id, source) { mutableStateOf<List<Verse>?>(null) }
    var failed by remember(s.id) { mutableStateOf(false) }
    var retry by remember(s.id) { mutableIntStateOf(0) }
    LaunchedEffect(s.id, source, retry) {
        failed = false
        suspend fun get(id: String) =
            try {
                vm.api.call("lyrics/" + enc(id)).verses()
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                failed = true
                emptyList()
            }
        val original = async { get(s.id) }
        val alt = if (s.id != source) async { get(source) } else null
        val matching = alt?.await().orEmpty()
        if (matching.isNotEmpty()) lyrics = matching
        lyrics = mergeLyrics(matching, original.await())
    }
    var idle by remember { mutableStateOf(false) }
    var contact by remember { mutableStateOf(false) }
    var stamp by remember { mutableLongStateOf(0L) }
    LaunchedEffect(stamp, reading, vm.playing, contact, s.id) {
        idle = false
        if (canHide(reading, vm.playing, contact)) {
            delay(3000)
            if (vm.sheet in practiceMenus) vm.sheet = ""
            idle = true
        }
    }
    val alpha by
        animateFloatAsState(
            if (idle) 0f else 1f,
            spring(.92f, if (idle) 210f else 610f),
            label = "控件",
        )
    Box(
        Modifier.fillMaxSize().pointerInput(Unit) {
            awaitEachGesture {
                awaitFirstDown(false, PointerEventPass.Initial)
                contact = true
                idle = false
                do {
                    val event = awaitPointerEvent(PointerEventPass.Final)
                } while (event.changes.any { it.pressed })
                stamp++
                contact = false
            }
        }
    ) {
        Box(Modifier.fillMaxSize().frostSource()) {
            if (vm.background == 2) Box(Modifier.fillMaxSize().background(Ink))
            else Atmosphere(song.cover, quiet = vm.background == 1)
        }
        var shift by remember { mutableFloatStateOf(0f) }
        val springX by animateFloatAsState(shift, spring(.81f, 650f), label = "切歌")
        Column(
            Modifier.fillMaxSize()
                .systemBarsPadding()
                .pointerInput(vm.sheet.isEmpty()) {
                    if (vm.sheet.isNotEmpty()) return@pointerInput
                    detectHorizontalDragGestures(
                        onDragStart = { shift = 0f },
                        onDragEnd = {
                            if (abs(shift) > minOf(size.width * .18f, 72.dp.toPx()))
                                vm.step(shift < 0)
                            shift = 0f
                        },
                        onDragCancel = { shift = 0f },
                    ) { change, dx ->
                        change.consume()
                        shift += dx
                    }
                }
                .graphicsLayer { translationX = springX.coerceIn(-size.width, size.width) * .24f }
        ) {
            Box(Modifier.weight(1f).fillMaxWidth().clipToBounds()) {
                val currentPhase by rememberUpdatedState(phase)
                val coverVisible by remember { derivedStateOf { currentPhase() < 1f } }
                val wordsVisible by remember { derivedStateOf { currentPhase() > 0f } }
                if (coverVisible)
                    Box(
                        Modifier.fillMaxSize().graphicsLayer {
                            val p = phase()
                            translationY = -size.height * p
                            scaleX = 1f - p * .11f
                            scaleY = scaleX
                            this.alpha = 1f - p * .55f
                        }
                    ) {
                        Listen(vm, song)
                    }
                if (wordsVisible)
                    Column(
                        Modifier.fillMaxSize().graphicsLayer {
                            val p = phase()
                            translationY = size.height * (1f - p)
                            this.alpha = .48f + .52f * p
                        }
                    ) {
                        LyricHeader(
                            song,
                            alpha,
                            !idle && !lyrics.isNullOrEmpty(),
                            { vm.lyrics = false },
                            { vm.artist(song) },
                            { if (it == "队列") vm.screen = it else vm.sheet = it },
                        )
                        Box(Modifier.fillMaxWidth().weight(1f)) {
                            val rows = lyrics
                            when {
                                rows == null ->
                                    CircularProgressIndicator(
                                        Modifier.align(Alignment.Center),
                                        color = Soft,
                                    )
                                rows.isEmpty() ->
                                    Text(
                                        if (failed) "加载失败 · 点按重试" else "暂无歌词 · 点按重试",
                                        Modifier.align(Alignment.Center).pressable {
                                            lyrics = null
                                            retry++
                                        },
                                        color = Soft,
                                    )
                                else -> Lyrics(vm, rows, idle)
                            }
                            if (alpha > 0f)
                                PracticeTray(
                                    Modifier.align(Alignment.BottomCenter).alpha(alpha),
                                    vm.time,
                                    vm.length,
                                    vm::seek,
                                    { if (it == "队列") vm.screen = it else vm.sheet = it },
                                ) {
                                    Play(vm, 46)
                                }
                        }
                    }
            }
            val notice = failure.ifEmpty { current?.message.orEmpty() }
            if (notice.isNotBlank())
                Text(
                    notice,
                    Modifier.fillMaxWidth().padding(6.dp),
                    textAlign = TextAlign.Center,
                    color = Soft,
                    fontSize = 13.sp,
                )
        }
        if (vm.sheet in practiceMenus) PracticePopup(vm, lyrics.orEmpty())
        if (vm.full && vm.screen.isEmpty()) {
            Sheets(vm)
            StatusBubble(vm)
        }
    }
}

fun MusicModel.artist(s: Song) {
    val link = s.artist
    if (link != null && link.id.isNotBlank()) detail("artist/" + enc(link.id), link.name)
    else
        task {
            val name = s.artists.substringBefore(" / ")
            val artist =
                api.call("search?keyword=" + enc(name))
                    .rows("artists")
                    .firstOrNull { it.str("name").equals(name, true) }
                    ?.link() ?: error("未找到歌手")
            detail("artist/" + enc(artist.id), name)
        }
}

@Composable
private fun Listen(vm: MusicModel, s: Song) {
    ListenLayout(
        s,
        metadata = {
            Label(s.name, s.artists, Modifier.weight(1f), 25) { vm.artist(s) }
            val liked = vm.library.songs("favorites").any { it.id == s.id }
            PlayerAction(
                if (liked) Icons.Rounded.Favorite else Icons.Rounded.FavoriteBorder,
                if (liked) "取消喜爱" else "喜爱",
                26,
                PlaybackMotion.Heart,
                if (liked) Accent else White,
            ) {
                vm.favorite(s)
            }
            Btn(Icons.Rounded.MoreHoriz, "歌曲选项") { vm.options(s) }
        },
        progress = { Progress(vm) },
        controls = {
            PlayerAction(
                listOf(
                    Icons.Rounded.Repeat,
                    Icons.Rounded.RepeatOne,
                    Icons.Rounded.Shuffle,
                    Icons.Rounded.LooksOne,
                )[vm.mode],
                "播放模式",
                22,
                PlaybackMotion.Mode,
                Soft,
            ) {
                val next = (vm.mode + 1) % 4
                vm.changeMode(next)
                vm.message = listOf("列表循环", "单曲循环", "随机播放", "只播当前曲")[next]
            }
            PlayerAction(Icons.Rounded.SkipPrevious, "上一曲", 32, PlaybackMotion.Previous) {
                vm.step(false)
            }
            Play(vm, 54)
            PlayerAction(Icons.Rounded.SkipNext, "下一曲", 32, PlaybackMotion.Next) { vm.step(true) }
            Btn(Icons.AutoMirrored.Rounded.QueueMusic, "播放队列", 25, Soft) { vm.screen = "队列" }
        },
    )
}

@Composable
internal fun ListenLayout(
    s: Song,
    metadata: @Composable RowScope.() -> Unit,
    progress: @Composable () -> Unit,
    controls: @Composable RowScope.() -> Unit,
) {
    BoxWithConstraints(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        val compact = maxHeight < 600.dp
        val side = ((maxWidth - 264.dp) / 2).coerceIn(8.dp, 28.dp)
        val space = if (compact) 10.dp else 19.dp
        val bottom = ((maxHeight - 400.dp) * .16f).coerceIn(16.dp, 94.dp)
        Column(
            Modifier.widthIn(max = 538.dp)
                .heightIn(max = maxWidth + 332.dp)
                .fillMaxSize()
                .padding(
                    start = side,
                    end = side,
                    top = if (compact) 8.dp else 16.dp,
                    bottom = bottom,
                ),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Box(
                Modifier.weight(1f).fillMaxWidth().padding(bottom = space),
                contentAlignment = Alignment.Center,
            ) {
                Crossfade(s.cover, animationSpec = spring(.9f, 240f), label = "唱片切换") { url ->
                    Cover(url, Modifier.aspectRatio(1f).shadow(20.dp, RoundedCornerShape(12.dp)))
                }
            }
            Row(
                Modifier.padding(bottom = space),
                verticalAlignment = Alignment.CenterVertically,
                content = metadata,
            )
            progress()
            Row(
                Modifier.fillMaxWidth().padding(top = if (compact) 6.dp else 16.dp),
                Arrangement.SpaceBetween,
                Alignment.CenterVertically,
                content = controls,
            )
        }
    }
}

@Composable fun Progress(vm: MusicModel) = ProgressTrack(vm.time, vm.length, vm::seek)

@Composable
internal fun ProgressTrack(position: Long, length: Long, seek: (Long) -> Unit) {
    val gate = LocalSeekGate.current
    val onSeek by rememberUpdatedState(seek)
    var drag by remember { mutableStateOf<Float?>(null) }
    val height by animateDpAsState(if (drag == null) 6.dp else 11.dp, label = "拖动")
    val duration = length.coerceAtLeast(1)
    val ratio = drag ?: (position.toFloat() / duration).coerceIn(0f, 1f)
    val loop by Playback.loop.collectAsState()
    Box(
        Modifier.fillMaxWidth().height(46.dp).pointerInput(duration) {
            awaitEachGesture {
                val first = awaitFirstDown()
                fun set(x: Float) {
                    drag = (x / size.width).coerceIn(0f, 1f)
                }
                gate?.pointer = first.id
                try {
                    set(first.position.x)
                    first.consume()
                    while (true) {
                        val touch =
                            awaitPointerEvent(PointerEventPass.Initial).changes.firstOrNull {
                                it.id == first.id
                            } ?: return@awaitEachGesture
                        set(touch.position.x)
                        touch.consume()
                        if (!touch.pressed) break
                    }
                    onSeek(((drag ?: 0f) * duration).toLong())
                } finally {
                    drag = null
                    if (gate?.pointer == first.id) gate.pointer = null
                }
            }
        }
    ) {
        Box(
            Modifier.fillMaxWidth().padding(top = 4.dp).height(14.dp),
            contentAlignment = Alignment.CenterStart,
        ) {
            Box(Modifier.fillMaxWidth().height(height).background(White.copy(.2f), CircleShape))
            Box(Modifier.fillMaxWidth(ratio).height(height).background(White, CircleShape))
            loop?.let { l ->
                Canvas(Modifier.fillMaxWidth().height(height)) {
                    drawRect(
                        Accent,
                        Offset(size.width * l.a / duration, 0f),
                        androidx.compose.ui.geometry.Size(
                            size.width * (l.b - l.a) / duration,
                            size.height,
                        ),
                    )
                }
            }
        }
        Row(Modifier.fillMaxWidth().align(Alignment.BottomCenter), Arrangement.SpaceBetween) {
            Text(clock((ratio * duration).toLong()), color = Soft, fontSize = 12.sp)
            Text("−" + clock(((1 - ratio) * duration).toLong()), color = Soft, fontSize = 12.sp)
        }
    }
}

@Composable
fun LyricHeader(
    song: Song,
    alpha: Float,
    canLoop: Boolean,
    back: () -> Unit,
    artist: () -> Unit,
    open: (String) -> Unit,
) {
    val gate = LocalSeekGate.current
    Row(
        Modifier.fillMaxWidth()
            .height(64.dp)
            .pointerInput(gate) {
                awaitEachGesture {
                    val down = awaitFirstDown(false, PointerEventPass.Initial)
                    gate?.returnPointer = down.id
                    try {
                        do {
                            val e = awaitPointerEvent(PointerEventPass.Final)
                        } while (e.changes.any { it.pressed })
                    } finally {
                        gate?.returnPointer = null
                    }
                }
            }
            .padding(horizontal = 22.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Cover(
            song.cover,
            Modifier.size(52.dp).pressable(shape = RoundedCornerShape(12.dp)) { back() },
        )
        Label(song.name, song.artists, Modifier.weight(1f).padding(start = 12.dp), 17) { artist() }
        Row(Modifier.alpha(alpha)) {
            Btn(Icons.Rounded.Loop, "练习循环", 26, White.copy(.88f), enabled = canLoop) {
                open("练习循环")
            }
            Btn(Icons.Rounded.Lyrics, "歌词显示", 26, White.copy(.88f), enabled = alpha > 0f) {
                open("歌词显示")
            }
        }
    }
}

@Composable
fun PracticeTray(
    modifier: Modifier,
    time: Long,
    length: Long,
    seek: (Long) -> Unit,
    open: (String) -> Unit,
    play: @Composable () -> Unit,
) {
    Column(
        modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 12.dp)
            .glass(liquid = true)
            .padding(horizontal = 12.dp, vertical = 14.dp)
    ) {
        ProgressTrack(time, length, seek)
        Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, Alignment.CenterVertically) {
            Btn(Icons.Rounded.Speed, "倍速") { open("倍速") }
            Btn(Icons.Rounded.MusicNote, "变调") { open("变调") }
            play()
            Btn(Icons.Rounded.Mic, "人声保留") { open("人声") }
            Btn(Icons.AutoMirrored.Rounded.QueueMusic, "播放队列") { open("队列") }
        }
    }
}
