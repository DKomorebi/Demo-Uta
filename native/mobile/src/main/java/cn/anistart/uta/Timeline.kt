package cn.anistart.uta

data class Word(
    val text: String,
    val ruby: String = "",
    val start: Long = -1,
    val end: Long = -1,
    val beats: List<Beat> = emptyList(),
)

data class Verse(
    val time: Long,
    val text: String,
    val translation: String = "",
    val words: List<Word> = emptyList(),
    val duration: Long = 0,
)

data class Loop(val a: Long, val b: Long, val single: Boolean = false)

fun List<Verse>.active(ms: Long): Int {
    val i = binarySearchBy(ms) { it.time }
    return if (i >= 0) i else -i - 2
}

fun List<Verse>.section(first: Int, last: Int, total: Long): Loop? {
    val i = minOf(first, last)
    val j = maxOf(first, last)
    if (i !in indices || j !in indices) return null
    val a = this[i].time
    val b = getOrNull(j + 1)?.time ?: total
    return if (b - a >= 250) Loop(a, b, i == j) else null
}

fun mergeLyrics(base: List<Verse>, other: List<Verse>): List<Verse> {
    if (base.isEmpty()) return other
    val translations =
        other
            .filter { it.translation.isNotBlank() }
            .associateBy { it.text.filterNot(Char::isWhitespace) }
    return base.map { v ->
        if (v.translation.isNotBlank()) v
        else
            v.copy(
                translation =
                    translations[v.text.filterNot(Char::isWhitespace)]?.translation.orEmpty()
            )
    }
}

fun pitchRatio(semitones: Int) = Math.pow(2.0, semitones.coerceIn(-12, 12) / 12.0).toFloat()

fun clock(ms: Long) = "%d:%02d".format(ms / 60000, ms / 1000 % 60)

fun extraLines(first: Int, size: Int) = first until minOf(first + 2, size)

fun canHide(lyrics: Boolean, playing: Boolean, contact: Boolean) = lyrics && playing && !contact

// Normalized damped step: settle exactly at one even on a cancelled/short transition.
fun lineMotion(progress: Float, relative: Int): Float {
    val delay = relative.coerceIn(0, 4) * .054f
    val t = ((progress - delay) / (1f - delay)).coerceIn(0f, 1f)
    fun spring(x: Float) =
        1f -
            kotlin.math.exp(-6.9f * x) * (kotlin.math.cos(5f * x) + 1.38f * kotlin.math.sin(5f * x))
    return spring(t) / spring(1f)
}

data class Beat(val start: Long, val end: Long) {
    fun fill(ms: Long) = ((ms - start).toFloat() / (end - start).coerceAtLeast(1)).coerceIn(0f, 1f)
}

// Actual YRC intervals can have a rest between two characters sharing one reading.
fun Word.fillAt(ms: Long): Float {
    if (beats.isEmpty()) return Beat(start, end).fill(ms)
    var filled = 0f
    for (beat in beats) filled += beat.fill(ms)
    return filled / beats.size
}

private fun Word.mora(): Double {
    val value = ruby.ifBlank { text }
    return value
        .sumOf { c ->
            when {
                c.isWhitespace() -> .28
                c in "ゃゅょぁぃぅぇぉャュョァィゥェォ" -> .25
                c == 'っ' || c == 'ッ' -> .65
                c == 'ー' -> 1.4
                !c.isLetterOrDigit() -> .35
                c in 'A'..'Z' || c in 'a'..'z' -> .48
                else -> 1.0
            }
        }
        .coerceAtLeast(.4)
}

// LRC fallback only. Estimate pace locally instead of stretching each line over the next interlude.
fun List<Verse>.timed(): List<Verse> {
    val tokens = map { it.words.ifEmpty { listOf(Word(it.text)) } }
    val weights = tokens.map { it.map(Word::mora) }
    val totals = weights.map { it.sum() }
    return mapIndexed { i, line ->
        val parts = tokens[i]
        if (parts.all { it.beats.isNotEmpty() || it.start >= 0 && it.end > it.start })
            return@mapIndexed line
        val samples =
            (maxOf(0, i - 5)..minOf(lastIndex - 1, i + 5))
                .mapNotNull { j ->
                    if (j == i || totals[j] < 4) null
                    else
                        ((this[j + 1].time - this[j].time) / totals[j]).takeIf { it in 90.0..550.0 }
                }
                .sorted()
        val pace =
            if (samples.isEmpty()) 290.0 else samples[(samples.size - 1) / 2].coerceAtMost(450.0)
        val gap = getOrNull(i + 1)?.let { (it.time - line.time).coerceAtLeast(1L) }
        val estimate = (pace * totals[i]).coerceAtLeast(450.0).toLong()
        val span =
            minOf(
                    line.duration.takeIf { it > 0 } ?: estimate,
                    gap ?: Long.MAX_VALUE,
                    if (line.duration > 0) Long.MAX_VALUE
                    else gap?.let { (it * .94).toLong() } ?: Long.MAX_VALUE,
                )
                .coerceAtLeast(1)
        var acc = 0.0
        val words =
            parts.mapIndexed { j, w ->
                val a = line.time + (span * acc / totals[i]).toLong()
                acc += weights[i][j]
                val b = line.time + (span * acc / totals[i]).toLong()
                val start = w.start.takeIf { it >= 0 } ?: a
                w.copy(start = start, end = w.end.takeIf { it > start } ?: maxOf(start + 1, b))
            }
        line.copy(words = words)
    }
}

// A vertical stroke can advance only one page, even at high velocity.
fun pageDirection(distanceDp: Float, velocityDp: Float): Int {
    val travel = distanceDp + velocityDp.coerceIn(-1300f, 1300f) * .085f
    return when {
        distanceDp > 10f && travel > 52f -> 1
        distanceDp < -10f && travel < -52f -> -1
        else -> 0
    }
}

internal fun swipeTab(tab: Int, dx: Float, dy: Float, width: Float): Int {
    if (
        kotlin.math.abs(dx) < (width * .15f).coerceIn(42f, 76f) ||
            kotlin.math.abs(dx) <= kotlin.math.abs(dy) * 1.35f
    )
        return tab
    return (tab + if (dx < 0) 1 else -1).coerceIn(0, 2)
}

internal fun isReturnSpace(x: Float, y: Float, width: Int, blankTop: Int): Boolean =
    y < blankTop || x > width * .60f
