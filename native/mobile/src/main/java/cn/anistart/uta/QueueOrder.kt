package cn.anistart.uta

import kotlin.random.Random

internal fun shuffleQueue(
    songs: List<Song>,
    current: String,
    random: Random = Random.Default,
): List<Song> {
    val unique = songs.distinctBy { it.id }
    val first = unique.firstOrNull { it.id == current } ?: return unique.shuffled(random)
    return listOf(first) + unique.filterNot { it.id == current }.shuffled(random)
}

internal fun insertNext(order: List<String>, current: String, song: String): List<String> {
    if (song == current) return order
    val rest = order.filterNot { it == song }.toMutableList()
    rest.add(rest.indexOf(current) + 1, song)
    return rest
}

internal class PlayedOrder {
    private val recent = ArrayDeque<String>()
    private var last = ""
    private var returning = ""

    fun reset() {
        recent.clear()
        last = ""
        returning = ""
    }

    fun visit(id: String) {
        if (id == last) return
        if (last.isNotEmpty() && id != returning) {
            recent.addLast(last)
            if (recent.size > 500) recent.removeFirst()
        }
        last = id
        returning = ""
    }

    fun previous(available: Set<String>): String? {
        while (recent.isNotEmpty()) {
            val id = recent.removeLast()
            if (id != last && id in available) {
                returning = id
                return id
            }
        }
        return null
    }
}
