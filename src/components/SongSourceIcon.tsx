import type { SearchSource } from "@/lib/search-utils";

export const SOURCE_META: Record<SearchSource, { label: string; icon: string }> = {
  all: { label: "全平台", icon: "/brand/vinyl.png" },
  netease: { label: "网易云音乐", icon: "/brand/netease.png" },
  qq: { label: "QQ 音乐", icon: "/brand/qq.png" },
};

export function SongSourceIcon({
  source,
  className = "h-[15px] w-[15px]",
}: {
  source?: SearchSource;
  className?: string;
}) {
  if (!source) return null;
  const meta = SOURCE_META[source];
  if (!meta) return null;
  return (
    <span
      role="img"
      title={meta.label}
      aria-label={meta.label}
      className={`inline-block shrink-0 bg-contain bg-center bg-no-repeat ${source === "all" ? "opacity-90" : ""} ${className}`}
      style={{ backgroundImage: `url(${meta.icon})` }}
    />
  );
}
