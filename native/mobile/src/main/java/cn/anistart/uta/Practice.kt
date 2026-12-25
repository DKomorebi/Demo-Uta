package cn.anistart.uta

import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.*
import androidx.compose.foundation.gestures.snapping.rememberSnapFlingBehavior
import androidx.compose.foundation.interaction.MutableInteractionSource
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
import androidx.compose.ui.platform.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.*
import kotlinx.coroutines.*

internal val LyricHeaderHeight = 64.dp
val practiceMenus = setOf("倍速", "变调", "人声", "歌词显示", "练习循环")

@Composable
fun PracticePopup(vm: MusicModel, rows: List<Verse>) {
    val menu = vm.sheet
    val top = menu == "歌词显示" || menu == "练习循环"
    var active by remember(menu) { mutableLongStateOf(0) }
    var touching by remember { mutableStateOf(false) }
    val loop by Playback.loop.collectAsState()
    val scale = remember(menu) { Animatable(.16f) }
    LaunchedEffect(menu) { scale.animateTo(1f, spring(.85f, 500f)) }
    LaunchedEffect(active, touching, vm.playing, menu) {
        if (!touching && vm.playing) {
            delay(3000)
            vm.sheet = ""
        }
    }
    Box(
        Modifier.fillMaxSize().systemBarsPadding().clickable(
            remember { MutableInteractionSource() },
            null,
        ) {
            vm.sheet = ""
        }
    ) {
        Column(
            Modifier.align(
                    if (top) Alignment.TopEnd
                    else if (menu == "人声") Alignment.BottomCenter
                    else if (menu == "倍速") Alignment.BottomStart else Alignment.BottomEnd
                )
                .padding(
                    start = 18.dp,
                    end =
                        when (menu) {
                            "练习循环" -> 68.dp
                            "歌词显示" -> 22.dp
                            else -> 18.dp
                        },
                    top = if (top) LyricHeaderHeight + 2.dp else 0.dp,
                    bottom = if (top) 0.dp else 166.dp,
                )
                .width(
                    if (top) 164.dp
                    else if (menu == "人声") 280.dp else if (menu == "倍速") 172.dp else 206.dp
                )
                .growFrom(vm.menuOrigin) { scale.value }
                .glass(liquid = true)
                .then(if (top) Modifier.background(Ink.copy(.62f)) else Modifier)
                .clickable(remember { MutableInteractionSource() }, null) {}
                .pointerInput(menu) {
                    awaitEachGesture {
                        awaitFirstDown(false, PointerEventPass.Initial)
                        touching = true
                        do {
                            val e = awaitPointerEvent(PointerEventPass.Final)
                        } while (e.changes.any { it.pressed })
                        touching = false
                        active++
                    }
                }
                .then(if (top) Modifier.verticalScroll(rememberScrollState()) else Modifier)
                .padding(if (top) 5.dp else 10.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            when (menu) {
                "倍速" -> {
                    val index = Math.round((vm.rate - .5f) * 20).coerceIn(0, 30)
                    val wheel = rememberLazyListState(index)
                    val scope = rememberCoroutineScope()
                    LaunchedEffect(wheel) {
                        snapshotFlow { wheel.isScrollInProgress }
                            .collect {
                                if (!it) vm.tune(speed = .5f + wheel.firstVisibleItemIndex * .05f)
                            }
                    }
                    Box(contentAlignment = Alignment.Center) {
                        Box(
                            Modifier.fillMaxWidth()
                                .height(43.dp)
                                .background(White.copy(.1f), RoundedCornerShape(14.dp))
                        )
                        LazyColumn(
                            Modifier.height(132.dp),
                            state = wheel,
                            flingBehavior = rememberSnapFlingBehavior(wheel),
                            contentPadding = PaddingValues(vertical = 44.dp),
                        ) {
                            items(31) { i ->
                                val on = i == wheel.firstVisibleItemIndex
                                Box(
                                    Modifier.fillMaxWidth().height(44.dp).pressable {
                                        scope.launch { wheel.animateScrollToItem(i) }
                                    },
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text(
                                        "%.2f×".format(.5f + i * .05f),
                                        fontWeight = FontWeight.Bold,
                                        color = if (on) White else Soft,
                                        fontSize = if (on) 21.sp else 16.sp,
                                    )
                                }
                            }
                        }
                    }
                    TextButton(onClick = { scope.launch { wheel.animateScrollToItem(10) } }) {
                        Text("恢复原速", color = Soft)
                    }
                }
                "人声" -> {
                    Text("人声保留 " + (vm.vocal * 100).toInt() + "%", fontSize = 13.sp, color = White)
                    Slider(
                        value = vm.vocal,
                        onValueChange = vm::adjustVocal,
                        colors =
                            SliderDefaults.colors(
                                thumbColor = White,
                                activeTrackColor = White,
                                inactiveTrackColor = White.copy(.2f),
                            ),
                    )
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        TextButton(onClick = { vm.adjustVocal(0f) }) { Text("最弱", color = Soft) }
                        TextButton(onClick = { vm.adjustVocal(1f) }) { Text("恢复原声", color = White) }
                    }
                }
                "变调" ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Btn(Icons.Rounded.Remove, "降调", enabled = vm.pitch > -12) {
                            vm.tune(key = vm.pitch - 1)
                        }
                        TextButton(onClick = { vm.tune(key = 0) }, modifier = Modifier.weight(1f)) {
                            Text(
                                if (vm.pitch > 0) "+" + vm.pitch else vm.pitch.toString(),
                                color = White,
                                fontSize = 21.sp,
                            )
                        }
                        Btn(Icons.Rounded.Add, "升调", enabled = vm.pitch < 12) {
                            vm.tune(key = vm.pitch + 1)
                        }
                    }
                "歌词显示" -> {
                    MenuItemRow("假名", vm.kana) {
                        vm.kana = !vm.kana
                        vm.prefs.edit().putBoolean("kana", vm.kana).apply()
                    }
                    MenuItemRow("译文", vm.chinese) {
                        vm.chinese = !vm.chinese
                        vm.prefs.edit().putBoolean("cn", vm.chinese).apply()
                    }
                    HorizontalDivider(Modifier.padding(horizontal = 12.dp), color = White.copy(.1f))
                    MenuItemRow("重置练习") {
                        vm.adjustVocal(1f)
                        vm.loop(null)
                        vm.tune(1f, 0)
                        vm.sheet = ""
                    }
                }
                else -> {
                    MenuItemRow("单句循环", loop?.single == true) {
                        val i = rows.active(vm.time).coerceAtLeast(0)
                        vm.loop(if (loop?.single == true) null else rows.section(i, i, vm.length))
                        vm.sheet = ""
                    }
                    Row(
                        Modifier.fillMaxWidth().background(White.copy(.06f), CircleShape),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Box(Modifier.weight(1f)) {
                            MenuItemRow(vm.mark?.let { clock(it) } ?: "设 A") {
                                vm.loop(null)
                                vm.mark = vm.time
                            }
                        }
                        Box(Modifier.width(1.dp).height(16.dp).background(White.copy(.14f)))
                        Box(Modifier.weight(1f)) {
                            MenuItemRow("设 B") {
                                val a = vm.mark
                                if (a == null || vm.time - a < 250) vm.message = "请先设 A，间隔至少 0.25 秒"
                                else {
                                    vm.loop(Loop(a, vm.time))
                                    vm.sheet = ""
                                }
                            }
                        }
                    }
                    MenuItemRow("清除循环") {
                        vm.loop(null)
                        vm.sheet = ""
                    }
                }
            }
        }
    }
}

@Composable
fun Choice(label: String, checked: Boolean = false, icon: ImageVector? = null, action: () -> Unit) {
    Row(
        Modifier.fillMaxWidth()
            .pressable { action() }
            .heightIn(min = 48.dp)
            .padding(horizontal = 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (icon != null) Icon(icon, null, Modifier.size(21.dp))
        Text(
            label,
            Modifier.weight(1f),
            fontSize = 16.sp,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
        if (checked) Icon(Icons.Rounded.Check, "已选", tint = Accent)
    }
}

@Composable
private fun MenuItemRow(label: String, checked: Boolean = false, action: () -> Unit) {
    Row(
        Modifier.fillMaxWidth()
            .pressable { action() }
            .heightIn(min = 44.dp)
            .padding(horizontal = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, Modifier.weight(1f), fontSize = 14.sp, fontWeight = FontWeight.Medium)
        if (checked) Icon(Icons.Rounded.Check, "已选", Modifier.size(17.dp), tint = Accent)
    }
}
