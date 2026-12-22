import { useCallback, useEffect, useRef, useState } from "react";
import type { AlbumMeta, ArtistMeta, SongMeta } from "@/types/music";
import type { SearchSource, SearchType } from "@/lib/search-utils";

export interface SearchResults {
  items: SongMeta[];
  artists: ArtistMeta[];
  albums: AlbumMeta[];
  hasMore: boolean;
  partial: boolean;
}

const empty: SearchResults = { items: [], artists: [], albums: [], hasMore: false, partial: false };

function merge<T extends { id: string }>(old: T[], next: T[]) {
  const rows = new Map(old.map(item => [item.id, item]));
  for (const row of next) rows.set(row.id, row);
  return Array.from(rows.values());
}

export function useSearch(keyword: string, source: SearchSource, type: SearchType, scope: string) {
  const query = new URLSearchParams({ keyword, source, type, limit: type === "all" ? "16" : "20" }).toString();
  const key = scope + ":" + query;
  const cache = useRef(new Map<string, { expires: number; data: SearchResults }>());
  const request = useRef<AbortController | null>(null);
  const [state, setState] = useState({ key: "", data: empty, page: 0, loading: false, error: false });
  const current = state.key === key;

  const load = useCallback(async (page: number) => {
    if (!keyword) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setState(prev => ({
      key, data: prev.key === key ? prev.data : empty,
      page: page - 1, loading: true, error: false,
    }));
    try {
      const response = await fetch(`/api/search?${query}&page=${page}`, { signal: controller.signal });
      if (!response.ok) throw new Error("搜索失败");
      const data: SearchResults = await response.json();
      if (controller.signal.aborted) return;
      if (page === 1 && !data.partial) {
        const entries = cache.current;
        if (entries.size >= 24) entries.delete(entries.keys().next().value!);
        entries.set(key, { expires: Date.now() + 60000, data });
      }
      setState(prev => {
        if (page === 1) return { key, data, page, loading: false, error: false };
        const items = merge(prev.data.items, data.items);
        const artists = merge(prev.data.artists, data.artists);
        const albums = merge(prev.data.albums, data.albums);
        const grew = items.length > prev.data.items.length || artists.length > prev.data.artists.length || albums.length > prev.data.albums.length;
        return { key, page, loading: false, error: false,
          data: { items, artists, albums, partial: data.partial, hasMore: data.hasMore && grew } };
      });
    } catch {
      if (!controller.signal.aborted) setState(prev => ({ ...prev, loading: false, error: true }));
    }
  }, [key, keyword, query]);

  useEffect(() => {
    const hit = cache.current.get(key);
    if (!keyword || (hit && hit.expires > Date.now())) {
      setState({ key, data: hit?.data ?? empty, page: 1, loading: false, error: false });
    } else {
      void load(1);
    }
    return () => request.current?.abort();
  }, [key, keyword, load]);

  return {
    key, data: current ? state.data : empty,
    loading: !!keyword && (!current || state.loading),
    error: current && state.error,
    retry: () => load(state.error ? state.page + 1 : state.page),
    more: () => {
      if (current && state.data.hasMore && !state.loading) void load(state.page + 1);
    },
  };
}
