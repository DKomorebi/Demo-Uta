import { readFile } from "node:fs/promises";
import { join } from "node:path";

export async function GET() {
  const modulePath = join(process.cwd(), "node_modules", "signalsmith-stretch", "SignalsmithStretch.mjs");
  const script = await readFile(modulePath, "utf8");
  return new Response(script, { headers: { "Content-Type": "text/javascript; charset=utf-8" } });
}
