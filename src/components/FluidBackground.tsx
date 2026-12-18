"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import type { AlbumPalette } from "@/lib/client-utils";

interface FluidBackgroundProps {
  coverUrl: string;
  palette: AlbumPalette;
  active: boolean;
  bassRef: React.MutableRefObject<number>;
  highRef: React.MutableRefObject<number>;
  pointerRef: React.MutableRefObject<{ x: number; y: number }>;
  reduceMotion: boolean;
}

const VERT_SRC = `
  attribute vec2 a_pos;
  varying vec2 v_uv;
  void main() {
    v_uv = a_pos * 0.5 + 0.5;
    gl_Position = vec4(a_pos, 0.0, 1.0);
  }
`;

const FRAG_SRC = `
  precision mediump float;
  varying vec2 v_uv;
  uniform vec2 u_res;
  uniform float u_time;
  uniform float u_bass;
  uniform float u_high;
  uniform vec2 u_mouse;
  uniform vec3 u_c1;
  uniform vec3 u_c2;
  uniform vec3 u_c3;
  uniform vec3 u_accent;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.52;
    mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = rot * p * 2.03;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 uv = v_uv;
    float aspect = u_res.x / max(1.0, u_res.y);
    vec2 p = (uv - 0.5) * vec2(aspect, 1.0) * 1.65;
    p += (u_mouse - 0.5) * 0.10;
    float t = u_time * 0.13;

    vec2 q = vec2(
      fbm(p + vec2(0.0, 0.0) + t * 0.52),
      fbm(p + vec2(5.2, 1.3) - t * 0.44)
    );

    vec2 r = vec2(
      fbm(p + 1.65 * q + vec2(1.7, 9.2) + t * (0.38 + u_bass * 0.22)),
      fbm(p + 1.65 * q + vec2(8.3, 2.8) - t * (0.34 + u_high * 0.16))
    );

    float f = fbm(p + 1.35 * r);

    vec3 col = mix(u_c3 * 0.36, u_c1 * 0.82, smoothstep(0.18, 0.76, f));
    col = mix(col, u_c2 * 0.78, smoothstep(0.32, 0.88, length(q)));

    float ridge = pow(clamp(f * 1.18 - 0.24, 0.0, 1.0), 3.2);
    float silk = smoothstep(0.60, 0.94, r.x * r.y * 1.45 + u_bass * 0.18);
    col += u_accent * (ridge * 0.22 + silk * (0.15 + u_bass * 0.16));

    float edgeFade = 1.0 - smoothstep(0.38, 1.15, length((uv - 0.5) * vec2(1.15, 1.25)));
    col *= (0.42 + 0.52 * edgeFade);

    gl_FragColor = vec4(col, 1.0);
  }
`;

