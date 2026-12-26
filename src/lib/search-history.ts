import { preferenceStorage } from "../platform/preferences.ts";
export const SEARCH_HISTORY_KEY = "demo-uta:search-history";
export const MAX_SEARCH_HISTORY = 10;

export function addSearchHistory(history: string[], keyword: string): string[] {
  const term = keyword.trim();
  if (!term) return history;
  return [term, ...history.filter((item) => item !== term)].slice(0, MAX_SEARCH_HISTORY);
}

export function removeSearchHistory(history: string[], keyword: string): string[] {
  return history.filter((item) => item !== keyword);
}

export function loadSearchHistory(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = preferenceStorage().getItem(SEARCH_HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
      .map((item) => item.trim())
      .slice(0, MAX_SEARCH_HISTORY);
  } catch {
    return [];
  }
}

export function saveSearchHistory(history: string[]): void {
  if (typeof window === "undefined") return;
  try {
    preferenceStorage().setItem(SEARCH_HISTORY_KEY, JSON.stringify(history.slice(0, MAX_SEARCH_HISTORY)));
  } catch {
    // 浏览器禁止访问本地存储时，搜索仍可继续。
  }
}
