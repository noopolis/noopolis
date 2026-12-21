// The console's filter bar: search, event types, agents, a place and a tick range. Every control is a plain button,
// select or text field, so the bar is reachable by Tab and works by keyboard alone.
import * as React from "react";
import { DEFAULT_TYPES, EVENT_TYPES, type EventType, type Namer } from "./console-event.ts";
import { isFiltered, NO_FILTER, parseTickRange, toggled, type EventFilter } from "./event-filter.ts";

export interface EventFiltersProps {
  filter: EventFilter;
  /** The people and places the selects offer, by id. */
  agents: readonly string[];
  places: readonly string[];
  name: Namer;
  onChange(next: EventFilter): void;
}

const groups = [...new Set(EVENT_TYPES.map((type) => type.group))];
const rangeText = (filter: EventFilter): string =>
  filter.from === undefined && filter.to === undefined ? "" : filter.from === filter.to ? String((filter.from ?? 0) + 1)
    : (filter.from === undefined ? "" : String(filter.from + 1)) + "-" + (filter.to === undefined ? "" : String(filter.to + 1));

export function EventFilters({ filter, agents, places, name, onChange }: EventFiltersProps): React.JSX.Element {
  const [text, setText] = React.useState(filter.text);
  const [range, setRange] = React.useState(() => rangeText(filter));
  React.useEffect(() => setRange(rangeText(filter)), [filter.from, filter.to]);
  React.useEffect(() => setText(filter.text), [filter.text]);
  // Typing waits for a pause before the list filters again.
  React.useEffect(() => {
    if (text === filter.text) return;
    const timer = setTimeout(() => onChange({ ...filter, text }), 150);
    return () => clearTimeout(timer);
  }, [text]);
  const badRange = parseTickRange(range) === null;
  const applyRange = (): void => {
    const parsed = parseTickRange(range);
    if (parsed) onChange({ ...filter, from: parsed.from, to: parsed.to });
  };
  const setTypes = (types: ReadonlySet<EventType>): void => onChange({ ...filter, types });
  return (
    <div className="ev-filters" role="search" aria-label="Filter events">
      <div className="ev-filter-row">
        <input type="search" className="ev-search" aria-label="Search events" placeholder="Search events" value={text} onChange={(event) => setText(event.target.value)} />
        <select aria-label="Add an agent filter" value="" onChange={(event) => { if (event.target.value) onChange({ ...filter, agents: toggled(filter.agents, event.target.value) }); }}>
          <option value="">Agent…</option>
          {agents.filter((id) => !filter.agents.has(id)).map((id) => <option key={id} value={id}>{name(id)}</option>)}
        </select>
        <select aria-label="Place" value={filter.place} onChange={(event) => onChange({ ...filter, place: event.target.value })}>
          <option value="">Every place</option>
          {places.map((id) => <option key={id} value={id}>{name(id)}</option>)}
          {filter.place && !places.includes(filter.place) && <option value={filter.place}>{name(filter.place)}</option>}
        </select>
        <input className="ev-range" aria-label="Tick range, such as 120-300" placeholder="Ticks 120-300" value={range} aria-invalid={badRange || undefined}
          onChange={(event) => setRange(event.target.value)} onBlur={applyRange} onKeyDown={(event) => { if (event.key === "Enter") applyRange(); }} />
        <button type="button" className="ev-clear" disabled={!isFiltered(filter)} onClick={() => onChange(NO_FILTER)}>Clear</button>
      </div>
      {(filter.agents.size > 0 || filter.place) && (
        <div className="ev-filter-row ev-active" aria-label="Active filters">
          {[...filter.agents].map((id) => (
            <button key={id} type="button" className="ev-token" aria-label={"Remove agent filter " + name(id)} onClick={() => onChange({ ...filter, agents: toggled(filter.agents, id) })}>
              {name(id)} <span aria-hidden="true">×</span>
            </button>
          ))}
          {filter.place && (
            <button type="button" className="ev-token ev-place" aria-label={"Remove place filter " + name(filter.place)} onClick={() => onChange({ ...filter, place: "" })}>
              at {name(filter.place)} <span aria-hidden="true">×</span>
            </button>
          )}
        </div>
      )}
      <div className="ev-types" aria-label="Event types">
        {groups.map((group) => (
          <div key={group} className="ev-type-group" role="group" aria-label={group}>
            <span className="ev-type-group-name">{group}</span>
            {EVENT_TYPES.filter((type) => type.group === group).map((type) => (
              <button key={type.id} type="button" className="ev-type-toggle" data-type={type.id} aria-pressed={filter.types.has(type.id)}
                onClick={() => setTypes(toggled(filter.types, type.id))}>{type.label}</button>
            ))}
          </div>
        ))}
        <div className="ev-type-group" role="group" aria-label="All types">
          <button type="button" className="ev-type-toggle" onClick={() => setTypes(new Set(EVENT_TYPES.map((type) => type.id)))}>All</button>
          <button type="button" className="ev-type-toggle" onClick={() => setTypes(DEFAULT_TYPES)}>Default</button>
          <button type="button" className="ev-type-toggle" onClick={() => setTypes(new Set())}>None</button>
        </div>
      </div>
    </div>
  );
}
