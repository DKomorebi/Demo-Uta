package cn.anistart.uta

import android.util.Base64
import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.shape.*
import androidx.compose.foundation.text.KeyboardOptions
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.*
import coil.compose.AsyncImage
import kotlinx.coroutines.*

@Composable
fun SongActions(vm: MusicModel) {
    val s = vm.selected

    if (s != null) {
        Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
            Cover(s.cover, Modifier.size(54.dp))
            Label(s.name, s.artists, Modifier.padding(start = 14.dp))
        }
        if (vm.full) Choice("播放背景", icon = Icons.Rounded.Palette) { vm.sheet = "播放背景" }
        val liked = vm.library.songs("favorites").any { it.id == s.id }
        Choice(if (liked) "取消喜爱" else "喜爱", icon = Icons.Rounded.FavoriteBorder) {
            vm.sheet = ""
            vm.favorite(s)
        }
        Choice("下一首播放", icon = Icons.Rounded.SkipNext) { vm.enqueue(s, true) }
        Choice("加入队列", icon = Icons.AutoMirrored.Rounded.QueueMusic) { vm.enqueue(s) }
        Choice("加入歌单", icon = Icons.AutoMirrored.Rounded.PlaylistAdd) {
            vm.sheet = if (vm.user.isEmpty()) "账号" else "加入歌单"
        }
        Choice("查看歌手", icon = Icons.Rounded.Person) { vm.artist(s) }
        if (s.album.isNotEmpty())
            Choice("查看专辑", icon = Icons.Rounded.Album) {
                if (s.albumId.isNotBlank()) vm.detail("album/" + enc(s.albumId), s.album)
                else {
                    vm.query = s.album
                    vm.sheet = ""
                    vm.full = false
                    vm.pages.clear()
                    vm.tab = 2
                }
            }
        val id = vm.pages.lastOrNull()?.playlist ?: 0
        if (id != 0 && !vm.full)
            Choice("移出歌单", icon = Icons.Rounded.RemoveCircleOutline) {
                vm.update("playlists/$id/songs?songId=" + enc(s.id), method = "DELETE") {
                    vm.sheet = ""
                }
            }
    }
}

@Composable
fun PanelContent(vm: MusicModel, key: String) {
    val s = vm.selected
    when (key) {
        "歌单排序" -> {
            Section(key)
            orders.forEach { (id, name) -> Choice(name, vm.order == id) { vm.sortLists(id) } }
        }
        "播放背景" -> {
            Section(key)
            listOf("沉浸", "柔和", "专注").forEachIndexed { i, name ->
                Choice(name, vm.background == i) {
                    vm.background = i
                    vm.prefs.edit().putInt("background", i).apply()
                    vm.sheet = ""
                }
            }
        }
        "修改用户名",
        "修改密码" -> EditAccount(vm, key)
        "解绑音源",
        "清空历史" -> ConfirmChange(vm, key)
        "退出确认" -> {
            Section("退出当前账号？")
            Text("将停止当前播放，云端曲库会保留。", color = Soft)
            Choice("确认退出", icon = Icons.Rounded.Logout) {
                vm.sheet = ""
                vm.task {
                    vm.api.call("auth/logout", json())
                    vm.api.logout()
                    vm.pages.clear()
                    vm.player?.clearMediaItems()
                    vm.library = json()
                    vm.searchCache.clear()
                    vm.screen = ""
                    vm.refresh()
                }
            }
        }
        "应用更新" -> UpdatePanel(vm)
        "重命名",
        "删除歌单" -> vm.managed?.let { PlaylistEditor(vm, it, key == "删除歌单") }
        "加入歌单" -> {
            Choice("新建歌单", icon = Icons.Rounded.Add) { vm.sheet = "新建并加入" }
            vm.playlists.forEach { p ->
                Choice(p.str("name")) {
                    vm.update("playlists/" + p.optInt("id") + "/songs", s?.body()) { vm.sheet = "" }
                }
            }
        }
        "新建歌单",
        "新建并加入" -> {
            var name by remember { mutableStateOf("") }
            var busy by remember { mutableStateOf(false) }
            Section("新建歌单")
            Field("歌单名称", name) { if (it.length <= 40) name = it }
            Button(
                onClick = {
                    busy = true
                    vm.task {
                        try {
                            val response = vm.api.call("playlists", json("name" to name.trim()))
                            if (vm.sheet == key) vm.sheet = ""
                            try {
                                if (key == "新建并加入" && s != null) {
                                    val id = response.getJSONObject("item").getInt("id")
                                    vm.api.call("playlists/$id/songs", s.body())
                                }
                            } finally {
                                vm.refresh()
                            }
                        } finally {
                            busy = false
                        }
                    }
                },
                enabled = !busy && name.isNotBlank(),
                modifier = Modifier.fillMaxWidth().padding(top = 14.dp).height(50.dp),
                colors = ButtonDefaults.buttonColors(containerColor = White, contentColor = Ink),
            ) {
                Text(if (busy) "创建中" else if (key == "新建并加入") "创建并加入" else "创建")
            }
        }
        "音源与同步" -> Sources(vm)
        "qq",
        "netease" -> QR(vm, key)
        else -> {
            if (vm.user.isBlank() || key == "注册" || key == "重置密码") {
                Auth(vm, key)
            } else {
                Profile(
                    vm.user,
                    vm.library.rows("favorites").size,
                    vm.library.rows("playlists").size,
                    vm.library.rows("platforms").size,
                    { vm.sheet = "音源与同步" },
                    vm.updates,
                    edit = { vm.sheet = it },
                ) {
                    vm.task {
                        vm.api.call("auth/logout", json())
                        vm.api.logout()
                        vm.pages.clear()
                        vm.sheet = ""
                        vm.player?.clearMediaItems()
                        vm.refresh()
                    }
                }
            }
        }
    }
}

