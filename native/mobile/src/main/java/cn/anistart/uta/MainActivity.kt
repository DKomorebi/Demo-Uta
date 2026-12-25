package cn.anistart.uta

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.*
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.shape.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.*
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.*
import androidx.lifecycle.*
import androidx.lifecycle.compose.LocalLifecycleOwner
import coil.compose.AsyncImage
import kotlinx.coroutines.*

class UtaApplication : android.app.Application(), coil.ImageLoaderFactory {
    override fun onCreate() {
        super.onCreate()
        // Retire only the extra channel from 20019. Keep Media3 and its user settings intact.
        val notifications = getSystemService(android.app.NotificationManager::class.java)
        if (notifications.getNotificationChannel("uta_compat_controls") != null) {
            notifications.cancel(3019)
            notifications.deleteNotificationChannel("uta_compat_controls")
            getSharedPreferences("ui", MODE_PRIVATE)
                .edit()
                .remove("player_notice")
                .remove("notice_refresh")
                .apply()
        }
    }

    override fun newImageLoader() =
        coil.ImageLoader.Builder(this).respectCacheHeaders(false).build()
}

class MainActivity : ComponentActivity() {
    private val music by viewModels<MusicModel>()

    private fun openFromSession(intent: android.content.Intent?) {
        if (intent?.action != OPEN_PLAYER) return
        music.sheet = ""
        music.full = true
    }

    override fun onNewIntent(intent: android.content.Intent) {
        super.onNewIntent(intent)
        openFromSession(intent)
    }

    override fun onResume() {
        super.onResume()
        music.updates.resume(this)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (savedInstanceState == null) openFromSession(intent)
        enableEdgeToEdge()
        setContent { FrostHost { App(music) } }
    }
}

val Ink = Color(0xFF0B0D12)
val White = Color.White
val Soft = White.copy(.65f)
val Accent = Color(0xFF92E3CF)
val Round = RoundedCornerShape(28.dp)

@Composable
fun Btn(
    icon: ImageVector,
    label: String,
    size: Int = 24,
    tint: Color = White,
    enabled: Boolean = true,
    action: () -> Unit,
) {
    Box(
        Modifier.size(maxOf(48, size + 10).dp)
            .pressable(shape = CircleShape, enabled = enabled, scale = 1.075f, action = action),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon, label, Modifier.size(size.dp), tint = if (enabled) tint else White.copy(.25f))
    }
}

// Screenshots can supply local art while production keeps Coil's asynchronous loading.
internal val LocalArtwork =
    staticCompositionLocalOf<@Composable (String) -> Unit> {
        { url ->
            AsyncImage(
                coverUrl(url),
                null,
                Modifier.fillMaxSize(),
                contentScale = ContentScale.Crop,
            )
        }
    }

@Composable
fun Cover(url: String, m: Modifier, round: Int = 12) {
    Box(
        m.clip(RoundedCornerShape(round.dp)).background(White.copy(.08f)),
        contentAlignment = Alignment.Center,
    ) {
        Icon(Icons.Rounded.MusicNote, null, tint = Soft)
        LocalArtwork.current(url)
    }
}

