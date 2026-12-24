import type { LyricToken } from "@/types/music";

// 只保留通用分词会读错、随上下文拆错或需要整体标音的词。
// 特定歌曲的借读由歌词注音或平台读音提供，不在这里全局覆盖。
export const wordReadings = new Map<string, string | LyricToken[]>([
  ["明後日", "あさって"],
  ["泡沫", "うたかた"],
  ["山桜桃梅", "ゆすらうめ"],
  ["花人局", "はなもたせ"],
  ["足尖", "つまさき"],
  ["海月", "くらげ"],
  ["夏日", "なつび"],
  ["何時か", "いつか"],
]);

export const maxWordLength = Math.max(...Array.from(wordReadings.keys(), word => word.length));

// 仅在分词器未提供读音时使用，保留异体字的原始字形。
export const unknownReadings = new Map(Object.entries({
  噓: "うそ", 繫: "つな", 逢: "あ", 溢: "あふ", 滲: "にじ", 囁: "ささや",
  頰: "ほお", 靑: "あお", 戀: "こい", 髙: "たか", 神: "かみ", 羽: "はね",
}));
