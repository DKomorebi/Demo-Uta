export const phoneQuery = "(max-width: 767px), (pointer: coarse) and (max-width: 960px) and (max-height: 500px)";

// 横屏平板会使用桌面布局，转场仍需减少同时缩放的图层。
export const lightTransitionQuery = `${phoneQuery}, (any-pointer: coarse)`;