@Composable
fun Field(label: String, value: String, secret: Boolean = false, change: (String) -> Unit) {
    var show by remember { mutableStateOf(false) }
    TextField(
        value,
        change,
        Modifier.fillMaxWidth().padding(vertical = 4.dp),
        singleLine = true,
        placeholder = { Text(label, color = Soft) },
        colors =
            TextFieldDefaults.colors(
                focusedContainerColor = White.copy(.12f),
                unfocusedContainerColor = White.copy(.075f),
                focusedIndicatorColor = Color.Transparent,
                unfocusedIndicatorColor = Color.Transparent,
            ),
        keyboardOptions =
            KeyboardOptions(
                keyboardType =
                    if (secret) KeyboardType.Password
                    else if (label == "验证码") KeyboardType.Number else KeyboardType.Text,
                autoCorrectEnabled = false,
                imeAction = ImeAction.Next,
            ),
        trailingIcon =
            if (!secret) null
            else {
                {
                    Btn(
                        if (show) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility,
                        if (show) "隐藏密码" else "显示密码",
                        20,
                        Soft,
                    ) {
                        show = !show
                    }
                }
            },
        shape = RoundedCornerShape(16.dp),
        visualTransformation =
            if (secret && !show) PasswordVisualTransformation() else VisualTransformation.None,
    )
}

@Composable
fun Auth(vm: MusicModel, page: String) {
    AuthForm(
        page,
        { vm.message = it },
        { vm.sheet = it },
        { email, path ->
            vm.task {
                vm.message =
                    vm.api
                        .call("auth/code", json("email" to email, "purpose" to path))
                        .str("message")
            }
        },
    ) { path, account, email, password, confirm, code, finish ->
        vm.task {
            try {
                val result =
                    vm.api.call(
                        "auth/$path",
                        json(
                            "account" to account,
                            "username" to account,
                            "email" to email,
                            "password" to password,
                            "confirmPassword" to confirm,
                            "code" to code,
                        ),
                    )
                if (path == "reset") {
                    vm.sheet = "账号"
                    vm.message = "密码已更新，请登录"
                } else vm.signIn(result)
            } finally {
                finish()
            }
        }
    }
}

