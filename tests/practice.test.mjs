import test from "node:test";
import assert from "node:assert/strict";
import { buildLyrics } from "../src/lib/lyrics.ts";
import { timedFill, lineIndexAt, lineLoop, practicePoint, prepareLyrics } from "../src/lib/lyric-timeline.ts";
test("原文保留日文、完整英文单词和表情，合并括号注音并隐藏署名行", async () => {
  const [line] = prepareLyrics(await buildLyrics("[00:00]作曲：A\n[00:01]今日(きょう)も LIVE🎵"));
  assert.deepEqual(line.units.map(u => u.text), ["今日","も"," ","LIVE","🎵"]);
  assert.equal(line.units[0].reading, "きょう");
});

test("单句循环按下一句、逐字时长或音频结尾确定边界", () => {
  const rows = [{time:2},{time:6,duration:1},{time:10}];
  assert.equal(lineIndexAt(rows, 5.99),0);
  assert.equal(lineIndexAt(rows, 6),1);
  assert.equal(lineLoop(rows,0,14).end,6);
  assert.equal(lineLoop(rows,1,14).end,7);
  assert.equal(lineLoop(rows,2,14).end,14);
  assert.equal(lineLoop(rows,2,9),null);
  assert.equal(lineLoop([],0,10),null);
});

test("AB 取起始句首与结束句尾，无歌词时使用按下时刻", () => {
  const rows = [{time:2},{time:6,duration:1},{time:10}];
  assert.equal(practicePoint(rows,3.2,14,"start"),2);
  assert.equal(practicePoint(rows,6.4,14,"end"),7);
  assert.equal(practicePoint(rows,11,13,"end"),13);
  assert.equal(practicePoint([],5.25,14,"start"),5.25);
});

test("逐行高亮在间奏前完成，不把空档分给句尾", async () => {
  const make = async time => prepareLyrics(await buildLyrics("[00:01]我想回到从前\n[00:" + time + "]再见"));
  const [short] = await make("06");
  const [long] = await make("31");
  assert.equal(long.sweepSeconds, short.sweepSeconds);
  assert.ok(long.sweepSeconds < 3);
  assert.equal(lineLoop([long, {time:31}], 0, 40).end, 31);
});

test("逐字长音在起唱后迅速上色，保留停顿和原始循环时间", async () => {
  const lines = await buildLyrics("", "[1000,8000](1000,300,0)今(2200,3000,0)日(5200,3800,0)も");
  const [line] = prepareLyrics(lines);
  const [word, tail] = line.units;
  assert.equal(timedFill(1.6, word.s, word.e, word.beats), 0.5);
  assert.equal(timedFill(2.1, word.s, word.e, word.beats), 0.5);
  assert.equal(timedFill(2.8, word.s, word.e, word.beats), 1);
  assert.equal(timedFill(5.1, tail.s, tail.e), 0);
  assert.equal(timedFill(5.8, tail.s, tail.e), 1);
  assert.equal(lineLoop([line], 0, 12).end, 9);
  assert.equal(lines[0].tokens[1].e, 9);
});
