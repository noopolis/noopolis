// The three steps of a place's What if setup (Design-Board v33 whatifmoment, whatifarm, whatifboth, whatifsystem,
// whatifmeasure): the moment, the two arms with what both share and what only B changes, and what both measure. Pure
// views: PlaceBranch holds the state and runs the branch.
import * as React from "react";
import type { IconName } from "@noopolis/ui";
import { Icon } from "@noopolis/ui/react";

export type Step = "moment" | "arms" | "measure";
export const STEPS: readonly { id: Step; title: string }[] = [{ id: "moment", title: "Moment" }, { id: "arms", title: "Arms" }, { id: "measure", title: "Measure" }];

/** The step bar and its "Step N of 3" line. */
export function StepBar({ step, onStep, disabled }: { step: Step; onStep(step: Step): void; disabled: boolean }): React.JSX.Element {
  const at = STEPS.findIndex((each) => each.id === step);
  return (
    <nav className="v33-branch-steps" aria-label="What if setup" data-v33-branch="steps">
      <small className="v33-visits-label">{"Step " + (at + 1) + " of " + STEPS.length}</small>
      <ol>
        {STEPS.map((each, i) => (
          <li key={each.id}>
            <button type="button" aria-current={each.id === step ? "step" : undefined} disabled={disabled} data-v33-branch-step={each.id} onClick={() => onStep(each.id)}>
              <span aria-hidden="true">{i + 1}</span>{each.title}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** A tile to pick arm B's change by, or one that cannot be picked and says why. */
export function ChangeTile({ id, icon, title, hint, picked, disabled, onPick }: {
  id: string; icon: IconName; title: string; hint: string; picked: boolean; disabled: boolean; onPick(): void;
}): React.JSX.Element {
  return (
    <button type="button" className="v33-row" aria-pressed={picked} disabled={disabled} data-v33-branch-kind={id} onClick={onPick}>
      <i><Icon name={icon} /></i><span><b>{title}</b><small>{hint}</small></span>
    </button>
  );
}

const LIMITS = { min: 0, max: 400, step: 10 } as const;

/** The Banking credit limit a change sets for every person, from the moment on. */
export function CreditField({ label, value, disabled, onChange }: { label: string; value: number; disabled: boolean; onChange(limit: number): void }): React.JSX.Element {
  return (
    <label className="v33-branch-field v33-branch-credit">
      <span>{label}<b>{value}</b></span>
      <input type="range" min={LIMITS.min} max={LIMITS.max} step={LIMITS.step} value={value} disabled={disabled} aria-valuetext={"Credit limit " + value}
        onChange={(event) => onChange(Number(event.target.value))} />
      <small>Every person's credit card limit, set as both arms open on your run's money. Places' tills keep theirs.</small>
    </label>
  );
}

/** The two arm cards: what each holds, shared changes counted once for both. */
export function ArmCards({ shared, active }: { shared: number; active: string }): React.JSX.Element {
  return (
    <div className="v33-branch-arms" data-v33-branch="arms">
      <section aria-label="Arm A">
        <b>A · As it is</b>
        <small>{shared ? shared + " shared" : "Your run"}</small>
      </section>
      <section aria-label="Arm B" data-arm="b">
        <b>B · Changed</b>
        <small>{(shared ? shared + " shared · " : "") + "1 active: " + active}</small>
      </section>
    </div>
  );
}

/** What both arms count over the window both reach. */
export function Measures({ money }: { money: boolean }): React.JSX.Element {
  const rows: [IconName, string, string, boolean][] = [
    ["people", "Entries", "Who comes in, minute by minute", true],
    ["clock", "Visits and service", "Each visit, served or not, and how long it waited", true],
    ["coin", "Spending", money ? "Sales, tills and wages, opened on your run's money" : "Needs Banking: no money moves in this run", money],
    ["vitals", "Readings", "Each arm's people at the place, tick by tick, for the Instruments", true],
  ];
  return (
    <ul className="v33-branch-list v33-branch-measures" aria-label="Both arms measure" data-v33-branch="measures">
      {rows.map(([icon, title, hint, on]) => (
        <li key={title} data-on={on}><Icon name={on ? icon : "minus"} /><span><b>{title}</b><small>{hint}</small></span></li>
      ))}
    </ul>
  );
}
