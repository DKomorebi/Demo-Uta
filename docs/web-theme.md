# Web 主题与开发参数

先看要改的值由谁使用。影响 JS 计算或交互行为的参数放在 `src/config/`。CSS 尺寸、层级、过渡时长放在 [tokens.css](../src/styles/tokens.css)。调整外观时从 [默认主题](../src/styles/themes/default.css) 开始。单个组件的普通布局继续使用 Tailwind。

## 开发参数速查

| 需求 | 文件 | 参数与默认值 |
| --- | --- | --- |
| 首页封面数量 | [layout.ts](../src/config/layout.ts) | `HOME_SONG_SLOTS = 8`，同时限制历史、骨架屏和精选接口返回数量。候选不足时不会补重复歌曲 |
| 封面悬停 | layout.ts | `RAIL_PUSH_RATIO`、`RAIL_PUSH_FALLOFF` 控制让位，`RAIL_ART` 控制缩放、升起和倾斜。衰减参数需大于 0 |
| 歌词位置与缩放 | layout.ts | `LYRIC_LAYOUT`，桌面锚点 0.46、手机锚点 0.4、相邻行缩放 0.72 |
| 音量环 | layout.ts | `VOLUME_RING`，尺寸 66、线宽 4、外侧留白 4，半径与外框自动计算 |
| 封面、搜索转场、歌词、音量环动效 | [motion.ts](../src/config/motion.ts) | `MOTION.rail`、`search`、`lyrics`、`volumeRing`、`coverFade`。时间单位为毫秒，GSAP 调用处转换为秒 |
| 长按与拖动 | [interaction.ts](../src/config/interaction.ts) | 先等 `HOLD_RING_DELAY_MS`（300），再计时 `LONG_PRESS_MS`（700）。`GESTURE` 管理命中容差、滑动阈值和音量拖动距离 |
| 自动恢复和提示 | interaction.ts | `LYRIC_RESUME_MS` 3500、`PLAYER_HIDE_MS` 3000、`NOTICE_MS` 2200、`SEARCH_DEBOUNCE_MS` 250 |
| 音量与倍速 | [player.ts](../src/config/player.ts) | `PLAYER_DEFAULTS.volume` 0.75，`playbackRate` 1。音量范围 0 到 1，默认倍速介于 `MIN_PLAYBACK_RATE`（0.5）与 1 之间 |
| 变调与人声 | player.ts | `semitones` 为切歌时的半音数，绝对值不超过 `MAX_SEMITONES`（12）。`vocalLevel` 是人声保留量，0 到 1，1 为原声 |
| 按歌词保护间奏 | [features.ts](../src/config/features.ts) | `USE_LYRIC_VOCAL_WINDOWS` 默认关闭，设为 true 后启用 |

这些是开发默认值。修改后重新加载页面验证初始化行为，部署时重新构建。音高重置和故障回退仍回到原调，恢复原速仍回到 1×。

## 样式入口与常用变量

[globals.css](../src/app/globals.css) 负责导入顺序。保留 [tailwind.css](../src/styles/tailwind.css) 中的 Tailwind 指令和组件层在同一文件内，Next.js 会按文件处理 CSS。字体使用单独的 [lyric-fonts.css](../src/app/lyric-fonts.css) 入口。

| 位置 | 常用变量 |
| --- | --- |
| 首页与搜索 | `--home-cover-radius`、`--search-width`、`--search-max-width`、`--search-expand-duration`、`--search-collapse-duration` |
| 播放面板 | `--dock-width`、`--dock-padding`、`--dock-cover-size`、`--dock-enter-duration` |
| 歌词 | `--lyric-size`、`--lyric-gap`、对应的 `-small` 变量、`--ruby-size`、`--translation-size`、`--translation-delay`、`--translation-duration` |
| 圆角与按钮 | `--radius-*`、`--button-height`、`--button-padding-x`、`--button-padding-y`、`--touch-height` |
| 层级 | `--z-*` 对应 [Tailwind 配置](../tailwind.config.ts) 中的层级类。原生模态 dialog 使用浏览器顶层 |
| 材质与阴影 | 默认主题中的 `--surface-shadow`、`--glass-filter`、`--search-filter`、`--library-filter`、`--library-soft-filter` |

搜索框自身的宽度过渡由 CSS 控制。进入详情页时搜索框移动和封面退场由 `MOTION.search` 控制。手机布局另见 [mobile.css](../src/styles/mobile.css) 和各功能文件中的媒体查询。

## 试做新主题

在 `src/styles/themes/` 新建 `paper.css`，在 `globals.css` 的默认主题导入后加上 `@import "../styles/themes/paper.css";`。以下示例只覆盖部分外观，适合验证变量是否生效。

```css
:root[data-theme="paper"] {
  --content-rgb: 30 42 59;
  --surface-rgb: 80 90 110;
  --line-rgb: 40 60 80;
  --glass-bg: #f4f6fb;
  --action-rgb: 57 82 163;
  --on-play: white;
  --radius-modal: 12px;
  --radius-pill: 10px;
  --dock-bg: #e8edf5;
  --focus-dock-bg: #eef2fa;
  --accent-rgb: 57 82 163;
  --focus-accent-rgb: 108 100 255;
}
```

浏览器控制台执行 `document.documentElement.dataset.theme = "paper"`，恢复时执行 `delete document.documentElement.dataset.theme`。当前没有用户主题选择入口或持久化逻辑。

- 带 `-rgb` 的变量使用空格分隔的三个通道，便于 `text-content/70`、`bg-surface/10` 和 `border-line/10` 复用透明度。完整浅色主题还需检查 `--on-*`、各弹窗背景、封面上的文字及遮罩对比度。
- 沉浸和柔和模式默认从 `--album-accent-rgb` 取色，缺少专辑色时使用 `--theme-accent-rgb`。覆盖 `--accent-rgb` 可固定强调色。专注模式使用 `--focus-accent-rgb`。不要让组件写入最终的高亮、柔光和辉光变量。
- 控制面板默认使用运行时渐变 `--album-panel-bg`，主题可通过 `--dock-bg` 接管。专注模式单独使用 `--focus-dock-bg`。Canvas 底色和 GSAP 圆环使用可直接解析的颜色值，在重绘和开始交互时读取。
- 平台标识、二维码底色、头像配色和遮罩的透明度计算有独立用途。新增主题时保留这些内容的辨识度。

## 验收

使用 `npm test`、`npx tsc --noEmit`、`npm run build` 和 `node native/bundle.mjs --web` 验证。独立打包依赖仓库的原生构建工具。切换开发与生产构建前先关闭占用同一份 `.next` 的开发服务。

在同一视口和同一组封面下检查三种背景模式、切歌取色、搜索框收放和详情转场、歌词与译文、音乐库和账号弹窗。窄屏另查触控按钮、长文本与滚动。修改样式导入顺序时确认字体文件也能正常加载。
