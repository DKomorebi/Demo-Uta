// 音量与人声保留量为 0 至 1。倍速滑块的上限为原速。
export const PLAYER_DEFAULTS = {
  /** 初始音量，0.75 表示 75%。解除静音优先恢复上次的非零音量。 */
  volume: 0.75,
  /** 初始倍速应在 MIN_PLAYBACK_RATE 与 1 之间。点击恢复原速始终回到 1×。 */
  playbackRate: 1,
  /** 每次切歌应用的半音数。正数升调，负数降调，绝对值不应超过 MAX_SEMITONES。 */
  semitones: 0,
  /** 人声保留量。1 保留原声，0 使用最大弱化强度，实际效果取决于混音。 */
  vocalLevel: 1,
};

/** 倍速滑块的左端值，须大于 0 且小于 1。 */
export const MIN_PLAYBACK_RATE = 0.5;
export const MAX_SEMITONES = 12;
export const MIN_LOOP_SECONDS = 0.25;
