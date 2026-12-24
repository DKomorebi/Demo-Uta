import { createHash } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const version = "20250129";
const digest = "b0c8b89d1c803c7920659091d3ca0b05b248ab86d8cfce1010730ca80b521655";
const dictionary = "node_modules/@nikkei/napi-sudachi/resources/system.dic";

async function validDictionary() {
  if (!existsSync(dictionary)) return false;
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(dictionary)) hash.update(chunk);
  return hash.digest("hex") === digest;
}

// 不兼容的词典可能导致原生模块退出，先核验再执行分词。
if (!(await validDictionary())) {
  execFileSync(process.execPath, [
    require.resolve("@nikkei/napi-sudachi/scripts/setup-dictionary.js"), version, "core",
  ], { stdio: "inherit" });
  if (!(await validDictionary())) throw new Error("Sudachi Core 词典校验失败");
}

process.env.SUDACHI_DICT_PATH = require.resolve("@nikkei/napi-sudachi/resources/system.dic");
const { Tokenizer } = require("@nikkei/napi-sudachi");
const reading = new Tokenizer().tokenize("包まって").map(token => token.readingForm).join("");
if (reading !== "クルマッテ") throw new Error("Sudachi 分词验证失败");
