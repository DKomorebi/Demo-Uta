package cn.anistart.uta

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.QueueMusic
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.*
import app.cash.paparazzi.*
import org.junit.*

class PlayerSnapshot {
    @get:Rule
    val screen =
        Paparazzi(
            environment = detectEnvironment().copy(compileSdkVersion = 34),
            deviceConfig = DeviceConfig.PIXEL_5,
        )

    @Test fun login() = account(false)

    @Test fun profile() = account(true)

    private fun account(signedIn: Boolean) {
        screen.snapshot {
            MaterialTheme(colorScheme = darkColorScheme(primary = Accent)) {
                Surface(color = Ink, contentColor = White) {
                    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        Atmosphere("", true)
                        CenterCard({}, { 1f }) {
                            if (signedIn) Profile("澪", 86, 5, 2, {}, logout = {})
                            else AuthForm("账号", {}, {}, { _, _ -> }) { _, _, _, _, _, _, _ -> }
                        }
                    }
                }
            }
        }
    }

    @Test
    fun practice() {
        val song = Song("sample", "海の向こう", "青葉 澪", "", "", 214000)
        val rows =
            listOf(
                Verse(0, "波の音が遠くなる", "浪声渐渐远去"),
                Verse(
                    5000,
                    "海の向こうへ",
                    "去往海的彼岸",
                    listOf(Word("海", "うみ"), Word("の"), Word("向", "む"), Word("こうへ")),
                ),
                Verse(11000, "君の声を探して", "寻找你的声音"),
                Verse(18000, "夜が明けるまで", "直到天明"),
                Verse(22000, "もう一度 歌おう", "再唱一次吧"),
                Verse(27000, "空に光が満ちる", "天空洒满微光"),
                Verse(31000, "そのまま", "就这样"),
            )
        listOf(false, true).forEach { idle ->
            screen.snapshot(name = if (idle) "quiet" else "practice") {
                MaterialTheme(colorScheme = darkColorScheme()) {
                    Surface(color = Ink, contentColor = White) {
                        FrostHost {
                            Box(Modifier.fillMaxSize()) {
                                Box(Modifier.fillMaxSize().frostSource()) { Atmosphere("") }
                                Column(
                                    Modifier.fillMaxSize().padding(top = 60.dp, bottom = 22.dp)
                                ) {
                                    LyricHeader(song, if (idle) 0f else 1f, true, {}, {}, {})
                                    Box(Modifier.fillMaxWidth().weight(1f)) {
                                        LyricStage(
                                            rows.timed(),
                                            { 6400L },
                                            214000,
                                            true,
                                            true,
                                            idle,
                                            null,
                                            { _, _ -> },
                                            {},
                                        )
                                        if (!idle)
                                            PracticeTray(
                                                Modifier.align(Alignment.BottomCenter),
                                                6400,
                                                214000,
                                                {},
                                                {},
                                            ) {
                                                Btn(Icons.Rounded.Pause, "暂停", 46) {}
                                            }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    @Test fun dock() = renderDock(false)

    @Test fun playlistMenu() = renderDock(true)

    @Test fun compactCover() = renderDock(false, 320.dp to 520.dp)

    @Test fun tallCover() = renderDock(false, 390.dp to 820.dp)

    @Test fun singerGrid() = renderDock(false, grid = LibraryDirectory.Artists)

    @Test fun albumGrid() = renderDock(false, grid = LibraryDirectory.Albums)

    private fun renderDock(
        menu: Boolean,
        coverSize: Pair<Dp, Dp>? = null,
        grid: LibraryDirectory? = null,
    ) {
        val album = java.io.File("../../design/Demo-Uta-UI/covers.png")
        val covers =
            android.graphics.BitmapFactory.decodeFile(album.absolutePath)?.let { atlas ->
                val side = minOf(atlas.width, atlas.height) / 3
                List(9) { i ->
                    android.graphics.Bitmap.createBitmap(
                            atlas,
                            i % 3 * side,
                            i / 3 * side,
                            side,
                            side,
                        )
                        .asImageBitmap()
                }
            } ?: emptyList()
        val recent =
            listOf("海の向こう", "赤い傘", "夜明け前", "灯火", "夕暮れの街", "木漏れ日").mapIndexed { i, name ->
                Song(
                    i.toString(),
                    name,
                    listOf("青葉 澪", "花澄", "Sora", "月乃", "Yuki", "遠野 蓮")[i],
                    "",
                    i.toString(),
                    214000,
                )
            }
        val song = recent.first()
        screen.snapshot {
            MaterialTheme(colorScheme = darkColorScheme()) {
                Surface(color = Ink, contentColor = White) {
                    CompositionLocalProvider(
                        DockPadding provides PaddingValues(bottom = 158.dp),
                        LocalArtwork provides
                            { url ->
                                covers.getOrNull(url.toInt())?.let {
                                    Image(
                                        it,
                                        null,
                                        Modifier.fillMaxSize(),
                                        contentScale = ContentScale.Crop,
                                    )
                                }
                            },
                    ) {
                        if (coverSize != null)
                            Box(
                                Modifier.wrapContentSize(Alignment.TopStart)
                                    .size(coverSize.first, coverSize.second)
                            ) {
                                Atmosphere("", true)
                                ListenLayout(
                                    song,
                                    metadata = {
                                        Label(song.name, song.artists, Modifier.weight(1f), 25) {}
                                        Btn(Icons.Rounded.FavoriteBorder, "喜爱", 26) {}
                                        Btn(Icons.Rounded.MoreHoriz, "更多") {}
                                    },
                                    progress = { ProgressTrack(65000, 214000) {} },
                                    controls = {
                                        Btn(Icons.Rounded.Repeat, "循环", 22) {}
                                        Btn(Icons.Rounded.SkipPrevious, "上一曲", 32) {}
                                        Btn(Icons.Rounded.Pause, "暂停", 54) {}
                                        Btn(Icons.Rounded.SkipNext, "下一曲", 32) {}
                                        Btn(Icons.AutoMirrored.Rounded.QueueMusic, "队列", 25) {}
                                    },
                                )
                            }
                        else
                            FrostHost {
                                Box(Modifier.fillMaxSize()) {
                                    Box(Modifier.fillMaxSize().frostSource()) {
                                        Atmosphere("", quiet = true)
                                        Box(Modifier.fillMaxSize().padding(top = 24.dp)) {
                                            if (grid != null) {
                                                val groups =
                                                    recent.mapIndexed { i, t ->
                                                        LibraryGroup(
                                                            t.id,
                                                            grid == LibraryDirectory.Artists,
                                                            Link(
                                                                t.id,
                                                                if (
                                                                    grid == LibraryDirectory.Artists
                                                                )
                                                                    t.artists
                                                                else t.name,
                                                                t.cover,
                                                            ),
                                                            listOf(t),
                                                        )
                                                    }
                                                DirectoryGrid(
                                                    if (grid == LibraryDirectory.Artists) "歌手"
                                                    else "专辑",
                                                    groups,
                                                    {},
                                                    { CatalogInfo(it.link) },
                                                ) { _, _ ->
                                                }
                                            } else
                                                HomeFeed(
                                                    song,
                                                    recent.drop(1),
                                                    listOf(
                                                        Page("午后", recent, "7"),
                                                        Page("夜行", recent, "8"),
                                                    ),
                                                    false,
                                                    true,
                                                    {},
                                                    {},
                                                    {},
                                                    {},
                                                    toggle = {},
                                                ) {}
                                        }
                                    }
                                    Box(
                                        Modifier.align(Alignment.BottomCenter)
                                            .fillMaxWidth()
                                            .height(210.dp)
                                            .background(
                                                Brush.verticalGradient(
                                                    listOf(Color.Transparent, Ink.copy(.68f))
                                                )
                                            )
                                    )
                                    FloatingDock(
                                        Modifier.align(Alignment.BottomCenter)
                                            .padding(bottom = 16.dp),
                                        song,
                                        if (grid == null) 0 else 1,
                                        false,
                                        {},
                                        {},
                                        {},
                                        { .35f },
                                    ) {
                                        Btn(Icons.Rounded.Pause, "暂停", 30) {}
                                    }
                                    if (menu)
                                        BoxWithConstraints(Modifier.fillMaxSize()) {
                                            PointMenu(
                                                androidx.compose.ui.geometry.Offset(
                                                    constraints.maxWidth * .9f,
                                                    constraints.maxHeight * .78f,
                                                ),
                                                true,
                                                { 1f },
                                            ) {
                                                PlaylistActions {}
                                            }
                                        }
                                }
                            }
                    }
                }
            }
        }
    }
}
