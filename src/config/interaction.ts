// 手势距离以 CSS 像素计，时间以毫秒计。
/** 圆环出现后填满所需时间。按下到进入音量调节共需 HOLD_RING_DELAY_MS + LONG_PRESS_MS。 */
export const LONG_PRESS_MS = 700;
/** 按下到显示圆环的等待时间。调大可减少短按时误显圆环。 */
export const HOLD_RING_DELAY_MS = 300;

export const GESTURE = {
  /** 歌词文字四周额外的可点击距离。调大会缩小旁边可触发播放手势的区域。 */
  lyricPadding: 6,
  /** 移动超过该距离后才锁定横向或纵向，调大可过滤轻微抖动。 */
  axisThreshold: 12,
  /** 音量从 0 到 100% 所需的拖动距离取此值与区域高度 × volumeHeightRatio 的较大值。距离越长，调节越细。 */
  minVolumeSpan: 180,
  volumeHeightRatio: 0.55,
  horizontalDistance: 64,
  /** 横向位移必须超过纵向位移的这个倍数。verticalRatio 控制相反方向，调大可减少斜滑误触。 */
  horizontalRatio: 1.35,
  verticalRatio: 1.25,
  downDistance: 56,
  upDistance: 72,
} as const;

/** 停止输入后，等待多久再更新搜索预览。 */
export const SEARCH_DEBOUNCE_MS = 250;
/** 手动浏览结束后，等待多久恢复歌词自动跟随。 */
export const LYRIC_RESUME_MS = 3500;
/** 播放页无操作时，控制界面保持可见的时间。 */
export const PLAYER_HIDE_MS = 3000;
/** 歌曲操作提示的停留时间。 */
export const NOTICE_MS = 2200;
