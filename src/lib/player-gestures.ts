import { GESTURE } from "../config/interaction.ts";

export type PlayerGestureZone = "lyrics" | "control" | "none";

export { HOLD_RING_DELAY_MS, LONG_PRESS_MS } from "../config/interaction.ts";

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
export function playerZoneAt(x: number, y: number, lyricRects: PlayerRect[], padding: number = GESTURE.lyricPadding): PlayerGestureZone {
  return lyricRects.some(rect => pointInRect(x, y, rect, padding)) ? "lyrics" : "control";
}

export function lockAxis(dx: number, dy: number, threshold: number = GESTURE.axisThreshold): "x" | "y" | null {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < threshold) return null;
  return Math.abs(dx) > Math.abs(dy) ? "x" : "y";
}

export function volumeFromDrag(startVolume: number, dy: number, span: number) {
  if (span <= 0) return startVolume;
  return Math.min(1, Math.max(0, startVolume - dy / span));
}

export function volumeDragSpan(height: number) {
  return Math.max(GESTURE.minVolumeSpan, height * GESTURE.volumeHeightRatio);
}

// 结束手势时还需判断主方向的位移占比，避免斜向浏览歌词时误切歌。
export function isHorizontalSwipe(dx: number, dy: number) {
  return Math.abs(dx) >= GESTURE.horizontalDistance && Math.abs(dx) > Math.abs(dy) * GESTURE.horizontalRatio;
}

export function isDownSwipe(dy: number, dx: number, threshold: number = GESTURE.downDistance) {
  return dy >= threshold && dy > Math.abs(dx) * GESTURE.verticalRatio;
}

export function isUpSwipe(dy: number, dx: number, threshold: number = GESTURE.upDistance) {
  return dy <= -threshold && Math.abs(dy) > Math.abs(dx) * GESTURE.verticalRatio;
}
