import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import type { SearchSource } from "@/lib/search-utils";
import { SongSourceIcon, SOURCE_META } from "./SongSourceIcon";

export function SearchSourceMenu({ source, change, detail }: {
  source: SearchSource;
  change: (source: SearchSource) => void;
  detail: boolean;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  return (
    <div ref={root} className="relative shrink-0" onClick={e => e.stopPropagation()}
      onBlur={e => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}
      onKeyDown={e => {
        if (open && e.key === "Escape") {
          e.stopPropagation();
          setOpen(false);
          trigger.current?.focus();
        }
      }}>
      <button ref={trigger} type="button" aria-label={`搜索平台：${SOURCE_META[source].label}`} aria-expanded={open}
        className="source-trigger flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-pill px-2 text-xs text-content/80 hover:bg-surface/10"
        onClick={() => setOpen(!open)}>
        <SongSourceIcon source={source} className="size-[18px]" />
        {/* {detail && <span className="hidden md:inline">{SOURCE_META[source].label}</span>} */}
        <ChevronDown size={13} />
      </button>
      {open && (
        <div className="source-options absolute right-0 top-full mt-3 w-max min-w-44 whitespace-nowrap rounded-2xl border border-line/10 bg-source-menu p-1.5 text-sm surface-shadow">
          {(Object.keys(SOURCE_META) as SearchSource[]).map(value => (
            <button key={value} type="button" aria-pressed={source === value}
              className="flex w-full items-center gap-2 rounded-[calc(var(--radius-card)-7px)] px-3 py-2.5 [@media(pointer:coarse)]:min-h-11 hover:bg-surface/10"
              onClick={() => { setOpen(false); trigger.current?.focus(); change(value); }}>
              <SongSourceIcon source={value} className="size-[18px]" />
              {SOURCE_META[value].label}
              <Check size={15} aria-hidden="true" className={`ml-auto shrink-0 text-[var(--accent-lit)] ${source === value ? "" : "invisible"}`} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
