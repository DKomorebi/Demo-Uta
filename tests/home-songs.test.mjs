import test from "node:test";
import assert from "node:assert/strict";
import { buildHomeSongs, historyToSongMeta, HOME_SONG_SLOTS } from "../src/lib/home-songs.ts";

const song = (id) => ({ id, name: "Song " + id, artists: "Artist", album: "Album", cover: "", duration: 1000 });
const ids = (songs) => songs.map((item) => item.id);

test("首页固定 8 首：播放历史优先，不足时精选补位且不重复", () => {
  const history = ["h1", "h2", "h3"].map(song);
  const featured = ["h2", "f1", "f2", "f3", "f4", "f5", "f6", "f7"].map(song);
  const result = buildHomeSongs(history, featured);
  assert.equal(result.length, HOME_SONG_SLOTS);
  assert.deepEqual(ids(result), ["h1", "h2", "h3", "f1", "f2", "f3", "f4", "f5"]);
  assert.equal(new Set(ids(result)).size, HOME_SONG_SLOTS);
});

test("播放历史满 8 首时不再展示精选", () => {
  const history = Array.from({ length: 10 }, (_, i) => song("h" + (i + 1)));
  const featured = ["f1", "f2"].map(song);
  const result = buildHomeSongs(history, featured);
  assert.deepEqual(ids(result), ["h1", "h2", "h3", "h4", "h5", "h6", "h7", "h8"]);
});

test("没有播放历史时全部由精选补位", () => {
  const featured = Array.from({ length: 10 }, (_, i) => song("f" + (i + 1)));
  assert.deepEqual(ids(buildHomeSongs([], featured)), ["f1", "f2", "f3", "f4", "f5", "f6", "f7", "f8"]);
});

test("历史中重复歌曲只保留最前面的一条", () => {
  const history = ["a", "b", "a", "c"].map(song);
  const featured = ["b", "f1", "f2", "f3", "f4", "f5"].map(song);
  const result = buildHomeSongs(history, featured);
  assert.deepEqual(ids(result), ["a", "b", "c", "f1", "f2", "f3", "f4", "f5"]);
});

test("可按指定上限截断并处理空上限", () => {
  assert.deepEqual(ids(buildHomeSongs([song("a")], [song("b"), song("c")], 2)), ["a", "b"]);
  assert.deepEqual(buildHomeSongs([song("a")], [song("b")], 0), []);
});

test("历史记录转换为首页歌曲信息，保留来源与封面代理", () => {
  const qq = historyToSongMeta({
    songId: "qq:123",
    name: "曲名",
    artists: "歌手",
    album: "专辑",
    cover: "https://example.com/a.jpg",
    duration: 180000,
  });
  assert.equal(qq.id, "qq:123");
  assert.equal(qq.source, "qq");
  assert.equal(qq.playableHint, true);
  assert.equal(qq.coverProxy, "/api/cover-proxy?url=" + encodeURIComponent("https://example.com/a.jpg"));

  const netease = historyToSongMeta({
    songId: "456",
    name: "曲名",
    artists: "歌手",
    album: "",
    cover: "",
    duration: 1000,
  });
  assert.equal(netease.source, "netease");
  assert.equal(netease.coverProxy, "");
});
