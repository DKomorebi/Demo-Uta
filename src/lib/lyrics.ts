import type { LyricLine, LyricToken } from "@/types/music";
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

function timedTokens(words: YrcWord[]): LyricToken[] {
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
  const text = raw.trim().replace(INLINE_PAREN_KANA_RE, "$1");
  let cursor = 0;
  const tokens: LyricToken[] = [];
  // 英文单词保持完整，其他字符分别对齐逐字时间戳。
  for (const [t] of text.matchAll(/[A-Za-z0-9]+(?:['’\-][A-Za-z0-9]+)*|\s+|[\s\S]/gu)) {
    const s = charStarts[cursor];
    cursor += Array.from(t).length;
    tokens.push({ t, s, e: charEnds[cursor - 1] });
  }
  return tokens;
}

export function buildLyrics(lrc: string, yrc = ""): LyricLine[] {
  const timed = parseYrc(yrc);
  if (timed.length >= 3 || (timed.length && !lrc.trim())) {
    return timed.map(({time, duration, words}) => {
      const tokens = timedTokens(words);
      const text = tokens.map(token => token.t).join("");
      return { time, duration, text, tokens, isMeta: META_LINE_RE.test(text) };
    });
  }

  let entries = parseLrc(lrc);
  if (!entries.length) {
    entries = lrc.split(/\r?\n/).map(s => s.trim()).filter(Boolean).map((text, i) => [i * 4, text]);
  }
  return entries.filter(([, raw]) => raw).map(([time, raw]) => {
    const text = raw.replace(INLINE_PAREN_KANA_RE, "$1");
    return { time, text, tokens: [{ t: text }], isMeta: META_LINE_RE.test(text) };
  });
}
