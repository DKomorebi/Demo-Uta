import type { AlbumPalette } from "@/lib/client-utils";

// 将封面取色混入深灰底，限制亮度，避免高饱和封面影响歌词对比度。
function tint(rgb: AlbumPalette["c1"], strength: number) {
  return `rgb(${rgb.map(channel => Math.round(24 + channel * strength)).join(", ")})`;
}

export function SoftBackground({ palette, active }: { palette: AlbumPalette; active: boolean }) {
  return (
    <div
      aria-hidden="true"
      className="soft-background pointer-events-none fixed inset-0"
      style={{
        opacity: active ? 1 : 0,
        backgroundColor: tint(palette.c3, 0.1),
        color: tint(palette.c1, 0.24),
      }}
    >
      <div className="absolute inset-0" style={{ color: tint(palette.c2, 0.18) }} />
    </div>
  );
}
