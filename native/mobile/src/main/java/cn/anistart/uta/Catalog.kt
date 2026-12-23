package cn.anistart.uta

import java.text.Normalizer
import java.util.Locale
import kotlinx.coroutines.*
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.sync.withPermit
import org.json.JSONObject

enum class LibraryDirectory {
    Artists,
    Albums,
}

data class LibraryGroup(
    val key: String,
    val artists: Boolean,
    val link: Link,
    val tracks: List<Song>,
    val sourceFilter: String = "all",
) {
    val byline
        get() = if (artists) "${tracks.size} 首" else tracks.first().artists

    fun matches(text: String) = normalized(link.name).contains(normalized(text))
}

internal fun JSONObject.savedTracks() =
    (songs("favorites") + rows("playlists").flatMap { it.songs("songs") })
        .filter { it.id.isNotBlank() }
        .distinctBy { it.id }

private fun normalized(value: String) =
    Normalizer.normalize(value.trim(), Normalizer.Form.NFKC).lowercase(Locale.ROOT)

private fun Song.people(): List<Link> {
    val known = (credits + listOfNotNull(artist)).associateBy { normalized(it.name) }
    val names = artists.split(" / ").map { it.trim() }.filter { it.isNotBlank() }
    return (names.map { known[normalized(it)] ?: Link("", it) } + credits + listOfNotNull(artist))
        .filter { it.name.isNotBlank() }
        .distinctBy { normalized(it.name) }
}

internal fun savedGroups(songs: List<Song>, kind: LibraryDirectory): List<LibraryGroup> {
    val artists = kind == LibraryDirectory.Artists
    // Homonyms with distinct provider identities must not share a detail page.
    val knownIds =
        if (artists)
            songs
                .flatMap { it.people() }
                .filter { it.id.isNotBlank() }
                .groupBy { normalized(it.name) }
                .mapValues { (_, links) -> links.map { it.id }.distinct() }
        else emptyMap()
    val buckets = linkedMapOf<String, MutableList<Song>>()
    val links = mutableMapOf<String, Link>()
    for (song in songs.distinctBy { it.id }) {
        val people = song.people()
        val entries = if (artists) people else listOf(Link(song.albumId, song.album, song.cover))
        for (link in entries) {
            if (link.name.isBlank()) continue
            val artist = normalized(people.firstOrNull()?.name.orEmpty())
            val id =
                if (artists) {
                    val name = normalized(link.name)
                    val ids = knownIds[name].orEmpty()
                    val ambiguous = ids.groupBy { it.startsWith("qq:") }.any { it.value.size > 1 }
                    if (ambiguous) "artist:$name|${link.id}" else "artist:$name"
                } else if (link.id.isNotBlank()) "album:" + link.id
                else
                    "album:" +
                        normalized(link.name) +
                        "|" +
                        song.cover
                            .substringAfter("url=")
                            .substringBefore("?")
                            .substringAfterLast("/")
                            .ifBlank { artist }
            buckets.getOrPut(id) { mutableListOf() }.add(song)
            val previous = links[id]
            if (
                previous == null ||
                    (previous.id.isBlank() && link.id.isNotBlank()) ||
                    (previous.image.isBlank() && link.image.isNotBlank())
            )
                links[id] = link
        }
    }
    return buckets.map { (key, tracks) -> LibraryGroup(key, artists, links.getValue(key), tracks) }
}

internal data class CatalogInfo(val link: Link, val bio: String = "", val subtitle: String = "")

// Library snapshots may only contain song names and covers. Resolve visible tiles on demand.
// Platform responses supply artwork and text only, never the tracks in this directory.
internal class LibraryCatalog(private val api: Api, app: android.app.Application) {
    private val stored = app.getSharedPreferences("catalog_art", 0)
    private val artistPages = android.util.LruCache<String, JSONObject>(8)

    fun artistPage(id: String): JSONObject? = artistPages[id]

    private fun sourceOf(group: LibraryGroup) =
        if (group.link.id.ifBlank { group.tracks.first().id }.startsWith("qq:")) "qq" else "netease"

    private fun keyOf(group: LibraryGroup) = sourceOf(group) + ":" + group.key + ":" + group.link.id

