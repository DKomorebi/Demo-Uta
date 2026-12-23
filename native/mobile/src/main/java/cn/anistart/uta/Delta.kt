package cn.anistart.uta

import java.io.*
import java.security.MessageDigest
import java.util.zip.GZIPInputStream
import org.json.JSONObject

internal const val MAX_APK = 256L * 1024 * 1024

internal fun File.digest256(): String {
    val hash = MessageDigest.getInstance("SHA-256")
    inputStream().use { stream ->
        val buffer = ByteArray(65536)
        while (true) {
            val n = stream.read(buffer)
            if (n < 0) break
            hash.update(buffer, 0, n)
        }
    }
    return hash.digest().joinToString("") { "%02x".format(it) }
}

internal data class Artifact(val size: Long, val sha: String) {
    constructor(j: JSONObject) : this(j.getLong("size"), j.getString("sha256"))

    init {
        require(size in 1..MAX_APK && sha.matches(Regex("[a-f0-9]{64}")))
    }

    fun matches(f: File) = f.isFile && f.length() == size && f.digest256() == sha
}

internal data class Release(
    val code: Long,
    val notes: String,
    val full: Artifact,
    val delta: Artifact?,
)

internal fun parseRelease(data: JSONObject, version: Long, base: File): Release? {
    val code = data.getLong("versionCode")
    if (code <= version) return null
    val full = Artifact(data.getJSONObject("apk"))
    val delta =
        data.optJSONObject("patch")?.let {
            runCatching {
                    Artifact(it).takeIf { part ->
                        part.size < full.size &&
                            it.getLong("from") == version &&
                            it.getString("baseSha256") == base.digest256()
                    }
                }
                .getOrNull()
        }
    return Release(code, data.optString("notes").take(1600), full, delta)
}

// BSDiff control triples plus their difference and literal bytes, interleaved for
// streaming on Android. The publisher transcodes BSDIFF40's bzip2 to gzip.
internal fun applyDelta(base: File, patch: File, out: File, expected: Long) {
    require(expected in 1..MAX_APK)
    DataInputStream(GZIPInputStream(patch.inputStream().buffered(), 65536).buffered()).use { input
        ->
        require(input.readInt() == 0x44555431 && input.readLong() == expected)
        RandomAccessFile(base, "r").use { old ->
            out.outputStream().buffered().use { result ->
                val buf = ByteArray(65536)
                val prev = ByteArray(buf.size)
                var pos = 0L
                var remaining = expected
                var triples = 0
                while (remaining > 0) {
                    val diff = input.readInt()
                    val extra = input.readInt()
                    val seek = input.readInt()
                    require(
                        ++triples <= 1000000 &&
                            diff >= 0 &&
                            extra >= 0 &&
                            diff.toLong() + extra <= remaining
                    )
                    fun transfer(length: Int, add: Boolean) {
                        var left = length
                        while (left > 0) {
                            val n = minOf(left, buf.size)
                            input.readFully(buf, 0, n)
                            if (add) {
                                val start = (-pos).coerceIn(0, n.toLong()).toInt()
                                val end = (old.length() - pos).coerceIn(0, n.toLong()).toInt()
                                if (end > start) {
                                    old.seek(pos + start)
                                    old.readFully(prev, start, end - start)
                                    for (i in start until end) buf[i] = (buf[i] + prev[i]).toByte()
                                }
                                pos += n
                            }
                            result.write(buf, 0, n)
                            left -= n
                        }
                    }
                    transfer(diff, true)
                    transfer(extra, false)
                    pos += seek
                    remaining -= diff.toLong() + extra
                }
                require(input.read() == -1)
            }
        }
    }
}
