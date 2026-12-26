import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const sharp = createRequire(require.resolve("next/package.json"))("sharp");
const build = process.argv[2];
const icon = await sharp(path.join(build, "icon.png")).resize(224).toBuffer();
await sharp({
  create: { width: 328, height: 628, channels: 3, background: "#f7f3eb" },
}).composite([{ input: icon, gravity: "centre" }]).png().toFile(path.join(build, "welcome.png"));
