export const INLINE_PAREN_KANA_RE = /([\u4e00-\u9fff々〆ヵヶ]+)\s*[\(（]([ぁ-んァ-ヶー]+)[\)）]/g;
const LRC_TIME_RE = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
export const META_LINE_RE =
  /^\s*(作词|作曲|编曲|作詞|作曲|編曲|制作人|プロデューサー|歌|詞|曲|录音|混音|母带|吉他|贝斯|鼓|弦乐|和声|Arrangement|Arranged|Lyricist|Lyrics|Composer|Composed|Vocal|Mix|Mastering|Producer)\s*[:：]/i;

export function parseLrc(lrcText: string): Array<[number, string]> {
  if (!lrcText) return [];
  const offsetMs = Number(lrcText.match(/^\s*\[offset:\s*([+-]?\d+)\]/im)?.[1] ?? 0);
  const entries: Array<[number, string]> = [];
  for (const rawLine of lrcText.split(/\r?\n/)) {
    LRC_TIME_RE.lastIndex = 0;
    const matches = Array.from(rawLine.matchAll(LRC_TIME_RE));
    if (!matches.length) continue;
    // 同一行可用多个时间标签表示重复歌词，最后一个标签之后的正文由这些时间点共用。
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
      // LRC 的正偏移表示提前显示，换算为秒时要减去偏移量。
      const tSec = Math.round((min * 60 + sec + (ms - offsetMs) / 1000) * 1000) / 1000;
      entries.push([tSec, content]);
    }
  }
  entries.sort((a, b) => a[0] - b[0]);
  return entries;
}
