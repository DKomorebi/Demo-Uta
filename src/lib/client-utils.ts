export interface AlbumPalette {
  c1: [number, number, number];
  c2: [number, number, number];
  c3: [number, number, number];
  accent: [number, number, number];
}

export function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const s = Math.floor(sec);
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem < 10 ? "0" : ""}${rem}`;
}

export function getProxiedCoverUrl(rawCover?: string): string {
  if (!rawCover) return "";
  if (rawCover.startsWith("/api/cover-proxy") || rawCover.startsWith("data:")) return rawCover;
  return `/api/cover-proxy?url=${encodeURIComponent(rawCover)}`;
}

export function makeFallbackCover(title = "詠歌"): string {
  const ch = (Array.from(String(title).trim())[0] || "詠").replace(/[<>&"']/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#273a5c"/>
        <stop offset="55%" stop-color="#3d4976"/>
        <stop offset="100%" stop-color="#192033"/>
      </linearGradient>
    </defs>
    <rect width="512" height="512" fill="url(#g)"/>
    <text x="256" y="294" text-anchor="middle" fill="rgba(255,255,255,0.88)" font-family="Noto Sans, Noto Sans JP, Noto Sans SC, Noto Sans KR, sans-serif" font-size="112" font-weight="700">${ch}</text>
  </svg>`;
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}

const SMALL_KANA_RE = /[ゃゅょぁぃぅぇぉャュョァィゥェォ]/;

// 没有逐字时间戳时，用相对权重分配演唱时长，标点和小假名只占部分拍长。
export function countMoraWeight(kanaOrText: string): number {
  if (!kanaOrText) return 0.5;
  let weight = 0;
  for (const ch of Array.from(kanaOrText)) {
    if (/\s/.test(ch)) weight += 0.28;
    else if (/[、。，．！？!?,.\-〜~「」『』()（）]/.test(ch)) weight += 0.35;
    else if (SMALL_KANA_RE.test(ch)) weight += 0.25;
    else if (ch === "っ" || ch === "ッ") weight += 0.65;
    else weight += 1.0;
  }
  return Math.max(0.4, weight);
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return [h, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  h = ((h % 1) + 1) % 1;
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const h2r = (t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [
    Math.round(h2r(h + 1 / 3) * 255),
    Math.round(h2r(h) * 255),
    Math.round(h2r(h - 1 / 3) * 255),
  ];
}

export const DEFAULT_PALETTE: AlbumPalette = {
  c1: [76, 138, 224],
  c2: [162, 92, 186],
  c3: [38, 72, 124],
  accent: [255, 217, 138],
};

const paletteCache = new Map<string, AlbumPalette>();

export function extractAlbumPalette(img: HTMLImageElement, cacheKey?: string): AlbumPalette | null {
  if (cacheKey && paletteCache.has(cacheKey)) {
    return paletteCache.get(cacheKey)!;
  }
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 48;
    canvas.height = 48;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, 48, 48);
    const px = ctx.getImageData(0, 0, 48, 48).data;

    // 按色相分组，优先选取饱和度较高、亮度适中的颜色，减少黑白背景对配色的影响。
    const bins = Array.from({ length: 12 }, () => ({ w: 0, r: 0, g: 0, b: 0 }));
    for (let i = 0; i < px.length; i += 8) {
      const r = px[i], g = px[i + 1], b = px[i + 2];
      const [h, s, l] = rgbToHsl(r, g, b);
      if (l < 0.06 || l > 0.95) continue;
      const weight = (0.18 + s * 3.0) * (1 - Math.abs(l - 0.5) * 1.1);
      const idx = Math.min(11, Math.floor(h * 12));
      bins[idx].w += weight;
      bins[idx].r += r * weight;
      bins[idx].g += g * weight;
      bins[idx].b += b * weight;
    }

    bins.sort((a, b) => b.w - a.w);
    const top1 = bins[0].w > 0 ? bins[0] : { w: 1, r: 90, g: 150, b: 235 };
    const [h1, s1] = rgbToHsl(top1.r / top1.w, top1.g / top1.w, top1.b / top1.w);

    // 色相首尾相接，按环上的较短距离筛选与主色有明显差异的第二种颜色。
    let top2 = null;
    for (let i = 1; i < bins.length; i++) {
      if (bins[i].w <= 0.1) continue;
      const [hCand] = rgbToHsl(bins[i].r / bins[i].w, bins[i].g / bins[i].w, bins[i].b / bins[i].w);
      const dist = Math.min(Math.abs(hCand - h1), 1 - Math.abs(hCand - h1));
      if (dist >= 0.08) {
        top2 = bins[i];
        break;
      }
    }

    const c1 = hslToRgb(h1, Math.max(0.54, Math.min(0.90, s1 * 1.22)), 0.50);
    const c2 = top2
      ? hslToRgb(
          rgbToHsl(top2.r / top2.w, top2.g / top2.w, top2.b / top2.w)[0],
          Math.max(0.48, Math.min(0.84, s1 * 1.08)),
          0.46
        )
      : hslToRgb(h1 + 0.12, Math.max(0.50, s1), 0.44);
    const c3 = hslToRgb(h1 - 0.10, Math.max(0.40, s1 * 0.88), 0.30);
    const accent = hslToRgb(h1, Math.max(0.66, Math.min(0.94, s1 * 1.2)), 0.80);

    const pal: AlbumPalette = { c1, c2, c3, accent };
    if (cacheKey) paletteCache.set(cacheKey, pal);
    return pal;
  } catch {
    return null;
  }
}
