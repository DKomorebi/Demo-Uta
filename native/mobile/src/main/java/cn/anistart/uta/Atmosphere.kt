package cn.anistart.uta

import android.os.Build
import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.*
import androidx.compose.ui.geometry.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.*
import androidx.compose.ui.graphics.layer.*
import androidx.compose.ui.layout.*
import androidx.compose.ui.platform.*
import androidx.compose.ui.unit.*
import androidx.core.graphics.drawable.toBitmap
import coil.imageLoader
import coil.request.ImageRequest
import kotlin.math.*
import kotlinx.coroutines.isActive

private class Frost(val layer: GraphicsLayer) {
    var origin by mutableStateOf(Offset.Zero)
}

private val LocalFrost = staticCompositionLocalOf<Frost?> { null }

@Composable
fun FrostHost(content: @Composable () -> Unit) {
    val layer = rememberGraphicsLayer()
    CompositionLocalProvider(
        LocalFrost provides remember(layer) { Frost(layer) },
        content = content,
    )
}

// Capture the background only. A panel can sample it without recording itself.
fun Modifier.frostSource(): Modifier = composed {
    val source = LocalFrost.current ?: return@composed this
    if (Build.VERSION.SDK_INT < 31 || LocalInspectionMode.current) return@composed this
    onGloballyPositioned { source.origin = it.positionInWindow() }
        .drawWithContent {
            source.layer.record { this@drawWithContent.drawContent() }
            drawLayer(source.layer)
        }
}

// Refraction samples only the backing layer, never the text or icons drawn over it.
@androidx.annotation.RequiresApi(33)
private fun lensEffect(bounds: IntSize, radius: Float, blur: Float): RenderEffect {
    val shader =
        android.graphics.RuntimeShader(
            """
        uniform shader scene;
        uniform float2 extent;
        uniform float corner;
        uniform float glintWidth;
        half4 main(float2 pos) {
            float2 center = extent * 0.5;
            float2 p = pos - center;
            float2 q = abs(p) - (center - float2(corner));
            float2 curved = max(q,float2(0.0));
            float depth = max(0.0,corner - length(curved) - min(max(q.x,q.y),0.0));
            float2 n = sign(p) * curved / max(length(curved),0.001);
            // Bend the backdrop gently; keep reflections independent of the lens depth.
            float rim = 1.0 - smoothstep(0.0,corner*0.52,depth);
            float specular = 1.0 - smoothstep(0.0,glintWidth,depth);
            float2 uv = pos - n*(corner * 0.27 * rim * rim);
            half4 sampleColor = scene.eval(uv);
            float3 rgb = float3(sampleColor.rgb);
            float luminance = dot(rgb,float3(0.2126,0.7152,0.0722));
            float shine = dot(n,float2(-0.52,-0.85));
            float light = 0.12 * pow(abs(shine),4.0) * specular;
            // Vibrancy: lift the saturation the blur washes out, like iOS glass.
            float3 color = mix(float3(luminance),rgb,1.24) + float3(light);
            return half4(half3(clamp(color,0.0,1.0)),sampleColor.a);
        }
    """
                .trimIndent()
        )
    shader.setFloatUniform("extent", bounds.width.toFloat(), bounds.height.toFloat())
    shader.setFloatUniform("corner", radius)
    shader.setFloatUniform("glintWidth", radius * .06f)
    val lens = android.graphics.RenderEffect.createRuntimeShaderEffect(shader, "scene")
    val frosted =
        android.graphics.RenderEffect.createBlurEffect(
            blur,
            blur,
            android.graphics.Shader.TileMode.CLAMP,
        )
    return android.graphics.RenderEffect.createChainEffect(lens, frosted).asComposeRenderEffect()
}

// Blur first, then restore saturation, for panels without the lens shader.
@androidx.annotation.RequiresApi(31)
private fun frostEffect(blur: Float): RenderEffect {
    val vivid =
        android.graphics.RenderEffect.createColorFilterEffect(
            android.graphics.ColorMatrixColorFilter(
                android.graphics.ColorMatrix().apply { setSaturation(1.22f) }
            )
        )
    val frosted =
        android.graphics.RenderEffect.createBlurEffect(
            blur,
            blur,
            android.graphics.Shader.TileMode.CLAMP,
        )
    return android.graphics.RenderEffect.createChainEffect(vivid, frosted).asComposeRenderEffect()
}

// Edge light of a thick pane: bright upper rim, faint return along the bottom.
// The stroke is centred on the outline and the shape clip keeps the inner half.
fun DrawScope.rim(shape: Shape, strength: Float = 1f) {
    val outline = shape.createOutline(size, layoutDirection, this)
    drawOutline(
        outline,
        Brush.linearGradient(
            0f to White.copy(.36f * strength),
            .45f to White.copy(.06f * strength),
            .7f to White.copy(.03f * strength),
            1f to White.copy(.15f * strength),
            start = Offset.Zero,
            end = Offset(size.minDimension * .5f, size.height),
        ),
        style = Stroke(2.dp.toPx()),
    )
}

