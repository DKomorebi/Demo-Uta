import { useEffect, useRef, useState, type ReactNode } from "react";

interface PlaylistMenuProps {
  label: string;
  icon: ReactNode;
  className: string;
  children: (trigger: HTMLButtonElement) => ReactNode;
}

export function PlaylistMenu({ label, icon, className, children }: PlaylistMenuProps) {
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const popup = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!trigger) return;
    popup.current?.scrollIntoView({ block: "nearest" });
    function dismiss(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setTrigger(null);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setTrigger(null);
      trigger?.focus({ preventScroll: true });
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [trigger]);

  return (
    <div ref={root} className={className} onBlur={event => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setTrigger(null);
    }}>
      <button className="library-icon" aria-label={label} title={label} aria-expanded={!!trigger}
        onClick={event => setTrigger(trigger ? null : event.currentTarget)}>
        {icon}
      </button>
      {trigger && (
        <div ref={popup} className="playlist-popup absolute right-0 top-full z-20 w-max rounded-xl border border-white/10 bg-[#262832] p-1 text-sm"
          onClick={event => {
            if (!(event.target as HTMLElement).closest("button")) return;
            setTrigger(null);
            trigger.focus({ preventScroll: true });
          }}>
          {children(trigger)}
        </div>
      )}
    </div>
  );
}
