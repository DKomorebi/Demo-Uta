package cn.anistart.uta

import androidx.compose.runtime.*
import org.json.JSONObject

internal fun addRecent(list: List<Song>, song: Song) =
    (listOf(song) + list.filterNot { it.id == song.id }).take(50)

internal val orders =
    linkedMapOf("balanced" to "均衡排列", "recent" to "最近添加", "netease" to "网易云优先", "qq" to "QQ 音乐优先")

internal fun orderedLists(
    rows: List<JSONObject>,
    pins: List<Int>,
    order: String,
): List<JSONObject> {
    val available = rows.associateBy { it.optInt("id") }.toMutableMap()
    val top = pins.mapNotNull { available.remove(it) }
    fun platform(row: JSONObject) = row.optJSONObject("origin")?.str("platform")
    val (imported, local) = available.values.partition { platform(it) in listOf("netease", "qq") }
    val (net, qq) = imported.partition { platform(it) == "netease" }
    return top +
        local +
        when (order) {
            "recent" -> imported
            "netease" -> net + qq
            "qq" -> qq + net
            else ->
                (0 until maxOf(net.size, qq.size)).flatMap {
                    listOfNotNull(net.getOrNull(it), qq.getOrNull(it))
                }
        }
}

internal val searchKinds =
    linkedMapOf("all" to "综合", "song" to "单曲", "artist" to "歌手", "album" to "专辑")

internal class SearchBucket {
    var request by mutableIntStateOf(1)
    var retry by mutableIntStateOf(0)
    var loaded by mutableIntStateOf(0)
    var loading by mutableStateOf(true)
    var error by mutableStateOf(false)
    var more by mutableStateOf(false)
    var songs by mutableStateOf(emptyList<Song>())
    var artists by mutableStateOf(emptyList<Link>())
    var albums by mutableStateOf(emptyList<Link>())
    val empty
        get() = songs.isEmpty() && artists.isEmpty() && albums.isEmpty()

    fun add(data: JSONObject) {
        val before = songs.size + artists.size + albums.size
        songs = (songs + data.songs("items")).distinctBy { it.id }
        fun append(list: List<Link>, key: String) =
            (list +
                    data.rows(key).map {
                        it.link().copy(byline = it.str("artistName").ifEmpty { it.str("alias") })
                    })
                .distinctBy { it.id }
        artists = append(artists, "artists")
        albums = append(albums, "albums")
        more = data.optBoolean("hasMore") && songs.size + artists.size + albums.size > before
        loaded = request
    }
}
