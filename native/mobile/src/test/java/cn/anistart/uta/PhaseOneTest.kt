package cn.anistart.uta

import java.nio.ByteBuffer
import kotlin.math.*
import okhttp3.*
import okhttp3.ResponseBody.Companion.toResponseBody
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class PhaseOneTest {
    @Test
    fun stereoCenterAndBass() {
        fun signal(hz: Int, opposite: Boolean, keep: Float): Double {
            val input = ByteBuffer.allocate(48000 * 4)
            val out = ByteBuffer.allocate(input.capacity())
            repeat(48000) {
                val x = (12000 * sin(it * 2 * PI * hz / 48000)).roundToInt()
                input.putShort(x.toShort()).putShort((if (opposite) -x else x).toShort())
            }
            input.flip()
            CenterCut(48000).process(input, out, keep)
            if (keep == 1f || opposite) assertArrayEquals(input.array(), out.array())
            return (24000 until 48000).map { abs(out.getShort(it * 4).toInt()) }.average()
        }
        val reference = signal(1500, false, 1f)
        assertTrue(signal(1500, false, 0f) < reference * .15)
        assertTrue(signal(40, false, 0f) > reference * .9)
        signal(1500, true, 0f)
    }

    @Test
    fun guestHistoryIsRecentUniqueAndBounded() {
        fun song(i: Int) = Song(i.toString(), "A", "B", "", "", 100)
        val rows = (0..60).fold(emptyList<Song>()) { a, i -> addRecent(a, song(i)) }
        assertEquals(50, rows.size)
        assertEquals(song(60), rows.first())
        val next = addRecent(rows, song(20))
        assertEquals(50, next.size)
        assertEquals(song(20), next.first())
    }

    @Test
    fun pinAndSort() {
        val rows =
            listOf("qq", "netease", "qq", "local", "netease").mapIndexed { i, p ->
                json("id" to i, "origin" to json("platform" to p))
            }
        fun ids(order: String, pins: List<Int> = emptyList()) =
            orderedLists(rows, pins, order).map { it.getInt("id") }
        assertEquals(listOf(3, 1, 0, 4, 2), ids("balanced"))
        assertEquals(listOf(3, 0, 1, 2, 4), ids("recent"))
        assertEquals(listOf(3, 0, 2, 1, 4), ids("qq"))
        assertEquals(listOf(2, 3, 1, 4, 0), ids("netease", listOf(2, 2, 100)))
    }

    @Test
    fun independentPages() {
        val artist = SearchBucket()
        val album = SearchBucket()
        artist.add(JSONObject("""{"artists":[{"id":"qq:a"}],"hasMore":true}"""))
        artist.request = 2
        artist.add(JSONObject("""{"artists":[{"id":"qq:a"},{"id":"42"}],"hasMore":false}"""))
        assertEquals(listOf("qq:a", "42"), artist.artists.map { it.id })
        assertFalse(artist.more)
        assertTrue(album.empty)
        assertEquals(0, album.loaded)
    }

    @Test
    fun editAccountRotatesCookie() {
        var saved: String? = "utabi_session=old"
        val transport =
            http
                .newBuilder()
                .addInterceptor { chain ->
                    val request = chain.request()
                    val rename = request.url.encodedPath.endsWith("/me")
                    assertEquals("PATCH", request.method)
                    assertEquals(
                        if (rename) "utabi_session=old" else "utabi_session=renamed",
                        request.header("Cookie"),
                    )
                    val token = if (rename) "renamed" else "changed"
                    Response.Builder()
                        .protocol(Protocol.HTTP_1_1)
                        .request(request)
                        .code(200)
                        .message("ok")
                        .addHeader("Set-Cookie", "utabi_session=$token; Path=/; Secure; HttpOnly")
                        .body("{}".toResponseBody())
                        .build()
                }
                .build()
        val client = SessionClient({ saved }, { saved = it }, transport)
        client.send("auth/me", json(), "PATCH")
        client.send("auth/password", json(), "PATCH")
        assertEquals("utabi_session=changed", saved)
    }
}
