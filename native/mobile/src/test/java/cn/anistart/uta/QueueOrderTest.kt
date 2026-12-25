package cn.anistart.uta

import kotlin.random.Random
import org.junit.Assert.*
import org.junit.Test

class QueueOrderTest {
    @Test
    fun shuffledQueueKeepsCurrentAndAllUniqueTracks() {
        val songs = listOf("a", "b", "a", "c").map { Song(it, "Title", "Artist", "", "", 100L) }
        val result = shuffleQueue(songs, "b", Random(12))
        assertEquals("b", result.first().id)
        assertEquals(listOf("a", "b", "c"), result.map { it.id }.sorted())
    }

    @Test
    fun nextMovesExistingTracksWithoutDuplicates() {
        val order = listOf("a", "b", "c", "d")
        assertEquals(listOf("b", "a", "c", "d"), insertNext(order, "b", "a"))
        assertEquals(listOf("a", "b", "d", "c"), insertNext(order, "b", "d"))
        assertEquals(order, insertNext(order, "b", "b"))
        assertEquals(order + "e", insertNext(order, "d", "e"))
    }

    @Test
    fun previousFollowsVisitsAndSkipsRemovedTracks() {
        val played = PlayedOrder()
        listOf("c", "b", "d", "a", "a").forEach(played::visit)
        val available = setOf("a", "b", "c")
        assertEquals("b", played.previous(available))
        played.visit("b")
        assertEquals("c", played.previous(available))
        played.visit("c")
        assertNull(played.previous(available))
        played.visit("a")
        played.reset()
        assertNull(played.previous(available))
    }
}
