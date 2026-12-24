import { toHiragana } from "wanakana";
import type { LyricToken } from "@/types/music";
import { INLINE_PAREN_KANA_RE } from "./lyrics-text.ts";

const literal = "\uE000";
const unknown = "\uE001";
const latinWord = /[a-z0-9]+(?:['’][a-z0-9]+)*/gi;

function normalizeReading(text: string) {
  const normalized = text.normalize("NFKC").toLowerCase()
    .replace(/’/g, "'").replace(/[āâ]/g, "aa").replace(/[īî]/g, "ii")
    .replace(/[ūû]/g, "uu").replace(/[ēê]/g, "ee").replace(/[ōô]/g, "ou")
    .replace(/tch/g, "cch").replace(/m(?=[bmp])/g, "n")
    .replace(/dzu/g, "du").replace(/dji/g, "di");
  // 无法完整转换的单词保留占位，避免剩余假名被误分给相邻汉字。
  const kana = normalized.replace(/[a-z0-9']+/g, word => {
    const value = toHiragana(word);
    return /[a-z0-9]/.test(value) ? unknown : value;
  });
  return toHiragana(kana).replace(/[\s\p{P}\p{S}]/gu, "");
}

// 英文和数字以原文出现的顺序锁定，不送入罗马音转换器。
function markLiterals(raw: string, line: string) {
  const words = raw.normalize("NFKC").toLowerCase().replace(/’/g, "'").match(latinWord) ?? [];
  let index = 0;
  const marked = line.normalize("NFKC").replace(/’/g, "'").replace(latinWord, word => {
    if (words[index] !== word.toLowerCase()) return word;
    index++;
    return literal;
  });
  return index === words.length ? marked : "";
}

function phoneticKey(kana: string) {
  return kana.replace(/づ/g, "ず").replace(/ぢ/g, "じ")
    .replace(/([おこごそぞとどのほぼぽもよょろ])お/g, "$1う");
}

interface Segment {
  text: string;
  reading: string;
  fixed: boolean;
  particle?: string;
  tokens: LyricToken[];
}

// 以原文假名、标点和显式注音为边界。相邻汉字可以跨越任意数量的分词。
function segmentsFor(raw: string, tokens: LyricToken[]) {
  const specified = new Set<number>();
  let removed = 0;
  for (const match of raw.matchAll(INLINE_PAREN_KANA_RE)) {
    specified.add(match.index - removed);
    removed += match[0].length - match[1].length;
  }
  const segments: Segment[] = [];
  let offset = 0;
  for (const token of tokens) {
    const parts = token.r ? [token.t] : token.t
      .split(/([\p{Script=Han}々〆]+|[a-z0-9Ａ-Ｚａ-ｚ０-９'’]+)/giu)
      .filter(Boolean);
    for (const text of parts) {
      const fixed = specified.has(offset) || !/[\p{Script=Han}々〆]/u.test(text);
      const reading = token.r ?? (fixed ? normalizeReading(markLiterals(text, text)) : "");
      const previous = segments.at(-1);
      const part = token.r ? token : { t: text };
      if (!fixed && previous && !previous.fixed) {
        previous.text += text;
        previous.reading += reading;
        previous.tokens.push(part);
      } else {
        // 平台罗马音可能记录助词的实际发音。仅接受独立助词，显式注音必须原样匹配。
        const particle = !token.r && fixed ? particleReadings.get(reading) : undefined;
        segments.push({ text, reading, fixed, particle, tokens: [part] });
      }
      offset += text.length;
    }
  }
  return segments;
}

const particleReadings = new Map([["は", "わ"], ["へ", "え"], ["を", "お"]]);

interface Path {
  changes: number;
  ambiguous: boolean;
  previous?: Path;
  tokens: LyricToken[];
}

// 每个读音位置只保留改动最少的路径。同分且边界不同的结果无法可靠标音。
export function alignPlatformReading(raw: string, tokens: LyricToken[], line: string): LyricToken[] | null {
  if (!line || line.length > 1024 || raw.length > 512) return null;
  const marked = markLiterals(raw, line);
  const romanized = /[a-z]/i.test(marked);
  const reading = normalizeReading(marked);
  if (!/^[ぁ-ゖー\uE000\uE001]+$/.test(reading)) return null;
  const key = romanized ? phoneticKey(reading) : reading;
  const segments = segmentsFor(raw, tokens);
  let paths = new Map<number, Path>([[0, { changes: 0, ambiguous: false, tokens: [] }]]);
  for (const segment of segments) {
    const next = new Map<number, Path>();
    const expected = romanized ? phoneticKey(segment.reading) : segment.reading;
    for (const [start, path] of paths) {
      const min = segment.fixed ? segment.reading.length : 1;
      const max = segment.fixed ? min : Math.min(reading.length - start, segment.text.length * 5);
      for (let length = min; length <= max; length++) {
        const end = start + length;
        if (end > reading.length) break;
        const value = reading.slice(start, end);
        const same = expected === key.slice(start, end);
        const exact = segment.fixed ? same || segment.particle === value : same && segment.tokens.every(t => t.r);
        if (!exact && (segment.fixed || value.includes(literal) || /^[っゃゅょー]/.test(value))) continue;
        const changes = path.changes + (exact ? 0 : 1);
        const existing = next.get(end);
        if (existing && existing.changes <= changes) {
          if (existing.changes === changes) existing.ambiguous = true;
          continue;
        }
        next.set(end, {
          changes, ambiguous: path.ambiguous, previous: path,
          tokens: exact || value.includes(unknown) ? segment.tokens : [{ t: segment.text, r: value }],
        });
      }
    }
    if (!next.size) return null;
    paths = next;
  }

  let match = paths.get(reading.length);
  if (!match || match.ambiguous) return null;
  const groups: LyricToken[][] = [];
  while (match.previous) {
    groups.push(match.tokens);
    match = match.previous;
  }
  return groups.reverse().flat();
}
