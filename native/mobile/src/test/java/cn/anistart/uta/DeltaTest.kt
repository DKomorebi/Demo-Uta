package cn.anistart.uta

import java.io.*
import java.util.zip.GZIPOutputStream
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class DeltaTest {
    @get:Rule val tmp = TemporaryFolder()

    @Test
    fun appliesSignedSeeksAndRejectsTruncation() {
        val base = tmp.newFile().apply { writeText("abcd") }
        val patch = tmp.newFile()
        val result = tmp.newFile()
        DataOutputStream(GZIPOutputStream(patch.outputStream())).use {
            it.writeInt(0x44555431)
            it.writeLong(5)
            it.writeInt(2)
            it.writeInt(1)
            it.writeInt(-2)
            it.write(byteArrayOf(1, -1, 33))
            it.writeInt(2)
            it.writeInt(0)
            it.writeInt(0)
            it.writeShort(0)
        }
        applyDelta(base, patch, result, 5)
        assertEquals("ba!ab", result.readText())
        assertThrows(IllegalArgumentException::class.java) { applyDelta(base, patch, result, 3) }
        patch.writeBytes(patch.readBytes().dropLast(1).toByteArray())
        assertThrows(IOException::class.java) { applyDelta(base, patch, result, 5) }
    }

    @Test
    fun fallsBackWhenBaseDiffers() {
        val base = tmp.newFile().apply { writeText("abc") }
        val info =
            json(
                "size" to 2,
                "sha256" to base.digest256(),
                "from" to 1,
                "baseSha256" to base.digest256(),
            )
        val data =
            json(
                "versionCode" to 2,
                "apk" to json("size" to 3, "sha256" to base.digest256()),
                "patch" to info,
            )
        assertNull(parseRelease(data, 2, base))
        assertNotNull(parseRelease(data, 1, base)?.delta)
        base.writeText("def")
        assertNull(parseRelease(data, 1, base)?.delta)
        assertFalse(parseRelease(data, 1, base)!!.full.matches(base))
    }

    @Test
    fun stagedRelease() {
        val path = System.getenv("UTA_VERIFY_DIR") ?: return
        val folder = File(path)
        val data = JSONObject(File(folder, "latest.json").readText())
        val code = data.getLong("versionCode")
        val full = File(folder, "$code.apk")
        assertTrue(Artifact(data.getJSONObject("apk")).matches(full))
        val from = data.optJSONObject("patch")?.getLong("from") ?: return
        val base = File(folder, "$from.apk")
        val change = File(folder, "$from-$code.dut")
        val release = parseRelease(data, from, base)!!
        assertTrue(release.delta!!.matches(change))
        val out = tmp.newFile()
        applyDelta(base, change, out, release.full.size)
        assertTrue(release.full.matches(out))
    }
}
