import { readFile } from "node:fs/promises";
import { join } from "node:path";

// 通过同源脚本地址加载变调处理器，满足部署环境对 AudioWorklet 的内容安全策略。
export async function GET() {
  const modulePath = join(process.cwd(), "node_modules", "signalsmith-stretch", "SignalsmithStretch.mjs");
  const script = await readFile(modulePath, "utf8");
  return new Response(script, { headers: { "Content-Type": "text/javascript; charset=utf-8" } });
}
