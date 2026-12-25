package cn.anistart.uta

import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.shape.*
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Sort
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.*
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.*
import androidx.compose.ui.input.pointer.*
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.*
import coil.compose.AsyncImage
import kotlinx.coroutines.*
import org.json.JSONObject

@Composable
fun Heading(vm: MusicModel, title: String, back: Boolean = false) {
    PageHeading(title, back, { vm.pages.removeAt(vm.pages.lastIndex) }, { vm.showAccount() })
}

@Composable
fun PageHeading(title: String, back: Boolean, onBack: () -> Unit, account: () -> Unit) {
    Row(
        Modifier.fillMaxWidth()
            .padding(start = if (back) 2.dp else 21.dp, end = 12.dp, top = 14.dp, bottom = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (back) Btn(Icons.Rounded.ChevronLeft, "返回", 30) { onBack() }
        Text(
            title,
            Modifier.weight(1f),
            fontWeight = FontWeight.Bold,
            fontSize = if (back) 22.sp else 34.sp,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        if (!back)
            Box(
                Modifier.size(48.dp).pressable(CircleShape, scale = 1.07f, action = account),
                contentAlignment = Alignment.Center,
            ) {
                DemoLogo(38.dp, "账号")
            }
    }
}

@Composable
fun DemoLogo(size: Dp, description: String? = null) {
    Image(
        androidx.compose.ui.res.painterResource(R.drawable.icon_foreground),
        description,
        Modifier.size(size)
            .clip(CircleShape)
            .background(androidx.compose.ui.res.colorResource(R.color.icon_background))
            .scale(1.42f),
        contentScale = ContentScale.Crop,
    )
}

@Composable
fun Section(name: String) {
    Text(
        name,
        fontWeight = FontWeight.Bold,
        fontSize = 21.sp,
        modifier = Modifier.padding(start = 21.dp, top = 20.dp, bottom = 12.dp),
    )
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun TrackRow(vm: MusicModel, s: Song, tap: () -> Unit) {
    var x by remember { mutableFloatStateOf(0f) }
    Row(
        Modifier.fillMaxWidth()
            .padding(horizontal = 8.dp)
            .offset { IntOffset(x.toInt(), 0) }
            .pressable(longPress = { vm.options(s) }, action = tap)
            .pointerInput(s.id) {
                detectHorizontalDragGestures(
                    onDragEnd = {
                        if (x < -55.dp.toPx()) {
                            vm.enqueue(s)
                        }
                        x = 0f
                    },
                    onDragCancel = { x = 0f },
                ) { _, dx ->
                    x = (x + dx).coerceIn(-90.dp.toPx(), 0f)
                }
            }
            .padding(start = 11.dp, top = 7.dp, bottom = 7.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Cover(s.cover, Modifier.size(50.dp), 9)
        Label(s.name, s.artists, Modifier.weight(1f).padding(horizontal = 12.dp))
        SourceIcon(provider(s.id))
        Btn(Icons.Rounded.MoreHoriz, "歌曲选项", 21, Soft) { vm.options(s) }
    }
}

fun LazyListScope.tracks(vm: MusicModel, list: List<Song>) {
    itemsIndexed(list) { i, s -> TrackRow(vm, s) { vm.play(list, i) } }
}

fun JSONObject.page() =
    Page(
        str("name"),
        songs("songs"),
        str("cover").ifBlank { songs("songs").firstOrNull()?.cover.orEmpty() },
        playlist = optInt("id"),
    )

@Composable
fun Home(vm: MusicModel) {
    val recent =
        if (vm.user.isBlank()) Playback.guest.collectAsState().value
        else vm.library.songs("history")
    val guest = vm.user.isEmpty() || (recent.isEmpty() && vm.library.rows("playlists").isEmpty())
    val now = vm.track ?: recent.firstOrNull() ?: vm.picks.firstOrNull()?.takeIf { guest }
    val playlists = vm.playlists
    HomeFeed(
        now,
        recent,
        playlists.map { it.page() },
        guest,
        vm.playing,
        account = { vm.showAccount() },
        resume = {
            if (vm.track != null) vm.full = true
            else vm.play(if (recent.isEmpty()) vm.picks else recent)
        },
        toggle = {
            if (vm.track != null) vm.toggle()
            else vm.play(if (recent.isEmpty()) vm.picks else recent, expand = false)
        },
        playRecent = { vm.play(recent, it) },
        showPlaylist = { vm.pages.add(it) },
        manage = vm::manage,
    ) {
        if (vm.picks.isEmpty()) item { Skeleton() }
        else {
            item { Section("日语热门") }
            itemsIndexed(vm.picks) { i, s ->
                if (s.id != now?.id) TrackRow(vm, s) { vm.play(vm.picks, i) }
            }
        }
    }
}

@Composable
fun CurrentTrackCard(
    song: Song,
    guest: Boolean,
    playing: Boolean,
    open: () -> Unit,
    toggle: () -> Unit,
) {
    Box(
        Modifier.padding(horizontal = 19.dp)
            .fillMaxWidth()
            .height(if (guest) 268.dp else 240.dp)
            .clip(RoundedCornerShape(22.dp))
    ) {
        Box(Modifier.matchParentSize().pressable(RoundedCornerShape(22.dp), action = open)) {
            LocalArtwork.current(song.cover)
            Box(
                Modifier.matchParentSize()
                    .background(Brush.verticalGradient(listOf(Color.Transparent, Ink.copy(.88f))))
            )
            if (!guest)
                Text(if (playing) "正在播放" else "继续播放", Modifier.padding(18.dp), fontSize = 14.sp)
            Label(
                song.name,
                song.artists,
                Modifier.align(Alignment.BottomStart)
                    .padding(start = 18.dp, end = 76.dp, bottom = 18.dp),
                23,
            )
        }
        Box(Modifier.align(Alignment.BottomEnd).padding(16.dp).background(White, CircleShape)) {
            PlayerAction(
                if (playing) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                if (playing) "暂停" else "播放",
                28,
                PlaybackMotion.Toggle,
                Ink,
                toggle,
            )
        }
    }
}

private fun <T> LazyListScope.coverGrid(entries: List<T>, tile: @Composable RowScope.(T) -> Unit) {
    items((entries.size + 1) / 2) { row ->
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 6.dp),
            Arrangement.spacedBy(14.dp),
        ) {
            tile(entries[row * 2])
            if (row * 2 + 1 < entries.size) tile(entries[row * 2 + 1])
            else Spacer(Modifier.weight(1f))
        }
    }
}

@Composable
private fun RowScope.GridCover(
    cover: String,
    title: String,
    subtitle: String,
    hold: (() -> Unit)? = null,
    portrait: Boolean = false,
    open: () -> Unit,
) {
    Column(Modifier.weight(1f).pressable(clipContent = false, longPress = hold, action = open)) {
        val art = Modifier.fillMaxWidth().aspectRatio(1f)
        if (portrait) ArtistPortrait(cover, art) else Cover(cover, art)
        Label(title, subtitle, Modifier.padding(top = 8.dp))
    }
}

@Composable
fun HomeFeed(
    now: Song?,
    recent: List<Song>,
    playlists: List<Page>,
    guest: Boolean,
    playing: Boolean,
    account: () -> Unit,
    resume: () -> Unit,
    playRecent: (Int) -> Unit,
    showPlaylist: (Page) -> Unit,
    toggle: () -> Unit,
    manage: ((Page) -> Unit)? = null,
    empty: LazyListScope.() -> Unit,
) {
    LazyColumn(
        Modifier.fillMaxSize(),
        state = dockListState(),
        contentPadding = DockPadding.current,
    ) {
        item { PageHeading("首页", false, {}, account) }
        if (now != null) item { CurrentTrackCard(now, guest, playing, resume, toggle) }
        if (recent.isNotEmpty())
            item {
                Section("最近播放")
                LazyRow(
                    contentPadding = PaddingValues(horizontal = 19.dp),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    itemsIndexed(recent) { i, s ->
                        Column(
                            Modifier.width(132.dp).pressable(clipContent = false) { playRecent(i) }
                        ) {
                            Cover(s.cover, Modifier.size(132.dp), 15)
                            Label(s.name, s.artists, Modifier.padding(top = 8.dp), 15)
                        }
                    }
                }
            }
        if (playlists.isNotEmpty()) {
            item { Section("我的歌单") }
            coverGrid(playlists) { page ->
                GridCover(page.cover, page.title, "", manage?.let { open -> { open(page) } }) {
                    showPlaylist(page)
                }
            }
        }
        if (guest) empty()
    }
}

@Composable
fun Skeleton() {
    repeat(5) {
        Box(
            Modifier.padding(horizontal = 20.dp, vertical = 7.dp)
                .fillMaxWidth()
                .height(54.dp)
                .background(White.copy(.06f), RoundedCornerShape(14.dp))
        )
    }
}

@Composable
fun Library(vm: MusicModel) {
    val favorites = vm.library.songs("favorites")
    val history =
        if (vm.user.isBlank()) Playback.guest.collectAsState().value
        else vm.library.songs("history")
    val all = remember(vm.library) { vm.library.savedTracks() }
    LazyColumn(
        Modifier.fillMaxSize(),
        state = dockListState(),
        contentPadding = DockPadding.current,
    ) {
        item { Heading(vm, "曲库") }
        if (vm.user.isEmpty()) {
            item { Choice("登录后同步曲库", icon = Icons.Rounded.Person) { vm.showAccount() } }
            item {
                Choice("最近播放", icon = Icons.Rounded.History) {
                    vm.pages.add(Page("最近播放", history, isHistory = true))
                }
            }
            item { Choice("去搜索音乐", icon = Icons.Rounded.Search) { vm.tab = 2 } }
        } else {
            item {
                Column(
                    Modifier.padding(horizontal = 18.dp)
                        .clip(RoundedCornerShape(23.dp))
                        .background(White.copy(.064f))
                        .padding(5.dp)
                ) {
                    LibraryLink("喜爱的歌曲", Icons.Rounded.Favorite) {
                        vm.pages.add(Page("喜爱的歌曲", favorites))
                    }
                    LibraryLink("最近播放", Icons.Rounded.History) {
                        vm.pages.add(Page("最近播放", history, isHistory = true))
                    }
                    LibraryLink("歌手", Icons.Rounded.Mic) {
                        vm.pages.add(Page("歌手", emptyList(), directory = LibraryDirectory.Artists))
                    }
                    LibraryLink("专辑", Icons.Rounded.Album) {
                        vm.pages.add(Page("专辑", emptyList(), directory = LibraryDirectory.Albums))
                    }
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Section("我的歌单")
                    Spacer(Modifier.weight(1f))
                    Btn(Icons.AutoMirrored.Rounded.Sort, "歌单排序") { vm.sheet = "歌单排序" }
                    Btn(Icons.Rounded.Add, "新建歌单") { vm.sheet = "新建歌单" }
                }
            }
            items(vm.playlists, key = { it.optInt("id") }) { entry ->
                val page = entry.page()
                Row(
                    Modifier.fillMaxWidth()
                        .pressable(longPress = { vm.manage(page) }) { vm.pages.add(page) }
                        .padding(horizontal = 18.dp, vertical = 7.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Cover(page.cover, Modifier.size(58.dp))
                    Label(
                        page.title,
                        "${page.songs.size} 首",
                        Modifier.padding(start = 14.dp).weight(1f),
                    )
                    if (page.playlist in vm.pins)
                        Icon(Icons.Rounded.PushPin, "已置顶", Modifier.size(18.dp), tint = Soft)
                }
            }
            if (all.isEmpty()) item { Choice("去搜索音乐", icon = Icons.Rounded.Search) { vm.tab = 2 } }
        }
    }
}

@Composable
fun Links(vm: MusicModel, links: List<Link>, artist: Boolean) {
    LazyRow(
        contentPadding = PaddingValues(horizontal = 18.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        items(links) { a ->
            Column(
                Modifier.width(106.dp).pressable(clipContent = false) {
                    vm.detail((if (artist) "artist/" else "album/") + enc(a.id), a.name)
                }
            ) {
                Cover(a.image, Modifier.size(106.dp), if (artist) 53 else 12)
                Label(a.name, provider(a.id).label, Modifier.padding(top = 7.dp), 14)
            }
        }
    }
}

internal enum class Source(val code: String, val label: String) {
    All("all", "全部"),
    Net("netease", "网易云"),
    QQ("qq", "QQ 音乐");

    fun accepts(song: Song) = this == All || provider(song.id) == this
}

private fun provider(id: String) = if (id.startsWith("qq:")) Source.QQ else Source.Net

@Composable
private fun SourceBar(value: Source, all: Boolean = true, select: (Source) -> Unit) {
    Row(
        Modifier.fillMaxWidth()
            .padding(horizontal = 18.dp, vertical = 6.dp)
            .background(White.copy(.06f), CircleShape)
            .padding(3.dp)
    ) {
        Source.entries
            .filter { all || it != Source.All }
            .forEach { option ->
                val active = option == value
                val tint by
                    animateColorAsState(White.copy(if (active) .16f else 0f), label = "source")
                Box(
                    Modifier.weight(1f).height(44.dp).background(tint, CircleShape).pressable(
                        CircleShape
                    ) {
                        if (!active) select(option)
                    },
                    contentAlignment = Alignment.Center,
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        SourceIcon(option)
                        Text(
                            option.label,
                            color = if (active) White else Soft,
                            fontSize = 14.sp,
                            fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                        )
                    }
                }
            }
    }
}

@Composable
private fun OtherCatalog(vm: MusicModel, page: Page, source: Source) {
    val artist = page.path.startsWith("artist/")
    var matches by remember(page.path, source) { mutableStateOf<List<Link>?>(null) }
    var failed by remember(page.path, source) { mutableStateOf(false) }
    LaunchedEffect(page.path, source) {
        try {
            val data =
                vm.api.call(
                    "search?keyword=" + enc(page.title) + "&source=" + source.code + "&limit=6"
                )
            matches =
                data
                    .rows(if (artist) "artists" else "albums")
                    .map { it.link() }
                    .filter { it.id.isNotBlank() && provider(it.id) == source }
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            failed = true
        }
    }
    when {
        failed -> Text("音源暂不可用", Modifier.padding(20.dp), color = Soft)
        matches == null -> Skeleton()
        matches.isNullOrEmpty() -> Text("未找到匹配结果", Modifier.padding(20.dp), color = Soft)
        else -> Links(vm, matches.orEmpty(), artist)
    }
}

@Composable
fun Search(vm: MusicModel) {
    val source = vm.searchSource
    val focus = LocalFocusManager.current
    val q = vm.query.trim()
    val kind = vm.searchKind
    val currentScope = source.code + ":" + q
    if (vm.searchScope != currentScope) {
        vm.searchCache.clear()
        vm.searchScope = currentScope
    }
    val buckets = vm.searchCache
    val bucket = buckets.getOrPut(kind) { SearchBucket() }
    LaunchedEffect(bucket, bucket.request, bucket.retry) {
        if (q.isEmpty() || bucket.request <= bucket.loaded) return@LaunchedEffect
        bucket.loading = true
        bucket.error = false
        try {
            if (bucket.loaded == 0) delay(300)
            val data =
                vm.api.call(
                    "search?keyword=" +
                        enc(q) +
                        "&source=" +
                        source.code +
                        "&page=" +
                        bucket.request +
                        "&type=" +
                        kind +
                        "&limit=" +
                        if (kind == "all") 16 else 20
                )
            bucket.add(data)
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            bucket.error = true
        } finally {
            bucket.loading = false
        }
    }
    Column {
        Heading(vm, "搜索")
        TextField(
            vm.query,
            { vm.query = it },
            Modifier.fillMaxWidth().padding(horizontal = 16.dp),
            singleLine = true,
            shape = CircleShape,
            colors =
                TextFieldDefaults.colors(
                    focusedContainerColor = White.copy(.14f),
                    unfocusedContainerColor = White.copy(.085f),
                    focusedIndicatorColor = Color.Transparent,
                    unfocusedIndicatorColor = Color.Transparent,
                ),
            placeholder = { Text("歌曲、歌手或专辑") },
            leadingIcon = { Icon(Icons.Rounded.Search, null) },
            trailingIcon = { if (q.isNotEmpty()) Btn(Icons.Rounded.Close, "清空") { vm.query = "" } },
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            keyboardActions =
                KeyboardActions(
                    onSearch = {
                        if (q.isNotEmpty()) {
                            vm.searches = (listOf(q) + vm.searches).distinct().take(12)
                            vm.prefs
                                .edit()
                                .putString("search", vm.searches.joinToString("\n"))
                                .apply()
                        }
                        focus.clearFocus()
                    }
                ),
        )
        SourceBar(source) { vm.searchSource = it }
        if (q.isNotEmpty())
            Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
                searchKinds.forEach { (id, label) ->
                    TextButton(
                        onClick = { vm.searchKind = id },
                        modifier = Modifier.weight(1f),
                        contentPadding = PaddingValues(0.dp),
                    ) {
                        Text(
                            label,
                            color = if (kind == id) White else Soft,
                            fontWeight = if (kind == id) FontWeight.Bold else FontWeight.Normal,
                        )
                    }
                }
            }
        val searchList = dockListState()
        LaunchedEffect(q, source, kind) {
            if (vm.lastSearchView != currentScope + ":" + kind) searchList.scrollToItem(0)
            vm.lastSearchView = currentScope + ":" + kind
        }
        LazyColumn(state = searchList, contentPadding = DockPadding.current) {
            if (q.isBlank()) {
                if (vm.searches.isNotEmpty()) item { Section("最近搜索") }
                items(vm.searches) { Choice(it, icon = Icons.Rounded.History) { vm.query = it } }
            } else {
                if (kind == "all") {
                    for ((id, links) in
                        listOf("artist" to bucket.artists, "album" to bucket.albums)) {
                        if (links.isNotEmpty())
                            item {
                                Choice(
                                    searchKinds.getValue(id),
                                    icon = Icons.Rounded.ChevronRight,
                                ) {
                                    vm.searchKind = id
                                }
                                Links(vm, links, id == "artist")
                            }
                    }
                    if (bucket.songs.isNotEmpty())
                        item {
                            Choice("单曲", icon = Icons.Rounded.ChevronRight) {
                                vm.searchKind = "song"
                            }
                        }
                }
                if (kind == "artist" || kind == "album") {
                    val artist = kind == "artist"
                    items(if (artist) bucket.artists else bucket.albums) { link ->
                        Row(
                            Modifier.fillMaxWidth()
                                .pressable {
                                    vm.detail(
                                        (if (artist) "artist/" else "album/") + enc(link.id),
                                        link.name,
                                    )
                                }
                                .padding(horizontal = 18.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Cover(link.image, Modifier.size(54.dp), if (artist) 27 else 10)
                            Label(
                                link.name,
                                link.byline,
                                Modifier.padding(horizontal = 12.dp).weight(1f),
                            )
                            SourceIcon(provider(link.id))
                        }
                    }
                } else tracks(vm, bucket.songs)
                when {
                    bucket.loading -> item { Skeleton() }
                    bucket.error ->
                        item {
                            Choice("加载失败，点击重试") {
                                bucket.request = bucket.loaded + 1
                                bucket.error = false
                                bucket.retry++
                            }
                        }
                    bucket.empty -> item { Text("暂无匹配结果", Modifier.padding(20.dp), color = Soft) }
                    bucket.more -> item { Choice("显示更多") { bucket.request = bucket.loaded + 1 } }
                }
            }
        }
    }
}

@Composable
private fun ArtistPortrait(url: String, modifier: Modifier) {
    Box(
        modifier.clip(CircleShape).background(White.copy(.07f)),
        contentAlignment = Alignment.Center,
    ) {
        Icon(Icons.Rounded.Person, null, Modifier.fillMaxSize(.45f), tint = White.copy(.35f))
        if (url.isNotBlank()) LocalArtwork.current(url)
    }
}

@Composable
private fun LibraryIndex(vm: MusicModel, page: Page, kind: LibraryDirectory) {
    val entries = remember(vm.library, kind) { savedGroups(vm.library.savedTracks(), kind) }
    DirectoryGrid(
        page.title,
        entries,
        { vm.pages.removeLastOrNull() },
        { vm.catalog.lookup(it, false) },
        cached = vm.catalog::peek,
    ) { group, cover ->
        vm.pages.add(Page(group.link.name, group.tracks, cover, group = group))
    }
}

@Composable
internal fun DirectoryGrid(
    title: String,
    entries: List<LibraryGroup>,
    back: () -> Unit,
    load: suspend (LibraryGroup) -> CatalogInfo,
    cached: (LibraryGroup) -> CatalogInfo? = { null },
    open: (LibraryGroup, String) -> Unit,
) {
    val state = dockListState()
    val focus = remember { FocusRequester() }
    var requestInput by remember { mutableStateOf(false) }
    val manager = LocalFocusManager.current
    var search by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf(false) }
    var query by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf("") }
    var source by
        androidx.compose.runtime.saveable.rememberSaveable(title) { mutableStateOf(Source.All) }
    val sourced =
        remember(entries, source) {
            if (source == Source.All || entries.isEmpty()) entries
            else
                savedGroups(
                    entries.flatMap { it.tracks }.filter(source::accepts),
                    if (entries.first().artists) LibraryDirectory.Artists
                    else LibraryDirectory.Albums,
                )
        }
    val filtered =
        remember(sourced, query) {
            if (query.isBlank()) sourced else sourced.filter { it.matches(query) }
        }
    val scope = rememberCoroutineScope()
    fun close() {
        manager.clearFocus()
        query = ""
        search = false
    }
    androidx.activity.compose.BackHandler(search) { close() }
    Column(Modifier.fillMaxSize()) {
        Row(
            Modifier.fillMaxWidth().padding(end = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(Modifier.weight(1f)) { PageHeading(title, true, back, {}) }
            Btn(
                if (search) Icons.Rounded.Close else Icons.Rounded.Search,
                if (search) "收起搜索" else "搜索" + title,
            ) {
                if (search) close()
                else {
                    requestInput = true
                    search = true
                }
            }
        }
        androidx.compose.animation.AnimatedVisibility(
            search,
            enter = fadeIn(spring()) + expandVertically(spring()),
            exit = fadeOut(spring()) + shrinkVertically(spring()),
        ) {
            LaunchedEffect(requestInput) {
                if (requestInput) {
                    focus.requestFocus()
                    requestInput = false
                }
            }
            TextField(
                query,
                {
                    query = it
                    scope.launch { state.scrollToItem(0) }
                },
                Modifier.fillMaxWidth()
                    .padding(horizontal = 18.dp)
                    .padding(bottom = 12.dp)
                    .focusRequester(focus),
                singleLine = true,
                shape = CircleShape,
                placeholder = { Text("搜索曲库中的" + title) },
                leadingIcon = { Icon(Icons.Rounded.Search, null) },
                trailingIcon = {
                    if (query.isNotEmpty()) Btn(Icons.Rounded.Close, "清空") { query = "" }
                },
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                keyboardActions = KeyboardActions(onSearch = { manager.clearFocus() }),
                colors =
                    TextFieldDefaults.colors(
                        focusedContainerColor = White.copy(.1f),
                        unfocusedContainerColor = White.copy(.075f),
                        focusedIndicatorColor = Color.Transparent,
                        unfocusedIndicatorColor = Color.Transparent,
                    ),
            )
        }
        SourceBar(source) {
            source = it
            scope.launch { state.scrollToItem(0) }
        }
        LazyColumn(state = state, contentPadding = DockPadding.current) {
            if (filtered.isEmpty())
                item {
                    Text(
                        (if (query.isBlank()) "暂无" else "未找到匹配的") + title,
                        Modifier.padding(22.dp),
                        color = Soft,
                    )
                }
            coverGrid(filtered) { group ->
                key(group.key) {
                    val meta by
                        produceState(cached(group) ?: CatalogInfo(group.link), group) {
                            value = load(group)
                        }
                    GridCover(
                        meta.link.image,
                        group.link.name,
                        if (source == Source.All)
                            group.tracks
                                .map { provider(it.id).label }
                                .distinct()
                                .joinToString(" / ") + " · " + group.byline
                        else group.byline,
                        portrait = group.artists,
                    ) {
                        manager.clearFocus()
                        open(group.copy(sourceFilter = source.code), meta.link.image)
                    }
                }
            }
        }
    }
}

@Composable
fun Detail(vm: MusicModel, original: Page) {
    if (original.directory != null) {
        LibraryIndex(vm, original, original.directory)
        return
    }
    val initialGroup = original.group
    val online =
        initialGroup == null &&
            (original.path.startsWith("artist/") || original.path.startsWith("album/"))
    val originalSource = provider(android.net.Uri.decode(original.path.substringAfter("/")))
    var source by
        androidx.compose.runtime.saveable.rememberSaveable(original.title, original.path) {
            mutableStateOf(
                if (online) originalSource
                else
                    Source.entries.firstOrNull { it.code == initialGroup?.sourceFilter }
                        ?: Source.All
            )
        }
    val group = initialGroup
    val page =
        if (group != null) {
            val current =
                remember(vm.library, group, source) {
                    savedGroups(
                            vm.library.savedTracks().filter(source::accepts),
                            if (group.artists) LibraryDirectory.Artists else LibraryDirectory.Albums,
                        )
                        .firstOrNull { it.key == group.key }
                }
            val info by
                key(current) {
                    produceState(CatalogInfo(current?.link ?: group.link)) {
                        if (current != null) value = vm.catalog.lookup(current, true)
                    }
                }
            val lines =
                listOf(if (group.artists) "" else info.subtitle.ifBlank { group.byline }, info.bio)
                    .filter { it.isNotBlank() }
            original.copy(
                songs = current?.tracks.orEmpty(),
                cover = info.link.image.ifBlank { original.cover },
                path =
                    if (current != null && group.artists && info.link.id.isNotBlank())
                        "artist/" + enc(info.link.id)
                    else "",
                info = lines.joinToString("\n"),
            )
        } else original
    val songs =
        if (page.isHistory) {
            if (vm.user.isEmpty()) Playback.guest.collectAsState().value
            else vm.library.songs("history")
        } else if (page.playlist != 0)
            vm.library
                .rows("playlists")
                .firstOrNull { it.optInt("id") == page.playlist }
                ?.songs("songs") ?: page.songs
        else page.songs
    var showHidden by remember(page.playlist) { mutableStateOf(false) }
    var expanded by remember { mutableStateOf(false) }
    LazyColumn(state = dockListState(), contentPadding = DockPadding.current) {
        item {
            Heading(vm, page.title, true)
            if (page.isHistory && songs.isNotEmpty())
                Choice("清空历史", icon = Icons.Rounded.DeleteOutline) { vm.sheet = "清空历史" }
            if (online || group != null) SourceBar(source, !online) { source = it }
            if (online && source != originalSource) {
                OtherCatalog(vm, page, source)
                return@item
            }
            val cover =
                if (group?.artists == true) page.cover
                else page.cover.ifEmpty { songs.firstOrNull()?.cover.orEmpty() }
            if (cover.isNotBlank() || group?.artists == true)
                Box(Modifier.fillMaxWidth().height(218.dp), contentAlignment = Alignment.Center) {
                    AsyncImage(
                        coverUrl(cover),
                        null,
                        Modifier.fillMaxSize().blur(54.dp).alpha(.22f),
                        contentScale = ContentScale.Crop,
                    )
                    if (group?.artists == true) ArtistPortrait(cover, Modifier.size(180.dp))
                    else Cover(cover, Modifier.size(196.dp), 16)
                }
            if (group?.artists == true && songs.isNotEmpty()) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Center) {
                    Row(
                        Modifier.padding(top = 4.dp)
                            .background(White.copy(.09f), CircleShape)
                            .pressable(CircleShape) {
                                if (page.path.isNotBlank())
                                    vm.detail(
                                        page.path,
                                        page.title,
                                        vm.catalog.artistPage(
                                            android.net.Uri.decode(
                                                page.path.removePrefix("artist/")
                                            )
                                        ),
                                    )
                                else
                                    vm.task {
                                        val link = vm.catalog.lookup(group, true).link
                                        if (vm.pages.lastOrNull() == original) {
                                            if (link.id.isBlank()) vm.message = "暂时找不到该歌手的资料"
                                            else
                                                vm.detail(
                                                    "artist/" + enc(link.id),
                                                    page.title,
                                                    vm.catalog.artistPage(link.id),
                                                )
                                        }
                                    }
                            }
                            .padding(horizontal = 16.dp)
                            .height(44.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("歌手详情", fontSize = 15.sp, fontWeight = FontWeight.Medium)
                        Icon(Icons.Rounded.ChevronRight, null, Modifier.size(19.dp), tint = Soft)
                    }
                }
            }
            if (page.info.isNotBlank())
                Text(
                    page.info,
                    Modifier.pressable { expanded = !expanded }.padding(18.dp),
                    color = Soft,
                    maxLines = if (expanded) 100 else 3,
                    overflow = TextOverflow.Ellipsis,
                )
            if (songs.isNotEmpty())
                Row(Modifier.fillMaxWidth().padding(15.dp), Arrangement.spacedBy(10.dp)) {
                    listOf("播放", "随机播放").forEachIndexed { i, t ->
                        Row(
                            Modifier.weight(1f)
                                .height(48.dp)
                                .background(White.copy(.11f), CircleShape)
                                .pressable(CircleShape) {
                                    vm.play(
                                        songs,
                                        if (i == 0) 0 else songs.indices.random(),
                                        i != 0,
                                    )
                                },
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center,
                        ) {
                            Icon(
                                if (i == 0) Icons.Rounded.PlayArrow else Icons.Rounded.Shuffle,
                                null,
                                Modifier.size(22.dp),
                            )
                            Spacer(Modifier.width(6.dp))
                            Text(t, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            if (page.albums.isNotEmpty()) {
                Section("专辑")
                Links(vm, page.albums, false)
                if (page.next >= 0)
                    Choice("更多专辑") {
                        vm.task {
                            val more = vm.api.call(page.path + "?offset=" + page.next)
                            if (vm.pages.lastOrNull() == page)
                                vm.pages[vm.pages.lastIndex] =
                                    page.copy(
                                        albums =
                                            page.albums + more.rows("albums").map { it.link() },
                                        next = more.optInt("nextAlbumOffset", -1),
                                    )
                        }
                    }
            }
            if (group != null && songs.isNotEmpty()) Section("曲库歌曲 · ${songs.size}")
            if (songs.isEmpty()) Text("暂无歌曲", Modifier.padding(20.dp), color = Soft)
        }
        if (page.playlist > 0) {
            val hidden =
                vm.library
                    .rows("playlists")
                    .firstOrNull { it.optInt("id") == page.playlist }
                    ?.songs("hiddenSongs")
                    .orEmpty()
            if (hidden.isNotEmpty()) {
                item {
                    Choice(
                        "已隐藏 · " + hidden.size,
                        icon =
                            if (showHidden) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                    ) {
                        showHidden = !showHidden
                    }
                    if (showHidden)
                        Choice("全部恢复", icon = Icons.Rounded.Restore) {
                            vm.update(
                                "playlists/${page.playlist}/songs?restoreAll=true",
                                json(),
                                "PATCH",
                            )
                        }
                }
                if (showHidden)
                    items(hidden) { song ->
                        Choice(song.name + " · " + song.artists, icon = Icons.Rounded.Restore) {
                            vm.update(
                                "playlists/${page.playlist}/songs?songId=" + enc(song.id),
                                json(),
                                "PATCH",
                            )
                        }
                    }
            }
        }
        if (!online || source == originalSource) tracks(vm, songs)
    }
}

@Composable
private fun LibraryLink(
    title: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    tap: () -> Unit,
) {
    Row(
        Modifier.fillMaxWidth()
            .pressable(action = tap)
            .padding(horizontal = 12.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(15.dp),
    ) {
        Icon(icon, null, tint = Accent, modifier = Modifier.size(23.dp))
        Text(title, Modifier.weight(1f), fontWeight = FontWeight.Medium, fontSize = 17.sp)
        Icon(Icons.Rounded.ChevronRight, null, Modifier.size(20.dp), tint = White.copy(.42f))
    }
}

@Composable
private fun SourceIcon(source: Source) {
    val icon =
        when (source) {
            Source.Net -> R.drawable.source_netease
            Source.QQ -> R.drawable.source_qq
            Source.All -> R.drawable.source_vinyl
        }
    Image(androidx.compose.ui.res.painterResource(icon), source.label, Modifier.size(17.dp))
}
