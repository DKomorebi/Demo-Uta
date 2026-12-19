export type SearchSource = "all" | "netease" | "qq";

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
