import test from "node:test";
import assert from "node:assert/strict";
import { buildLyrics } from "../src/lib/lyrics.ts";

test("括号注音不会重复文本、吞掉空格", async () => {
  const sample = "[00:01]また出会(であ)える\n[00:02]今日(きょう)も明日（あした）も\n[00:03]君(きみ) へ";
  for (let pass = 0; pass < 2; pass++) {
    const rows = await buildLyrics(sample);
    assert.deepEqual(rows.map(l => l.tokens.map(t => t.t).join("")), ["また出会える", "今日も明日も", "君 へ"]);
    assert.deepEqual(rows[0].tokens[1], { t: "出会", r: "であ" });
  }
});

test("只有带明确分隔符的署名行被过滤", async () => {
  const rows = await buildLyrics("[00:01]鼓動を聞いて\n[00:02]Mixing words\n[00:03]作曲：A\n[00:04]鼓: B\n[00:05]Mix: C");
  assert.deepEqual(rows.map(l => l.isMeta), [false, false, true, true, true]);
});

test("YRC 去掉括号注音后保留原字的时间，非 BMP 字符占一个位置", async () => {
  const yrc = "[1000,1000](1000,500,0)君（きみ）(1500,500,0)へ\n[2000,1000](2000,500,0)🎵(2500,500,0)え";
  const rows = await buildLyrics("", yrc);
  assert.deepEqual(rows.map(l => l.tokens.map(t => [t.t,t.s,t.e])), [
    [["君",1,1.5],["へ",1.5,2]], [["🎵",2,2.5],["え",2.5,3]]
  ]);
});

test("LRC 多时间戳按时间排序", async () => {
  const rows = await buildLyrics("[00:04.56][00:01.2]今日");
  assert.deepEqual(rows.map(l => [l.time,l.text]), [[1.2,"今日"],[4.56,"今日"]]);
});

test("自动注音与译文匹配，略去重复、空白和偏移过大的译文", async () => {
  const rows = await buildLyrics("[00:01]今日\n[00:02]明日\n[00:03]空\n[00:04]夜", "",
    "[00:01.18]今天\n[00:02]明日\n[00:03]//\n[00:04.90]太迟");
  assert.equal(rows[0].tokens[0].r, "きょう");
  assert.deepEqual(rows.map(row => row.trans), ["今天", "", "", ""]);
});

test("YRC 汉字词组的假名保留起止时间，后续歌词不偏移", async () => {
  const [row] = await buildLyrics("", "[1000,1500](1000,300,0)今(1300,700,0)日(2000,500,0)も", "[00:01]今天也");
  assert.equal(row.trans, "今天也");
  assert.deepEqual(row.tokens, [{t:"今日", r:"きょう", s:1, e:2, beats:[[1,1.3],[1.3,2]]}, {t:"も", s:2, e:2.5}]);
});

test("同一时间有多条译文时，后续歌词仍能匹配", async () => {
  const rows = await buildLyrics("[00:01]a\n[00:05]b", "", "[00:01]甲\n[00:01]甲\n[00:05]乙");
  assert.deepEqual(rows.map(row => row.trans), ["甲", "乙"]);
});

test("简繁中文、日文署名及日文译文不触发原文注音", async () => {
  const lines = await buildLyrics("[00:00]作詞：さくら\n[00:02]你听见了吗\n[00:05]我們的愛\n[00:08]夜空", "", "[00:02]聞こえるかい");
  assert.equal(lines[1].trans, "聞こえるかい");
  assert.ok(lines.every(line => line.tokens.every(token => !token.r)));
  const [timed] = await buildLyrics("", "[1000,600](1000,200,0)我(1200,200,0)爱(1400,200,0)你");
  assert.deepEqual(timed.tokens.map(t => [t.t, t.s, t.r]), [["我",1,undefined],["爱",1.2,undefined],["你",1.4,undefined]]);
});

test("混合歌曲逐行注音，日文跨词读音和原文指定读音均保留", async () => {
  const lines = await buildLyrics("[00:01]这是我的歌\n[00:02]木漏れ日に向日葵が咲く\n[00:03]運命（さだめ）を信じた\n[00:04]星屑");
  assert.ok(lines[0].tokens.every(t => !t.r));
  assert.equal(lines[1].tokens.map(t => t.r || t.t).join(""), "こもれびにひまわりがさく");
  assert.equal(lines[2].tokens[0].r, "さだめ");
  assert.equal(lines[3].tokens[0].r, "ほしくず");
});

test("混合歌词的原文和译文独立标记语言", async () => {
  const original = [
    "[00:01]君（きみ）へ", "[00:02]また会える", "[00:03]夜空",
    "[00:04]这是我的歌", "[00:05]이 노래를 들어요", "[00:06]Sing with me", "[00:07]♪",
  ].join("\n");
  const translation = [
    "[00:01]送给你", "[00:02]We'll meet again", "[00:03]星空",
    "[00:04]これは私の歌", "[00:05]Listen to this song", "[00:06]함께 노래해요",
  ].join("\n");
  const rows = await buildLyrics(original, "", translation);
  assert.deepEqual(rows.map(row => [row.language, row.translationLanguage]), [
    ["ja", "zh"], ["ja", "und-Latn"], ["ja", "zh"], ["zh", "ja"],
    ["ko", "und-Latn"], ["und-Latn", "ko"], [undefined, undefined],
  ]);
  assert.equal(rows[0].tokens[0].r, "きみ");
});

test("LRC offset 以毫秒校准，正值提前，负值延后", async () => {
  assert.equal((await buildLyrics("[offset:+300]\n[00:01.50]Hello"))[0].time, 1.2);
  assert.equal((await buildLyrics("[offset:-200]\n[00:01.50]Hello"))[0].time, 1.7);
});
