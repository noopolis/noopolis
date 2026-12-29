import * as React from "react";
import { findIncident } from "../shared/index.ts";
import type { DirectoryFrame } from "./use-instrument-readings.ts";
import { useLiveFrame } from "./use-live-frame.ts";

interface Search {
  query: string;
  peopleOnly: boolean;
  matches: number;
}

export function incidentMatches(frame: DirectoryFrame | null, { query, peopleOnly, matches }: Search) {
  const text = query.trim().toLowerCase();
  const hits = peopleOnly ? [] : frame?.incidents?.filter(({ street }) =>
    ("traffic accident " + street).toLowerCase().includes(text)) ?? [];
  return { hits, count: matches + hits.length };
}

interface Props extends Search {
  projectId: string;
  close(): void;
  children(count: number): React.ReactNode;
}

export function IncidentResults(props: Props): React.JSX.Element {
  const { hits, count } = incidentMatches(useLiveFrame(props.projectId), props);
  return <>
    {hits.length > 0 && <div className="v33-dock-group">{hits.map(({ street, at, time }) =>
      <button className="v33-dock-row" type="button" key={at.join()} onClick={() => { findIncident(at); props.close(); }}>
        <span><b>Traffic accident</b><small>{street} · {time}</small></span>
      </button>)}</div>}
    {props.children(count)}
  </>;
}
