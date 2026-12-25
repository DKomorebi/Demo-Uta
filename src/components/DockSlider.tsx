import type { ReactNode } from "react";

interface Props {
  label: string;
  value: number;
  min?: number;
  disabled?: boolean;
  icon: ReactNode;
  action: string;
  onAction: () => void;
  onChange: (value: number) => void;
}

export function DockSlider({ label, value, min = 0, disabled, icon, action, onAction, onChange }: Props) {
  const progress = (value - min) / (1 - min);
  const display = min ? Number(value.toFixed(3)) + "×" : Math.round(value * 100) + "%";
  return <div className="dock-volume">
    <button type="button" disabled={disabled} onClick={onAction} aria-label={action} title={action}
      className="grid h-11 w-11 shrink-0 place-items-center rounded-xl hover:text-content">
      {icon}
    </button>
    <div className="volume-range">
      <input type="range" disabled={disabled} min={min} max={1} step="any" value={value}
        aria-label={label} aria-valuetext={display}
        onChange={event => {
          const range = event.currentTarget;
          const raw = range.valueAsNumber;
          const pos = (raw - min) / (1 - min);
          // 只在拖动时吸附到内部刻度，保留键盘微调的精度。
          const anchor = Math.round(pos * 4) / 4;
          const snap = range.dataset.dragging && anchor > 0 && anchor < 1 && Math.abs(pos - anchor) < .014;
          onChange(snap ? min + anchor * (1 - min) : raw);
        }}
        onPointerDown={event => {
          event.currentTarget.setPointerCapture(event.pointerId);
          event.currentTarget.dataset.dragging = "true";
        }}
        onLostPointerCapture={event => { delete event.currentTarget.dataset.dragging; }}
        onPointerMove={event => {
          const range = event.currentTarget;
          if (!range.dataset.dragging) return;
          const { left, right, width } = range.getBoundingClientRect();
          // 越界距离只用于轨道的弹性反馈，不改变滑块数值。
          const overflow = event.clientX - Math.max(left, Math.min(right, event.clientX));
          const pull = 5 * Math.tanh(overflow / 55);
          range.parentElement!.style.setProperty("--pull", pull + "px");
          range.parentElement!.style.setProperty("--stretch", String(1 + 2 * Math.abs(pull) / width));
        }}
      />
      <span aria-hidden="true" className="volume-track">
        <span className="volume-fill" style={{ transform: "scaleX(" + progress + ")" }} />
        {[25, 50, 75].map(percent => <span key={percent} className="slider-mark"
          style={{ left: percent + "%", background: progress * 100 >= percent ? "var(--slider-mark-active)" : "var(--slider-mark)" }} />)}
      </span>
    </div>
    <button type="button" disabled={disabled} onClick={onAction} title={action} aria-label={label + " " + display + "，" + action}
      className="volume-value h-11">{display}</button>
  </div>;
}