export function FluidBackground({
  coverUrl,
  palette,
  active,
  bassRef,
  highRef,
  pointerRef,
  reduceMotion,
}: FluidBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const slotARef = useRef<HTMLDivElement | null>(null);
  const slotBRef = useRef<HTMLDivElement | null>(null);
  const activeSlotRef = useRef<"a" | "b">("a");
  const lastCoverRef = useRef("");
  const activeRef = useRef(active);
  const reduceMotionRef = useRef(reduceMotion);

  const shaderColorsRef = useRef({
    c1r: palette.c1[0] / 255,
    c1g: palette.c1[1] / 255,
    c1b: palette.c1[2] / 255,
    c2r: palette.c2[0] / 255,
    c2g: palette.c2[1] / 255,
    c2b: palette.c2[2] / 255,
    c3r: palette.c3[0] / 255,
    c3g: palette.c3[1] / 255,
    c3b: palette.c3[2] / 255,
    ar: palette.accent[0] / 255,
    ag: palette.accent[1] / 255,
    ab: palette.accent[2] / 255,
  });

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    reduceMotionRef.current = reduceMotion;
  }, [reduceMotion]);

  // GSAP 平滑驱动 WebGL Uniforms 专辑主题色过渡
  useEffect(() => {
    const tween = gsap.to(shaderColorsRef.current, {
      c1r: palette.c1[0] / 255,
      c1g: palette.c1[1] / 255,
      c1b: palette.c1[2] / 255,
      c2r: palette.c2[0] / 255,
      c2g: palette.c2[1] / 255,
      c2b: palette.c2[2] / 255,
      c3r: palette.c3[0] / 255,
      c3g: palette.c3[1] / 255,
      c3b: palette.c3[2] / 255,
      ar: palette.accent[0] / 255,
      ag: palette.accent[1] / 255,
      ab: palette.accent[2] / 255,
      duration: reduceMotion ? 0 : 1.35,
      ease: "power2.inOut",
      overwrite: "auto",
    });
    return () => {
      tween.kill();
    };
  }, [palette, reduceMotion]);

  // 双缓冲专辑封面景深背景交叉溶解
  useEffect(() => {
    if (!coverUrl || coverUrl === lastCoverRef.current) return;
    lastCoverRef.current = coverUrl;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (lastCoverRef.current !== coverUrl) return;
      const nextEl = activeSlotRef.current === "a" ? slotBRef.current : slotARef.current;
      const prevEl = activeSlotRef.current === "a" ? slotARef.current : slotBRef.current;
      if (!nextEl || !prevEl) return;
      nextEl.style.backgroundImage = `url("${coverUrl}")`;
      nextEl.style.opacity = "1";
      prevEl.style.opacity = "0";
      activeSlotRef.current = activeSlotRef.current === "a" ? "b" : "a";
      if (!reduceMotionRef.current) {
        gsap.fromTo(nextEl, { scale: 1.15 }, { scale: 1.06, duration: 2.2, ease: "power2.out", overwrite: "auto" });
      }
    };
    img.src = coverUrl;
  }, [coverUrl]);

  // WebGL 域扭曲流体着色器主渲染循环
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let gl: WebGLRenderingContext | null = null;
    let program: WebGLProgram | null = null;
    let buffer: WebGLBuffer | null = null;
    let uniforms: Record<string, WebGLUniformLocation | null> | null = null;

    try {
      gl = (canvas.getContext("webgl", { alpha: true, antialias: false, premultipliedAlpha: false }) ||
        canvas.getContext("experimental-webgl")) as WebGLRenderingContext | null;
      if (gl) {
        const compile = (type: number, src: string) => {
          const sh = gl!.createShader(type)!;
          gl!.shaderSource(sh, src);
          gl!.compileShader(sh);
          if (!gl!.getShaderParameter(sh, gl!.COMPILE_STATUS)) {
            throw new Error(gl!.getShaderInfoLog(sh) || "Shader compile error");
          }
          return sh;
        };
        const prog = gl.createProgram()!;
        program = prog;
        const vertex = compile(gl.VERTEX_SHADER, VERT_SRC);
        const fragment = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
        gl.attachShader(prog, vertex);
        gl.attachShader(prog, fragment);
        gl.deleteShader(vertex);
        gl.deleteShader(fragment);
        gl.linkProgram(prog);
        gl.useProgram(prog);

        buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const aPos = gl.getAttribLocation(prog, "a_pos");
        gl.enableVertexAttribArray(aPos);
        gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

        uniforms = {
          res: gl.getUniformLocation(prog, "u_res"),
          time: gl.getUniformLocation(prog, "u_time"),
          bass: gl.getUniformLocation(prog, "u_bass"),
          high: gl.getUniformLocation(prog, "u_high"),
          mouse: gl.getUniformLocation(prog, "u_mouse"),
          c1: gl.getUniformLocation(prog, "u_c1"),
          c2: gl.getUniformLocation(prog, "u_c2"),
          c3: gl.getUniformLocation(prog, "u_c3"),
          accent: gl.getUniformLocation(prog, "u_accent"),
        };
      }
    } catch {
      gl = null;
    }

    const resize = () => {
      const scale = 0.65;
      canvas.width = Math.max(1, Math.floor(window.innerWidth * scale));
      canvas.height = Math.max(1, Math.floor(window.innerHeight * scale));
      if (gl) gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resize();
    window.addEventListener("resize", resize);

    let rafId = 0;
    const render = (nowMs: number) => {
      if (activeRef.current && gl && uniforms) {
        const sc = shaderColorsRef.current;
        gl.uniform2f(uniforms.res, canvas.width, canvas.height);
        gl.uniform1f(uniforms.time, reduceMotionRef.current ? 1.0 : nowMs * 0.001);
        gl.uniform1f(uniforms.bass, bassRef.current);
        gl.uniform1f(uniforms.high, highRef.current);
        gl.uniform2f(uniforms.mouse, pointerRef.current.x, 1.0 - pointerRef.current.y);
        gl.uniform3f(uniforms.c1, sc.c1r, sc.c1g, sc.c1b);
        gl.uniform3f(uniforms.c2, sc.c2r, sc.c2g, sc.c2b);
        gl.uniform3f(uniforms.c3, sc.c3r, sc.c3g, sc.c3b);
        gl.uniform3f(uniforms.accent, sc.ar, sc.ag, sc.ab);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      rafId = requestAnimationFrame(render);
    };
    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      if (gl) {
        gl.useProgram(null);
        gl.deleteBuffer(buffer);
        gl.deleteProgram(program);
      }
    };
  }, [bassRef, highRef, pointerRef]);

  return (
    <div className="fixed inset-0 z-0 overflow-hidden bg-[#0a0d16] pointer-events-none" aria-hidden="true">
      <div
        ref={slotARef}
        className="absolute -inset-[8%] bg-cover bg-center opacity-100 transition-opacity duration-[820ms] ease-cinema"
        style={{ filter: "blur(24px) saturate(142%) brightness(0.54)", transform: "scale(1.08)" }}
      />
      <div
        ref={slotBRef}
        className="absolute -inset-[8%] bg-cover bg-center opacity-0 transition-opacity duration-[820ms] ease-cinema"
        style={{ filter: "blur(24px) saturate(142%) brightness(0.54)", transform: "scale(1.08)" }}
      />
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full opacity-[0.48] mix-blend-screen"
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 88% 76% at 50% 48%, rgba(6, 8, 13, 0.22) 0%, rgba(5, 6, 11, 0.56) 66%, rgba(3, 4, 7, 0.85) 100%), linear-gradient(to bottom, rgba(4, 5, 9, 0.42) 0%, transparent 22%, transparent 78%, rgba(3, 4, 8, 0.72) 100%)",
        }}
      />
      <div className="cinema-grain absolute inset-0 opacity-[0.032] mix-blend-overlay" />
    </div>
  );
}
