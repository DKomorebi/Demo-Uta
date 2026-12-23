package cn.anistart.uta

import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.*
import androidx.compose.foundation.interaction.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.*
import androidx.compose.ui.geometry.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.input.pointer.*
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import kotlin.math.*

val DockPadding = staticCompositionLocalOf { PaddingValues(0.dp) }

// Draw the pressed surface inside its own rounded shape, including on long press.
// A soft light follows the finger.
@OptIn(ExperimentalFoundationApi::class)
fun Modifier.pressable(
    shape: Shape = RoundedCornerShape(17.dp),
    enabled: Boolean = true,
    scale: Float = 1.025f,
    clipContent: Boolean = true,
    longPress: (() -> Unit)? = null,
    action: () -> Unit,
): Modifier = composed {
    val interactions = remember { MutableInteractionSource() }
    val down by interactions.collectIsPressedAsState()
    var touch by remember { mutableStateOf(Offset.Unspecified) }
    val p by
        animateFloatAsState(
            if (down) 1f else 0f,
            if (down) spring(.72f, 940f) else spring(.62f, 420f),
            label = "按压",
        )
    graphicsLayer {
            val x =
                if (touch.isSpecified)
                    (touch.x / size.width.coerceAtLeast(1f) * 2 - 1).coerceIn(-1f, 1f)
                else 0f
            val y =
                if (touch.isSpecified)
                    (touch.y / size.height.coerceAtLeast(1f) * 2 - 1).coerceIn(-1f, 1f)
                else 0f
            val stretch = (abs(x) - abs(y)) * .022f * p
            scaleX = 1f + (scale - 1f) * p + stretch
            scaleY = 1f + (scale - 1f) * p - stretch
            translationX = 3.dp.toPx() * x * p
            translationY = 3.dp.toPx() * y * p
        }
        .then(if (clipContent) Modifier.clip(shape) else Modifier)
        .drawWithContent {
            drawContent()
            if (p > 0 && clipContent) {
                val a = p.coerceIn(0f, 1f)
                drawRect(White.copy(alpha = .05f * a))
                if (touch.isSpecified) {
                    val r = (size.minDimension * 1.1f).coerceAtLeast(48.dp.toPx())
                    drawCircle(
                        Brush.radialGradient(
                            listOf(White.copy(.17f * a), Color.Transparent),
                            touch,
                            r,
                        ),
                        r,
                        touch,
                    )
                }
            }
        }
        // Observe only; clicks, long presses and drags still receive every event.
        .pointerInput(Unit) {
            awaitEachGesture {
                touch = awaitFirstDown(false, PointerEventPass.Initial).position
                do {
                    val event = awaitPointerEvent(PointerEventPass.Initial)
                    event.changes.firstOrNull()?.let { touch = it.position }
                } while (event.changes.any { it.pressed })
            }
        }
        .combinedClickable(
            interactionSource = interactions,
            indication = null,
            enabled = enabled,
            role = Role.Button,
            onClick = action,
            onLongClick = longPress,
        )
}

private val tabs =
    listOf(
        "首页" to Icons.Rounded.Home,
        "曲库" to Icons.Rounded.LibraryMusic,
        "搜索" to Icons.Rounded.Search,
    )

val DockList = staticCompositionLocalOf<LazyListState?> { null }

@Composable fun dockListState() = DockList.current ?: rememberLazyListState()

