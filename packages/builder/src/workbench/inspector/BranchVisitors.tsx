// Each visitor's own record in a What if pair (Design-Board v33 changed): when they came in each arm and, where the run
// has Banking, whether they paid, left unserved or were still inside when the matched window closed. Only visits that
// began in the ticks both arms reached are listed; a visitor of one arm only reads "No visit" in the other.
import * as React from "react";
import type { BranchTrial } from "../../simulation/live/index.ts";
import { visitorRows } from "./branch-visitors.ts";

const SHOWN = 12;

export function BranchVisitors({ trial, place, at, nameOf, tab }: { trial: BranchTrial; place: string; at: number; nameOf(id: string): string; tab: "both" | "a" | "b" }): React.JSX.Element {
  const rows = visitorRows(trial, place, at), differs = rows.filter((row) => row.differs).length;
  return (
    <section className="v33-branch-visitors" aria-label="Visitor records" data-v33-branch="visitors" data-differs={differs}>
      <small className="v33-visits-label">{"Visitor records · " + (rows.length ? differs + " of " + rows.length + " differ" : "none")}</small>
      {!rows.length && <p className="v33-branch-note">No visitor came in the ticks both arms reached.</p>}
      {!trial.sales && rows.length > 0 && <p className="v33-branch-note">Without Banking only who came in is recorded, not service.</p>}
      <ul className="v33-branch-list">
        {rows.slice(0, SHOWN).map((row) => (
          <li key={row.person} data-differs={row.differs}>
            <b>{nameOf(row.person)}{row.differs && <em>{" · differs"}</em>}</b>
            {tab !== "b" && <small data-arm="a">{"A: " + row.a}</small>}
            {tab !== "a" && <small data-arm="b">{"B: " + row.b}</small>}
          </li>
        ))}
      </ul>
      {rows.length > SHOWN && <p className="v33-branch-note">{"And " + (rows.length - SHOWN) + " more visitors, " + (differs > SHOWN ? differs - SHOWN + " of them with a different record." : "each with the same record in both arms.")}</p>}
    </section>
  );
}
