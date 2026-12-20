// The money rows of a What if result: each arm's settled sales at the place and across the city, and the wages paid,
// over the same window. Each arm settled on a world of its own opened from the design at tick 0, so a figure is that
// arm's own and payment ids are never compared across arms. Unsafe comparisons say why instead of showing figures.
import * as React from "react";
import type { Society, Team } from "@noopolis/model";
import { Icon } from "@noopolis/ui/react";
import { movesMoney, type BranchResult, type SalesTally, type ServiceTally } from "../../simulation/live/index.ts";

const tallied = (t: SalesTally, none: string): string => (t.count ? t.count + (t.count === 1 ? " sale" : " sales") + " · " + t.sum + " taken" : none);
const served = (t: ServiceTally): string => (t.visits
  ? t.served + " of " + t.visits + " visits served" + (t.medianWait !== undefined ? ", median wait " + t.medianWait + " min" : "") + " · " + t.leftUnserved + " left unserved · " + t.waiting + " still waiting"
  : "No visit began");
const paid = (t: SalesTally): string => (t.count ? t.count + (t.count === 1 ? " wage" : " wages") + " · " + t.sum + " paid" : "No wage paid");

function Note({ text }: { text: string }): React.JSX.Element {
  return (
    <div className="v33-branch-row" role="group" aria-label="Payments" data-v33-branch="payments">
      <i><Icon name="alert" /></i><span><b>Payments</b><small>{text}</small></span>
    </div>
  );
}

export function BranchMoney({ s, team, result, tab }: { s: Society; team: Team; result: BranchResult; tab: "both" | "a" | "b" }): React.JSX.Element {
  const sales = result.trials[0]?.sales;
  if (!movesMoney(s)) return <Note text="None possible. Banking is not installed, so no sale or wage can settle in either arm." />;
  if (!sales) return <Note text="Not measured in this run." />;
  const faults = [...sales.comparison.faults, ...(result.control.sameSales === false ? ["The control arm settled different payments from arm A."] : [])];
  if (faults.length) return <Note text={"Not comparable. " + faults.join(" ")} />;
  const { place, city, wages, service } = sales.comparison;
  const rows: [string, string, string][] = [
    ["Sales at " + team.name, tallied(place.a, "No sale settled"), tallied(place.b, "No sale settled")],
    ["Sales across the city", tallied(city.a, "No sale settled"), tallied(city.b, "No sale settled")],
    ["Wages", paid(wages.a), paid(wages.b)],
    ["Service at " + team.name, served(service.a), served(service.b)],
  ];
  return (
    <div className="v33-branch-money" role="group" aria-label="Payments" data-v33-branch="payments">
      {rows.map(([title, a, b]) => (
        <div key={title} className="v33-branch-row" role="group" aria-label={title}>
          <i><Icon name="layers" /></i>
          <span><b>{title}</b>
            {tab !== "b" && <small data-arm="a">{"A: " + a}</small>}
            {tab !== "a" && <small data-arm="b">{"B: " + b}</small>}
          </span>
        </div>
      ))}
      <p className="v33-branch-note">{"A visit is served when its visitor pays there; the wait runs from arrival to payment, over visits that began in the window. "
        + "Settled payments only. Both arms opened on your run's money at tick " + sales.a.forked.tick + ", session " + sales.a.forked.session
        + (sales.a.opening["place:" + team.id] !== undefined ? ", with " + sales.a.opening["place:" + team.id] + " in " + team.name + "'s till" : "")
        + (sales.a.before.length ? " and settled the same " + sales.a.before.length + (sales.a.before.length === 1 ? " sale" : " sales") + " in this session up to the moment, which are not counted here."
          : "; no sale settled in this session up to the moment.")
        + (result.trials[0]!.comparison.coverage.complete ? "" : " Counted only up to tick " + (sales.a.to - 1) + ", the last both arms reached.")}</p>
    </div>
  );
}
