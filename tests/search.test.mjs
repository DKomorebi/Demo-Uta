import test from "node:test";
import assert from "node:assert/strict";
import { parseSearchOptions, splitSearchLimit } from "../src/lib/search-utils.ts";
import { addSearchHistory, removeSearchHistory, MAX_SEARCH_HISTORY } from "../src/lib/search-history.ts";

test("搜索参数容错并限制范围", () => {
  const invalid = parseSearchOptions(new URLSearchParams({ keyword: "  周杰伦 ", page: "abc", limit: "xyz" }));
  assert.deepEqual(invalid, { keyword: "周杰伦", page: 1, limit: 18, source: "all" });

  const decimals = parseSearchOptions(new URLSearchParams({ keyword: "Lemon", page: "2.8", limit: "99", source: "qq" }));
  assert.deepEqual(decimals, { keyword: "Lemon", page: 2, limit: 30, source: "qq" });

  const negative = parseSearchOptions(new URLSearchParams({ keyword: "a", page: "-3", limit: "0", source: "unknown" }));
  assert.deepEqual(negative, { keyword: "a", page: 1, limit: 1, source: "all" });

  const deepPage = parseSearchOptions(new URLSearchParams({ keyword: "a", page: "9999" }));
  assert.equal(deepPage.page, 50);
});

test("聚合搜索分配的数量不超过请求的 limit", () => {
  for (const limit of [1, 2, 5, 10, 18, 30]) {
    const { netease, qq } = splitSearchLimit(limit);
    assert.equal(netease + qq, limit);
    assert.ok(qq >= 0 && qq <= 6);
  }
});

test("搜索历史去重、移除首尾空白并限制条数", () => {
  let history = [];
  history = addSearchHistory(history, "  周杰伦 ");
  history = addSearchHistory(history, "Lemon");
  history = addSearchHistory(history, "周杰伦");
  assert.deepEqual(history, ["周杰伦", "Lemon"]);

  for (let i = 0; i < MAX_SEARCH_HISTORY + 5; i++) history = addSearchHistory(history, `关键词${i}`);
  assert.equal(history.length, MAX_SEARCH_HISTORY);
  assert.equal(history[0], `关键词${MAX_SEARCH_HISTORY + 4}`);
  assert.deepEqual(addSearchHistory(history, "   "), history);

  const removed = removeSearchHistory(history, history[0]);
  assert.equal(removed.length, MAX_SEARCH_HISTORY - 1);
  assert.ok(!removed.includes(history[0]));
});

test("QQ 搜索携带 comm 参数并解析歌曲，业务错误码抛出错误", async t => {
  const { searchQqSongs } = await import("../src/lib/qqmusic.ts");
  const mock = t.mock.method(global, "fetch", async (_url, init) => {
    const body = JSON.parse(init.body);
    assert.deepEqual(body.comm, { ct: 19, cv: 1859, uin: "0" });
    assert.equal(body.req_1.param.query, "周杰伦");
    assert.equal(body.req_1.param.num_per_page, 5);
    return Response.json({
      req_1: {
        code: 0,
        data: {
          body: {
            song: {
              list: [{
                mid: "0027oMO61wWi55",
                name: "发如雪",
                singer: [{ name: "周杰伦" }],
                album: { mid: "0024bjiL2aocxT", name: "十一月的萧邦" },
                interval: 299,
              }],
            },
          },
        },
      },
    });
  });

  const songs = await searchQqSongs("周杰伦", 5, 1);
  assert.equal(songs.length, 1);
  assert.equal(songs[0].id, "qq:0027oMO61wWi55");
  assert.equal(songs[0].name, "发如雪");
  assert.equal(songs[0].artists, "周杰伦");
  assert.equal(songs[0].duration, 299000);
  assert.equal(songs[0].source, "qq");
  assert.equal(mock.mock.callCount(), 1);

  mock.mock.mockImplementation(async () => Response.json({ req_1: { code: 5000, data: { body: { song: { list: [] } } } } }));
  await assert.rejects(() => searchQqSongs("周杰伦", 5, 1));
});

