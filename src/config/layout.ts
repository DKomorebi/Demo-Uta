// 首页展示数量同时控制历史截取、骨架屏和精选接口的返回上限。
export const HOME_SONG_SLOTS = 8;
export const RAIL_PUSH_RATIO = 0.16;
export const RAIL_PUSH_FALLOFF = 0.35;
export const RAIL_ART = {
  scale: 0.94,
  focusGrowth: 0.30,
  lift: 4,
  tiltX: 9,
  tiltY: 12,
} as const;

// 桌面歌词相邻行的缩放同时用于滚动定位与显示。
export const LYRIC_LAYOUT = {
  neighborScale: 0.72,
  anchor: 0.46,
  phoneAnchor: 0.4,
  browseScale: 0.84,
} as const;

export const VOLUME_RING = {
  size: 66,
  strokeWidth: 4,
  inset: 4,
} as const;
