import type { LyricLine, LyricToken } from "@/types/music";
import { countMoraWeight } from "./client-utils.ts";

interface KaraUnitModel {
  beats?: LyricToken["beats"];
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
  sweepSeconds: number;
}

export function prepareLyrics(rawLyrics: LyricLine[]): PreparedLyricLine[] {
  const vocal = rawLyrics.filter((l) => !l.isMeta && l.text.trim());
  const source = vocal.length ? vocal : rawLyrics;
  const segmentRe = /([A-Za-z0-9]+(?:['’\-][A-Za-z0-9]+)*)|(\s+)|([\s\S])/gu;

  const prepared = source.map((line) => {
    const tokens = line.tokens.length ? line.tokens : [{ t: line.text }];
    const rawUnits: Array<{
      beats?: LyricToken["beats"];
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
        rawUnits.push({ type: "ruby", text: tok.t, reading: tok.r, beats: tok.beats, w, s: tok.s, e: tok.e });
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
      return { beats: u.beats, type: u.type, text: u.text, reading: u.reading, pStart, pEnd, s: u.s, e: u.e };
    });

    return { ...line, units, totalWeight: safeTotal, hasWordTiming, sweepSeconds: 0 };
  });

  // 用相邻短句的中位语速估计 LRC，不让本句后的间奏参与估速。
  prepared.forEach((line, index) => {
    if (line.hasWordTiming) {
      // 保留每个音的起点和停顿，只缩短收尾长音的变色过程。
      let remaining = 3;
      for (let i = line.units.length - 1; i >= 0 && remaining; i--) {
        const unit = line.units[i];
        if (unit.s == null || unit.e == null || !/[\p{L}\p{N}]/u.test(unit.text)) continue;
        if (unit.beats?.length) {
          unit.beats = unit.beats.map(([s, e], j, beats) =>
            j >= beats.length - remaining ? [s, Math.min(e, s + 0.45)] : [s, e]);
          remaining = Math.max(0, remaining - unit.beats.length);
        } else {
          const weight = (unit.pEnd - unit.pStart) * line.totalWeight;
          unit.e = Math.min(unit.e, unit.s + Math.max(0.42, weight * 0.23));
          remaining--;
        }
      }
      return;
    }
    const rates: number[] = [];
    for (let i = Math.max(0, index - 5); i <= index + 5 && i + 1 < prepared.length; i++) {
      if (i === index || prepared[i].totalWeight < 4) continue;
      const rate = (prepared[i+1].time - prepared[i].time) / prepared[i].totalWeight;
      if (rate >= 0.09 && rate <= 0.55) rates.push(rate);
    }
    rates.sort((a, b) => a - b);
    const cadence = rates[Math.floor((rates.length - 1) / 2)] ?? 0.29;
    const gap = (prepared[index+1]?.time ?? Infinity) - line.time;
    const estimate = Math.max(0.45, line.totalWeight * Math.min(0.45, cadence));
    line.sweepSeconds = Math.max(0.04, Math.min(estimate, gap * 0.92,
      line.duration && line.duration > 0 ? line.duration : Infinity));
  });
  return prepared;
}

export function vocalWindows(lines: PreparedLyricLine[]) {
  const windows: Array<{ time: number; end: number }> = [];
  const vocals = lines.filter(line => !line.isMeta && !line.untimed && line.text.trim());
  if (vocals.length < 2) return windows;
  for (const line of vocals) {
    // 无明确结束标记时给拖长音留余量，只在较长的空档恢复伴奏。
    const end = line.vocalEnd ?? line.time + (line.duration && line.duration > 0
      ? line.duration : Math.max(2, line.sweepSeconds + 1.2));
    const previous = windows.at(-1);
    if (previous && line.time - previous.end < 3) {
      previous.end = Math.max(previous.end, end);
    } else {
      windows.push({ time: line.time, end });
    }
  }
  return windows;
}

export function inVocalWindow(windows: ReturnType<typeof vocalWindows>, seconds: number) {
  if (!windows.length) return true;
  const window = windows[lineIndexAt(windows, seconds + 0.45)];
  return seconds >= window.time - 0.45 && seconds <= window.end + 0.12;
}

export function timedFill(sec: number, start: number, end: number, beats?: LyricToken["beats"]) {
  const fraction = (s: number, e: number) => Math.min(1, Math.max(0, (sec - s) / Math.max(0.04, e - s)));
  if (!beats?.length) return fraction(start, end);
  return beats.reduce((sum, [s, e]) => sum + fraction(s, e), 0) / beats.length;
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
  const start = Math.max(0, line.time);
  return end > start ? { kind: "line", start, end } : null;
}

export function practicePoint(lines: LyricLine[], sec: number, duration: number, edge: "start" | "end") {
  if (!lines.length) return sec;
  const bounds = lineLoop(lines, lineIndexAt(lines, sec), duration);
  return bounds?.[edge] ?? null;
}
