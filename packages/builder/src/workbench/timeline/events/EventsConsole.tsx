// The events console: everything the session's records hold, as one filterable list with the chosen event in full
// beside it. It grows from the clock like Session activity, as the clock panel's Events view.
import * as React from "react";
import type { Society } from "@noopolis/model";
import type { SessionInput } from "../../../simulation/live/index.ts";
import type { ConsoleEvent } from "./console-event.ts";
import { toggled } from "./event-filter.ts";
import { EventDetail } from "./EventDetail.tsx";
import { EventFilters } from "./EventFilters.tsx";
import { EventList } from "./EventList.tsx";
import { projectNames, useEventFeed, type Scan } from "./use-event-feed.ts";

export interface EventsConsoleProps {
  project: Society;
  input: SessionInput | undefined;
  /** The tick the dock shows now, live or replayed. */
  tick: number | undefined;
  scan: Scan;
  onSeekToMinute(minute: number): void;
}

/** The places the place filter offers: the society's own, and the session's named places while they stay few. */
function placeIds(project: Society, input: SessionInput | undefined): string[] {
  const own = [...project.teams.map((team) => team.id), ...(project.outdoorPlaces ?? []).map((place) => place.id)];
  const named = Object.entries(input?.places ?? {}).flatMap(([id, raw]) => (raw && typeof raw === "object" && "label" in raw && raw.label ? [id] : []));
  return [...new Set(named.length + own.length > 400 ? own : [...own, ...named])];
}

export function EventsConsole({ project, input, tick, scan, onSeekToMinute }: EventsConsoleProps): React.JSX.Element {
  const { store, version, read, filter, setFilter } = useEventFeed(project, input, scan, tick);
  const name = React.useMemo(() => projectNames(project, input), [project, input]);
  const agents = React.useMemo(() => [...project.people].sort((a, b) => a.name.localeCompare(b.name)).map((person) => person.id), [project.people]);
  const places = React.useMemo(() => placeIds(project, input).sort((a, b) => name(a).localeCompare(name(b))), [project, input, name]);
  const [selected, setSelected] = React.useState<ConsoleEvent | null>(null);
  const seekTick = (at: number): void => {
    if (!input) return;
    onSeekToMinute(input.settings.startMinute + at * (input.minutesPerTick ?? 1 / 60));
  };
  const onAgent = (id: string): void => { if (!filter.agents.has(id)) setFilter({ ...filter, agents: toggled(filter.agents, id) }); };
  const onPlace = (id: string): void => setFilter({ ...filter, place: id });
  const rows = store.rows;
  return (
    <div className="ev-console" data-events-console data-read-tick={read} data-rows={rows.length} data-kept={store.size} data-selected={selected?.seq}>
      <EventFilters filter={filter} agents={agents} places={places} name={name} onChange={setFilter} />
      <p className="ev-count" role="status" aria-live="off">
        {rows.length.toLocaleString("en")} of {store.size.toLocaleString("en")} events
        {store.dropped > 0 && ` · ${store.dropped.toLocaleString("en")} oldest let go to stay light`}
      </p>
      <div className="ev-body" data-detail={selected ? "open" : undefined}>
        <EventList rows={rows} version={version} selected={selected?.seq} name={name} onOpen={setSelected} onAgent={onAgent} onPlace={onPlace} />
        {selected && (
          <EventDetail row={selected} projectId={project.id} scan={scan} name={name} onSeekTick={seekTick} onAgent={onAgent} onPlace={onPlace}
            close={() => setSelected(null)} />
        )}
      </div>
    </div>
  );
}
