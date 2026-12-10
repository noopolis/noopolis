// One choice of a few, drawn as big buttons: an icon, a name and a line about each. A radio group with roving focus
// (the arrow keys move and select), and a hidden field so a form reads the choice with FormData.
import * as React from "react";
import { Icon } from "../../icons/Icon.tsx";
import type { IconName } from "../../icons/icons.ts";

export interface ChoiceTile<T extends string> {
  id: T;
  label: string;
  detail?: string | undefined;
  icon?: IconName | undefined;
}

export interface ChoiceTilesProps<T extends string> {
  label: string;
  value: T;
  options: readonly ChoiceTile<T>[];
  onChange: (next: T) => void;
  // The form field the choice submits as.
  name?: string | undefined;
  className?: string | undefined;
}

export function ChoiceTiles<T extends string>({ label, value, options, onChange, name, className = "" }: ChoiceTilesProps<T>): React.JSX.Element {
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
    <div className={"ui-choice-tiles " + className} role="radiogroup" aria-label={label}>
      {name && <input type="hidden" name={name} value={value} />}
      {options.map((option, n) => {
        const active = option.id === value;
        return (
          <button key={option.id} ref={(node) => { buttons.current[n] = node; }} type="button" role="radio" aria-checked={active}
            tabIndex={active ? 0 : -1} className={"ui-choice-tile" + (active ? " is-active" : "")} data-choice={option.id}
            onClick={() => { if (!active) onChange(option.id); }} onKeyDown={onKeyDown}>
            {option.icon && <Icon name={option.icon} />}
            <span className="ui-choice-tile-label">{option.label}</span>
            {option.detail && <span className="ui-choice-tile-detail">{option.detail}</span>}
          </button>
        );
      })}
    </div>
  );
}