@Composable
fun Label(
    name: String,
    sub: String,
    m: Modifier = Modifier,
    font: Int = 16,
    artist: (() -> Unit)? = null,
) {
    Column(m) {
        Text(
            name,
            fontWeight = if (font > 18) FontWeight.Bold else FontWeight.SemiBold,
            lineHeight = (font * 1.23).sp,
            fontSize = font.sp,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        if (sub.isNotEmpty())
            Text(
                sub,
                color = Soft,
                fontSize = (font * .82).sp,
                lineHeight = (font * 1.12).sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier =
                    if (artist == null) Modifier
                    else
                        Modifier.pressable(clipContent = false) { artist() }
                            .padding(vertical = 3.dp),
            )
    }
}

@Composable
fun App(vm: MusicModel) {
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(lifecycle) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            while (isActive) {
                try {
                    vm.refresh()
                } catch (e: CancellationException) {
                    throw e
                } catch (_: Exception) {
                    vm.message = "暂时离线，连接恢复后会自动同步"
                }
                delay(30000)
            }
        }
    }
    RequestPlaybackPermission(vm.playing)
    val mini = vm.track
    val open = vm.full && mini != null
    val loop by Playback.loop.collectAsState()
    val scope = rememberCoroutineScope()
    BackHandler(
        vm.screen.isNotEmpty() || vm.sheet != "" || open || vm.pages.isNotEmpty() || vm.tab != 0
    ) {
        when {
            vm.sheet != "" -> vm.sheet = ""
            vm.screen.isNotEmpty() -> vm.closeScreen()
            open && vm.lyrics -> vm.lyrics = false
            open -> vm.full = false
            vm.pages.isNotEmpty() -> vm.pages.removeAt(vm.pages.lastIndex)
            else -> vm.tab = 0
        }
    }
    MaterialTheme(
        colorScheme =
            darkColorScheme(
                primary = Accent,
                background = Ink,
                surface = Ink,
                onSurface = White,
                onBackground = White,
            )
    ) {
        Surface(Modifier.fillMaxSize().imePadding(), color = Ink, contentColor = White) {
            val roots =
                listOf(rememberLazyListState(), rememberLazyListState(), rememberLazyListState())
            val directoryState = androidx.compose.runtime.saveable.rememberSaveableStateHolder()
            val directory = vm.pages.firstOrNull()?.directory
            val directoryList = key(directory) { rememberLazyListState() }
            LaunchedEffect(directory) {
                if (directory == null) {
                    LibraryDirectory.entries.forEach { directoryState.removeState(it.name) }
                }
            }
            val page = vm.pages.lastOrNull()
            val listState =
                if (page == null) roots[vm.tab]
                else if (page.directory != null) directoryList
                else vm.pageLists.getOrPut(page) { LazyListState() }
            SideEffect { vm.pageLists.keys.removeAll { stored -> vm.pages.none { it === stored } } }
            CompositionLocalProvider(DockList provides listState) {
                Box(
                    Modifier.fillMaxSize().pointerInput(Unit) {
                        awaitEachGesture {
                            vm.lastTouch = awaitFirstDown(false, PointerEventPass.Initial).position
                        }
                    }
                ) {
                    val expandedDock = mini != null
                    val padding = PaddingValues(bottom = if (expandedDock) 158.dp else 86.dp)
                    Box(Modifier.fillMaxSize().frostSource()) {
                        Atmosphere(
                            mini?.cover ?: vm.picks.firstOrNull()?.cover.orEmpty(),
                            quiet = true,
                        )
                        Box(Modifier.fillMaxSize().systemBarsPadding()) {
                            CompositionLocalProvider(DockPadding provides padding) {
                                if (page?.directory != null)
                                    directoryState.SaveableStateProvider(page.directory.name) {
                                        Detail(vm, page)
                                    }
                                else if (page != null) key(page) { Detail(vm, page) }
                                else RootTabs(vm, roots, !open && vm.sheet.isEmpty())
                            }
                        }
                    }
                    Box(
                        Modifier.align(Alignment.BottomCenter)
                            .fillMaxWidth()
                            .height(if (expandedDock) 210.dp else 124.dp)
                            .background(
                                Brush.verticalGradient(listOf(Color.Transparent, Ink.copy(.68f)))
                            )
                    )
                    FloatingDock(
                        Modifier.align(Alignment.BottomCenter).navigationBarsPadding(),
                        mini,
                        vm.tab,
                        loop != null || vm.rate != 1f || vm.pitch != 0,
                        { vm.full = true },
                        { vm.step(true) },
                        {
                            if (it == vm.tab && page == null)
                                scope.launch { roots[it].animateScrollToItem(0) }
                            else {
                                vm.pages.clear()
                                vm.tab = it
                            }
                        },
                        progress = { vm.time.toFloat() / vm.length.coerceAtLeast(1) },
                    ) {
                        Play(vm, 30)
                    }
                    val up by
                        remember(listState) {
                            derivedStateOf { listState.firstVisibleItemIndex >= 7 }
                        }
                    AnimatedVisibility(
                        up && !open && vm.screen.isEmpty(),
                        Modifier.align(Alignment.BottomEnd)
                            .navigationBarsPadding()
                            .padding(end = 18.dp, bottom = padding.calculateBottomPadding()),
                        enter = fadeIn(spring()) + scaleIn(spring()),
                        exit = fadeOut(spring()) + scaleOut(spring()),
                    ) {
                        Box(Modifier.glass(CircleShape, true)) {
                            Btn(Icons.Rounded.ArrowUpward, "回到顶部") {
                                scope.launch { listState.animateScrollToItem(0) }
                            }
                        }
                    }
                    PlayerOverlay(vm, mini, open)
                    FullPages(vm)
                    if (!open || vm.screen.isNotEmpty()) {
                        Sheets(vm)
                        StatusBubble(vm)
                    }
                }
            }
        }
    }
}

