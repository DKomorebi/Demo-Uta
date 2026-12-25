package cn.anistart.uta

import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.*
import androidx.compose.foundation.interaction.MutableInteractionSource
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
import androidx.compose.ui.geometry.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.input.nestedscroll.*
import androidx.compose.ui.input.pointer.*
import androidx.compose.ui.layout.*
import androidx.compose.ui.platform.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import kotlin.math.*
import kotlinx.coroutines.*

@Composable
fun BoxScope.StatusBubble(vm: MusicModel) {
    val message = vm.message
    LaunchedEffect(message) {
        if (message.isNotEmpty()) {
            delay(2800)
            vm.message = ""
        }
    }
    AnimatedContent(
        if (vm.sheet.isEmpty()) message else "",
        modifier = Modifier.align(Alignment.TopCenter).statusBarsPadding().padding(top = 14.dp),
        transitionSpec = {
            (fadeIn(spring()) + scaleIn(spring(.69f, 420f), initialScale = .78f)) togetherWith
                (fadeOut(spring()) + scaleOut(spring(), targetScale = .85f)) using
                SizeTransform { _, _ -> spring(.85f, 450f) }
        },
        label = "播放提示",
    ) { text ->
        if (text.isNotEmpty()) {
            Row(
                Modifier.padding(horizontal = 16.dp)
                    .glass(CircleShape, liquid = true)
                    .background(Ink.copy(.26f))
                    .padding(horizontal = 17.dp, vertical = 11.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                val icon =
                    when (text) {
                        "列表循环" -> Icons.Rounded.Repeat
                        "单曲循环" -> Icons.Rounded.RepeatOne
                        "随机播放" -> Icons.Rounded.Shuffle
                        "只播当前曲" -> Icons.Rounded.LooksOne
                        else -> null
                    }
                if (icon != null) {
                    Icon(icon, null, Modifier.size(19.dp), tint = Accent)
                    Spacer(Modifier.width(8.dp))
                }
                Text(text, fontSize = 14.sp, fontWeight = FontWeight.Medium)
            }
        }
    }
}

// The pivot may lie outside the menu, for example above a practice button.
fun Modifier.growFrom(origin: Offset, progress: () -> Float) = composed {
    var topLeft by remember { mutableStateOf(Offset.Zero) }
    onGloballyPositioned { topLeft = it.positionInRoot() }
        .graphicsLayer {
            val p = progress()
            val point =
                if (origin.isSpecified) origin - topLeft
                else Offset(size.width / 2, size.height / 2)
            transformOrigin =
                TransformOrigin(
                    point.x / size.width.coerceAtLeast(1f),
                    point.y / size.height.coerceAtLeast(1f),
                )
            scaleX = p
            scaleY = p * (.78f + .22f * p)
            alpha = (p * 1.8f).coerceIn(0f, 1f)
            shape = RoundedCornerShape((28 + 26 * (1 - p)).coerceAtLeast(0f).dp)
            clip = true
        }
}

@Composable
fun Sheets(vm: MusicModel) {
    val key = vm.sheet
    val visible = key.isNotEmpty() && key !in practiceMenus
    val shown = remember { mutableStateOf("") }
    val amount = animateFloatAsState(if (visible) 1f else 0f, spring(.82f, 440f), label = "面板")
    if (visible) SideEffect { shown.value = key }
    val panel = if (visible) key else shown.value
    if (panel.isEmpty() || (!visible && amount.value <= .001f)) return
    val close = { vm.sheet = "" }
    val menu = panel == "管理歌单" || panel == "歌曲"
    val fromMenu = remember { mutableStateOf(false) }
    if (visible) SideEffect { fromMenu.value = menu }
    val morph = remember(menu) { Animatable(if (!menu && fromMenu.value) 0f else 1f) }
    LaunchedEffect(morph) { if (morph.value != 1f) morph.animateTo(1f, spring(.84f, 390f)) }
    Box(Modifier.fillMaxSize()) {
        Box(
            Modifier.matchParentSize()
                .clickable(remember { MutableInteractionSource() }, null, onClick = close)
        )
        if (menu) {
            val playlist = panel == "管理歌单"
            PointMenu(vm.menuOrigin, playlist, { amount.value }) {
                if (playlist) {
                    vm.managed?.let { page ->
                        Choice(
                            if (page.playlist in vm.pins) "取消置顶" else "置顶",
                            icon = Icons.Rounded.PushPin,
                        ) {
                            vm.pin(page.playlist)
                        }
                    }
                    PlaylistActions { vm.sheet = it }
                } else SongActions(vm)
            }
        } else if (panel == "队列") {
            PullSheet(close, { amount.value }, queue = true) { QueueView(vm) }
        } else if (panel == "退出确认") {
            Box(
                Modifier.fillMaxSize()
                    .background(Color.Black.copy(.38f * amount.value.coerceIn(0f, 1f))),
                contentAlignment = Alignment.Center,
            ) {
                LogoutDialog(vm, close, amount.value)
            }
        } else if (panel != "加入歌单") {
            Box(
                Modifier.fillMaxSize()
                    .background(Color.Black.copy(.28f * amount.value.coerceIn(0f, 1f))),
                contentAlignment = Alignment.Center,
            ) {
                CenterCard(close, { amount.value * morph.value }) {
                    key(panel) { PanelContent(vm, panel) }
                    if (vm.message.isNotBlank())
                        Text(vm.message, Modifier.padding(12.dp), color = Soft)
                }
            }
        } else {
            PullSheet(close, { amount.value * morph.value }) {
                key(panel) { PanelContent(vm, panel) }
                if (vm.message.isNotBlank()) Text(vm.message, Modifier.padding(12.dp), color = Soft)
            }
        }
    }
}

@Composable
fun PlaylistActions(select: (String) -> Unit) {
    Choice("重命名", icon = Icons.Rounded.Edit) { select("重命名") }
    HorizontalDivider(Modifier.padding(horizontal = 12.dp), color = White.copy(.09f))
    CompositionLocalProvider(LocalContentColor provides Color(0xffff8585)) {
        Choice("删除歌单", icon = Icons.Rounded.DeleteOutline) { select("删除歌单") }
    }
}

@Composable
fun PointMenu(
    origin: Offset,
    small: Boolean,
    progress: () -> Float,
    content: @Composable () -> Unit,
) {
    val bars = WindowInsets.safeDrawing
    Box(Modifier.fillMaxSize().windowInsetsPadding(bars).padding(10.dp)) {
        val density = LocalDensity.current
        val direction = LocalLayoutDirection.current
        val pad =
            with(density) {
                Offset(
                    bars.getLeft(this, direction) + 10.dp.toPx(),
                    bars.getTop(this) + 10.dp.toPx(),
                )
            }
        Layout(
            content = {
                Column(
                    Modifier.width(if (small) 184.dp else 258.dp)
                        .growFrom(origin, progress)
                        .glass(liquid = true)
                        .background(Ink.copy(.32f))
                        .clickable(remember { MutableInteractionSource() }, null) {}
                        .verticalScroll(rememberScrollState())
                        .padding(8.dp)
                ) {
                    content()
                }
            }
        ) { items, c ->
            val child = items.single().measure(c.copy(minWidth = 0, minHeight = 0))
            val point =
                if (origin.isSpecified) origin - pad else Offset(c.maxWidth / 2f, c.maxHeight / 2f)
            val x = (point.x - child.width * .5f).roundToInt().coerceIn(0, c.maxWidth - child.width)
            val above = point.y >= child.height && point.y > c.maxHeight * .54f
            val y = if (above) point.y - child.height else point.y
            layout(c.maxWidth, c.maxHeight) {
                child.place(x, y.roundToInt().coerceIn(0, c.maxHeight - child.height))
            }
        }
    }
}

@Composable
fun PlaylistEditor(vm: MusicModel, page: Page, delete: Boolean) {
    var name by remember(page) { mutableStateOf(page.title) }
    Section(if (delete) "删除「${page.title}」？" else "重命名歌单")
    if (delete) Text("将从 Demo-Uta 曲库移除，原平台歌单不受影响。", color = Soft)
    else Field("歌单名称", name) { if (it.length <= 40) name = it }
    val ready = !vm.saving && (delete || (name.isNotBlank() && name.trim() != page.title))
    Row(Modifier.fillMaxWidth().padding(top = 18.dp), Arrangement.spacedBy(10.dp)) {
        TextButton({ vm.sheet = "" }, Modifier.weight(1f), enabled = !vm.saving) {
            Text("取消", color = Soft)
        }
        Button(
            { vm.savePlaylist(page, if (delete) null else name) },
            Modifier.weight(1f),
            enabled = ready,
            colors =
                ButtonDefaults.buttonColors(
                    containerColor = if (delete) Color(0xffff8585) else Accent
                ),
        ) {
            Text(if (vm.saving) "处理中" else if (delete) "确认删除" else "保存")
        }
    }
}

// Keep displacement and velocity in pixels so a new gesture can interrupt settling.
private class PullState(val limit: Float, val close: () -> Unit, val scope: CoroutineScope) :
    NestedScrollConnection {
    var offset by mutableFloatStateOf(0f)
    var motion: Job? = null

    fun move(dy: Float): Float {
        motion?.cancel()
        val previous = offset
        offset = (offset + dy).coerceIn(-limit, limit * 1.6f)
        return offset - previous
    }

    fun settle(speed: Float) {
        motion?.cancel()
        val projected = offset + speed * .12f
        if (projected > limit * .42f) {
            close()
            return
        }
        val target = if (projected < -limit * .48f) -limit else 0f
        motion =
            scope.launch {
                animate(
                    offset,
                    target,
                    initialVelocity = speed,
                    animationSpec = spring(.86f, 380f),
                ) { value, _ ->
                    offset = value
                }
            }
    }

    override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset =
        if (source == NestedScrollSource.UserInput && available.y < 0 && offset > -limit)
            Offset(0f, move(available.y))
        else Offset.Zero

    override fun onPostScroll(
        consumed: Offset,
        available: Offset,
        source: NestedScrollSource,
    ): Offset =
        if (source == NestedScrollSource.UserInput && available.y > 0) Offset(0f, move(available.y))
        else Offset.Zero

    override suspend fun onPreFling(available: Velocity): Velocity {
        if (offset <= -limit) return Velocity.Zero
        settle(available.y)
        return available
    }
}

@Composable
private fun PullSheet(
    close: () -> Unit,
    progress: () -> Float,
    queue: Boolean = false,
    content: @Composable ColumnScope.() -> Unit,
) {
    val scope = rememberCoroutineScope()
    BoxWithConstraints(Modifier.fillMaxSize().statusBarsPadding()) {
        val initial = if (queue && maxHeight < 500.dp) .68f else .54f
        val travel = (if (queue) .82f else 1f) - initial
        val limit = with(LocalDensity.current) { (maxHeight * travel).toPx().coerceAtLeast(1f) }
        val pull = remember(limit) { PullState(limit, close, scope) }
        val expanded = (-pull.offset / limit).coerceIn(0f, 1f)
        val cap = maxHeight * (initial + travel * expanded)
        Column(
            Modifier.align(Alignment.BottomCenter)
                .fillMaxWidth()
                .heightIn(min = if (queue) cap else maxHeight * expanded, max = cap)
                .graphicsLayer {
                    translationY = size.height * (1 - progress()) + pull.offset.coerceAtLeast(0f)
                    alpha = progress().coerceIn(0f, 1f)
                }
                .glass(RoundedCornerShape(topStart = 32.dp, topEnd = 32.dp))
                .background(Ink.copy(if (queue) .72f + .28f * expanded else .38f + .62f * expanded))
                .navigationBarsPadding()
                // Keep list flings and drag-to-sort independent of the queue handle.
                .then(if (queue) Modifier else Modifier.nestedScroll(pull))
        ) {
            Box(
                Modifier.fillMaxWidth()
                    .height(44.dp)
                    .draggable(
                        state = rememberDraggableState { pull.move(it) },
                        orientation = Orientation.Vertical,
                        onDragStarted = { pull.motion?.cancel() },
                        onDragStopped = { pull.settle(it) },
                    ),
                contentAlignment = Alignment.Center,
            ) {
                Box(Modifier.size(34.dp, 4.dp).background(White.copy(.28f), CircleShape))
            }
            if (queue)
                Column(
                    Modifier.fillMaxWidth().weight(1f).padding(horizontal = 14.dp),
                    content = content,
                )
            else
                Column(
                    Modifier.fillMaxWidth()
                        .verticalScroll(rememberScrollState())
                        .padding(horizontal = 20.dp)
                        .padding(bottom = 22.dp),
                    content = content,
                )
        }
    }
}

@Composable
fun CenterCard(
    close: () -> Unit,
    progress: () -> Float,
    content: @Composable ColumnScope.() -> Unit,
) {
    Box(
        Modifier.systemBarsPadding()
            .padding(horizontal = 22.dp, vertical = 12.dp)
            .widthIn(max = 386.dp)
            .fillMaxWidth()
            .graphicsLayer {
                val p = progress()
                scaleX = .86f + .14f * p
                scaleY = scaleX
                alpha = p.coerceIn(0f, 1f)
            }
            .glass(RoundedCornerShape(32.dp))
            .background(
                Brush.verticalGradient(listOf(Color(0xff273236).copy(.42f), Ink.copy(.61f)))
            )
            .clickable(remember { MutableInteractionSource() }, null) {}
    ) {
        Column(
            Modifier.fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = 22.dp, end = 22.dp, top = 32.dp, bottom = 18.dp),
            content = content,
        )
        Box(Modifier.align(Alignment.TopEnd).padding(4.dp)) {
            Btn(Icons.Rounded.Close, "关闭", 20, Soft, action = close)
        }
    }
}
