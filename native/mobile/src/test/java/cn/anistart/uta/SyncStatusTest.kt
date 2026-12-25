package cn.anistart.uta

import org.junit.Assert.*
import org.junit.Test

class SyncStatusTest {
    @Test
    fun completeAndPartialSync() {
        val counts = json("syncedPlaylists" to 3, "syncedSongs" to 41)
        assertEquals(SyncStatus("已同步 3 个歌单 · 41 首"), syncSummary(counts))
        val partial = syncSummary(counts.put("incomplete", 1))
        assertTrue(partial.warning)
        assertTrue(partial.text.contains("不完整"))
        assertFalse(partial.running)
    }

    @Test
    fun preserveServerMessage() {
        val message = "已重新导入歌单"
        assertEquals(SyncStatus(message), syncSummary(json("message" to message)))
        assertEquals(
            SyncStatus("2 个歌单未完整获取", warning = true),
            syncSummary(json("message" to "2 个歌单未完整获取", "incomplete" to 2)),
        )
    }
}
