import { Music2 } from "lucide-react";
import type { SongMeta } from "@/types/music";

const SOURCE_META: Record<NonNullable<SongMeta["source"]>, { label: string; className: string }> = {
  netease: { label: "网易云音乐", className: "text-[#ff6b81]" },
  qq: { label: "QQ 音乐", className: "text-[#31c27c]" },
};

export function SongSourceIcon({
  source,
  className = "h-[15px] w-[15px]",
}: {
  source?: SongMeta["source"];
  className?: string;
}) {
  if (!source) return null;
  const meta = SOURCE_META[source];
  if (!meta) return null;
  return (
    <span
      title={meta.label}
      aria-label={meta.label}
      className={`inline-flex shrink-0 items-center justify-center rounded-full border border-white/60 ${meta.className} ${className}`}
    >
      <Music2 className="h-[75%] w-[75%]" strokeWidth={2.2} aria-hidden="true" />
    </span>
  );
}
