import type { SearchSource } from "@/lib/search-utils";
import { SongSourceIcon } from "./SongSourceIcon";

export const sourceNames = { all: "全部", netease: "网易云", qq: "QQ 音乐" };

export function SourceFilter({ value, onChange, includeAll = true }: {
  value: SearchSource;
  onChange: (value: SearchSource) => void;
  includeAll?: boolean;
}) {
  return (
    <fieldset aria-label="音乐来源" className="mx-auto flex w-fit shrink-0 items-center gap-1 rounded-full bg-surface/[.07] p-1">
      {(["all", "netease", "qq"] as const).map(source => (includeAll || source !== "all") && (
        <button type="button" key={source} aria-pressed={value === source}
          onClick={() => { if (source !== value) onChange(source); }}
          className="flex h-9 items-center gap-1.5 whitespace-nowrap rounded-pill px-3 text-xs font-medium text-content/65 transition-colors hover:bg-surface/10 aria-pressed:bg-surface/15 aria-pressed:text-content">
          {source !== "all" && <SongSourceIcon source={source} className="h-3.5 w-3.5" />}
          {sourceNames[source]}
        </button>
      ))}
    </fieldset>
  );
}
