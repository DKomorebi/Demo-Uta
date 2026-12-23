package cn.anistart.uta

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class CatalogTest {
    @Test
    fun sourceFilterSeparatesSameNamesBeforeGrouping() {
        val net = Song("123", "Title", "Artist", "Album", "", 100)
        val qq = net.copy(id = "qq:123")
        val songs = listOf(net, qq)
        assertEquals(songs, songs.filter(Source.All::accepts))
        for (kind in listOf(LibraryDirectory.Artists, LibraryDirectory.Albums)) {
            assertEquals(
                listOf(qq),
                savedGroups(songs.filter(Source.QQ::accepts), kind).single().tracks,
            )
            assertEquals(
                listOf(net),
                savedGroups(songs.filter(Source.Net::accepts), kind).single().tracks,
            )
        }
    }

    private val library =
        JSONObject(
            """{
        "favorites":[{"songId":"1","artists":"A / B","album":"Blue","cover":"a.jpg"}],
        "history":[{"songId":"9","artists":"C","album":"Green"}],
        "playlists":[{"songs":[{"songId":"1","artists":"A / B","album":"Blue"},{"songId":"2","artists":"B","album":"Blue","cover":"a.jpg"}]},
        {"songs":[{"songId":"3","artists":"D","album":"Blue","cover":"b.jpg"}]}]
    }"""
        )

    @Test
    fun includesCollaborationsButNotHistory() {
        val groups = savedGroups(library.savedTracks(), LibraryDirectory.Artists)
        assertEquals(listOf("A", "B", "D"), groups.map { it.link.name })
        assertEquals(listOf("1", "2"), groups.single { it.matches(" ｂ ") }.tracks.map { it.id })
        assertTrue(groups.none { it.matches("C") })
    }

    @Test
    fun albumIdentityAndArtistMatch() {
        val groups = savedGroups(library.savedTracks(), LibraryDirectory.Albums)
        assertEquals(listOf(2, 1), groups.map { it.tracks.size })
        val data =
            JSONObject(
                """{"albums":[{"id":"X","name":"Blue","artistName":"D"},{"id":"Y","name":"Blue","artistName":"A"}]}"""
            )
        assertEquals("Y", matchCatalog(groups.first(), data)?.id)
        assertEquals("X", matchCatalog(groups.last(), data)?.id)
    }

    @Test
    fun notificationPreservesIdentity() {
        val a = Song("mine", "Title", "Artist", "", "", 100)
        val b = a.copy(id = "other", name = "Different", cover = "art", album = "record")
        assertEquals(a.copy(cover = "art", album = "record"), a.withDisplayInfo(b))
    }

    @Test
    fun separateNamesakes() {
        val song = Song("1", "曲目", "同名", "同名专辑", "", 0, Link("1", "同名"), "a")
        val other = song.copy(id = "2", artist = Link("2", "同名"), albumId = "b")
        for (kind in LibraryDirectory.entries) assertEquals(
            2,
            savedGroups(listOf(song, other), kind).size,
        )
    }
}
