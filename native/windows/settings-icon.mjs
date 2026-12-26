import { createRequire } from "node:module";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Settings } from "lucide-react";

const require = createRequire(import.meta.url);
const sharp = createRequire(require.resolve("next/package.json"))("sharp");

// 按 4 倍分辨率嵌入宿主，标题栏按当前显示器 DPI 绘制。
const gear = createElement(Settings, { size: 16, color: "white", strokeWidth: 1.7 });
await sharp(Buffer.from(renderToStaticMarkup(gear)), { density: 288 })
  .png().toFile(process.argv[2]);
