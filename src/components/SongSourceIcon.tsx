import { Music2 } from "lucide-react";
import { useId } from "react";
import type { SearchSource } from "@/lib/search-utils";

export const SOURCE_META: Record<SearchSource, { label: string; className: string }> = {
  all: { label: "全平台", className: "" },
  netease: { label: "网易云音乐", className: "text-[#ff6b81]" },
  qq: { label: "QQ 音乐", className: "text-[#31c27c]" },
};

export function SongSourceIcon({
  source,
  className = "h-[15px] w-[15px]",
}: {
  source?: SearchSource;
  className?: string;
}) {
  const gradientId = useId();
  if (!source) return null;
  const meta = SOURCE_META[source];
  if (!meta) return null;
  return (
    <span
      title={meta.label}
      aria-label={meta.label}
      className={`inline-flex shrink-0 items-center justify-center rounded-full border border-white/60 ${meta.className} ${className}`}
    >
      <Music2 className="h-[75%] w-[75%]" strokeWidth={2.2} aria-hidden="true"
        stroke={source === "all" ? `url(#${gradientId})` : "currentColor"}>
        {source === "all" && (
          <defs>
            <linearGradient id={gradientId} gradientUnits="userSpaceOnUse" x1="6" y1="19" x2="17" y2="4">
              <stop offset="20%" stopColor="#ff6b81" />
              <stop offset="80%" stopColor="#31c27c" />
            </linearGradient>
          </defs>
        )}
      </Music2>
    </span>
  );
}
