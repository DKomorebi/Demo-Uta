package cn.anistart.uta

import android.content.Context
import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor.AudioFormat
import androidx.media3.common.audio.BaseAudioProcessor
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.audio.DefaultAudioSink
import java.nio.ByteBuffer
import kotlin.math.exp
import kotlin.math.roundToInt

// Subtract the common stereo signal above the bass band. Ramp changes to avoid clicks.
internal class CenterCut(private val rate: Int) {
    private val alpha = 1f - exp(-2f * Math.PI.toFloat() * 155f / rate)
    private val step = 1f / (rate * .02f)
    private var bass = 0f
    private var mix = 0f

    fun process(input: ByteBuffer, output: ByteBuffer, keep: Float) {
        val target = 1f - keep.coerceIn(0f, 1f)
        while (input.remaining() >= 4) {
            val l = input.short.toInt()
            val r = input.short.toInt()
            val mid = (l + r) * .5f
            bass += alpha * (mid - bass)
            mix += (target - mix).coerceIn(-step, step)
            val cut = ((mid - bass) * mix).roundToInt()
            output.putShort((l - cut).coerceIn(-32768, 32767).toShort())
            output.putShort((r - cut).coerceIn(-32768, 32767).toShort())
        }
    }
}

@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
private class VocalProcessor : BaseAudioProcessor() {
    private var filter: CenterCut? = null

    override fun onConfigure(inputAudioFormat: AudioFormat): AudioFormat =
        if (inputAudioFormat.channelCount == 2 && inputAudioFormat.encoding == C.ENCODING_PCM_16BIT)
            inputAudioFormat
        else AudioFormat.NOT_SET

    override fun onFlush() {
        filter = if (isActive) CenterCut(inputAudioFormat.sampleRate) else null
    }

    override fun queueInput(inputBuffer: ByteBuffer) {
        val out = replaceOutputBuffer(inputBuffer.remaining())
        val active = filter
        if (active == null) out.put(inputBuffer)
        else active.process(inputBuffer, out, Playback.vocal)
        out.flip()
    }
}

@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
internal class PracticeRenderers(context: Context) : DefaultRenderersFactory(context) {
    override fun buildAudioSink(
        context: Context,
        enableFloatOutput: Boolean,
        enableAudioTrackPlaybackParams: Boolean,
    ): AudioSink =
        DefaultAudioSink.Builder(context).setAudioProcessors(arrayOf(VocalProcessor())).build()
}
