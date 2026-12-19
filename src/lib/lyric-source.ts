import type { LyricLine } from "@/types/music";

const key = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[\p{P}\s]/gu, "");

// Prefer the playing version's timing, but never discard a translated original
// for an untranslated fallback. Match repeated lines by their closest timestamp.
export function reconcileLyrics(original: LyricLine[], playback: LyricLine[]) {
  if (!playback.some(l => !l.isMeta && l.text.trim())) return original;
  const translated = original.filter(l => !l.isMeta && l.trans?.trim() && key(l.text));
  if (!translated.length) return playback;
  const candidates = new Map<string, LyricLine[]>();
  for (const line of translated) {
    const k = key(line.text);
    const list = candidates.get(k) ?? [];
    list.push(line);
    candidates.set(k, list);
  }
  const hasTranslation = playback.some(l => !l.isMeta && l.trans?.trim());
  if (!hasTranslation && original.length === playback.length &&
      playback.every((line, i) => line.text === original[i].text && line.time === original[i].time)) {
    return original;
  }
  const matched = new Set<LyricLine>();
  const merged = playback.map(line => {
    if (line.isMeta) return line;
    if (line.trans?.trim()) return line;
    const matches = candidates.get(key(line.text));
    if (!matches?.length) return line;
    const match = matches.reduce((a,b) => Math.abs(a.time-line.time) <= Math.abs(b.time-line.time) ? a : b);
    if (Math.abs(match.time - line.time) > 3) return line;
    matched.add(match);
    return { ...line, trans: match.trans, translationLanguage: match.translationLanguage };
  });
  if (!hasTranslation && matched.size < translated.length) return original;
  return merged;
}
