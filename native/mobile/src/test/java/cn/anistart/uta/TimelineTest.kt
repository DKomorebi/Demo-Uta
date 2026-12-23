package cn.anistart.uta

import org.junit.Assert.*
import org.junit.Test

class TimelineTest {
    private val rows = listOf(Verse(1500, "花"), Verse(3500, "海"), Verse(7500, "雨"))

    @Test
    fun beforeFirstAndExactStart() {
        assertEquals(-1, rows.active(0))
        assertEquals(0, rows.active(3499))
        assertEquals(1, rows.active(3500))
        assertEquals(2, rows.active(9500))
    }

    @Test
    fun loopFollowsLinesInEitherDirection() {
        assertEquals(Loop(1500, 7500), rows.section(1, 0, 9000))
        assertEquals(Loop(3500, 7500, true), rows.section(1, 1, 9000))
        assertEquals(Loop(7500, 9000, true), rows.section(2, 2, 9000))
        assertNull(rows.section(2, 2, 7700))
        assertNull(rows.section(-1, 2, 9000))
    }

    @Test
    fun translatedOriginalSurvivesSourceSwitch() {
        val source = listOf(Verse(1800, " 花 ", "花朵"), Verse(3000, "海", "大海"))
        val result = mergeLyrics(rows, source)
        assertEquals(1500L, result.first().time)
        assertEquals("花朵", result.first().translation)
        assertEquals("大海", result[1].translation)
        assertEquals(source, mergeLyrics(emptyList(), source))
    }

    @Test
    fun pitchIsIndependentOfTempo() {
        assertEquals(2f, pitchRatio(14), .001f)
        assertEquals(1f, pitchRatio(0), .001f)
        assertEquals(.5f, pitchRatio(-12), .001f)
    }

    @Test
    fun extraLinesStopAtEnd() {
        assertEquals(listOf(4, 5), extraLines(4, 12).toList())
        assertEquals(listOf(6), extraLines(6, 7).toList())
        assertTrue(extraLines(7, 7).isEmpty())
    }

    @Test
    fun pausedOrDraggingKeepsControlsVisible() {
        assertTrue(canHide(true, true, false))
        assertFalse(canHide(false, true, false))
        assertFalse(canHide(true, false, false))
        assertFalse(canHide(true, true, true))
    }

    @Test
    fun staggerMaintainsAnchorAndSettlesTogether() {
        for (i in -2..6) {
            assertEquals(0f, lineMotion(0f, i), .001f)
            assertEquals(1f, lineMotion(1f, i), .001f)
            for (frame in 0..60) assertTrue(lineMotion(frame / 60f, i) in 0f..1.03f)
        }
        assertTrue(lineMotion(.35f, 0) > lineMotion(.35f, 1))
        assertTrue(lineMotion(.35f, 1) > lineMotion(.35f, 3))
    }

    @Test
    fun timedRubyPreservesRests() {
        val result =
            org.json
                .JSONObject(
                    """{"lyrics":[{"time":10,"text":"未来","tokens":[{"t":"未来","r":"みらい","s":10,"e":13,"beats":[[10,10.4],[12.4,13]]}]}]}"""
                )
                .verses()
        val word = result.single().words.single()
        assertEquals(.5f, word.fillAt(11400), .001f)
        assertEquals(.75f, word.fillAt(12700), .001f)
        assertEquals(1f, word.fillAt(13000), .001f)
    }

    @Test
    fun longSyllableIsNotCutAt1200() {
        val w = Word("あ", start = 1000, end = 4000)
        assertEquals(.5f, w.fillAt(2500), .001f)
        assertEquals(0f, w.fillAt(950), .001f)
    }

    @Test
    fun untimedLyricsUseReadingAndIgnoreInterlude() {
        val line = Verse(1000, "海へ", words = listOf(Word("海", "うみ"), Word("へ")))
        val next = Verse(14000, "四文字の歌")
        val early = listOf(line, next).timed().first().words
        assertEquals(1580L, early.first().end)
        assertEquals(1870L, early.last().end)
        assertTrue(listOf(line, next.copy(time = 1650)).timed().first().words.last().end <= 1650)
    }

    @org.junit.Test
    fun pageGestures() {
        assertEquals(0, pageDirection(6f, 1800f))
        assertEquals(0, pageDirection(-26f, 0f))
        assertEquals(-1, pageDirection(-68f, 0f))
        assertEquals(1, pageDirection(21f, 750f))
        assertEquals(0, pageDirection(62f, -660f))
    }

    @Test
    fun rootTabSwipe() {
        assertEquals(1, swipeTab(0, -80f, 5f, 390f))
        assertEquals(2, swipeTab(1, -88f, 0f, 390f))
        assertEquals(0, swipeTab(1, 130f, 0f, 320f))
        assertEquals(2, swipeTab(2, -100f, 0f, 400f))
        assertEquals(0, swipeTab(0, 90f, 0f, 400f))
        assertEquals(1, swipeTab(1, 18f, 0f, 320f))
        assertEquals(1, swipeTab(1, 85f, 89f, 360f))
    }

    @Test
    fun returnSwipeStartsInTheTopGapOrRightMargin() {
        assertTrue(isReturnSpace(40f, 86f, 390, 110))
        assertFalse(isReturnSpace(40f, 86f, 390, 0))
        assertTrue(isReturnSpace(355f, 205f, 390, 0))
        assertFalse(isReturnSpace(90f, 205f, 390, 110))
    }
}
