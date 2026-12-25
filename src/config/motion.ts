// JS 动画统一按毫秒配置，传入 GSAP 时换算为秒。
export const MOTION = {
  rail: { reorder: 240, enter: 280 },
  search: { move: 480, railFade: 260, railReturnDelay: 160 },
  volumeRing: {
    enter: 160,
    exit: 340,
    exitDelay: 140,
    arm: 320,
    progress: 80,
  },
} as const;
