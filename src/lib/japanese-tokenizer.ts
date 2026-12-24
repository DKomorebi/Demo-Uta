import path from "node:path";
import { stat } from "node:fs/promises";
import type { Tokenizer } from "@nikkei/napi-sudachi";

const shared = globalThis as typeof globalThis & { sudachi?: Promise<Tokenizer> };

async function loadTokenizer() {
  const { default: sudachi } = await import("@nikkei/napi-sudachi");
  // 原生模块加载失败可能直接终止进程，缺少安装产物时先回退到未注音歌词。
  const root = process.env.NAPI_SUDACHI_ROOT;
  if (!root) throw new Error("Sudachi 资源目录未初始化");
  const dictionary = path.join(root, "resources", "system.dic");
  if ((await stat(dictionary)).size !== 217004952) throw new Error("Sudachi Core 词典不完整");
  process.env.SUDACHI_DICT_PATH = dictionary;
  return new sudachi.Tokenizer();
}

export function getJapaneseTokenizer() {
  shared.sudachi ??= loadTokenizer().catch(error => {
    shared.sudachi = undefined;
    throw error;
  });
  return shared.sudachi;
}