    fun peek(group: LibraryGroup): CatalogInfo? {
        val key = keyOf(group)
        return cache["detail:" + key]
            ?: cache[key]
            ?: group.link.takeIf { it.image.isNotBlank() }?.let { CatalogInfo(it) }
    }

    private fun rememberLink(key: String, link: Link) {
        cache.put(key, CatalogInfo(link))
        if (link.id.isBlank() || link.image.isBlank()) return
        val edit = stored.edit()
        if (stored.all.size >= 512 && !stored.contains(key)) {
            stored.all.keys.take(48).forEach { edit.remove(it) }
        }
        edit
            .putString(
                key,
                json("id" to link.id, "image" to link.image, "saved" to System.currentTimeMillis())
                    .toString(),
            )
            .apply()
    }

    private fun restored(key: String, link: Link): Link? =
        runCatching {
                val data = JSONObject(stored.getString(key, null) ?: return null)
                if (System.currentTimeMillis() - data.getLong("saved") !in 0L..604800000L)
                    return null
                link.copy(id = data.getString("id"), image = data.getString("image"))
            }
            .getOrNull()

    private val permits = Semaphore(2)
    private val locks = Array(32) { Mutex() }
    private val cache = android.util.LruCache<String, CatalogInfo>(256)

    suspend fun lookup(group: LibraryGroup, detail: Boolean): CatalogInfo {
        val original = group.link
        val source = sourceOf(group)
        val key = keyOf(group)
        if (!detail)
            peek(group)
                ?.takeIf { it.link.image.isNotBlank() }
                ?.let {
                    return it
                }
        cache["detail:" + key]?.let {
            return it
        }
        if (!detail && original.image.isNotBlank()) return CatalogInfo(original)
        return locks[key.hashCode() and 31].withLock {
            permits.withPermit {
                try {
                    cache["detail:" + key]?.let {
                        return@withPermit it
                    }
                    var link =
                        cache[key]?.link
                            ?: withContext(Dispatchers.IO) { restored(key, original) }
                                ?.also { cache.put(key, CatalogInfo(it)) }
                            ?: original
                    if (!detail && link.image.isNotBlank()) return@withPermit CatalogInfo(link)
                    if (!detail) delay(90)
                    if (link.id.isBlank()) {
                        val q = enc(link.name)
                        val response = api.call("search?keyword=$q&source=$source&limit=6")
                        val found =
                            matchCatalog(group, response) ?: return@withPermit CatalogInfo(original)
                        link = found.copy(image = found.image.ifBlank { original.image })
                        withContext(Dispatchers.IO) { rememberLink(key, link) }
                    }
                    if (!detail && link.image.isNotBlank()) return@withPermit CatalogInfo(link)
                    val type = if (group.artists) "artist" else "album"
                    val payload = api.call(type + "/" + enc(link.id))
                    val data = payload.getJSONObject(type)
                    if (group.artists) artistPages.put(link.id, payload)
                    val info =
                        CatalogInfo(
                            link.copy(image = data.link().image.ifBlank { link.image }),
                            data.str("briefDesc").ifBlank { data.str("description") }.trim(),
                            data.str("artistName"),
                        )
                    if (info.link.image != link.image)
                        withContext(Dispatchers.IO) { rememberLink(key, info.link) }
                    cache.put("detail:" + key, info)
                    info
                } catch (e: CancellationException) {
                    throw e
                } catch (_: Exception) {
                    cache[key] ?: CatalogInfo(original)
                }
            }
        }
    }
}

internal fun matchCatalog(group: LibraryGroup, response: JSONObject): Link? {
    val candidates =
        response.rows(if (group.artists) "artists" else "albums").filter {
            it.str("id").isNotBlank() && normalized(it.str("name")) == normalized(group.link.name)
        }
    if (group.artists) return candidates.singleOrNull()?.link()
    val names = group.tracks.flatMap { it.people() }.map { normalized(it.name) }.toSet()
    return (candidates.firstOrNull {
            group.link.image.isNotBlank() && it.str("cover") == group.link.image
        } ?: candidates.firstOrNull { normalized(it.str("artistName")) in names })
        ?.link()
}
