import type { AlbumMeta, ArtistMeta, SongMeta } from "@/types/music";

export type SearchSource = "all" | "netease" | "qq";
export const searchTypes = ["all", "song", "artist", "album"] as const;
export type SearchType = typeof searchTypes[number];

export const MAX_SEARCH_PAGE = 50;
export const MAX_SEARCH_LIMIT = 30;

export interface SearchOptions {
  keyword: string;
  page: number;
  limit: number;
  source: SearchSource;
}

function toPositiveInt(raw: string | null, fallback: number): number {
  const value = Number(raw);
  if (raw === null || raw === "" || !Number.isFinite(value)) return fallback;
  return Math.max(1, Math.floor(value));
}

export function parseSearchOptions(params: URLSearchParams): SearchOptions {
  const rawSource = params.get("source");
  const source: SearchSource = rawSource === "qq" || rawSource === "netease" ? rawSource : "all";
  return {
    keyword: (params.get("keyword") || "").trim(),
    page: Math.min(MAX_SEARCH_PAGE, toPositiveInt(params.get("page"), 1)),
    limit: Math.min(MAX_SEARCH_LIMIT, toPositiveInt(params.get("limit"), 18)),
    source,
  };
}

export function splitSearchLimit(limit: number): { netease: number; qq: number } {
  if (limit <= 0) return { netease: 0, qq: 0 };
  // 合并搜索时尽量为两个平台都留出结果，QQ 音乐每页最多占六个位置。
  const qq = Math.min(6, limit, Math.max(limit >= 2 ? 1 : 0, Math.floor(limit / 3)));
  return { netease: limit - qq, qq };
}

function normalizeName(value: string) {
  return value.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
}

// 综合搜索的三类结果由平台独立返回。按平台统计不同单曲，避免重复曲目和客串歌手放大关联度。
export function searchOverview(
  data: { items: SongMeta[]; artists: ArtistMeta[]; albums: AlbumMeta[] },
  keyword: string,
) {
  const query = normalizeName(keyword);
  const artists = [...data.artists];
  const albums = [...data.albums];
  for (const source of ["netease", "qq"] as const) {
    const songs = [...new Map(data.items.filter(song => song.source === source).map(song => [song.id, song])).values()];
    if (!songs.length) continue;
    const threshold = Math.max(2, Math.ceil(songs.length / 2));
    const exactSong = songs.some(song => normalizeName(song.name) === query);
    for (const song of songs) {
      const lead = song.artistLinks?.[0];
      if (lead?.id && lead.name && !artists.some(a => a.source === source && a.id === lead.id)) {
        const hits = songs.filter(row => row.artistLinks?.[0]?.id === lead.id).length;
        if (normalizeName(lead.name) === query || (!exactSong && hits >= threshold)) {
          const avatar = source === "qq" ? `https://y.gtimg.cn/music/photo_new/T001R300x300M000${lead.id.slice(3)}.jpg` : "";
          artists.push({ ...lead, source, avatar });
        }
      }
      if (!song.albumId || !song.album || albums.some(a => a.source === source && a.id === song.albumId)) continue;
      const related = songs.filter(row => row.albumId === song.albumId);
      const title = normalizeName(song.album);
      const named = title === query || (title.length >= 2 && /\s/.test(keyword.trim()) &&
        (query.startsWith(title) || query.endsWith(title)));
      const containsSong = related.some(row => normalizeName(row.name) === query);
      if (!named && !containsSong && (exactSong || related.length < threshold)) continue;
      const sameLead = related.every(row => row.artistLinks?.[0]?.id === lead?.id);
      albums.push({
        id: song.albumId, name: song.album, source, cover: song.cover, coverProxy: song.coverProxy,
        artistId: sameLead ? lead?.id : undefined,
        artistName: sameLead ? lead?.name || song.artists : "群星",
      });
    }
  }
  const artistGroup = selectSearchMatches(artists, keyword, data.items);
  const albumGroup = selectSearchMatches(albums, keyword, data.items, artistGroup.matches);
  return { artistGroup, albumGroup };
}

function artistNames(artist: ArtistMeta) {
  const names = [artist.name, artist.alias ?? "", ...(artist.aliases ?? [])].map(normalizeName).filter(Boolean);
  // QQ 音乐可能将译名放在歌手名末尾的括号中。
  const translated = names[0]?.match(/^(.+)\(([^()]+)\)$/);
  if (translated) names.push(translated[1], translated[2]);
  return names;
}

