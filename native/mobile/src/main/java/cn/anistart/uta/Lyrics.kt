package cn.anistart.uta

import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.*
import androidx.compose.foundation.interaction.collectIsDraggedAsState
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
import androidx.compose.ui.graphics.drawscope.*
import androidx.compose.ui.input.pointer.*
import androidx.compose.ui.platform.*
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import kotlin.math.*
import kotlinx.coroutines.*

@Composable
fun Lyrics(vm: MusicModel, rows: List<Verse>, idle: Boolean) {
    val loop by Playback.loop.collectAsState()
    LyricStage(
        rows,
        { vm.time },
        vm.length,
        vm.kana,
        vm.chinese,
        idle,
        loop,
        onTap = { line, chosen ->
            if (!chosen) vm.loop(null)
            vm.seek(line.time)
            vm.player?.play()
        },
        onLoop = { vm.loop(it) },
    )
}

// Use one continuous list, including the two lines under the controls.
// No item size, padding, or scroll target depends on the visibility of the tray.
@Composable
fun LyricStage(
    rows: List<Verse>,
    time: () -> Long,
    length: Long,
    kana: Boolean,
    chinese: Boolean,
    idle: Boolean,
    loop: Loop?,
    onTap: (Verse, Boolean) -> Unit,
    onLoop: (Loop?) -> Unit,
) {
    if (rows.isEmpty()) return
    val clock by rememberUpdatedState(time)
    val active by remember(rows) { derivedStateOf { rows.active(clock()).coerceAtLeast(0) } }
    val gate = LocalSeekGate.current
    val state = rememberLazyListState(initialFirstVisibleItemIndex = active)
    val drag by state.interactionSource.collectIsDraggedAsState()
    var manual by remember { mutableStateOf(false) }
    var selection by remember(rows) { mutableStateOf<Loop?>(null) }
    val picking = selection != null
    val current = selection ?: loop
    LaunchedEffect(drag) {
        if (drag) manual = true
        else if (manual) {
            delay(2600)
            manual = false
        }
    }
    val reveal by
        animateFloatAsState(
            if (idle) 1f else 0f,
            spring(.93f, if (idle) 185f else 600f),
            label = "后两句",
        )
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val anchor = (maxHeight * .225f).coerceIn(68.dp, 156.dp)
        val anchorPx = with(LocalDensity.current) { anchor.roundToPx() }
        val footer = with(LocalDensity.current) { 158.dp.roundToPx() }
        val progress = remember { Animatable(1f) }
        var distance by remember { mutableFloatStateOf(0f) }
        // All rows share the same clock. Lower rows trail the current line by ~30ms each.
        LaunchedEffect(active, manual, picking, anchorPx, rows, kana, chinese) {
            if (manual || picking) return@LaunchedEffect
            val target = state.layoutInfo.visibleItemsInfo.firstOrNull { it.index == active }
            val dy = target?.offset?.toFloat() ?: 0f
            if (target == null || abs(dy) < 1f || abs(dy) > anchorPx * 2.4f) {
                distance = 0f
                state.scrollToItem(active)
            } else {
                distance = dy
                progress.snapTo(0f)
                try {
                    state.scroll {
                        var last = 0f
                        progress.animateTo(1f, spring(1f, 65f)) {
                            val shift = dy * lineMotion(value, 0)
                            last += scrollBy(shift - last)
                        }
                    }
                } finally {
                    distance = 0f
                }
            }
        }
        val covered by
            remember(state, footer, active) {
                derivedStateOf {
                    val info = state.layoutInfo
                    info.visibleItemsInfo
                        .firstOrNull {
                            it.index > active &&
                                it.offset + it.size > info.viewportEndOffset - footer
                        }
                        ?.index ?: rows.size
                }
            }
        val inset = if (maxWidth < 370.dp) 20.dp else 26.dp
        LazyColumn(
            state = state,
            contentPadding = PaddingValues(top = anchor, bottom = maxHeight - anchor),
            verticalArrangement = Arrangement.spacedBy(6.dp),
            modifier =
                Modifier.fillMaxSize()
                    .pointerInput(gate, state) {
                        awaitEachGesture {
                            val touch = awaitFirstDown(false, PointerEventPass.Initial)
                            val layout = state.layoutInfo
                            val first = layout.visibleItemsInfo.firstOrNull()
                            val blank =
                                if (first?.index == 0)
                                    (first.offset - layout.viewportStartOffset).coerceAtLeast(0)
                                else 0
                            if (
                                isReturnSpace(touch.position.x, touch.position.y, size.width, blank)
                            ) {
                                gate?.returnPointer = touch.id
                                try {
                                    do {
                                        val e = awaitPointerEvent(PointerEventPass.Final)
                                    } while (e.changes.any { it.pressed })
                                } finally {
                                    gate?.returnPointer = null
                                }
                            }
                        }
                    }
                    .graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }
                    .drawWithContent {
                        drawContent()
                        val edge =
                            (size.height - 158.dp.toPx() * (1f - reveal)).coerceAtLeast(
                                size.height * .55f
                            ) / size.height
                        drawRect(
                            Brush.verticalGradient(
                                0f to Color.Transparent,
                                .075f to White,
                                (edge - .055f) to White,
                                edge to Color.Transparent,
                            ),
                            blendMode = BlendMode.DstIn,
                        )
                    },
        ) {
            itemsIndexed(rows) { index, line ->
                val on = index == active
                val chosen = current != null && line.time >= current.a && line.time < current.b
                val focus by
                    animateFloatAsState(if (on) 1f else 0f, spring(.9f, 240f), label = "歌词焦点")
                val base =
                    when {
                        manual || picking -> .86f
                        chosen -> .77f
                        index < active -> .35f
                        else -> .45f
                    }
                val softness =
                    with(LocalDensity.current) {
                        (if (abs(index - active) > 1) 1.05.dp else .5.dp).toPx()
                    }
                val blur =
                    remember(softness) {
                        if (android.os.Build.VERSION.SDK_INT >= 31)
                            BlurEffect(softness, softness, TileMode.Decal)
                        else null
                    }
                Box(
                    Modifier.fillMaxWidth().padding(horizontal = inset - 10.dp).graphicsLayer {
                        val t = progress.value
                        translationY = distance * (lineMotion(t, 0) - lineMotion(t, index - active))
                        transformOrigin = TransformOrigin(0f, .5f)
                        scaleX = if (on) 1f else .94f + .06f * focus
                        scaleY = scaleX
                        val exposure =
                            when {
                                manual || picking || on || index < covered -> 1f
                                index < covered + 2 -> reveal
                                else -> 0f
                            }
                        alpha =
                            if (on) 1f else (base + (1f - base) * focus).coerceIn(0f, 1f) * exposure
                        renderEffect =
                            if (!on && !manual && !picking && !chosen && focus < .12f) blur
                            else null
                    }
                ) {
                    VerseRow(
                        line,
                        on,
                        chosen,
                        kana,
                        chinese,
                        clock,
                        Modifier.fillMaxWidth()
                            .pressable {
                                manual = false
                                onTap(line, chosen)
                            }
                            .pointerInput(rows, index, length) {
                                var y = 0f
                                detectDragGesturesAfterLongPress(
                                    onDragStart = {
                                        selection = rows.section(index, index, length)
                                        y =
                                            (state.layoutInfo.visibleItemsInfo
                                                .firstOrNull { it.index == index }
                                                ?.offset ?: 0) + it.y
                                    },
                                    onDragEnd = {
                                        selection?.let(onLoop)
                                        selection = null
                                    },
                                    onDragCancel = { selection = null },
                                ) { change, delta ->
                                    y += delta.y
                                    change.consume()
                                    state.layoutInfo.visibleItemsInfo
                                        .lastOrNull { it.offset <= y }
                                        ?.let { selection = rows.section(index, it.index, length) }
                                }
                            },
                    )
                    if (chosen) {
                        val mark = Modifier.align(Alignment.CenterEnd).padding(end = 6.dp)
                        when {
                            current.single ->
                                Icon(
                                    Icons.Rounded.RepeatOne,
                                    "单句循环",
                                    mark.size(20.dp),
                                    tint = Accent,
                                )
                            line.time <= current.a -> Text("A", mark, color = Accent)
                            (rows.getOrNull(index + 1)?.time ?: length) >= current.b ->
                                Text("B", mark, color = Accent)
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun VerseRow(
    line: Verse,
    active: Boolean,
    inLoop: Boolean,
    kana: Boolean,
    chinese: Boolean,
    time: () -> Long,
    m: Modifier,
) {
    val font =
        when {
            line.text.length > 28 -> 23
            line.text.length > 17 -> 26
            else -> 30
        }
    val style =
        TextStyle(
            fontWeight = FontWeight.ExtraBold,
            fontSize = font.sp,
            lineHeight = (font * 1.23).sp,
            letterSpacing = (-.55).sp,
        )
    Column(
        m.clip(RoundedCornerShape(17.dp))
            .background(if (inLoop) Accent.copy(.14f) else Color.Transparent)
            .padding(start = 10.dp, end = if (inLoop) 30.dp else 8.dp, top = 11.dp, bottom = 11.dp)
    ) {
        // The innermost hit target wins before the page reads the final event pass.
        val gate = LocalSeekGate.current
        Column(
            Modifier.pointerInput(gate) {
                awaitEachGesture {
                    val down = awaitFirstDown(false, PointerEventPass.Initial)
                    if (gate?.returnPointer == down.id) gate.returnPointer = null
                }
            }
        ) {
            val ruby = kana && line.words.any { it.ruby.isNotEmpty() }
            if (line.words.isEmpty()) Text(line.text, style = style, color = White)
            else {
                val now = if (active) time() else Long.MAX_VALUE
                FlowRow() {
                    for (word in line.words) {
                        val fraction = if (!active) 1f else word.fillAt(now)
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            if (ruby)
                                Text(
                                    word.ruby.ifEmpty { " " },
                                    color = White.copy(.68f),
                                    fontWeight = FontWeight.Medium,
                                    fontSize = (font * .41).sp,
                                    lineHeight = (font * .5).sp,
                                )
                            val fill =
                                when (fraction) {
                                    0f -> SolidColor(White.copy(.56f))
                                    1f -> SolidColor(White)
                                    else ->
                                        Brush.horizontalGradient(
                                            (fraction - .028f).coerceAtLeast(0f) to White,
                                            (fraction + .028f).coerceAtMost(1f) to White.copy(.56f),
                                        )
                                }
                            Text(word.text, style = style.copy(brush = fill))
                        }
                    }
                }
            }
            if (chinese && line.translation.isNotBlank())
                Text(
                    line.translation,
                    fontSize = 17.sp,
                    lineHeight = 23.sp,
                    fontWeight = FontWeight.Medium,
                    color = White.copy(.69f),
                    modifier = Modifier.padding(top = 5.dp),
                )
        }
    }
}
