import test from "node:test";
import assert from "node:assert/strict";
import { reconcileLyrics } from "../src/lib/lyric-source.ts";

const qq = [{ text: "いつか。", time: 1, trans: "总有一天", translationLanguage: "zh" },
  { text: "いつか", time: 21, trans: "终有一日" }];

test("切换音源保留 QQ 翻译，按时间匹配重复歌词", () => {
  const alt = [{ text:"いつか",time:1.3 },{ text:"いつか",time:21.5 }];
  const result = reconcileLyrics(qq, alt);
  assert.deepEqual(result.map(l => l.trans), ["总有一天","终有一日"]);
  assert.equal(result[0].time, 1.3);
  assert.equal(result[0].translationLanguage, "zh");
  assert.equal(alt[0].trans, undefined);
});
test("备用歌词缺失或内容不匹配时保留原双语歌词", () => {
  assert.equal(reconcileLyrics(qq, []), qq);
  assert.equal(reconcileLyrics(qq, [{text:"違う",time:1}]), qq);
  assert.equal(reconcileLyrics(qq, [{text:"いつか",time:100}]), qq);
});
test("备用音源自己的翻译优先", () => {
  const alt = [{text:"いつか",time:1,trans:"有朝一日"}];
  assert.equal(reconcileLyrics(qq, alt)[0].trans, "有朝一日");
  assert.equal(reconcileLyrics([], alt), alt);
});
test("同一时间轴切到无翻译音源时不会重新初始化歌词", () => {
  assert.equal(reconcileLyrics(qq, qq.map(line => ({...line, trans:""}))), qq);
});
