package cn.anistart.uta

import androidx.activity.compose.*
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
import androidx.compose.ui.graphics.*
import androidx.compose.ui.input.pointer.*
import androidx.compose.ui.platform.*
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import androidx.lifecycle.*
import kotlinx.coroutines.*

@Composable
internal fun FullPages(vm: MusicModel) {
    AnimatedContent(
        vm.screen,
        transitionSpec = {
            (fadeIn(spring(.95f, 550f)) +
                slideInHorizontally(spring(.88f, 430f)) { it / 5 }) togetherWith
                (fadeOut(spring(.95f, 600f)) + slideOutHorizontally(spring(.9f, 470f)) { -it / 7 })
        },
        label = "全屏导航",
    ) { page ->
        if (page.isNotEmpty()) {
            Box(
                Modifier.fillMaxSize().background(Ink).pointerInput(Unit) {
                    awaitPointerEventScope { while (true) awaitPointerEvent() }
                }
            ) {
                Atmosphere(vm.track?.cover.orEmpty(), quiet = true)
                Column(Modifier.fillMaxSize().systemBarsPadding().padding(horizontal = 16.dp)) {
                    Row(
                        Modifier.fillMaxWidth().padding(vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Btn(Icons.Rounded.ChevronLeft, "返回", 30, action = vm::closeScreen)
                        Text(
                            if (page == "队列") "播放队列" else page,
                            Modifier.weight(1f),
                            fontSize = 23.sp,
                            fontWeight = FontWeight.Bold,
                        )
                        if (page == "队列")
                            Text("${vm.queue.size} 首", Modifier.padding(end = 12.dp), color = Soft)
                    }
                    if (page == "队列") QueueView(vm) else AccountView(vm, page)
                }
            }
        }
    }
}

@Composable
private fun ColumnScope.QueueView(vm: MusicModel) {
    val state = rememberLazyListState()
    val scope = rememberCoroutineScope()
    val current = vm.track
    val rows = vm.queue
    var dragging by remember { mutableStateOf<String?>(null) }
    var center by remember { mutableFloatStateOf(0f) }
    var destination by remember { mutableIntStateOf(-1) }
    fun locate() {
        if (vm.queueIndex in vm.queue.indices)
            scope.launch { state.animateScrollToItem(vm.queueIndex) }
    }
    LaunchedEffect(Unit) { if (vm.queueIndex in rows.indices) state.scrollToItem(vm.queueIndex) }
    LaunchedEffect(dragging) {
        if (dragging == null) return@LaunchedEffect

        while (isActive) {
            withFrameNanos {}
            val layout = state.layoutInfo
            val margin = layout.visibleItemsInfo.firstOrNull()?.size?.toFloat() ?: continue
            val speed =
                when {
                    center < margin -> -1
                    center > layout.viewportEndOffset - margin -> 1
                    else -> 0
                }
            if (speed != 0) state.scrollBy(speed * margin * .09f)
            destination =
                state.layoutInfo.visibleItemsInfo
                    .minByOrNull { kotlin.math.abs(it.offset + it.size / 2 - center) }
                    ?.index ?: -1
        }
    }
    if (current != null) {
        Row(
            Modifier.fillMaxWidth().glass(RoundedCornerShape(24.dp), true).padding(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Cover(current.cover, Modifier.size(60.dp), 14)
            Label(current.name, current.artists, Modifier.weight(1f).padding(horizontal = 12.dp))
            Play(vm, 33)
            Btn(Icons.Rounded.SkipNext, "下一曲", 26) { vm.step(true) }
        }
    }
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(
            if (vm.mode == 2) "随机顺序" else "播放顺序",
            Modifier.weight(1f).padding(start = 9.dp),
            color = Soft,
            fontWeight = FontWeight.Medium,
        )
        Btn(
            Icons.Rounded.Shuffle,
            if (vm.mode == 2) "恢复列表顺序" else "随机播放",
            22,
            if (vm.mode == 2) Accent else Soft,
        ) {
            vm.changeMode(if (vm.mode == 2) 0 else 2)
            locate()
        }
        Btn(Icons.Rounded.MyLocation, "定位当前曲", 21, Soft) { locate() }
    }
    Box(Modifier.fillMaxWidth().weight(1f).clipToBounds()) {
        LazyColumn(Modifier.fillMaxSize(), state = state) {
            itemsIndexed(rows, key = { _, song -> song.id }) { i, song ->
                val active = i == vm.queueIndex
                val held = dragging == song.id
                val latest by rememberUpdatedState(i)
                val target = dragging != null && i == destination && !held
                Row(
                    Modifier.fillMaxWidth()
                        .height(70.dp)
                        .then(if (held) Modifier.alpha(0f) else Modifier.animateItem())
                        .background(
                            when {
                                held -> Color(0xff36424a)
                                target -> Accent.copy(.22f)
                                active -> White.copy(.1f)
                                else -> Color.Transparent
                            },
                            RoundedCornerShape(17.dp),
                        )
                        .padding(start = 9.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(
                        Modifier.weight(1f).fillMaxHeight().pressable {
                            vm.player?.seekTo(i, 0L)
                            vm.player?.play()
                        },
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Cover(song.cover, Modifier.size(46.dp), 10)
                            if (active)
                                Box(
                                    Modifier.size(46.dp)
                                        .background(
                                            Color.Black.copy(.42f),
                                            RoundedCornerShape(10.dp),
                                        ),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(Icons.Rounded.Equalizer, "当前曲", tint = Accent)
                                }
                        }
                        Label(
                            song.name,
                            song.artists,
                            Modifier.weight(1f).padding(start = 10.dp),
                            15,
                        )
                    }
                    if (!active)
                        Btn(Icons.Rounded.RemoveCircleOutline, "移出队列", 19, White.copy(.52f)) {
                            vm.removeSong(i)
                        }
                    else Spacer(Modifier.width(48.dp))
                    Box(
                        Modifier.size(48.dp)
                            .semantics {
                                customActions =
                                    listOf(
                                        CustomAccessibilityAction("上移") {
                                            if (i > 0) {
                                                vm.moveSong(i, i - 1)
                                                true
                                            } else false
                                        },
                                        CustomAccessibilityAction("下移") {
                                            if (i < rows.lastIndex) {
                                                vm.moveSong(i, i + 1)
                                                true
                                            } else false
                                        },
                                    )
                            }
                            .pointerInput(song.id) {
                                detectDragGestures(
                                    onDragStart = {
                                        val item =
                                            state.layoutInfo.visibleItemsInfo.firstOrNull {
                                                it.key == song.id
                                            } ?: return@detectDragGestures
                                        center = item.offset + item.size / 2f
                                        destination = latest
                                        dragging = song.id
                                    },
                                    onDragCancel = { dragging = null },
                                    onDragEnd = {
                                        if (dragging == song.id) {
                                            val end =
                                                state.layoutInfo.visibleItemsInfo.minByOrNull {
                                                    kotlin.math.abs(
                                                        it.offset + it.size / 2 - center
                                                    )
                                                }
                                            vm.moveSong(latest, end?.index ?: destination)
                                        }
                                        dragging = null
                                    },
                                ) { change, delta ->
                                    change.consume()
                                    center =
                                        (center + delta.y).coerceIn(
                                            0f,
                                            state.layoutInfo.viewportEndOffset.toFloat(),
                                        )
                                }
                            },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(Icons.Rounded.DragHandle, "拖动排序", tint = Soft)
                    }
                    val container = androidx.compose.ui.layout.LocalPinnableContainer.current
                    DisposableEffect(held, container) {
                        val handle = if (held) container?.pin() else null
                        onDispose { handle?.release() }
                    }
                }
            }
        }
        dragging?.let { id ->
            rows
                .firstOrNull { it.id == id }
                ?.let { song ->
                    Row(
                        Modifier.fillMaxWidth()
                            .height(70.dp)
                            .graphicsLayer {
                                translationY = center - size.height / 2
                                shadowElevation = 8.dp.toPx()
                                shape = RoundedCornerShape(17.dp)
                            }
                            .background(Color(0xff36424a), RoundedCornerShape(17.dp))
                            .padding(horizontal = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Cover(song.cover, Modifier.size(46.dp), 10)
                        Label(
                            song.name,
                            song.artists,
                            Modifier.weight(1f).padding(start = 10.dp),
                            15,
                        )
                        Icon(Icons.Rounded.DragHandle, null, tint = Accent)
                    }
                }
        }
    }
}

@Composable
private fun GroupCard(content: @Composable ColumnScope.() -> Unit) {
    Column(
        Modifier.fillMaxWidth().glass(RoundedCornerShape(24.dp), true).padding(6.dp),
        content = content,
    )
}

@Composable
private fun AccountView(vm: MusicModel, page: String) {
    val uri = LocalUriHandler.current
    Column(
        Modifier.fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 4.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        when (page) {
            "账号" -> {
                DemoLogo(84.dp)
                Text(vm.user.ifBlank { "未登录" }, fontWeight = FontWeight.Bold, fontSize = 26.sp)
                vm.library
                    .optJSONObject("user")
                    ?.optString("email")
                    ?.takeIf { it.isNotBlank() }
                    ?.let { Text(it, color = Soft) }
                GroupCard {
                    if (vm.user.isBlank())
                        Choice("登录 / 注册", icon = Icons.Rounded.Person) { vm.sheet = "账号" }
                    else {
                        Choice("修改用户名", icon = Icons.Rounded.Edit) { vm.sheet = "修改用户名" }
                        Choice("修改密码", icon = Icons.Rounded.Lock) { vm.sheet = "修改密码" }
                        Choice("音源与同步", icon = Icons.Rounded.Sync) { vm.sheet = "音源与同步" }
                    }
                }
                GroupCard {
                    Choice("播放背景", icon = Icons.Rounded.Palette) { vm.sheet = "播放背景" }
                    Choice("使用帮助", icon = Icons.Rounded.TouchApp) { vm.screen = "使用帮助" }
                    Choice("关于 Demo-Uta", icon = Icons.Rounded.Info) { vm.screen = "关于 Demo-Uta" }
                    if (vm.user.isNotBlank())
                        Choice(
                            if (vm.updates.release != null) "发现新版本" else "检查更新",
                            icon = Icons.Rounded.SystemUpdate,
                        ) {
                            vm.updates.checkVersion(true)
                        }
                }
                if (vm.user.isNotBlank())
                    Choice("退出登录", icon = Icons.AutoMirrored.Rounded.Logout) { vm.sheet = "退出确认" }
            }
            "关于 Demo-Uta" -> {
                val spin =
                    rememberInfiniteTransition(label = "唱片")
                        .animateFloat(
                            0f,
                            360f,
                            infiniteRepeatable(tween(16000, easing = LinearEasing)),
                            label = "转动",
                        )
                Box(Modifier.graphicsLayer { rotationZ = spin.value }) { DemoLogo(104.dp) }
                Text("Demo-Uta", fontSize = 26.sp, fontWeight = FontWeight.Bold)
                Text("でも、歌   ·   Beta ${BuildConfig.VERSION_CODE}", color = Soft)
                GroupCard {
                    Choice("版本记录", icon = Icons.Rounded.History) { vm.screen = "版本记录" }
                    Choice("第三方许可", icon = Icons.Rounded.Description) { vm.screen = "第三方许可" }
                }
            }
            "第三方许可" -> {
                GroupCard {
                    listOf(
                            "AndroidX · Compose / Media3" to
                                "https://android.googlesource.com/platform/frameworks/support/+/androidx-main/LICENSE.txt",
                            "Kotlin" to
                                "https://github.com/JetBrains/kotlin/blob/master/license/LICENSE.txt",
                            "Kotlin Coroutines" to
                                "https://github.com/Kotlin/kotlinx.coroutines/blob/master/LICENSE.txt",
                            "Coil" to "https://github.com/coil-kt/coil/blob/main/LICENSE.txt",
                            "OkHttp" to "https://github.com/square/okhttp/blob/master/LICENSE.txt",
                        )
                        .forEach { (name, url) -> Choice(name) { uri.openUri(url) } }
                    Choice("Apache License 2.0") {
                        uri.openUri("https://www.apache.org/licenses/LICENSE-2.0")
                    }
                }
            }
            "版本记录" ->
                listOf(
                        "20023" to "全屏队列支持拖动排序与下一首播放。新增独立账号页、分类搜索、歌单管理、人声调节和播放背景。",
                        "20021" to "搜索与详情支持筛选音乐来源。",
                        "20020" to "使用系统播放器控制通知栏与锁屏播放。",
                        "20016" to "支持应用内更新。",
                    )
                    .forEach { (v, notes) ->
                        GroupCard {
                            Text("Beta $v", Modifier.padding(12.dp), fontWeight = FontWeight.Bold)
                            Text(notes, Modifier.padding(12.dp), color = Soft, lineHeight = 23.sp)
                        }
                    }
            "使用帮助" -> {
                val gesture =
                    rememberInfiniteTransition(label = "手势")
                        .animateFloat(
                            0f,
                            1f,
                            infiniteRepeatable(tween(1500, delayMillis = 350)),
                            label = "滑动",
                        )
                listOf(
                        "展开歌词" to "在封面页上滑进入歌词页",
                        "返回" to "从歌词顶部下滑回到封面，再下滑收起播放器",
                        "切歌" to "封面和歌词页左右滑动切歌",
                        "调整队列" to "按住歌曲右侧横线拖动，靠近边缘自动滚动",
                    )
                    .forEachIndexed { i, (title, tip) ->
                        GroupCard {
                            Row(
                                Modifier.padding(12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Box(Modifier.size(64.dp), contentAlignment = Alignment.Center) {
                                    Icon(
                                        if (i == 3) Icons.Rounded.DragHandle
                                        else Icons.Rounded.TouchApp,
                                        null,
                                        Modifier.graphicsLayer {
                                            val delta = (gesture.value - .5f) * 36.dp.toPx()
                                            translationX = if (i == 2) -delta else 0f
                                            translationY =
                                                when (i) {
                                                    2 -> 0f
                                                    1 -> delta
                                                    else -> -delta
                                                }
                                            alpha = 1f - kotlin.math.abs(gesture.value - .5f)
                                        },
                                        tint = Accent,
                                    )
                                }
                                Column {
                                    Text(title, fontWeight = FontWeight.Bold)
                                    Text(tip, color = Soft, fontSize = 14.sp)
                                }
                            }
                        }
                    }
            }
        }
    }
}
