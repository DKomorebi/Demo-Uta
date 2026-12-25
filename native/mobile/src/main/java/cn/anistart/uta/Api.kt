package cn.anistart.uta

import android.content.Context
import android.net.Uri
import java.util.concurrent.TimeUnit
import kotlin.math.roundToLong
import kotlinx.coroutines.*
import okhttp3.*
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject

const val HOST = "https://uta.anistart.cn"

fun enc(s: String) = Uri.encode(s)

fun json(vararg pairs: Pair<String, Any>) = JSONObject(mapOf(*pairs))

fun JSONObject.rows(key: String) =
    optJSONArray(key)
        ?.let { a -> (0 until a.length()).mapNotNull { a.optJSONObject(it) } }
        .orEmpty()

fun JSONObject.str(key: String) = optString(key, "").takeUnless { it == "null" }.orEmpty()

data class Link(val id: String, val name: String, val image: String = "", val byline: String = "")

fun JSONObject.link() = Link(str("id"), str("name"), str("avatar").ifBlank { str("cover") })

data class Song(
    val id: String,
    val name: String,
    val artists: String,
    val album: String,
    val cover: String,
    val duration: Long,
    val artist: Link? = null,
    val albumId: String = "",
    val credits: List<Link> = emptyList(),
) {
    fun body() =
        json(
            "songId" to id,
            "name" to name,
            "artists" to artists,
            "album" to album,
            "cover" to cover,
            "duration" to duration,
        )
}

fun JSONObject.song() =
    Song(
        str("songId").ifEmpty { str("id") },
        str("name"),
        str("artists"),
        str("album"),
        str("cover"),
        optLong("duration"),
        rows("artistLinks").firstOrNull()?.link(),
        str("albumId"),
        rows("artistLinks").map { it.link() },
    )

fun JSONObject.songs(key: String) = rows(key).map { it.song() }

fun coverUrl(s: String) =
    when {
        s.isBlank() -> ""
        s.startsWith("/api/") -> HOST + s
        else -> "$HOST/api/cover-proxy?url=" + enc(s)
    }

private fun JSONObject.millis(k: String) =
    if (has(k) && !isNull(k)) (optDouble(k) * 1000).roundToLong() else -1

fun JSONObject.verses() =
    rows("lyrics")
        .filterNot { it.optBoolean("isMeta") || it.str("text").isBlank() }
        .map { line ->
            Verse(
                line.millis("time"),
                line.str("text"),
                line.str("trans"),
                line.rows("tokens").map {
                    val beats = it.optJSONArray("beats")
                    val spans =
                        (0 until (beats?.length() ?: 0)).mapNotNull { j ->
                            val pair = beats?.optJSONArray(j) ?: return@mapNotNull null
                            val start = pair.optDouble(0)
                            val end = pair.optDouble(1)
                            if (!start.isFinite() || !end.isFinite() || start < 0 || end <= start)
                                null
                            else Beat((start * 1000).roundToLong(), (end * 1000).roundToLong())
                        }
                    Word(it.str("t"), it.str("r"), it.millis("s"), it.millis("e"), spans)
                },
                line.millis("duration"),
            )
        }
        .sortedBy { it.time }
        .timed()

internal val http =
    OkHttpClient.Builder()
        .followRedirects(false)
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(32, TimeUnit.SECONDS)
        .build()

internal class SessionClient(
    private val get: () -> String?,
    private val save: (String?) -> Unit,
    private val client: OkHttpClient = http,
) {
    fun send(path: String, body: JSONObject?, method: String): JSONObject {
        val request = Request.Builder().url("$HOST/api/$path").header("Accept", "application/json")
        // Match the web app's same-origin writes. Never forward a cookie across redirects.
        if (method != "GET") request.header("Origin", HOST)
        get()?.let { request.header("Cookie", it) }
        val payload =
            body?.toString()?.toRequestBody("application/json; charset=utf-8".toMediaType())
        val transport =
            if (path == "platforms/sync")
                client.newBuilder().readTimeout(120, TimeUnit.SECONDS).build()
            else client
        transport.newCall(request.method(method, payload).build()).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            val result = if (raw.isBlank()) null else runCatching { JSONObject(raw) }.getOrNull()
            if (!response.isSuccessful)
                error(
                    result?.str("message")?.takeIf { it.isNotBlank() }
                        ?: when (response.code) {
                            405 -> "服务器暂不支持此操作"
                            401 -> "登录已过期，请重新登录"
                            403 -> "服务器拒绝了请求（403），请检查客户端版本"
                            429 -> "请求过于频繁，请稍后重试"
                            else -> "服务暂时不可用（${response.code}）"
                        }
                )
            if (
                path == "auth/login" ||
                    path == "auth/register" ||
                    (method == "PATCH" && path in setOf("auth/me", "auth/password"))
            ) {
                val cookie =
                    Cookie.parseAll(response.request.url, response.headers).firstOrNull {
                        it.name == "utabi_session" &&
                            it.value.isNotBlank() &&
                            it.matches(response.request.url)
                    } ?: error("登录未返回有效会话，请重试")
                save(cookie.name + "=" + cookie.value)
            } else if (path == "auth/logout") save(null)
            return result ?: if (response.code == 204) JSONObject() else error("服务器响应格式异常")
        }
    }
}

class Api(context: Context) {
    private val prefs = context.getSharedPreferences("session", Context.MODE_PRIVATE)
    val signedIn
        get() = prefs.contains("cookie")

    private val session =
        SessionClient(
            { prefs.getString("cookie", null) },
            { prefs.edit().putString("cookie", it).apply() },
        )

    internal fun downloadUpdate(
        file: String,
        artifact: Artifact,
        dest: java.io.File,
        progress: (Int) -> Unit,
    ) {
        require(file.matches(Regex("[0-9]+([.]apk|-[0-9]+[.]dut)")))
        val cookie = prefs.getString("cookie", null) ?: error("请重新登录")
        val req =
            Request.Builder()
                .url("$HOST/api/app/download?file=$file")
                .header("Cookie", cookie)
                .build()
        http.newCall(req).execute().use { response ->
            if (response.code == 401) error("登录已过期，请重新登录")
            check(response.code == 200) { "下载失败，请重新检查更新" }
            val body = checkNotNull(response.body)
            require(body.contentLength() == -1L || body.contentLength() == artifact.size)
            body.byteStream().use { input ->
                dest.outputStream().use { out ->
                    val buf = ByteArray(65536)
                    var total = 0L
                    while (true) {
                        val n = input.read(buf)
                        if (n < 0) break
                        total += n
                        require(total <= artifact.size)
                        out.write(buf, 0, n)
                        progress((total * 100 / artifact.size).toInt())
                    }
                }
            }
        }
        check(artifact.matches(dest)) { "更新文件校验失败" }
    }

    fun logout() {
        prefs.edit().clear().apply()
    }

    suspend fun call(
        path: String,
        body: JSONObject? = null,
        method: String = if (body == null) "GET" else "POST",
    ): JSONObject = withContext(Dispatchers.IO) { session.send(path, body, method) }

    suspend fun track(s: Song): JSONObject {
        val params =
            listOf(
                    "name" to s.name,
                    "artists" to s.artists,
                    "album" to s.album,
                    "cover" to s.cover,
                    "duration" to s.duration.toString(),
                )
                .joinToString("&") { it.first + "=" + enc(it.second) }
        return call("track/" + enc(s.id) + "?" + params)
    }
}
