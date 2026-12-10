// A row of mutually exclusive choices drawn as one segmented control: a radio group with roving focus, where the
// arrow keys move and select.
import * as React from "react";

export interface SegmentOption<T extends string> {
  id: T;
  label: string;
}

export interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: readonly SegmentOption<T>[];
  onChange: (next: T) => void;
  className?: string | undefined;
}

export function Segmented<T extends string>({ label, value, options, onChange, className = "" }: SegmentedProps<T>): React.JSX.Element {
  const buttons = React.useRef<(HTMLButtonElement | null)[]>([]);
  function onKeyDown(event: React.KeyboardEvent<HTMLButtonElement>): void {
    const delta = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1
      : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (!delta) return;
    event.preventDefault();
    const index = (options.findIndex((option) => option.id === value) + delta + options.length) % options.length;
    const next = options[index];
    if (!next) return;
    onChange(next.id);
    buttons.current[index]?.focus();
  }
  return (
    <div className={"ui-segmented " + className} role="radiogroup" aria-label={label}>
      {options.map((option, n) => {
        const active = option.id === value;
        return (
          <button key={option.id} ref={(node) => { buttons.current[n] = node; }} type="button" role="radio" aria-checked={active}
            tabIndex={active ? 0 : -1} className={"ui-segment" + (active ? " is-active" : "")}
            onClick={() => { if (!active) onChange(option.id); }} onKeyDown={onKeyDown}>
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
