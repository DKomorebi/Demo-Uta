// JS 动画统一按毫秒配置，传入 GSAP 时换算为秒。
export const MOTION = {
  rail: { reorder: 240, enter: 280 },
  /** move 控制进入和退出详情页的位移，railReturnDelay 只延迟返回首页时的封面出现。搜索框宽度过渡见 tokens.css。 */
  search: { move: 480, railFade: 260, railReturnDelay: 160 },
  lyrics: {
    /** 整列歌词滚动的时间。下面三项单独控制当前句、相邻句和离场句的缩放与淡入淡出。 */
    scroll: 660,
    active: 600,
    neighbor: 620,
    leave: 440,
    phoneFade: 280,
    browse: 340,
    browseScroll: 280,
    /** 歌词首次显示时的原文入场时间。introDelay 延迟相邻句，译文延迟由 CSS 的 --translation-delay 控制。 */
    intro: 600,
    introNeighbor: 500,
    introDelay: 80,
  },
  /** 沉浸模式切换封面时，新旧背景交叉淡化的时间。 */
  coverFade: 1200,
  volumeRing: {
    enter: 160,
    exit: 340,
    exitDelay: 140,
    /** 长按完成后切换到音量百分比的过渡时间。实际长按判定见 interaction.ts。 */
    arm: 320,
    /** 拖动时圆弧追随音量变化的时间，调小会更跟手。 */
    progress: 80,
  },
} as const;