internal fun android.content.Context.economyGlass(): Boolean =
    getSystemService(android.app.ActivityManager::class.java)?.let {
        it.isLowRamDevice || it.memoryClass < 192
    } ?: false

fun Modifier.glass(shape: Shape = Round, liquid: Boolean = false): Modifier = composed {
    val context = LocalContext.current
    val light = remember(context) { context.economyGlass() }
    val src = LocalFrost.current
    val base = clip(shape)
    val gloss =
        remember(liquid) {
            Brush.verticalGradient(
                0f to White.copy(if (liquid) .085f else .07f),
                .45f to White.copy(.012f),
                1f to White.copy(.035f),
            )
        }
    if (light || src == null || Build.VERSION.SDK_INT < 31 || LocalInspectionMode.current)
        return@composed base.drawWithContent {
            drawRect(Color(0xD111141C))
            drawRect(gloss)
            rim(shape, .8f)
            drawContent()
        }
    var bounds by remember { mutableStateOf(IntSize.Zero) }
    val layer = rememberGraphicsLayer()
    var origin by remember { mutableStateOf(Offset.Zero) }
    val density = LocalDensity.current
    val effect =
        remember(bounds, liquid, density, shape) {
            val blur = with(density) { if (liquid) 11.dp.toPx() else 19.dp.toPx() }
            val fallback =
                runCatching { frostEffect(blur) }
                    .getOrElse { BlurEffect(blur, blur, TileMode.Clamp) }
            val radius =
                minOf(
                    minOf(bounds.width, bounds.height) / 2f,
                    with(density) { if (shape == CircleShape) 40.dp.toPx() else 28.dp.toPx() },
                )
            if (liquid && Build.VERSION.SDK_INT >= 33 && radius > 0)
                runCatching { lensEffect(bounds, radius, blur) }.getOrElse { fallback }
            else fallback
        }
    base
        .onSizeChanged { bounds = it }
        .onGloballyPositioned { origin = it.positionInWindow() }
        .drawWithContent {
            val delta = src.origin - origin
            if (src.layer.size.width > 0) {
                layer.record { translate(delta.x, delta.y) { drawLayer(src.layer) } }
                layer.renderEffect = effect
                drawLayer(layer)
            }
            drawRect(Ink.copy(if (liquid) .2f else .3f))
            drawRect(gloss)
            rim(shape, if (liquid) 1f else .75f)
            drawContent()
        }
}

private val defaults = listOf(Color(0xFFB16249), Color(0xFF70506E), Color(0xFF1C6174))

@Composable
fun Atmosphere(url: String, quiet: Boolean = false) {
    val context = LocalContext.current
    var target by remember { mutableStateOf(defaults) }
    LaunchedEffect(url) {
        if (url.isBlank()) return@LaunchedEffect
        val request =
            ImageRequest.Builder(context).data(coverUrl(url)).allowHardware(false).size(56).build()
        val art =
            context.imageLoader.execute(request).drawable?.toBitmap(12, 12) ?: return@LaunchedEffect
        val sampled =
            listOf(0..3, 4..7, 8..11).map { band ->
                val hsv = FloatArray(3)
                val best =
                    band
                        .flatMap { y -> (0..11).map { x -> art.getPixel(x, y) } }
                        .maxBy {
                            android.graphics.Color.colorToHSV(it, hsv)
                            hsv[1] * .7f + hsv[2] * .3f
                        }
                android.graphics.Color.colorToHSV(best, hsv)
                hsv[1] = hsv[1] * .63f
                hsv[2] = (.24f + hsv[2] * .43f)
                Color(android.graphics.Color.HSVToColor(hsv))
            }
        target = sampled
    }
    val colors = target.map { animateColorAsState(it, spring(.96f, 38f), label = "封面色") }
    val phase = remember { Animatable(0f) }
    LaunchedEffect(quiet) {
        if (!quiet && !context.economyGlass()) {
            var direction = 1f
            while (kotlinx.coroutines.currentCoroutineContext().isActive) {
                phase.animateTo(direction * 2.3f, spring(.94f, .18f))
                withFrameNanos {}
                direction = -direction
            }
        }
    }
    Canvas(Modifier.fillMaxSize().background(Ink)) {
        val angle = if (quiet) 0f else phase.value
        val w = size.width
        val h = size.height
        val centers =
            listOf(
                Offset(w * (.15f + .33f * sin(angle)), h * .08f),
                Offset(w * (.93f + .14f * cos(angle)), h * (.4f + .22f * sin(angle))),
                Offset(w * (.35f - .24f * cos(angle)), h * (.82f + .05f * cos(angle))),
            )
        for (i in centers.indices) {
            val c = colors[i].value
            drawRect(Brush.radialGradient(listOf(c, c.copy(.0f)), centers[i], max(w, h) * .69f))
        }
        drawRect(
            Brush.verticalGradient(
                if (quiet) listOf(Ink.copy(.46f), Ink.copy(.94f), Ink.copy(.69f))
                else listOf(Ink.copy(.21f), Ink.copy(.16f), Ink.copy(.42f))
            )
        )
    }
}
