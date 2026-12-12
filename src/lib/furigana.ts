import path from "path";
import kuromoji from "kuromoji";
import type { FuriganaToken, LyricLine } from "@/types/music";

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
const INLINE_PAREN_KANA_RE = /([\u4e00-\u9fff々〆ヵヶ]+)\s*[\(（]([ぁ-んァ-ヶー]+)[\)）]/g;
const LRC_TIME_RE = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
const META_LINE_RE =
  /^\s*(作词|作曲|编曲|作詞|作曲|編曲|制作人|プロデューサー|歌\s*[:：]|詞\s*[:：]|曲\s*[:：]|录音|混音|母带|吉他|贝斯|鼓|弦乐|和声|Arrangement|Arranged|Lyricist|Lyrics|Composer|Composed|Vocal|Mix|Mastering|Producer)/i;

const globalForKuromoji = globalThis as unknown as {
  kuromojiPromise?: Promise<KuromojiTokenizer>;
};

export function getJapaneseTokenizer(): Promise<KuromojiTokenizer> {
  if (!globalForKuromoji.kuromojiPromise) {
    const dicPath = path.join(process.cwd(), "node_modules", "kuromoji", "dict");
    globalForKuromoji.kuromojiPromise = new Promise((resolve, reject) => {
      kuromoji.builder({ dicPath }).build((err, tokenizer) => {
        if (err || !tokenizer) reject(err || new Error("Kuromoji 初始化失败"));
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
function alignFurigana(surface: string, readingHira: string): FuriganaToken[] {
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

  const tokens: FuriganaToken[] = [];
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

const lineCache = new Map<string, FuriganaToken[]>();

function annotateLine(tokenizer: KuromojiTokenizer, raw: string): FuriganaToken[] {
  const text = raw.trim();
  if (!text) return [];
  if (META_LINE_RE.test(text)) return [{ t: text }];

  const cached = lineCache.get(text);
  if (cached) return cached;

  // 若原 LRC 自带手工括号假名（如「また出会(であ)える」），直接清洗并转为标准 Ruby
  INLINE_PAREN_KANA_RE.lastIndex = 0;
  if (INLINE_PAREN_KANA_RE.test(text)) {
    INLINE_PAREN_KANA_RE.lastIndex = 0;
    const cleaned: FuriganaToken[] = [];
    let cursor = 0;
    let m: RegExpExecArray | null;
    while ((m = INLINE_PAREN_KANA_RE.exec(text)) !== null) {
      if (m.index > cursor) {
        cleaned.push(...annotateLine(tokenizer, text.slice(cursor, m.index)));
      }
      cleaned.push({ t: m[1], r: kataToHira(m[2]) });
      cursor = m.index + m[0].length;
    }
    if (cursor < text.length) {
      cleaned.push(...annotateLine(tokenizer, text.slice(cursor)));
    }
    lineCache.set(text, cleaned);
    return cleaned;
  }

  const rawTokens = tokenizer.tokenize(text);
  const annotated: FuriganaToken[] = [];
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
  const merged: FuriganaToken[] = [];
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

function parseLrc(lrcText: string): Array<[number, string]> {
  if (!lrcText) return [];
  const entries: Array<[number, string]> = [];
  for (const rawLine of lrcText.split(/\r?\n/)) {
    LRC_TIME_RE.lastIndex = 0;
    const matches = Array.from(rawLine.matchAll(LRC_TIME_RE));
    if (!matches.length) continue;
    const last = matches[matches.length - 1];
    const content = rawLine.slice((last.index ?? 0) + last[0].length).trim();
    for (const m of matches) {
      const min = Number(m[1]);
      const sec = Number(m[2]);
      const frac = m[3] || "0";
      const ms =
        frac.length === 1
          ? Number(frac) * 100
          : frac.length === 2
          ? Number(frac) * 10
          : Number(frac.slice(0, 3));
      const tSec = Math.round((min * 60 + sec + ms / 1000) * 1000) / 1000;
      entries.push([tSec, content]);
    }
  }
  entries.sort((a, b) => a[0] - b[0]);
  return entries;
}

interface YrcWord {
  text: string;
  start: number;
  end: number;
}

interface YrcLine {
  time: number;
  duration: number;
  text: string;
  words: YrcWord[];
}

/** 解析网易云官方 YRC 逐字时间戳歌词：[lineStart,lineDur](wStart,wDur,0)字... */
function parseYrc(yrcText: string): YrcLine[] {
  if (!yrcText) return [];
  const lines: YrcLine[] = [];
  const lineRe = /^\[(\d+),(\d+)\](.*)$/;
  const wordRe = /\((\d+),(\d+),\d+\)([^(]*)/g;

  for (const raw of yrcText.split(/\r?\n/)) {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith("{")) continue;
    const lm = lineRe.exec(trimmed);
    if (!lm) continue;
    const lineStart = Number(lm[1]) / 1000;
    const lineDur = Number(lm[2]) / 1000;
    const body = lm[3] || "";
    const words: YrcWord[] = [];
    let fullText = "";
    wordRe.lastIndex = 0;
    let wm: RegExpExecArray | null;
    while ((wm = wordRe.exec(body)) !== null) {
      const start = Number(wm[1]) / 1000;
      const dur = Number(wm[2]) / 1000;
      const wText = wm[3] || "";
      if (!wText) continue;
      words.push({ text: wText, start, end: start + Math.max(0.04, dur) });
      fullText += wText;
    }
    const cleanText = fullText.trim();
    if (!cleanText || !words.length) continue;
    lines.push({ time: lineStart, duration: lineDur, text: cleanText, words });
  }
  lines.sort((a, b) => a.time - b.time);
  return lines;
}

/** 将 YRC 逐字时间轴按字符偏移精准映射回 Kuromoji 注音后的 FuriganaToken */
function attachYrcTimings(tokens: FuriganaToken[], words: YrcWord[]): FuriganaToken[] {
  const charStarts: number[] = [];
  const charEnds: number[] = [];
  for (const w of words) {
    const chars = Array.from(w.text);
    const len = Math.max(1, chars.length);
    const step = (w.end - w.start) / len;
    for (let i = 0; i < chars.length; i++) {
      charStarts.push(w.start + i * step);
      charEnds.push(w.start + (i + 1) * step);
    }
  }
  if (!charStarts.length) return tokens;

  const result: FuriganaToken[] = [];
  let cursor = 0;
  for (const tok of tokens) {
    const chars = Array.from(tok.t);
    if (!chars.length) continue;

    // 带假名注音的汉字词保持整体，取首尾字符时间；纯文本按字符拆出精确逐字时间
    if (tok.r) {
      const s = charStarts[Math.min(cursor, charStarts.length - 1)];
      const e = charEnds[Math.min(cursor + chars.length - 1, charEnds.length - 1)];
      result.push({ ...tok, s, e });
      cursor += chars.length;
    } else {
      // 保留英文完整单词，其余逐字绑定精确时间戳
      const segRe = /([A-Za-z0-9]+(?:['’\-][A-Za-z0-9]+)*)|(\s+)|([\s\S])/g;
      let sm: RegExpExecArray | null;
      while ((sm = segRe.exec(tok.t)) !== null) {
        const piece = sm[0];
        const pieceLen = Array.from(piece).length;
        const s = charStarts[Math.min(cursor, charStarts.length - 1)];
        const e = charEnds[Math.min(cursor + pieceLen - 1, charEnds.length - 1)];
        result.push({ t: piece, s, e });
        cursor += pieceLen;
      }
    }
  }
  return result;
}

export async function buildBilingualLyrics(
  lrcText: string,
  tlyricText = "",
  yrcText = ""
): Promise<LyricLine[]> {
  const tokenizer = await getJapaneseTokenizer();
  const transPool = parseLrc(tlyricText).filter(([, txt]) => txt && txt !== "//");

  const matchTrans = (targetT: number): string => {
    let best = "";
    let bestDiff = 0.55;
    for (const [pt, txt] of transPool) {
      const diff = Math.abs(pt - targetT);
      if (diff <= 0.55 && diff < bestDiff) {
        bestDiff = diff;
        best = txt;
      }
    }
    return best;
  };

  // 1. 优先使用官方 YRC 逐字时间戳（彻底消除句中停顿与长音偏移）
  const yrcLines = parseYrc(yrcText);
  if (yrcLines.length >= 3) {
    const out: LyricLine[] = [];
    for (const yl of yrcLines) {
      const isMeta = META_LINE_RE.test(yl.text);
      const baseTokens = annotateLine(tokenizer, yl.text);
      const timedTokens = isMeta ? baseTokens : attachYrcTimings(baseTokens, yl.words);
      let trans = isMeta ? "" : matchTrans(yl.time);
      if (trans && trans.trim() === yl.text.trim()) trans = "";
      out.push({
        time: yl.time,
        duration: yl.duration,
        text: yl.text,
        isMeta,
        tokens: timedTokens,
        trans,
      });
    }
    return out;
  }

  // 2. 回退标准 LRC 行级时间戳
  const orig = parseLrc(lrcText);
  if (!orig.length) {
    const rawLines = (lrcText || "")
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    return rawLines.map((ln, idx) => ({
      time: idx * 4,
      text: ln,
      isMeta: META_LINE_RE.test(ln),
      tokens: annotateLine(tokenizer, ln),
      trans: "",
    }));
  }

  const lines: LyricLine[] = [];
  for (const [tSec, text] of orig) {
    if (!text) continue;
    const isMeta = META_LINE_RE.test(text);
    const tokens = annotateLine(tokenizer, text);
    let trans = isMeta ? "" : matchTrans(tSec);
    if (trans && trans.trim() === text.trim()) trans = "";
    lines.push({ time: tSec, text, isMeta, tokens, trans });
  }
  return lines;
}
