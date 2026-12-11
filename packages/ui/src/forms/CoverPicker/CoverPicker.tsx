// One choice from a few groups of pictured options: a search field over headed grids of cover tiles. The grids are
// one radio group with roving focus: the arrow keys move by where the tiles sit and select, Enter confirms, and a
// hidden field lets a form read the choice with FormData.
import * as React from "react";
import { Icon } from "../../icons/Icon.tsx";
import { filterGroups, nextTile, type CoverPickerGroup, type CoverPickerOption } from "./cover-picker.ts";

export interface CoverPickerItem<T extends string> extends CoverPickerOption<T> {
  cover?: React.ReactNode;
}

export interface CoverPickerProps<T extends string> {
  label: string;
  value: T;
  groups: readonly CoverPickerGroup<T, CoverPickerItem<T>>[];
  onChange: (next: T) => void;
  // Enter or a double click on a tile.
  onConfirm?: ((value: T) => void) | undefined;
  name?: string | undefined;
  searchLabel?: string | undefined;
  // Shown when the search matches nothing.
  emptyText?: string | undefined;
  className?: string | undefined;
}

export function CoverPicker<T extends string>({
  label, value, groups, onChange, onConfirm, name, searchLabel = "Search", emptyText = "Nothing matches.", className = "",
}: CoverPickerProps<T>): React.JSX.Element {
  const [query, setQuery] = React.useState("");
  const list = React.useRef<HTMLDivElement>(null);
  const base = React.useId();
  const shown = React.useMemo(() => filterGroups(groups, query), [groups, query]);
  const ids = shown.flatMap((group) => group.options.map((option) => option.id));
  // The focusable tile: the chosen one while it shows, else the first.
  const focusable = ids.includes(value) ? value : ids[0];

  function tiles(): HTMLButtonElement[] {
    return [...(list.current?.querySelectorAll<HTMLButtonElement>(".ui-cover-tile") ?? [])];
  }
  function move(event: React.KeyboardEvent<HTMLButtonElement>): void {
    if (event.key === "Enter") {
      event.preventDefault();
      onConfirm?.(value);
      return;
    }
    const all = tiles();
    const to = nextTile(all.map((tile) => ({ left: tile.offsetLeft, top: tile.offsetTop })), all.indexOf(event.currentTarget), event.key);
    if (to < 0) return;
    event.preventDefault();
    const tile = all[to];
    const id = ids[to];
    if (!tile || id === undefined) return;
    onChange(id);
    tile.focus();
    tile.scrollIntoView({ block: "nearest" });
  }
  function fromSearch(event: React.KeyboardEvent<HTMLInputElement>): void {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      const all = tiles();
      const index = Math.max(0, ids.indexOf(focusable as T));
      const id = ids[index];
      if (id !== undefined && id !== value) onChange(id);
      all[index]?.focus();
    } else if (event.key === "Enter") {
      event.preventDefault();
      const first = ids[0];
      if (first === undefined) return;
      const chosen = ids.includes(value) ? value : first;
      if (chosen !== value) onChange(chosen);
      onConfirm?.(chosen);
    }
  }

  return (
    <div className={"ui-cover-picker " + className}>
      {name && <input type="hidden" name={name} value={value} />}
      <label className="ui-cover-search">
        <Icon name="search" />
        <input type="search" value={query} placeholder={searchLabel} aria-label={searchLabel} autoComplete="off"
          onChange={(event) => setQuery(event.target.value)} onKeyDown={fromSearch} />
      </label>
      <div ref={list} className="ui-cover-groups" role="radiogroup" aria-label={label}>
        {shown.map((group) => (
          <section key={group.id} className={"ui-cover-group" + (group.large ? " is-large" : "")} role="group" aria-label={group.label}>
            <h3 className="ui-cover-group-label">{group.label}</h3>
            <div className="ui-cover-grid">
              {group.options.map((option) => {
                const active = option.id === value;
                const detail = option.detail ? base + "-" + group.id + "-" + (option.id || "none") : undefined;
                return (
                  <button key={option.id || "none"} type="button" role="radio" aria-checked={active}
                    aria-label={option.label} aria-describedby={detail}
                    tabIndex={option.id === focusable ? 0 : -1} className={"ui-cover-tile" + (active ? " is-active" : "")}
                    data-choice={option.id} onClick={() => { if (!active) onChange(option.id); }}
                    onDoubleClick={() => onConfirm?.(option.id)} onKeyDown={move}>
                    <span className="ui-cover-art" aria-hidden="true">{option.cover}</span>
                    <span className="ui-cover-text">
                      <span className="ui-cover-label">{option.label}</span>
                      {option.detail && <span id={detail} className="ui-cover-detail">{option.detail}</span>}
                    </span>
                    {active && <span className="ui-cover-check" aria-hidden="true"><Icon name="check" /></span>}
                  </button>
                );
              })}
            </div>
          </section>
        ))}
        {!shown.length && <p className="ui-cover-empty" role="status">{emptyText}</p>}
      </div>
    </div>
  );
}