function albumScore(album: AlbumMeta, query: string, position: number, songs: SongMeta[], artists: ArtistMeta[], hasTitle: boolean) {
  const title = normalizeName(album.name);
  if (!query || !title) return 0;
  const owner = normalizeName(album.artistName);
  const localArtists = artists.filter(artist => artist.source === album.source);
  const index = localArtists.findIndex(artist => {
    if (album.artistId && artist.id) return album.artistId === artist.id;
    return artistNames(artist).includes(owner);
  });
  const names = index < 0 ? [owner] : [owner, ...artistNames(localArtists[index])];
  const combined = names.some(name => name && (name + title === query || title + name === query));
  const byArtist = names.includes(query);
  const related = songs.filter(song => song.source === album.source && album.id && song.albumId === album.id);
  // 部分平台识别英文艺名却不返回别名，用同平台的歌手或单曲归属确认组合查询。
  const titleInQuery = query.endsWith(title) || query.startsWith(title);
  const exact = title === query || combined || (hasTitle && titleInQuery && (index === 0 || related.length > 0));
  const exactSong = related.some(song => normalizeName(song.name) === query);
  const partial = Array.from(query).length >= 2 && title.includes(query);
  if (hasTitle && !exact && !partial && !exactSong) return 0;
  if (!exact && !partial && !byArtist && index < 0 && !related.length) return 0;

  // 搜歌手时弱化标题中出现艺名的特别版，避免挤掉平台推荐的常规专辑。
  let text = 0;
  if (exact) text = 30;
  else if (partial) text = byArtist || index === 0 ? 2 : title.startsWith(query) ? 20 : 12;
  const association = index === 0 || combined ? 30 : byArtist ? 24 : index > 0 ? 12 : 0;
  const rank = Math.max(0, 20 - position * 3);
  const tracks = exactSong ? 15 : Math.min(15, related.length * 5);
  const completeness = Math.min(5, Math.log2(Math.max(1, album.size || 1)));
  // 精确专辑名、收录同名单曲的专辑、其他相关作品分档，档内按综合分排序。
  const priority = exact ? 2 : exactSong ? 1 : 0;
  return priority * 101 + text + association + rank + tracks + completeness;
}

function artistScore(artist: ArtistMeta, query: string, position: number, songs: SongMeta[]) {
  if (!query || !artist.name) return 0;
  const names = artistNames(artist);
  const exact = names.includes(query);
  if (!exact && Array.from(query).length < 2) return 0;
  const text = exact ? 30 : names.some(name => name.startsWith(query)) ? 20
    : names.some(name => name.includes(query)) ? 12 : 0;

  // 平台的歌手 ID 各自独立。只有缺少 ID 时才按名称回退，避免同名歌手共享得分。
  const localSongs = songs.filter(song => song.source === artist.source);
  const hits = localSongs.filter(song => {
    if (song.artistLinks?.length) {
      return song.artistLinks.some(link => link.id && artist.id
        ? link.id === artist.id : names.includes(normalizeName(link.name)));
    }
    return song.artists.split(" / ").some(name => names.includes(normalizeName(name)));
  }).length;
  const share = localSongs.length ? hits / localSongs.length : 0;
  // 允许平台识别出的外文艺名入选，但不靠排名或作品量单独推荐无关歌手。
  if (!text && (hits < 2 || share < 0.5)) return 0;

  const rank = Math.max(0, 30 - position * 5);
  const tracks = Math.min(10, Math.log2(1 + (artist.musicSize || 0)));
  const albums = Math.min(5, Math.log2(1 + (artist.albumSize || 0)));
  const emptyPenalty = artist.musicSize === 0 && artist.albumSize === 0 && !hits ? 10 : 0;
  return rank + text + 25 * share + tracks + albums - emptyPenalty;
}

// 按评分较高的平台起排，轮流取结果。某个平台不足时，另一平台可以填满剩余位置。
function balanceSources<T extends ArtistMeta | AlbumMeta>(items: T[], limit: number) {
  const first = items[0]?.source;
  const left = items.filter(item => item.source === first);
  const right = items.filter(item => item.source !== first);
  const selected: T[] = [];
  for (let i = 0; i < Math.max(left.length, right.length) && selected.length < limit; i++) {
    if (left[i]) selected.push(left[i]);
    if (right[i] && selected.length < limit) selected.push(right[i]);
  }
  return selected;
}

export function selectSearchMatches<T extends ArtistMeta | AlbumMeta>(
  items: T[], keyword: string, songs: SongMeta[] = [], artists: ArtistMeta[] = [],
) {
  const query = normalizeName(keyword);
  const seen = new Set<string>();
  const unique = items.filter(item => {
    const key = item.source + ":" + item.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const positions = new Map<ArtistMeta["source"], number>();
  const artistQuery = artists.some(artist => artistNames(artist).includes(query));
  const hasTitle = !artistQuery && /\s/.test(keyword.trim()) && unique.some(item => {
    if (!("artistName" in item)) return false;
    const title = normalizeName(item.name);
    return title.length >= 2 && (query.endsWith(title) || query.startsWith(title));
  });
  const ranked = unique.map(item => {
    const position = positions.get(item.source) ?? 0;
    positions.set(item.source, position + 1);
    if ("artistName" in item) return { item, score: albumScore(item, query, position, songs, artists, hasTitle) };
    return { item, score: artistScore(item, query, position, songs) };
  }).sort((a, b) => b.score - a.score);

  const eligible = ranked.filter(row => row.score > 0).map(row => row.item);
  const matches = balanceSources(eligible, 4);
  // 下方分类复用评分，未达到最佳匹配门槛的结果按平台原始顺序排在各自队尾。
  const rest = ranked.map(row => row.item).filter(item => !matches.includes(item));
  const remaining = balanceSources(rest, 6);
  return { matches, remaining };
}
