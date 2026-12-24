import type { LyricToken } from "@/types/music";

// 只保留通用分词会读错、随上下文拆错或需要整体标音的词。
// 特定歌曲的借读由歌词注音或平台读音提供，不在这里全局覆盖。
export const wordReadings = new Map<string, string | LyricToken[]>([
  ["一人", "ひとり"],
  ["二人", "ふたり"],
  ["明後日", "あさって"],
  ["泡沫", "うたかた"],
  ["山桜桃梅", "ゆすらうめ"],
  ["花人局", "はなもたせ"],
  ["微笑み", "ほほえみ"],
  ["愛しい", "いとしい"],
  ["七夕", "たなばた"],
  ["何時か", "いつか"],
  ["夕暮れ", "ゆうぐれ"],
  ["朝陽", "あさひ"],
  ["流星群", "りゅうせいぐん"],
  ["空騒ぎ", [{ t: "空", r: "から" }, { t: "騒", r: "さわ" }, { t: "ぎ" }]],
]);

export const maxWordLength = Math.max(...Array.from(wordReadings.keys(), word => word.length));

// 仅在分词器未提供读音时使用，保留异体字的原始字形。
export const unknownReadings = new Map(Object.entries({
  噓: "うそ", 繫: "つな", 逢: "あ", 溢: "あふ", 滲: "にじ", 囁: "ささや",
  頰: "ほお", 靑: "あお", 戀: "こい", 髙: "たか", 神: "かみ", 羽: "はね",
}));