@Composable
fun FloatingDock(
    modifier: Modifier,
    song: Song?,
    selected: Int,
    practicing: Boolean,
    expand: () -> Unit,
    next: () -> Unit,
    navigate: (Int) -> Unit,
    progress: () -> Float,
    play: @Composable () -> Unit,
) {
    val list = DockList.current
    // Keep one spring alive across tabs; a newly attached list may not have measured rows yet.
    val fraction by
        remember(list) {
            derivedStateOf {
                if (list == null) 0f
                else if (list.firstVisibleItemIndex > 0) 1f
                else {
                    val first = list.layoutInfo.visibleItemsInfo.firstOrNull()
                    val t =
                        (list.firstVisibleItemScrollOffset.toFloat() /
                                (first?.size ?: 1).coerceAtLeast(1))
                            .coerceIn(0f, 1f)
                    t * t * (3f - 2f * t)
                }
            }
        }
    val progressState =
        animateFloatAsState(
            fraction,
            spring(.91f, 535f),
            visibilityThreshold = .001f,
            label = "底栏收放",
        )
    val scroll by progressState
    Box(
        modifier.fillMaxWidth().padding(horizontal = 15.dp, vertical = 9.dp).graphicsLayer {
            transformOrigin = TransformOrigin(.5f, 1f)
            scaleX = 1f - .045f * scroll
            scaleY = 1f - .065f * scroll
            alpha = (1f - .055f * scroll).coerceIn(0f, 1f)
        }
    ) {
        Column(
            Modifier.fillMaxWidth(),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            AnimatedVisibility(
                song != null,
                enter = fadeIn(spring()) + expandVertically(spring(.85f, 360f)),
                exit = fadeOut(spring()) + shrinkVertically(spring()),
            ) {
                if (song != null) {
                    Row(
                        Modifier.fillMaxWidth()
                            .height(64.dp)
                            .pressable(CircleShape, scale = 1.03f, action = expand)
                            .glass(CircleShape, liquid = true)
                            .drawBehind { drawRect(Accent.copy(.045f * scroll.coerceIn(0f, 1f))) }
                            .pointerInput(expand) {
                                var distance = 0f
                                detectVerticalDragGestures(
                                    onDragStart = { distance = 0f },
                                    onDragEnd = { if (distance < -28.dp.toPx()) expand() },
                                ) { _, dy ->
                                    distance += dy
                                }
                            }
                            .padding(start = 11.dp, end = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Crossfade(
                            song.cover,
                            animationSpec = spring(.9f, 250f),
                            modifier = Modifier.size(42.dp),
                            label = "迷你封面",
                        ) { url ->
                            Cover(url, Modifier.size(42.dp), 13)
                        }
                        Column(Modifier.weight(1f).padding(start = 12.dp, end = 8.dp)) {
                            Label(song.name, song.artists, Modifier.fillMaxWidth(), 15)
                            Spacer(Modifier.height(4.dp))
                            Canvas(Modifier.fillMaxWidth().height(2.dp)) {
                                val width = size.width * progress().coerceIn(0f, 1f)
                                drawRoundRect(
                                    White.copy(.16f),
                                    cornerRadius = CornerRadius(size.height),
                                )
                                drawRoundRect(
                                    White.copy(.83f),
                                    size = Size(width, size.height),
                                    cornerRadius = CornerRadius(size.height),
                                )
                            }
                        }
                        if (practicing) Box(Modifier.size(5.dp).background(Accent, CircleShape))
                        play()
                        Btn(Icons.Rounded.SkipNext, "下一曲", 28) { next() }
                    }
                }
            }
            val layoutDirection = androidx.compose.ui.platform.LocalLayoutDirection.current
            var drag by remember { mutableStateOf<Float?>(null) }
            val position by
                animateFloatAsState(
                    drag ?: selected.toFloat(),
                    if (drag == null) spring(.76f, 430f) else spring(.94f, 1450f),
                    label = "导航跟随",
                )
            val lift by
                animateFloatAsState(
                    if (drag == null) 0f else 1f,
                    spring(.77f, 480f),
                    label = "透镜抬起",
                )
            val choose by rememberUpdatedState(navigate)
            val current by rememberUpdatedState(selected)
            BoxWithConstraints(
                Modifier.widthIn(max = 345.dp)
                    .fillMaxWidth(.92f)
                    .height(62.dp)
                    .shadow(12.dp, CircleShape)
                    .glass(CircleShape, liquid = true)
                    .drawBehind { drawRect(Accent.copy(.045f * scroll.coerceIn(0f, 1f))) }
                    .padding(5.dp)
                    .pointerInput(layoutDirection) {
                        detectHorizontalDragGestures(
                            onDragStart = { drag = current.toFloat() },
                            onDragEnd = {
                                val target = (drag ?: current.toFloat()).roundToInt().coerceIn(0, 2)
                                drag = null
                                if (target != current) choose(target)
                            },
                            onDragCancel = { drag = null },
                        ) { change, _ ->
                            change.consume()
                            val fraction = change.position.x / size.width.coerceAtLeast(1)
                            drag =
                                ((if (layoutDirection == LayoutDirection.Rtl) 1f - fraction
                                    else fraction) * 3f - .5f)
                                    .coerceIn(-.075f, 2.075f)
                        }
                    }
            ) {
                val cell = maxWidth / 3
                val target = drag ?: selected.toFloat()
                val stretch = abs(position - target).coerceAtMost(.85f)
                Box(
                    Modifier.offset { IntOffset((cell * position).roundToPx(), 0) }
                        .width(cell)
                        .fillMaxHeight()
                        .graphicsLayer {
                            scaleX = 1f + .06f * lift + .16f * stretch
                            scaleY = 1f + .13f * lift - .08f * stretch
                        }
                        .clip(CircleShape)
                        .drawWithContent {
                            drawRoundRect(
                                White.copy(.115f + .055f * lift),
                                cornerRadius = CornerRadius(size.height / 2),
                            )
                            drawRect(
                                Brush.radialGradient(
                                    listOf(White.copy(.045f + .085f * lift), Color.Transparent),
                                    Offset(
                                        size.width *
                                            (.35f + (target - position).coerceIn(-.3f, .3f)),
                                        0f,
                                    ),
                                    size.width * .58f,
                                )
                            )
                            rim(CircleShape, .7f + .6f * lift)
                            drawContent()
                        }
                )
                Row(Modifier.fillMaxSize()) {
                    tabs.forEachIndexed { i, (label, icon) ->
                        val on = (drag?.roundToInt() ?: selected) == i
                        val color by
                            animateColorAsState(
                                if (on) Accent else White.copy(.84f),
                                spring(.85f, 520f),
                                label = "标签颜色",
                            )
                        Column(
                            Modifier.weight(1f).fillMaxHeight().selectable(
                                selected = on,
                                role = Role.Tab,
                                interactionSource = remember { MutableInteractionSource() },
                                indication = null,
                            ) {
                                if (!on) navigate(i)
                            },
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.Center,
                        ) {
                            Icon(icon, null, Modifier.size(24.dp), tint = color)
                            Text(
                                label,
                                color = color,
                                fontSize = 11.sp,
                                lineHeight = 15.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }
                }
            }
        }
    }
}
