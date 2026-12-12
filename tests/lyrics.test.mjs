import test from "node:test";
import assert from "node:assert/strict";
import { buildLyrics } from "../src/lib/lyrics.ts";

test("括号注音不会重复文本、吞掉空格", () => {
  const sample = "[00:01]また出会(であ)える\n[00:02]今日(きょう)も明日（あした）も\n[00:03]君(きみ) へ";
  for (let pass = 0; pass < 2; pass++) {
    const rows = buildLyrics(sample);
    assert.deepEqual(rows.map(l => l.tokens.map(t => t.t).join("")), ["また出会える", "今日も明日も", "君 へ"]);
    assert.deepEqual(rows[0].tokens, [{ t: "また出会える" }]);
  }
});

test("只有带明确分隔符的署名行被过滤", () => {
  const rows = buildLyrics("[00:01]鼓動を聞いて\n[00:02]Mixing words\n[00:03]作曲：A\n[00:04]鼓: B\n[00:05]Mix: C");
  assert.deepEqual(rows.map(l => l.isMeta), [false, false, true, true, true]);
});

test("YRC 去掉括号注音后保留原字的时间，非 BMP 字符占一个位置", () => {
  const yrc = "[1000,1000](1000,500,0)君（きみ）(1500,500,0)へ\n[2000,1000](2000,500,0)🎵(2500,500,0)え";
  const rows = buildLyrics("", yrc);
  assert.deepEqual(rows.map(l => l.tokens.map(t => [t.t,t.s,t.e])), [
    [["君",1,1.5],["へ",1.5,2]], [["🎵",2,2.5],["え",2.5,3]]
  ]);
});

test("LRC 多时间戳按时间排序", () => {
  const rows = buildLyrics("[00:04.56][00:01.2]今日");
  assert.deepEqual(rows.map(l => [l.time,l.text]), [[1.2,"今日"],[4.56,"今日"]]);
});
