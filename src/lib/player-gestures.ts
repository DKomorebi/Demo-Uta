export type PlayerGestureZone = "lyrics" | "control" | "none";

export const LONG_PRESS_MS = 700;
export const HOLD_RING_DELAY_MS = 300;

export interface PlayerRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function pointInRect(x: number, y: number, rect: PlayerRect, padding = 0) {
  return x >= rect.left - padding && x <= rect.right + padding &&
    y >= rect.top - padding && y <= rect.bottom + padding;
}

// 只给歌词文字的命中区域留少量容差，整行两侧的留白仍可控制播放。
export function playerZoneAt(x: number, y: number, lyricRects: PlayerRect[], padding = 6): PlayerGestureZone {
  return lyricRects.some(rect => pointInRect(x, y, rect, padding)) ? "lyrics" : "control";
}

export function lockAxis(dx: number, dy: number, threshold = 12): "x" | "y" | null {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < threshold) return null;
  return Math.abs(dx) > Math.abs(dy) ? "x" : "y";
}

export function volumeFromDrag(startVolume: number, dy: number, span: number) {
  if (span <= 0) return startVolume;
  return Math.min(1, Math.max(0, startVolume - dy / span));
}

export function volumeDragSpan(height: number) {
  return Math.max(180, height * 0.55);
}

// 结束手势时还需判断主方向的位移占比，避免斜向浏览歌词时误切歌。
export function isHorizontalSwipe(dx: number, dy: number) {
  return Math.abs(dx) >= 64 && Math.abs(dx) > Math.abs(dy) * 1.35;
}

export function isDownSwipe(dy: number, dx: number, threshold = 56) {
  return dy >= threshold && dy > Math.abs(dx) * 1.25;
}

export function isUpSwipe(dy: number, dx: number, threshold = 72) {
  return dy <= -threshold && Math.abs(dy) > Math.abs(dx) * 1.25;
}