@Composable
fun AuthForm(
    page: String,
    notify: (String) -> Unit,
    navigate: (String) -> Unit,
    sendCode: (String, String) -> Unit,
    submit: (String, String, String, String, String, String, () -> Unit) -> Unit,
) {
    val login = page == "账号"
    val register = page == "注册"
    val path = if (login) "login" else if (register) "register" else "reset"
    var account by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var confirm by remember { mutableStateOf("") }
    var code by remember { mutableStateOf("") }
    var wait by remember { mutableIntStateOf(0) }
    var busy by remember { mutableStateOf(false) }
    LaunchedEffect(wait) {
        if (wait > 0) {
            delay(1000)
            wait--
        }
    }
    val focus = LocalFocusManager.current
    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { DemoLogo(72.dp) }
    Text(
        if (login) "登录 Demo-Uta" else page,
        Modifier.fillMaxWidth().padding(top = 12.dp, bottom = 20.dp),
        textAlign = androidx.compose.ui.text.style.TextAlign.Center,
        fontSize = 26.sp,
        fontWeight = FontWeight.Bold,
    )
    if (login || register) Field(if (login) "用户名或邮箱" else "用户名", account) { account = it }
    if (!login) {
        Field("邮箱", email) { email = it }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.weight(1f)) { Field("验证码", code) { code = it } }
            TextButton(
                enabled = wait == 0 && email.isNotBlank(),
                onClick = {
                    wait = 60
                    sendCode(email.trim(), path)
                },
            ) {
                Text(if (wait > 0) "${wait}s" else "发送验证码")
            }
        }
    }
    Field("密码", password, true) { password = it }
    if (!login) Field("确认密码", confirm, true) { confirm = it }
    Button(
        enabled = !busy && password.isNotEmpty() && (!login || account.isNotBlank()),
        colors = ButtonDefaults.buttonColors(containerColor = White, contentColor = Ink),
        shape = RoundedCornerShape(18.dp),
        modifier = Modifier.fillMaxWidth().padding(top = 14.dp).height(52.dp),
        onClick = {
            if (!login && password != confirm) {
                notify("两次密码不一致")
                return@Button
            }
            focus.clearFocus()
            busy = true
            submit(path, account.trim(), email.trim(), password, confirm, code.trim()) {
                busy = false
            }
        },
    ) {
        if (busy) CircularProgressIndicator(Modifier.size(21.dp), strokeWidth = 2.dp, color = Ink)
        else Text(if (login) "登录" else page, fontWeight = FontWeight.Bold, fontSize = 17.sp)
    }
    Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween) {
        TextButton(onClick = { navigate(if (login) "注册" else "账号") }) {
            Text(if (login) "注册" else "返回登录")
        }
        if (login) TextButton(onClick = { navigate("重置密码") }) { Text("忘记密码") }
    }
}

@Composable
fun Sources(vm: MusicModel) {
    val accounts = vm.library.rows("platforms")
    Section("音源与同步")
    for ((key, name) in listOf("netease" to "网易云音乐", "qq" to "QQ 音乐")) {
        val a = accounts.firstOrNull { it.str("platform") == key }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.weight(1f)) {
                Choice(name + " · " + (a?.str("nickname") ?: "扫码登录"), icon = Icons.Rounded.QrCode) {
                    vm.sheet = key
                }
            }
            if (a != null)
                Btn(Icons.Rounded.LinkOff, "解绑" + name) {
                    vm.unlink = a
                    vm.sheet = "解绑音源"
                }
            if (a != null)
                Btn(Icons.Rounded.Sync, "同步歌单") {
                    vm.update("platforms/sync", json("platform" to key))
                }
        }
    }
    val skipped = vm.library.rows("skippedPlaylists")
    if (skipped.isNotEmpty()) Section("已跳过的歌单")
    skipped.forEach { p ->
        Choice(p.str("name"), icon = Icons.Rounded.Restore) {
            vm.update(
                "platforms/sync",
                json("platform" to p.str("platform"), "restoreId" to p.optInt("id")),
            )
        }
    }
}

