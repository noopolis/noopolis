// A What if trial through the Instruments' own summaries (Design-Board v33 results, measure): each arm's readings at the
// place, its settled payments and its transmission ledger, over the ticks both arms reached from the moment on. An arm
// with no record of a measure says why instead of reading zero; a measure is compared only when both arms observed the
// same ticks.
import * as React from "react";
import type { Team } from "@noopolis/model";
import type { ArmMeasures, SpendArm, SpreadArm } from "../shared/index.ts";
import type { BranchTrial } from "../../simulation/live/index.ts";
import { armInstruments } from "./branch-instruments.ts";

const readout = (arm: ArmMeasures | undefined, read: (m: Extract<ArmMeasures, { measures: unknown }>["measures"]) => string): string =>
  !arm ? "Not measured" : arm.coverage === "none" ? "Not measured: " + arm.reason : read(arm.measures);
const spent = (arm: SpendArm | undefined): string =>
  !arm ? "Not measured" : arm.coverage === "none" ? "Not measured: " + arm.reason : arm.count ? arm.count + (arm.count === 1 ? " sale · " : " sales · ") + arm.amount + " spent" : "No sale (measured)";
const spreadText = (arm: SpreadArm | undefined): string =>
  !arm ? "Not measured" : arm.coverage === "none" ? "Not measured: " + arm.reason : arm.coverage === "empty" ? "No bulletin (measured)" : "Measured";

export function BranchInstruments({ trial, team, at }: { trial: BranchTrial; team: Team; at: number }): React.JSX.Element {
  const { measures, matched, spending, spread, to } = React.useMemo(() => armInstruments(trial, team, at), [trial, team, at]);
  const [a, b] = measures;
  const rows: [string, string, string][] = [
    ["Visits", readout(a, (m) => String(m.visits)), readout(b, (m) => String(m.visits))],
    ["Queue peak", readout(a, (m) => String(m.queuePeak)), readout(b, (m) => String(m.queuePeak))],
    ["Mood", readout(a, (m) => (m.mood ? String(Math.round(m.mood.now)) : "Too few people to read")), readout(b, (m) => (m.mood ? String(Math.round(m.mood.now)) : "Too few people to read"))],
    ["Spending", spent(spending[0]), spent(spending[1])],
    ["Spread", spreadText(spread[0]), spreadText(spread[1])],
  ];
  return (
    <section className="v33-branch-instruments" aria-label="Instruments by arm" data-v33-branch="instruments" data-matched={matched}>
      <small className="v33-visits-label">Instruments by arm</small>
      <p className="v33-branch-note">{(matched ? "Both arms observed the same ticks, " : "The arms did not observe the same ticks, so no instrument is compared: ")
        + "tick " + at + " to " + to + " at " + team.name + "."}</p>
      <div className="v33-branch-readings">
        {rows.map(([title, x, y]) => (
          <div key={title} role="group" aria-label={title}>
            <b>{title}</b><span data-arm="a">{"A: " + x}</span><span data-arm="b">{"B: " + y}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