test("QQ 批量搜索将歌曲、歌手、专辑合并到一次请求", async t => {
  const { searchQq } = await import("../src/lib/qqmusic.ts");
  const mock = t.mock.method(global, "fetch", async (_url, init) => {
    const body = JSON.parse(init.body);
    assert.equal(body.req_1.param.search_type, 0);
    assert.equal(body.req_2.param.search_type, 1);
    assert.equal(body.req_3.param.search_type, 2);
    return Response.json({
      code: 0,
      req_1: {
        code: 0,
        data: {
          body: {
            song: {
              list: [{
                mid: "0027oMO61wWi55",
                name: "发如雪",
                singer: [{ name: "周杰伦" }],
                album: { mid: "0024bjiL2aocxT", name: "十一月的萧邦" },
                interval: 299,
              }],
            },
          },
        },
      },
      req_2: {
        code: 0,
        data: {
          body: {
            singer: {
              list: [{
                singerMID: "0025NhlN2yWrP4",
                singerName: "周杰伦",
                singerPic: "http://y.gtimg.cn/singer.jpg",
              }],
            },
          },
        },
      },
      req_3: {
        code: 0,
        data: {
          body: {
            album: {
              list: [{
                albumMID: "0041WVfh2vtlJE",
                albumName: "太阳之子",
                singerName: "周杰伦",
                singerMID: "0025NhlN2yWrP4",
                song_count: 13,
              }],
            },
          },
        },
      },
    });
  });

  const result = await searchQq("周杰伦", 1, { songs: 6, artists: 3, albums: 4 });
  assert.equal(mock.mock.callCount(), 1);
  assert.deepEqual(result.failed, []);
  assert.equal(result.songs[0].name, "发如雪");
  assert.equal(result.artists[0].id, "qq:0025NhlN2yWrP4");
  assert.equal(result.albums[0].id, "qq:0041WVfh2vtlJE");
});

test("QQ 歌手与专辑搜索按类型请求并标记来源", async t => {
  const { searchQqArtists, searchQqAlbums } = await import("../src/lib/qqmusic.ts");
  const mock = t.mock.method(global, "fetch", async (_url, init) => {
    const body = JSON.parse(init.body);
    if (body.req_1.param.search_type === 1) {
      return Response.json({
        req_1: {
          code: 0,
          data: {
            body: {
              singer: {
                list: [{
                  singerMID: "0025NhlN2yWrP4",
                  singerName: "周杰伦",
                  singerPic: "http://y.gtimg.cn/music/photo_new/T001R150x150M0000025NhlN2yWrP4_11.jpg",
                  albumNum: 43,
                  songNum: 1012,
                }],
              },
            },
          },
        },
      });
    }
    return Response.json({
      req_1: {
        code: 0,
        data: {
          body: {
            album: {
              list: [{
                albumMID: "0041WVfh2vtlJE",
                albumName: "太阳之子",
                singerName: "周杰伦",
                singerMID: "0025NhlN2yWrP4",
                publicTime: "2026-03-25",
                song_count: 13,
              }],
            },
          },
        },
      },
    });
  });

  const artists = await searchQqArtists("周杰伦", 3, 1);
  assert.equal(artists.length, 1);
  assert.equal(artists[0].id, "qq:0025NhlN2yWrP4");
  assert.equal(artists[0].source, "qq");
  assert.ok(artists[0].avatar.startsWith("https://"));
  assert.equal(artists[0].albumSize, 43);

  const albums = await searchQqAlbums("周杰伦", 4, 1);
  assert.equal(albums.length, 1);
  assert.equal(albums[0].id, "qq:0041WVfh2vtlJE");
  assert.equal(albums[0].artistId, "qq:0025NhlN2yWrP4");
  assert.equal(albums[0].source, "qq");
  assert.equal(albums[0].size, 13);
  assert.ok(albums[0].publishTime > 0);
  assert.equal(mock.mock.callCount(), 2);
});

test("QQ 歌手与专辑详情可解析热门歌曲、专辑和曲目", async t => {
  const { getQqArtistDetail, getQqAlbumDetail } = await import("../src/lib/qqmusic.ts");
  t.mock.method(global, "fetch", async (url, init) => {
    if (String(url).includes("fcg_v8_singer_album.fcg")) {
      return Response.json({
        data: {
          list: [{
            albumMID: "0041WVfh2vtlJE",
            albumName: "太阳之子",
            singerName: "周杰伦",
            singerMID: "0025NhlN2yWrP4",
            pubTime: "2026-03-25",
            latest_song: { song_count: 13 },
          }],
        },
      });
    }
    const body = JSON.parse(init.body);
    if (body.req_1.method === "get_singer_detail_info") {
      return Response.json({
        req_1: {
          code: 0,
          data: {
            singer_info: { id: 4558, mid: "0025NhlN2yWrP4", name: "周杰伦" },
            total_album: 43,
            total_song: 1012,
            songlist: [{
              mid: "0027oMO61wWi55",
              name: "发如雪",
              singer: [{ mid: "0025NhlN2yWrP4", name: "周杰伦" }],
              album: { mid: "0024bjiL2aocxT", name: "十一月的萧邦" },
              interval: 299,
            }],
          },
        },
      });
    }
    if (body.req_1.method === "GetAlbumDetail") {
      return Response.json({
        req_1: {
          code: 0,
          data: {
            basicInfo: {
              albumMid: "0041WVfh2vtlJE",
              albumName: "太阳之子",
              publishDate: "2026-03-25",
              desc: "专辑简介",
            },
            singer: { singerList: [{ mid: "0025NhlN2yWrP4", name: "周杰伦" }] },
          },
        },
      });
    }
    return Response.json({
      req_1: {
        code: 0,
        data: {
          songList: [{
            songInfo: {
              mid: "003FdJZH1wljMU",
              name: "西西里",
              singer: [{ name: "周杰伦" }],
              album: { mid: "0041WVfh2vtlJE", name: "太阳之子" },
              interval: 229,
            },
          }],
        },
      },
    });
  });

  const artist = await getQqArtistDetail("qq:0025NhlN2yWrP4");
  assert.equal(artist.artist.name, "周杰伦");
  assert.equal(artist.artist.source, "qq");
  assert.equal(artist.hotSongs[0].id, "qq:0027oMO61wWi55");
  assert.equal(artist.hotSongs[0].artistLinks[0].id, "qq:0025NhlN2yWrP4");
  assert.equal(artist.hotSongs[0].albumId, "qq:0024bjiL2aocxT");
  assert.equal(artist.albums[0].id, "qq:0041WVfh2vtlJE");

  const album = await getQqAlbumDetail("qq:0041WVfh2vtlJE");
  assert.equal(album.album.name, "太阳之子");
  assert.equal(album.album.artistName, "周杰伦");
  assert.equal(album.album.description, "专辑简介");
  assert.equal(album.songs[0].id, "qq:003FdJZH1wljMU");
  assert.equal(album.songs[0].source, "qq");
});