@Composable
fun QR(vm: MusicModel, platform: String) {
    var image by remember { mutableStateOf<ByteArray?>(null) }
    var status by remember { mutableStateOf("正在获取二维码") }
    var retry by remember { mutableIntStateOf(0) }
    LaunchedEffect(retry) {
        try {
            val path = "platforms/$platform/qr"
            val key = if (platform == "qq") "sessionId" else "key"
            val start = vm.api.call(path)
            image = Base64.decode(start.getString("qrImage").substringAfter(','), Base64.DEFAULT)
            status = "请用音乐客户端扫码"
            while (isActive) {
                delay(2300)
                val reply = vm.api.call(path + "?" + key + "=" + enc(start.getString(key)))
                status = reply.str("message")
                if (reply.optInt("code") == 803) {
                    vm.refresh()
                    vm.sheet = "音源与同步"
                    break
                }
                if (reply.optInt("code") == 800) break
            }
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            status = "二维码获取失败"
        }
    }
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
        AsyncImage(image, "登录二维码", Modifier.size(220.dp))
        Text(status)
        TextButton(onClick = { retry++ }) { Text("刷新二维码") }
    }
}

@Composable
internal fun Profile(
    name: String,
    likes: Int,
    lists: Int,
    sources: Int,
    sync: () -> Unit,
    updates: AppUpdates? = null,
    edit: ((String) -> Unit)? = null,
    logout: () -> Unit,
) {
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
        DemoLogo(72.dp)
        Text(
            name,
            Modifier.padding(top = 12.dp),
            fontWeight = FontWeight.Bold,
            fontSize = 25.sp,
            maxLines = 1,
            overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
        )
        Text(
            "$likes 首喜爱   ·   $lists 个歌单",
            Modifier.padding(top = 5.dp, bottom = 22.dp),
            color = Soft,
            fontSize = 14.sp,
        )
        Row(
            Modifier.fillMaxWidth()
                .background(White.copy(.075f), RoundedCornerShape(18.dp))
                .pressable(action = sync)
                .padding(16.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(Icons.Rounded.Sync, null, Modifier.size(21.dp))
            Text(
                "音源与同步",
                Modifier.padding(start = 12.dp).weight(1f),
                fontWeight = FontWeight.Medium,
            )
            Text(if (sources == 0) "未绑定" else "已绑定 $sources 个", color = Soft, fontSize = 13.sp)
            Icon(Icons.Rounded.ChevronRight, null, Modifier.size(18.dp), tint = Soft)
        }
        if (edit != null) {
            Choice("修改用户名", icon = Icons.Rounded.Edit) { edit("修改用户名") }
            Choice("修改密码", icon = Icons.Rounded.Lock) { edit("修改密码") }
        }
        if (updates != null)
            Row(
                Modifier.fillMaxWidth().pressable { updates.checkVersion(true) }.padding(16.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(Icons.Rounded.SystemUpdate, null, Modifier.size(21.dp))
                Text("检查更新", Modifier.padding(start = 12.dp).weight(1f))
                Text(
                    if (updates.release != null) "发现新版本" else "Beta ${updates.version}",
                    color = if (updates.release != null) Accent else Soft,
                    fontSize = 13.sp,
                )
                Icon(Icons.Rounded.ChevronRight, null, Modifier.size(18.dp), tint = Soft)
            }
        TextButton(logout, Modifier.padding(top = 10.dp)) { Text("退出登录", color = Soft) }
    }
}

@Composable
private fun UpdatePanel(vm: MusicModel) {
    val updates = vm.updates
    val activity = androidx.activity.compose.LocalActivity.current ?: return
    val next = updates.release
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
        Icon(Icons.Rounded.SystemUpdate, null, Modifier.size(34.dp), tint = Accent)
        Text(
            "Demo-Uta",
            fontWeight = FontWeight.Bold,
            fontSize = 24.sp,
            modifier = Modifier.padding(top = 10.dp),
        )
        Text("Beta ${updates.version}" + (next?.let { "  →  ${it.code}" } ?: ""), color = Soft)
        if (next != null) {
            Text(next.notes, Modifier.fillMaxWidth().padding(vertical = 16.dp))
            val artifact = next.delta ?: next.full
            if (!updates.ready && !updates.busy)
                Text(
                    (if (next.delta == null) "完整包" else "增量包") +
                        " · %.1f MB".format(artifact.size / 1048576.0),
                    color = Soft,
                )
        }
        if (updates.progress >= 0)
            LinearProgressIndicator(
                progress = { updates.progress.coerceAtLeast(0) / 100f },
                modifier = Modifier.fillMaxWidth().padding(top = 14.dp),
            )
        if (updates.status.isNotBlank())
            Text(
                updates.status + (if (updates.progress >= 0) "  ${updates.progress}%" else ""),
                Modifier.padding(vertical = 12.dp),
                color = Soft,
            )
        Row(
            Modifier.fillMaxWidth().padding(vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("Wi-Fi 下自动下载", Modifier.weight(1f))
            Switch(updates.wifi, updates::changeWifi)
        }
        Button(
            { if (next == null) updates.checkVersion(true) else updates.install(activity) },
            Modifier.fillMaxWidth().height(50.dp),
            enabled = !updates.busy,
        ) {
            Text(
                when {
                    updates.busy -> "请稍候"
                    next == null -> "重新检查"
                    updates.ready -> "安装更新"
                    else -> "立即更新"
                }
            )
        }
        TextButton(updates::later) {
            Text(if (next == null || updates.busy) "关闭" else "稍后提醒", color = Soft)
        }
    }
}

@Composable
private fun EditAccount(vm: MusicModel, key: String) {
    val rename = key == "修改用户名"
    var name by remember { mutableStateOf(vm.user) }
    var old by remember { mutableStateOf("") }
    var next by remember { mutableStateOf("") }
    var confirm by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    Section(key)
    if (rename) Field("新用户名", name) { name = it }
    else {
        Field("当前密码", old, true) { old = it }
        Field("新密码", next, true) { next = it }
        Field("确认新密码", confirm, true) { confirm = it }
        Text("修改后其他设备需要重新登录", color = Soft, fontSize = 13.sp)
    }
    Button(
        enabled =
            !busy &&
                (if (rename) name.isNotBlank() && name.trim() != vm.user
                else old.isNotEmpty() && next.isNotEmpty() && confirm.isNotEmpty()),
        onClick = {
            if (!rename && next != confirm) {
                vm.message = "两次密码不一致"
                return@Button
            }
            busy = true
            val body =
                if (rename) json("username" to name.trim())
                else
                    json(
                        "currentPassword" to old,
                        "newPassword" to next,
                        "confirmPassword" to confirm,
                    )
            vm.task {
                try {
                    vm.api.call(if (rename) "auth/me" else "auth/password", body, "PATCH")
                    if (vm.sheet == key) vm.sheet = ""
                    vm.message = if (rename) "用户名已修改" else "密码已修改"
                    vm.refresh()
                } finally {
                    busy = false
                }
            }
        },
    ) {
        Text(if (busy) "保存中…" else "保存")
    }
}

@Composable
private fun ConfirmChange(vm: MusicModel, key: String) {
    val unlink = key == "解绑音源"
    val account = vm.unlink
    val guest = vm.user.isBlank()
    var busy by remember { mutableStateOf(false) }
    Section(
        if (unlink) "解绑" + (if (account?.str("platform") == "qq") "QQ 音乐" else "网易云音乐") + "？"
        else "清空播放历史？"
    )
    Text(
        if (unlink) "已导入的歌单会保留，使用会员音源需要重新绑定。"
        else if (guest) "仅清除本次游客播放记录。" else "将同步清空所有设备上的历史记录，无法撤销。",
        color = Soft,
    )
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
        TextButton(enabled = !busy, onClick = { vm.sheet = "" }) { Text("取消") }
        TextButton(
            enabled = !busy,
            onClick = {
                if (!unlink && guest) {
                    Playback.guest.value = emptyList()
                    vm.sheet = ""
                } else {
                    busy = true
                    vm.task {
                        try {
                            val path =
                                if (unlink) {
                                    checkNotNull(account)
                                    val stamp = account.str("updatedAt")
                                    check(stamp.isNotEmpty()) { "请先刷新绑定信息" }
                                    "platforms?platform=" +
                                        enc(account.str("platform")) +
                                        "&updatedAt=" +
                                        enc(stamp)
                                } else "history"
                            vm.api.call(path, method = "DELETE")
                            if (vm.sheet == key) vm.sheet = if (unlink) "音源与同步" else ""
                            vm.refresh()
                        } finally {
                            busy = false
                        }
                    }
                }
            },
        ) {
            Text(if (unlink) "解绑" else "清空", color = Color(0xffff8585))
        }
    }
}
