import { createRequire } from "node:module";
import fs from "node:fs";
const require = createRequire(import.meta.url);
const sharp = createRequire(require.resolve("next/package.json"))("sharp");

// Next.js also uses this file directly as the tab icon.
const svg = fs.readFileSync("src/app/icon.svg");
fs.mkdirSync("build", { recursive: true });
const render = size => sharp(svg).resize(size).png().toBuffer();

// Keep the artwork inside the Android adaptive icon's central safe zone.
const foreground = await render(260);
await sharp(foreground).extend({
  top: 86, bottom: 86, left: 86, right: 86,
  background: { r: 0, g: 0, b: 0, alpha: 0 },
}).png().toFile("build/icon-foreground.png");

// PNG-compressed ICO entries for browser tabs, Windows taskbar and Explorer.
const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256];
const images = await Promise.all(sizes.map(render));
const header = Buffer.alloc(6 + sizes.length * 16);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
images.forEach((png, i) => {
  const entry = 6 + i * 16;
  header[entry] = header[entry + 1] = sizes[i] % 256;
  header.writeUInt16LE(1, entry + 4);
  header.writeUInt16LE(32, entry + 6);
  header.writeUInt32LE(png.length, entry + 8);
  header.writeUInt32LE(offset, entry + 12);
  offset += png.length;
});
fs.writeFileSync("build/icon.ico", Buffer.concat([header, ...images]));
fs.writeFileSync("build/icon.png", images.at(-1));
