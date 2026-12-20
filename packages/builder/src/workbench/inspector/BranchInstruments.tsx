// A What if trial through the Instruments' own summaries (Design-Board v33 results, measure): each arm's readings at the
// place, its settled payments and its transmission ledger, over the ticks both arms reached from the moment on. An arm
// with no record of a measure says why instead of reading zero; a measure is compared only when both arms observed the
// same ticks.
import * as React from "react";
import type { Society, Team } from "@noopolis/model";
import type { ArmMeasures, SpendArm, SpreadArm } from "../shared/index.ts";
import type { BranchTrial } from "../../simulation/live/index.ts";
import { armInstruments } from "./branch-instruments.ts";

const readout = (arm: ArmMeasures | undefined, read: (m: Extract<ArmMeasures, { measures: unknown }>["measures"]) => string): string =>
  !arm ? "Not measured" : arm.coverage === "none" ? "Not measured: " + arm.reason : read(arm.measures);
const spent = (arm: SpendArm | undefined): string =>
  !arm ? "Not measured" : arm.coverage === "none" ? "Not measured: " + arm.reason : arm.count ? arm.count + (arm.count === 1 ? " sale · " : " sales · ") + arm.amount + " spent" : "No sale (measured)";
// A bulletin's reach is the world's record of a set on at home; reposts need a mind to pass it on, which no arm runs.
export const spreadText = (arm: SpreadArm | undefined): string => {
  if (!arm) return "Not measured";
  if (arm.coverage === "none") return "Not measured: " + arm.reason;
  if (arm.coverage === "empty") return "No bulletin (measured)";
  const rows = arm.view.rows;
  // City TV reaches people at home; a building chat reaches their phones.
  const where = rows.every((row) => row.channel === "chat") ? " reached by phone" : rows.every((row) => row.channel === "tv") ? " reached at home" : " reached";
  const one = (row: (typeof rows)[number]): string => row.exposed.length + " of " + row.tracked;
  if (rows.length === 1) return "1 bulletin · " + one(rows[0]!) + " people" + where + " · reposts not measured";
  // Several bulletins: people once each, and each bulletin's own receipts over its own audience.
  const people = new Set(rows.flatMap((row) => row.exposed.map((x) => x.person))).size;
  return rows.length + " bulletins · " + people + (people === 1 ? " person" : " people") + where + ", each counted once · receipts per bulletin: " + rows.map(one).join(", ") + " · reposts not measured";
};

const mood = (m: Extract<ArmMeasures, { measures: unknown }>["measures"]): string =>
  m.mood ? (Math.round(m.mood.now * 100) / 100) + " now · " + m.mood.people + " people" : "Fewer than two people to read";

export function BranchInstruments({ trial, s, team, at, anchors, show }: {
  trial: BranchTrial; s: Society; team: Team; at: number; anchors?: Record<string, string> | undefined;
  /** The instruments the setup picked; the Spread of a message is always shown. */
  show?: readonly string[] | undefined;
}): React.JSX.Element {
  const { measures, matched, spending, spread, to } = React.useMemo(() => armInstruments(trial, s, team, at, anchors), [trial, s, team, at, anchors]);
  const [a, b] = measures;
  const all: [string, string, string, string][] = [
    ["visits", "Visits", readout(a, (m) => String(m.visits)), readout(b, (m) => String(m.visits))],
    ["visits", "Queue peak", readout(a, (m) => String(m.queuePeak)), readout(b, (m) => String(m.queuePeak))],
    ["mood", "Mood", readout(a, mood), readout(b, mood)],
    ["spending", "Spending", spent(spending[0]), spent(spending[1])],
    ["spread", "Spread", spreadText(spread[0]), spreadText(spread[1])],
  ];
  const rows = all.filter(([id]) => id === "spread" || !show || show.includes(id)).map(([, ...row]) => row);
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
