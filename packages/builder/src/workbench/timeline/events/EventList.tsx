// The console's list: only the rows in view are in the page, each one line tall, so a run of any length scrolls at
// once. Arrow keys, Page Up and Down, Home and End move between rows; Enter opens one. While the list is at its end it
// follows new rows.
import * as React from "react";
import { EVENT_TYPES, type ConsoleEvent, type Namer } from "./console-event.ts";

export const ROW_HEIGHT = 28;
const OVERSCAN = 8;
const typeLabel = new Map(EVENT_TYPES.map((type) => [type.id, type.label]));

export interface EventListProps {
  rows: readonly ConsoleEvent[];
  version: number;
  selected: number | undefined;
  name: Namer;
  onOpen(row: ConsoleEvent): void;
  onAgent(id: string): void;
  onPlace(id: string): void;
}

/** The rows from `first` to `last` (inclusive) that a viewport of `height` at `top` shows, with a margin. */
export function visibleRange(count: number, top: number, height: number, rowHeight = ROW_HEIGHT): { first: number; last: number } {
  const first = Math.max(0, Math.floor(top / rowHeight) - OVERSCAN);
  const last = Math.min(count - 1, Math.ceil((top + height) / rowHeight) + OVERSCAN);
  return { first, last };
}

export function EventList({ rows, version, selected, name, onOpen, onAgent, onPlace }: EventListProps): React.JSX.Element {
  const box = React.useRef<HTMLDivElement>(null);
  const [view, setView] = React.useState({ top: 0, height: 400 });
  const following = React.useRef(true);
  const [active, setActive] = React.useState(0);
  React.useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = (): void => setView({ top: el.scrollTop, height: el.clientHeight });
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    measure();
    return () => observer.disconnect();
  }, []);
  // New rows: stay at the end when the list was there.
  React.useLayoutEffect(() => {
    const el = box.current;
    if (el && following.current) { el.scrollTop = el.scrollHeight; setView({ top: el.scrollTop, height: el.clientHeight }); }
  }, [version, rows.length]);
  const onScroll = (): void => {
    const el = box.current;
    if (!el) return;
    following.current = el.scrollTop + el.clientHeight >= el.scrollHeight - ROW_HEIGHT;
    setView({ top: el.scrollTop, height: el.clientHeight });
  };
  const focusRow = (index: number): void => {
    const el = box.current, clamped = Math.max(0, Math.min(rows.length - 1, index));
    if (!el || clamped < 0) return;
    setActive(clamped);
    const top = clamped * ROW_HEIGHT;
    if (top < el.scrollTop) el.scrollTop = top;
    else if (top + ROW_HEIGHT > el.scrollTop + el.clientHeight) el.scrollTop = top + ROW_HEIGHT - el.clientHeight;
    requestAnimationFrame(() => el.querySelector<HTMLElement>(`[data-index="${clamped}"] .ev-open`)?.focus());
  };
  const onKey = (event: React.KeyboardEvent): void => {
    const page = Math.max(1, Math.floor((box.current?.clientHeight ?? ROW_HEIGHT) / ROW_HEIGHT) - 1);
    const moves: Record<string, number> = { ArrowDown: active + 1, ArrowUp: active - 1, PageDown: active + page, PageUp: active - page, Home: 0, End: rows.length - 1 };
    const next = moves[event.key];
    if (next === undefined) return;
    event.preventDefault();
    focusRow(next);
  };
  const { first, last } = visibleRange(rows.length, view.top, view.height);
  const shown: React.JSX.Element[] = [];
  for (let index = first; index <= last; index++) {
    const row = rows[index];
    if (!row) continue;
    shown.push(
      <li key={row.seq} className="ev-row" data-index={index} data-type={row.type} data-source={row.ref.source} data-selected={row.seq === selected || undefined}
        style={{ top: index * ROW_HEIGHT }}>
        <button type="button" className="ev-open" tabIndex={index === active ? 0 : -1} onFocus={() => setActive(index)} onClick={() => onOpen(row)}
          aria-current={row.seq === selected || undefined} aria-label={`Tick ${row.tick + 1}, ${typeLabel.get(row.type) ?? row.type}: ${row.text}`}>
          <span className="ev-tick">{row.time ?? ""}<small>T{row.tick + 1}</small></span>
          <span className="ev-type">{typeLabel.get(row.type) ?? row.type}</span>
          <span className="ev-text">{row.text}</span>
        </button>
        {row.agent && <button type="button" className="ev-chip" tabIndex={-1} title={"Only " + name(row.agent)} onClick={() => onAgent(row.agent ?? "")}>{name(row.agent)}</button>}
        {row.place && <button type="button" className="ev-chip ev-place" tabIndex={-1} title={"Only at " + name(row.place)} onClick={() => onPlace(row.place ?? "")}>{name(row.place)}</button>}
      </li>,
    );
  }
  return (
    <div ref={box} className="ev-list" onScroll={onScroll} onKeyDown={onKey} data-rows={rows.length}>
      <ul className="ev-rows" aria-label="Events" style={{ height: rows.length * ROW_HEIGHT }}>{shown}</ul>
      {!rows.length && <p className="pov-empty ev-empty" role="status">No events match. Play the session, or loosen the filters.</p>}
    </div>
  );
}
