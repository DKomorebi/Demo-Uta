import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const sharp = createRequire(require.resolve("next/package.json"))("sharp");
import fs from "node:fs";
const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
<defs>
 <linearGradient id="night" x2=".8" y2="1"><stop stop-color="#344d80"/><stop offset=".55" stop-color="#182443"/><stop offset="1" stop-color="#15172d"/></linearGradient>
 <linearGradient id="sun" x2=".4" y2="1"><stop stop-color="#fff2bd"/><stop offset="1" stop-color="#ffad66"/></linearGradient>
</defs>
<rect width="512" height="512" rx="113" fill="url(#night)"/>
<circle cx="254" cy="253" r="166" stroke="#96acdc" stroke-opacity=".28" stroke-width="6" fill="none"/>
<path d="M135 243v40m42-78v113m43-157v166" stroke="#fff8eb" stroke-width="22" stroke-linecap="round"/>
<path d="M344 138v165" stroke="url(#sun)" stroke-width="29" stroke-linecap="round"/>
<path d="M330 142q0-25 22-14c16 46 68 49 39 115q-2-36-61-52z" fill="#ffdf9d"/>
<ellipse cx="300" cy="323" rx="64" ry="48" transform="rotate(-29 300 323)" fill="url(#sun)"/>
<path d="M284 112l8 24 22 8-22 9-8 24-9-24-23-9 23-8z" fill="#fff8df"/>
</svg>`);
const png=await sharp(svg).resize(256).png().toBuffer();
fs.writeFileSync("build/icon.png",png);
const header=Buffer.alloc(22);
header[2]=1;header[4]=1;header[10]=1;header[12]=32;header.writeUInt32LE(png.length,14);header[18]=22;
fs.writeFileSync("build/icon.ico",Buffer.concat([header,png]));
