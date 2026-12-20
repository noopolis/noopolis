// What both arms measure (Design-Board v33 whatifmeasure, draftaaa): the instruments to compare, tapped on or off, the
// one outcome counted first and the clock span it is counted over. Passers-by are shown but not offered: arms record
// who enters a place, not who walks past its door.
import * as React from "react";
import type { IconName } from "@noopolis/ui";
import { Icon } from "@noopolis/ui/react";
import { MEASURE_NAMES, spansFor, type Measure, type Primary, type Span } from "./branch-primary.ts";
import type { Setup } from "./use-branch-setup.ts";

const TILES: [Measure, IconName, string][] = [["entries", "people", "Shop door count"], ["visits", "clock", "Dwell & stops"], ["spending", "coin", "Retail & food"], ["mood", "vitals", "Resident sentiment"]];
const SPAN_NAMES: Record<Span, string> = { all: "The whole window", first30: "The first 30 min", first60: "The first hour", last60: "The last hour" };

export function BranchMeasures({ setup, set, money, busy }: { setup: Setup; set<K extends keyof Setup>(key: K, value: Setup[K]): void; money: boolean; busy: boolean }): React.JSX.Element {
  const { measures, window } = setup;
  const primary: Primary = setup.primary === "spending" && !money ? "entries" : setup.primary;
  const spans = spansFor(window), span = spans.includes(setup.span) ? setup.span : "all";
  const toggle = (id: Measure): void => {
    const next = measures.includes(id) ? measures.filter((m) => m !== id) : [...measures, id];
    if (next.length) set("measures", next);
  };
  const off = (id: Measure): boolean => id === "spending" && !money;
  return <>
    <small className="v33-visits-label">{"Instruments to compare · " + measures.filter((m) => !off(m)).length + " selected · Tap to toggle"}</small>
    <div className="v33-whatif-picks" role="group" aria-label="Instruments to compare" data-v33-branch="measures">
      {TILES.map(([id, icon, hint]) => (
        <button key={id} type="button" className="v33-row" aria-pressed={measures.includes(id) && !off(id)} disabled={busy || off(id)} data-v33-branch-measure={id} onClick={() => toggle(id)}>
          <i><Icon name={measures.includes(id) && !off(id) ? "check" : icon} /></i><span><b>{MEASURE_NAMES[id]}</b><small>{off(id) ? "Needs Banking: no money moves in this run" : hint}</small></span>
        </button>
      ))}
    </div>
    <div className="v33-branch-options">
      <fieldset data-v33-branch="primary"><legend>Count first</legend>
        {(["entries", "visits", "spending"] as const).map((id) => (
          <button key={id} type="button" aria-pressed={primary === id} disabled={busy || off(id)} onClick={() => set("primary", id)}>{MEASURE_NAMES[id]}</button>
        ))}
        <button type="button" aria-pressed="false" disabled title="Arms record who enters, not who walks past">Passers-by</button>
      </fieldset>
      <fieldset data-v33-branch="span"><legend>Counted over</legend>
        {spans.map((id) => <button key={id} type="button" aria-pressed={span === id} disabled={busy} onClick={() => set("span", id)}>{SPAN_NAMES[id]}</button>)}
      </fieldset>
    </div>
  </>;
}
