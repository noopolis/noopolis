import * as React from "react";
import { findIncident } from "../shared/index.ts";
import { useLiveFrame } from "./use-live-frame.ts";

export function IncidentResults({ projectId, query, close }: { projectId: string; query: string; close(): void }): React.JSX.Element | null {
  const frame = useLiveFrame(projectId);
  const hits = frame?.incidents?.filter(({ street }) => ("traffic accident " + street).toLowerCase().includes(query.trim().toLowerCase()));
  if (!hits?.length) return null;
  return <div className="v33-dock-group">{hits.map(({ street, at, time }) =>
    <button className="v33-dock-row" type="button" key={at.join()} onClick={() => { findIncident(at); close(); }}>
      <span><b>Traffic accident</b><small>{street} · {time}</small></span>
    </button>)}</div>;
}
