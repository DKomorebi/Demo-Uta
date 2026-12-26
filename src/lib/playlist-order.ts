import { preferenceStorage } from "../platform/preferences.ts";
import type { PlaylistRecord } from "@/types/music";

export const playlistOrders = {
  balanced: "均衡排列",
  recent: "最近添加",
  netease: "网易云优先",
  qq: "QQ 音乐优先",
};

export interface PlaylistPreferences {
  order: keyof typeof playlistOrders;
  pinned: number[];
}

export function readPlaylistPreferences(key: string): PlaylistPreferences {
  try {
    const saved = JSON.parse(preferenceStorage().getItem(key) ?? "null");
    if (saved && Object.hasOwn(playlistOrders, saved.order) && Array.isArray(saved.pinned)) {
      return { order: saved.order, pinned: saved.pinned.filter(Number.isSafeInteger) };
    }
  } catch {
    // 浏览器禁用存储或记录损坏时仍可使用默认排序。
  }
  return { order: "balanced", pinned: [] };
}

export function orderPlaylists(playlists: PlaylistRecord[], { order, pinned }: PlaylistPreferences) {
  const remaining = new Map(playlists.map(item => [item.id, item]));
  const result: PlaylistRecord[] = [];
  for (const id of pinned) {
    const item = remaining.get(id);
    if (item) result.push(item);
    remaining.delete(id);
  }

  // 接口已按添加时间倒序返回，分组时保留各平台内部顺序。
  const imported: PlaylistRecord[] = [];
  for (const item of remaining.values()) {
    const source = item.origin?.platform;
    if (source === "netease" || source === "qq") imported.push(item);
    else result.push(item);
  }
  if (order === "recent") return result.concat(imported);

  const netease = imported.filter(item => item.origin?.platform === "netease");
  const qq = imported.filter(item => item.origin?.platform === "qq");
  if (order === "netease") return result.concat(netease, qq);
  if (order === "qq") return result.concat(qq, netease);

  for (let index = 0; index < Math.max(netease.length, qq.length); index++) {
    if (netease[index]) result.push(netease[index]);
    if (qq[index]) result.push(qq[index]);
  }
  return result;
}