test("网易云搜索结果标记来源为 netease", async t => {
  const { searchSongs } = await import("../src/lib/netease.ts");
  t.mock.method(global, "fetch", async () => Response.json({
    result: {
      songs: [{
        id: 123,
        name: "Lemon",
        ar: [{ name: "米津玄師" }],
        al: { name: "BOOTLEG", picUrl: "http://p1.music.126.net/cover.jpg" },
        dt: 255000,
        fee: 0,
      }],
    },
  }));
  const songs = await searchSongs("Lemon", 1, 5);
  assert.equal(songs.length, 1);
  assert.equal(songs[0].source, "netease");
  assert.equal(songs[0].cover, "https://p1.music.126.net/cover.jpg");
});

test("网易云搜索请求失败时抛出错误，limit 为 0 不请求上游", async t => {
  const { searchSongs } = await import("../src/lib/netease.ts");
  const mock = t.mock.method(global, "fetch", async () => {
    throw new Error("network down");
  });
  await assert.rejects(() => searchSongs("Lemon"));
  assert.equal(mock.mock.callCount(), 1);
  assert.deepEqual(await searchSongs("Lemon", 1, 0), []);
  assert.equal(mock.mock.callCount(), 1);
});

test("歌手专辑分页遵循平台游标，网易云合唱保留独立歌手与专辑入口", async t => {
  const { getArtistDetail, getArtistAlbums } = await import("../src/lib/netease.ts");
  const { getQqArtistAlbums } = await import("../src/lib/qqmusic.ts");
  t.mock.method(globalThis, "fetch", async input => {
    const url = new URL(input);
    if (url.pathname.includes("/v1/artist/")) {
      return Response.json({ artist: { id: 8 }, hotSongs: [{
        id: 1, ar: [{ id: 8, name: "A" }, { id: 9, name: "B" }], al: { id: 33, name: "Live" },
      }] });
    }
    if (url.hostname === "music.163.com") {
      const offset = Number(url.searchParams.get("offset"));
      const count = Math.min(13 - offset, Number(url.searchParams.get("limit")));
      return Response.json({ hotAlbums: Array.from({ length: count }, (_, i) => ({ id: offset + i + 1 })), more: offset + count < 13 });
    }
    const start = Number(url.searchParams.get("begin"));
    const count = Math.min(43 - start, Number(url.searchParams.get("num")));
    return Response.json({ data: { total: 43, list: Array.from({ length: count }, (_, i) => ({ albumMID: String(start + i + 1) })) } });
  });
  const first = await getArtistDetail("8");
  assert.deepEqual(first.hotSongs[0].artistLinks, [{id: "8", name: "A"}, {id: "9", name: "B"}]);
  assert.equal(first.hotSongs[0].albumId, "33");
  assert.equal(first.nextAlbumOffset, 12);
  const last = await getArtistAlbums("8", first.nextAlbumOffset, 30);
  assert.equal(last.albums[0].id, "13");
  assert.equal(last.nextAlbumOffset, null);
  const middle = await getQqArtistAlbums("qq:abc", 12, 30);
  assert.equal(middle.nextAlbumOffset, 42);
  const end = await getQqArtistAlbums("qq:abc", middle.nextAlbumOffset, 30);
  assert.equal(end.albums[0].id, "qq:43");
  assert.equal(end.nextAlbumOffset, null);
});
