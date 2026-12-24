import { getJapaneseTokenizer } from "./japanese-tokenizer.ts";
import { annotateLine, mergeLyricTokens } from "./furigana.ts";
import { alignPlatformReading } from "./platform-reading.ts";
import type { LyricLanguage, LyricLine, LyricToken } from "@/types/music";
import { INLINE_PAREN_KANA_RE, META_LINE_RE, parseLrc } from "./lyrics-text.ts";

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
  const wordRe = /\((\d+),(\d+),\d+\)(.*?)(?=\(\d+,\d+,\d+\)|$)/g;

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

function timedTokens(words: YrcWord[], annotated: LyricToken[]): LyricToken[] {
  const charStarts: number[] = [];
  const charEnds: number[] = [];
  // 先按原文位置移除括号读音，再在各自的 YRC 时间段内分配正文字符。
  const raw = words.map(w => w.text).join("");
  const hidden = new Set<number>();
  for (const m of raw.matchAll(INLINE_PAREN_KANA_RE)) {
    for (let i = m.index + m[1].length; i < m.index + m[0].length; i++) hidden.add(i);
  }
  let offset = 0;
  const left = raw.length - raw.trimStart().length;
  const right = raw.trimEnd().length;
  for (const w of words) {
    const chars = Array.from(w.text).filter(ch => {
      const keep = offset >= left && offset < right && !hidden.has(offset);
      offset += ch.length;
      return keep;
    });
    if (!chars.length && charEnds.length) charEnds[charEnds.length - 1] = w.end;
    const len = Math.max(1, chars.length);
    const step = (w.end - w.start) / len;
    for (let i = 0; i < chars.length; i++) {
      charStarts.push(w.start + i * step);
      charEnds.push(w.start + (i + 1) * step);
    }
  }
  let cursor = 0;
  const tokens: LyricToken[] = [];
  for (const token of annotated) {
    // 一组 ruby 共享原文首尾时间。无注音的英文按词、其他文字按 Unicode 字符对齐。
    const parts = token.r ? [token.t] : token.t.match(/[A-Za-z0-9]+(?:['’\-][A-Za-z0-9]+)*|\s+|[\s\S]/gu) ?? [];
    for (const t of parts) {
      const start = cursor;
      cursor += Array.from(t).length;
      const unit: LyricToken = { ...token, t, s: charStarts[start], e: charEnds[cursor - 1] };
      if (token.r && cursor - start > 1 && cursor <= charEnds.length) {
        unit.beats = charStarts.slice(start, cursor).map((s, i) => [s, charEnds[start + i]]);
      }
      tokens.push(unit);
    }
  }
  return tokens;
}

const kana = /[ぁ-ゖァ-ヺｦ-ﾝ]/u;
const han = /\p{Script=Han}/u;
const hangul = /\p{Script=Hangul}/u;
const latin = /\p{Script=Latin}/u;
const chinese = /[这们吗么说爱还让过将给里没听见梦觉时边从为与对样变风开岁声谁话你她妳它們嗎麼還讓裡沒覺邊從給對樣變歲聲]|我的|你的|了吧|的心|不再|一起走|我想|我們|是我|在我/u;

// 只统计原唱正文，日文署名、译文和一行外语客串不应改变中文歌词。
function japaneseLines(rows: { text: string }[], translated: boolean) {
  const vocal = rows.filter(row => !META_LINE_RE.test(row.text));
  const kanaCount = vocal.filter(row => kana.test(row.text)).length;
  const chineseCount = vocal.filter(row => !kana.test(row.text) && chinese.test(row.text)).length;
  const japanese = (kanaCount > chineseCount && (kanaCount >= 2 || vocal.length < 5)) || (
    !kanaCount && !chineseCount && translated &&
    vocal.some(row => /[僕桜涙唄恋髪図駅読気届伝歩帰]|今日|明日|昨日/.test(row.text))
  );
  return (text: string) => kana.test(text) || (japanese && !chinese.test(text));
}

function lyricLanguage(text: string, isJapanese: (text: string) => boolean): LyricLanguage | undefined {
  if (hangul.test(text)) return "ko";
  if (kana.test(text)) return "ja";
  if (han.test(text)) return isJapanese(text) ? "ja" : "zh";
  if (latin.test(text)) return "und-Latn";
}

function readingLookup(source: string) {
  const lines = parseLrc(source).filter(([, text]) => text && text !== "//");
  if (!lines.length && source) {
    for (const row of parseYrc(source)) lines.push([row.time, row.text]);
  }
  let index = 0;
  return (time: number) => {
    while (index < lines.length && lines[index][0] < time - 0.25) index++;
    const current = lines[index];
    if (!current || current[0] > time + 0.25) return "";
    if (lines[index + 1]?.[0] <= time + 0.25) return "";
    index++;
    return current[1];
  };
}

export async function buildLyrics(lrc: string, yrc = "", translation = "", roma = "", yroma = ""): Promise<LyricLine[]> {
  const timed = parseYrc(yrc);
  let rows: Array<YrcLine | Pick<LyricLine, "time" | "text" | "vocalEnd" | "untimed">>;
  if (timed.length >= 3 || (timed.length && !lrc.trim())) {
    rows = timed;
  } else {
    const entries = parseLrc(lrc);
    if (entries.length) {
      rows = entries.flatMap(([time, text], index) => {
        if (!text) return [];
        const next = entries[index + 1];
        const vocalEnd = next && !next[1] && next[0] > time ? next[0] : undefined;
        return [{ time, text, vocalEnd }];
      });
    } else {
      rows = lrc.split(/\r?\n/).map(s => s.trim()).filter(Boolean)
        .map((text, i) => ({ time: i * 4, text, untimed: true }));
    }
  }

  const translations = parseLrc(translation).filter(([, text]) => text && text !== "//");
  const regularReading = readingLookup(roma);
  const timedReading = readingLookup(yroma);
  let nearest = 0;
  const shouldAnnotate = japaneseLines(rows, translations.length > 0);
  const isJapaneseTranslation = japaneseLines(translations.map(([, text]) => ({ text })), false);
  const tokenizer = rows.some(row => shouldAnnotate(row.text) && han.test(row.text))
    ? await getJapaneseTokenizer().catch(() => null)
    : null;

  return rows.map(row => {
    const { time } = row;
    const text = row.text.replace(INLINE_PAREN_KANA_RE, "$1");
    const isMeta = META_LINE_RE.test(text);
    const annotate = !isMeta && shouldAnnotate(row.text);
    let base = annotate ? annotateLine(tokenizer, row.text) : [{ t: text }];
    if (annotate && han.test(text) && !("untimed" in row && row.untimed)) {
      const timedLine = "words" in row ? timedReading(time) : "";
      const regularLine = regularReading(time);
      base = alignPlatformReading(row.text, base, timedLine)
        ?? alignPlatformReading(row.text, base, regularLine)
        ?? base;
    }
    if (annotate) base = mergeLyricTokens(base);
    const tokens = "words" in row && !isMeta ? timedTokens(row.words, base) : base;

    // 两条时间轴已排序，只向前寻找最近的译文，允许少量时间偏差。
    while (nearest + 1 < translations.length &&
      Math.abs(translations[nearest + 1][0] - time) <= Math.abs(translations[nearest][0] - time)) {
      nearest++;
    }
    const match = translations[nearest];
    const trans = !isMeta && match && Math.abs(match[0] - time) <= 0.55 && match[1] !== text
      ? match[1] : "";
    return {
      time, duration: "duration" in row ? row.duration : undefined, text, tokens, trans, isMeta,
      vocalEnd: "vocalEnd" in row ? row.vocalEnd : undefined,
      untimed: "untimed" in row ? row.untimed : undefined,
      language: isMeta ? undefined : lyricLanguage(row.text, shouldAnnotate),
      translationLanguage: lyricLanguage(trans, isJapaneseTranslation),
    };
  });
}
