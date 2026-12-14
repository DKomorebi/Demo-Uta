import test from "node:test";
import assert from "node:assert/strict";
import { buildLyrics } from "../src/lib/lyrics.ts";
import { lineIndexAt, lineLoop, practicePoint, prepareLyrics } from "../src/lib/lyric-timeline.ts";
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