// Observe after descendants: buttons and text fields claim down, scrollables claim slop.
@Composable
private fun RootTabs(vm: MusicModel, roots: List<LazyListState>, enabled: Boolean) {
    val focus = LocalFocusManager.current
    val tab = vm.tab
    LaunchedEffect(tab) { if (tab != 2) focus.clearFocus() }
    AnimatedContent(
        tab,
        modifier =
            Modifier.fillMaxSize().clipToBounds().pointerInput(enabled, tab) {
                if (!enabled) return@pointerInput
                awaitEachGesture {
                    val down = awaitFirstDown(requireUnconsumed = false)
                    if (down.isConsumed) return@awaitEachGesture
                    var locked = false
                    while (true) {
                        val e = awaitPointerEvent()
                        val p = e.changes.singleOrNull() ?: break
                        if (p.id != down.id || p.isConsumed) break
                        val delta = p.position - down.position
                        if (!p.pressed) {
                            if (locked)
                                vm.tab =
                                    swipeTab(
                                        tab,
                                        delta.x / density,
                                        delta.y / density,
                                        size.width / density,
                                    )
                            break
                        }
                        if (!locked) {
                            if (delta.getDistance() < viewConfiguration.touchSlop) continue
                            if (kotlin.math.abs(delta.x) <= kotlin.math.abs(delta.y) * 1.35f) break
                            locked = true
                        }
                        p.consume()
                    }
                }
            },
        transitionSpec = {
            val sign = if (targetState > initialState) 1 else -1
            slideInHorizontally(spring(.9f, 440f)) { it * sign } togetherWith
                slideOutHorizontally(spring(.9f, 440f)) { -it * sign }
        },
        label = "底栏切页",
    ) { index ->
        CompositionLocalProvider(DockList provides roots[index]) {
            when (index) {
                1 -> Library(vm)
                2 -> Search(vm)
                else -> Home(vm)
            }
        }
    }
}

@Composable
private fun RequestPlaybackPermission(playing: Boolean) {
    val context = LocalContext.current
    if (
        android.os.Build.VERSION.SDK_INT < 33 ||
            !listOf(android.os.Build.BRAND, android.os.Build.MANUFACTURER).any {
                it.equals("vivo", true) || it.equals("iQOO", true)
            }
    )
        return
    val launcher =
        rememberLauncherForActivityResult(
            androidx.activity.result.contract.ActivityResultContracts.RequestPermission()
        ) {}
    LaunchedEffect(playing) {
        val prefs = context.getSharedPreferences("ui", android.content.Context.MODE_PRIVATE)
        val permission = android.Manifest.permission.POST_NOTIFICATIONS
        if (
            playing &&
                !prefs.getBoolean("player_notice_asked", false) &&
                context.checkSelfPermission(permission) !=
                    android.content.pm.PackageManager.PERMISSION_GRANTED
        ) {
            prefs.edit().putBoolean("player_notice_asked", true).apply()
            launcher.launch(permission)
        }
    }
}
