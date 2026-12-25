// 首页展示数量同时控制历史截取、骨架屏和精选接口的返回上限。
export const HOME_SONG_SLOTS = 8;
/** 相邻封面的最大让位距离占卡片宽度的比例。0.16 表示最多移动卡宽的 16%。 */
export const RAIL_PUSH_RATIO = 0.16;
/** 须大于 0。调大后，靠近焦点的封面让位更少，距离较远的封面才接近最大位移。 */
export const RAIL_PUSH_FALLOFF = 0.35;
export const RAIL_ART = {
  /** 完全聚焦时的倍率为 scale + focusGrowth，默认从 0.94 放大到 1.24。 */
  scale: 0.94,
  focusGrowth: 0.30,
  /** 聚焦时向上抬升的像素数。下方两个倾斜角以度为单位。 */
  lift: 4,
  tiltX: 9,
  tiltY: 12,
} as const;

// 桌面歌词相邻行的缩放同时用于滚动定位与显示。
export const LYRIC_LAYOUT = {
  neighborScale: 0.72,
  /** 当前句中心在歌词视口中的目标高度，0 为顶部，0.5 为正中。手机使用 phoneAnchor。 */
  anchor: 0.46,
  phoneAnchor: 0.4,
  /** 手动浏览歌词时，非当前句的缩放比例。 */
  browseScale: 0.84,
} as const;

/** 均为像素。size 包含描边，外框直径为 size + 2 × inset，线宽须小于 size。 */
export const VOLUME_RING = {
  size: 66,
  strokeWidth: 4,
  inset: 4,
} as const;
