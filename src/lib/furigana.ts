import path from "path";
import kuromoji from "kuromoji";
import { INLINE_PAREN_KANA_RE } from "./lyrics-text.ts";
import type { LyricToken } from "@/types/music";

type KuromojiToken = {
  surface_form: string;
  reading?: string;
};

type KuromojiTokenizer = {
  tokenize: (text: string) => KuromojiToken[];
};

const JUKUJIKUN_OVERRIDES: Array<[string, string]> = [
  ["二人", "ふたり"],
  ["一人", "ひとり"],
  ["今日", "きょう"],
  ["明日", "あした"],
  ["昨日", "きのう"],
  ["大人", "おとな"],
  ["笑顔", "えがお"],
  ["時計", "とけい"],
  ["梅雨", "つゆ"],
  ["田舎", "いなか"],
  ["景色", "けしき"],
  ["果物", "くだもの"],
  ["眼鏡", "めがね"],
  ["土産", "みやげ"],
  ["居場所", "いばしょ"],
  ["行方", "ゆくえ"],
  ["運命", "うんめい"],
];

const KANJI_RE = /[\u4e00-\u9fff々〆ヵヶ]/;
const globalForKuromoji = globalThis as unknown as {
  kuromojiPromise?: Promise<KuromojiTokenizer>;
};

export function getJapaneseTokenizer(): Promise<KuromojiTokenizer> {
  if (!globalForKuromoji.kuromojiPromise) {
    const dicPath = path.join(process.cwd(), "node_modules", "kuromoji", "dict");
    globalForKuromoji.kuromojiPromise = new Promise((resolve, reject) => {
      kuromoji.builder({ dicPath }).build((err, tokenizer) => {
        if (err || !tokenizer) {
          globalForKuromoji.kuromojiPromise = undefined;
          reject(err || new Error("Kuromoji 初始化失败"));
        }
        else resolve(tokenizer as unknown as KuromojiTokenizer);
      });
    });
  }
  return globalForKuromoji.kuromojiPromise;
}

function kataToHira(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0x30a1 && code <= 0x30f6) {
      out += String.fromCharCode(code - 0x60);
    } else {
      out += text[i];
    }
  }
  return out;
}

function containsKanji(text: string): boolean {
  return KANJI_RE.test(text);
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * 精准剥离送假名（前后缀及词中锚点），仅在汉字正上方生成假名。
 */
function alignFurigana(surface: string, readingHira: string): LyricToken[] {
  if (!surface) return [];
  if (!containsKanji(surface) || !readingHira || surface === readingHira) {
    return [{ t: surface }];
  }

  const surfHira = kataToHira(surface);

  let prefixLen = 0;
  while (
    prefixLen < surface.length &&
    prefixLen < readingHira.length &&
    !containsKanji(surface[prefixLen]) &&
    surfHira[prefixLen] === readingHira[prefixLen]
  ) {
    prefixLen++;
  }

  let suffixLen = 0;
  while (
    suffixLen < surface.length - prefixLen &&
    suffixLen < readingHira.length - prefixLen &&
    !containsKanji(surface[surface.length - 1 - suffixLen]) &&
    surfHira[surface.length - 1 - suffixLen] === readingHira[readingHira.length - 1 - suffixLen]
  ) {
    suffixLen++;
  }

  const tokens: LyricToken[] = [];
  if (prefixLen > 0) tokens.push({ t: surface.slice(0, prefixLen) });

  const midSurf = surface.slice(prefixLen, surface.length - suffixLen);
  const midRead = readingHira.slice(prefixLen, readingHira.length - suffixLen);

  if (midSurf && midRead) {
    const parts = midSurf.match(/[\u4e00-\u9fff々〆ヵヶ]+|[^\u4e00-\u9fff々〆ヵヶ]+/g) || [midSurf];
    if (parts.length > 1) {
      const patternParts: string[] = [];
      const kanjiIdxs = new Set<number>();
      parts.forEach((p, idx) => {
        if (containsKanji(p)) {
          patternParts.push("(.+)");
          kanjiIdxs.add(idx);
        } else {
          patternParts.push(escapeRegExp(kataToHira(p)));
        }
      });
      const m = new RegExp(`^${patternParts.join("")}$`).exec(midRead);
      if (m) {
        let g = 1;
        parts.forEach((p, idx) => {
          if (kanjiIdxs.has(idx)) {
            tokens.push({ t: p, r: m[g++] });
          } else {
            tokens.push({ t: p });
          }
        });
        if (suffixLen > 0) tokens.push({ t: surface.slice(surface.length - suffixLen) });
        return tokens;
      }
    }
    tokens.push({ t: midSurf, r: midRead });
  }

  if (suffixLen > 0) tokens.push({ t: surface.slice(surface.length - suffixLen) });
  return tokens;
}

const lineCache = new Map<string, LyricToken[]>();

export function annotateLine(tokenizer: KuromojiTokenizer | null, text: string): LyricToken[] {
  if (!text) return [];
  if (!containsKanji(text)) return [{ t: text }];

  // 原文中的指定读音优先，分段保留空格。matchAll 独立维护匹配位置。
  const matches = Array.from(text.matchAll(INLINE_PAREN_KANA_RE));
  if (matches.length) {
    const tokens: LyricToken[] = [];
    let cursor = 0;
    for (const m of matches) {
      tokens.push(...annotateLine(tokenizer, text.slice(cursor, m.index)));
      tokens.push({ t: m[1], r: kataToHira(m[2]) });
      cursor = m.index + m[0].length;
    }
    tokens.push(...annotateLine(tokenizer, text.slice(cursor)));
    return tokens;
  }

  if (!tokenizer) return [{ t: text }];
  const cached = lineCache.get(text);
  if (cached) return cached;

  const rawTokens = tokenizer.tokenize(text);
  const annotated: LyricToken[] = [];
  let i = 0;
  while (i < rawTokens.length) {
    let matched: [string, string, number] | null = null;
    if (i + 1 < rawTokens.length) {
      const pair = rawTokens[i].surface_form + rawTokens[i + 1].surface_form;
      for (const [w, r] of JUKUJIKUN_OVERRIDES) {
        if (pair === w) {
          matched = [w, r, 2];
          break;
        }
      }
    }
    if (!matched) {
      const single = rawTokens[i].surface_form;
      for (const [w, r] of JUKUJIKUN_OVERRIDES) {
        if (single === w) {
          matched = [w, r, 1];
          break;
        }
      }
    }

    if (matched) {
      annotated.push({ t: matched[0], r: matched[1] });
      i += matched[2];
      continue;
    }

    const tok = rawTokens[i++];
    const surf = tok.surface_form;
    const read = tok.reading && tok.reading !== "*" ? kataToHira(tok.reading) : "";
    if (containsKanji(surf) && read) {
      annotated.push(...alignFurigana(surf, read));
    } else {
      annotated.push({ t: surf });
    }
  }

  // 合并相邻纯文本片段减小响应体积
  const merged: LyricToken[] = [];
  for (const item of annotated) {
    const prev = merged[merged.length - 1];
    if (!item.r && prev && !prev.r) {
      prev.t += item.t;
    } else {
      merged.push({ ...item });
    }
  }

  if (lineCache.size > 3000) lineCache.clear();
  lineCache.set(text, merged);
  return merged;
}
