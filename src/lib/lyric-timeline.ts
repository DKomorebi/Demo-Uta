import type { LyricLine } from "@/types/music";
import { countMoraWeight } from "./client-utils.ts";

interface KaraUnitModel {
  type: "ruby" | "char" | "word" | "space";
  text: string;
  reading?: string;
  pStart: number;
  pEnd: number;
  /** 可选：来自官方 YRC 的精确起止秒数 */
  s?: number;
  e?: number;
}

export interface PreparedLyricLine extends LyricLine {
  units: KaraUnitModel[];
  totalWeight: number;
  hasWordTiming: boolean;
}

export function prepareLyrics(rawLyrics: LyricLine[]): PreparedLyricLine[] {
  const vocal = rawLyrics.filter((l) => !l.isMeta && l.text.trim());
  const source = vocal.length ? vocal : rawLyrics;
  const segmentRe = /([A-Za-z0-9]+(?:['’\-][A-Za-z0-9]+)*)|(\s+)|([\s\S])/gu;

  return source.map((line) => {
    const tokens = line.tokens.length ? line.tokens : [{ t: line.text }];
    const rawUnits: Array<{
      type: KaraUnitModel["type"];
      text: string;
      reading?: string;
      w: number;
      s?: number;
      e?: number;
    }> = [];
    let totalW = 0;
    let hasWordTiming = false;

    for (const tok of tokens) {
      const hasTokTime = typeof tok.s === "number" && typeof tok.e === "number";
      if (hasTokTime) hasWordTiming = true;

      if (tok.r) {
        const w = countMoraWeight(tok.r);
        rawUnits.push({ type: "ruby", text: tok.t, reading: tok.r, w, s: tok.s, e: tok.e });
        totalW += w;
        continue;
      }

      const pieces: Array<{ type: KaraUnitModel["type"]; text: string; w: number }> = [];
      let match: RegExpExecArray | null;
      segmentRe.lastIndex = 0;
      while ((match = segmentRe.exec(tok.t)) !== null) {
        if (match[1]) {
          const word = match[1];
          pieces.push({ type: "word", text: word, w: Math.max(1.1, word.length * 0.48) });
        } else if (match[2]) {
          // 句中空格给予停顿权重，减小无 YRC 时的停顿偏移
          pieces.push({ type: "space", text: " ", w: 0.72 });
        } else if (match[3]) {
          const ch = match[3];
          // 逗号、顿号、长音符给予更高停顿/拖音权重
          const extraPause = /[、,，。．！？!?]/.test(ch) ? 1.35 : ch === "ー" ? 1.45 : countMoraWeight(ch);
          pieces.push({ type: "char", text: ch, w: extraPause });
        }
      }
      const pieceSum = Math.max(0.01, pieces.reduce((acc, p) => acc + p.w, 0));
      let subAcc = 0;
      for (const p of pieces) {
        let s: number | undefined;
        let e: number | undefined;
        if (hasTokTime) {
          const span = Math.max(0.04, tok.e! - tok.s!);
          s = tok.s! + (subAcc / pieceSum) * span;
          e = tok.s! + ((subAcc + p.w) / pieceSum) * span;
        }
        subAcc += p.w;
        rawUnits.push({ ...p, s, e });
        totalW += p.w;
      }
    }

    const safeTotal = Math.max(1, totalW);
    let acc = 0;
    const units: KaraUnitModel[] = rawUnits.map((u) => {
      const pStart = acc / safeTotal;
      acc += u.w;
      const pEnd = acc / safeTotal;
      return { type: u.type, text: u.text, reading: u.reading, pStart, pEnd, s: u.s, e: u.e };
    });

    return { ...line, units, totalWeight: safeTotal, hasWordTiming };
  });
}
export function lineIndexAt(lines: { time: number }[], sec: number) {
  let low = 0, high = lines.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (lines[mid].time <= sec) low = mid + 1;
    else high = mid;
  }
  return Math.max(0, low - 1);
}

export type PracticeLoop = { kind: "line" | "ab"; start: number; end: number };
export function lineLoop(lines: LyricLine[], index: number, duration: number): PracticeLoop | null {
  const line = lines[index];
  if (!line) return null;
  const next = lines.slice(index + 1).find(l => l.time > line.time);
  const end = Math.min(duration, next?.time ?? duration, line.duration ? line.time + line.duration : Infinity);
  return end > line.time ? { kind: "line", start: line.time, end } : null;
}

export function practicePoint(lines: LyricLine[], sec: number, duration: number, edge: "start" | "end") {
  if (!lines.length) return sec;
  const bounds = lineLoop(lines, lineIndexAt(lines, sec), duration);
  return bounds?.[edge] ?? null;
}
