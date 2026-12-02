// Non-blocking Live POV sidebar panel: pinned compact status band + filter strip at top,
// with ONLY the cognitive timeline scrolling independently below.
import * as React from "react";
import type { Person, Society } from "@noopolis/model";
import { getAgentPov, subscribeAgentPov, type PovEntry, type PovKind } from "./agent-pov.ts";

type Filter = "all" | "perception" | "thought" | "action" | "tool";

const filters: readonly [Filter, string][] = [
  ["all", "All"],
  ["perception", "Saw / Felt"],
  ["thought", "Thoughts"],
  ["action", "Said / Did"],
  ["tool", "Tools"],
];

const matchesFilter = (entry: PovEntry, filter: Filter): boolean => {
  if (filter === "all") return true;
  if (filter === "perception") return entry.kind === "perception" || entry.kind === "feeling";
  if (filter === "thought") return entry.kind === "thought";
  if (filter === "action") return entry.kind === "speech" || entry.kind === "action";
  return entry.kind === "tool";
};

const kindClass = (kind: PovKind): string => "pov-chip pov-" + kind;

export interface AgentPovPanelProps {
  society: Society;
  person: Person;
}

export function AgentPovPanel({ society, person }: AgentPovPanelProps): React.JSX.Element {
  const [, setVersion] = React.useState(0);
  const [filter, setFilter] = React.useState<Filter>("all");

  React.useEffect(() => subscribeAgentPov(() => setVersion((n) => n + 1)), []);

  const pov = getAgentPov(society, person);
  const visible = pov.feed.filter((entry) => matchesFilter(entry, filter));

  return (
    <div className="pov-panel">
      <div className="pov-pinned">
        <section className="pov-now" aria-label="Current state">
          <div className="pov-now-head">
            <span className={"pov-dot" + (pov.live ? " is-live" : "")} aria-hidden="true" />
            <strong className="t-clip" title={pov.activity}>{pov.activity}</strong>
            <span className="pov-mood-pill">{pov.mood}</span>
          </div>
          <p className="pov-desire-line t-clip" title={pov.desire}>
            <span className="pov-desire-tag">Desire</span>
            {pov.desire}
          </p>
          {(pov.nearby.length > 0 || pov.tools.length > 0 || pov.repos.length > 0) && (
            <div className="pov-attention">
              {pov.nearby.length > 0 && (
                <span className="pov-ctx-chip">With {pov.nearby.slice(0, 3).join(", ")}</span>
              )}
              {pov.tools.map((t) => (
                <span key={t.name} className="pov-ctx-chip">{t.name}</span>
              ))}
              {pov.repos.map((r) => (
                <span key={r.id} className="pov-ctx-chip">{r.name}</span>
              ))}
            </div>
          )}
        </section>

        {!pov.live && (
          <p className="pov-hint" role="status">
            Press Play in the world dock to stream live perceptions, delays, thoughts, and speech.
          </p>
        )}

        <div className="pov-filters" role="tablist" aria-label="Filter stream">
          {filters.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={filter === id}
              className={"pov-filter" + (filter === id ? " is-active" : "")}
              onClick={() => setFilter(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="pov-feed-scroll">
        {visible.length > 0 ? (
          <ol className="pov-timeline" aria-label="Agent cognitive stream">
            {visible.map((entry) => (
              <li key={entry.id} className="pov-entry">
                <div className="pov-entry-head">
                  <span className={kindClass(entry.kind)}>{entry.label}</span>
                  <time className="pov-time">{entry.time}</time>
                </div>
                <p className="pov-entry-text">{entry.text}</p>
                {entry.detail && <code className="pov-entry-detail">{entry.detail}</code>}
              </li>
            ))}
          </ol>
        ) : (
          <p className="pov-empty" role="status">No events in this filter yet.</p>
        )}
      </div>
    </div>
  );
}
