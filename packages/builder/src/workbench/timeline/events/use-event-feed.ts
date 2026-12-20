// The console's rows for one project, read from the session's records while the console is open. The store outlives
// the panel (one project at a time), so closing and opening it again picks up where it left off.
import * as React from "react";
import type { Society } from "@noopolis/model";
import type { ScannedTick, SessionInput } from "../../../simulation/live/index.ts";
import { askMind, hasMindWorker, tourCalls } from "../../shared/index.ts";
import type { Namer } from "./console-event.ts";
import { EventFeed, recordsPage } from "./event-feed.ts";
import { NO_FILTER, type EventFilter } from "./event-filter.ts";
import { EventStore } from "./event-store.ts";
import { wallTicks } from "./ledger-events.ts";

export type Scan = (tick: number, max: number) => Promise<ScannedTick[]>;

/** How often the console reads the records while nothing is waiting, and while a long run is still catching up. */
export const POLL_MS = 1000;
const CATCH_UP_MS = 40;

/** Names for the ids a row carries: people, places, outdoor spots and roads. */
export function projectNames(project: Society, input: SessionInput | undefined): Namer {
  const names = new Map<string, string>();
  for (const [id, raw] of Object.entries(input?.places ?? {})) {
    if (raw && typeof raw === "object" && "label" in raw && typeof raw.label === "string" && raw.label) names.set(id, raw.label);
  }
  for (const [id, label] of Object.entries(input?.settings.roadLabels ?? {})) if (label) names.set(id, label);
  for (const place of project.outdoorPlaces ?? []) names.set(place.id, place.name);
  for (const team of project.teams) names.set(team.id, team.name);
  for (const person of project.people) names.set(person.id, person.name);
  return (id) => names.get(id) ?? id;
}

interface Open { projectId: string; store: EventStore; feed: EventFeed; filter: EventFilter; names: { current: Namer } }
let open: Open | null = null;

function consoleFor(projectId: string, scan: { readonly current: Scan }, names: Namer): Open {
  if (open?.projectId === projectId) { open.names.current = names; return open; }
  const store = new EventStore(NO_FILTER), ref = { current: names };
  const feed = new EventFeed({
    scan: (tick, max) => scan.current(tick, max),
    records: async (cursor) => (hasMindWorker(projectId) ? recordsPage(await askMind(projectId, { op: "records", cursor })) : null),
    tour: tourCalls,
  }, store, (id) => ref.current(id), wallTicks(projectId));
  open = { projectId, store, feed, filter: NO_FILTER, names: ref };
  return open;
}

export interface EventFeedView {
  store: EventStore;
  /** Bumped with every change of the rows shown. */
  version: number;
  /** The last recorded tick read so far. */
  read: number;
  filter: EventFilter;
  setFilter(next: EventFilter): void;
}

/** Reads the records into the console while it is mounted; `liveTick` is the tick the dock shows now. */
export function useEventFeed(project: Society, input: SessionInput | undefined, scan: Scan, liveTick: number | undefined): EventFeedView {
  const scanRef = React.useRef<Scan>(scan);
  scanRef.current = scan;
  const names = React.useMemo(() => projectNames(project, input), [project, input]);
  const state = consoleFor(project.id, scanRef, names);
  const [version, setVersion] = React.useState(state.store.version);
  const [read, setRead] = React.useState(state.feed.read);
  const [filter, setFilterState] = React.useState(state.filter);
  React.useEffect(() => { if (liveTick !== undefined) state.feed.saw(liveTick); }, [liveTick, state]);
  React.useEffect(() => {
    let stopped = false, timer: ReturnType<typeof setTimeout> | undefined;
    const run = async (): Promise<void> => {
      let more = false;
      try { more = await state.feed.poll(); } catch { more = false; }
      if (stopped) return;
      setVersion(state.store.version);
      setRead(state.feed.read);
      timer = setTimeout(() => { void run(); }, more ? CATCH_UP_MS : POLL_MS);
    };
    void run();
    return () => { stopped = true; clearTimeout(timer); };
  }, [state]);
  const setFilter = (next: EventFilter): void => {
    state.filter = next;
    state.store.filter(next);
    setFilterState(next);
    setVersion(state.store.version);
  };
  return { store: state.store, version, read, filter, setFilter };
}
