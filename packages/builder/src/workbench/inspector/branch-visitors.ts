// Each visitor's own record in a What if pair: when they came in each arm and, where the run has Banking, whether they
// paid, left unserved or were still inside when the matched window closed. Only visits that began in the ticks both arms
// reached are counted (the trial's sales are clipped to them); a visitor of one arm only reads "No visit" in the other.
import { clockTime } from "@noopolis/model";
import type { ArmSales, ArmVisit, BranchTrial } from "../../simulation/live/index.ts";

const hhmm = (minute: number): string => clockTime(((Math.floor(minute) % 1440) + 1440) % 1440);

export interface VisitorRow { person: string; a: string; b: string; differs: boolean }

function visitText(visit: ArmVisit, sales: ArmSales): string {
  const came = "In " + hhmm(visit.arrivedMinute);
  if (visit.served !== undefined) {
    const paid = sales.payments.find((p) => p.buyer === visit.person && p.tick === visit.served && p.place === visit.place);
    const wait = visit.servedMinute === undefined ? "" : " after " + Math.max(0, Math.round(visit.servedMinute - visit.arrivedMinute)) + " min";
    return came + ", paid" + (paid ? " " + paid.amount : "") + wait;
  }
  return came + (visit.left !== undefined ? ", left unserved" : ", still inside at the end");
}

/** One row per visitor of either arm, those whose record differs first. */
export function visitorRows(trial: BranchTrial, place: string): VisitorRow[] {
  const money = trial.sales;
  const arm = (key: "a" | "b"): Map<string, string> => {
    const out = new Map<string, string>();
    if (money) {
      for (const visit of money[key].visits.filter((v) => v.place === place)) out.set(visit.person, [out.get(visit.person), visitText(visit, money[key])].filter(Boolean).join("; "));
    } else for (const person of trial.comparison[key].visitors) out.set(person, "Visited");
    return out;
  };
  const a = arm("a"), b = arm("b");
  const people = [...new Set([...a.keys(), ...b.keys()])];
  const rows = people.map((person) => { const ra = a.get(person) ?? "No visit", rb = b.get(person) ?? "No visit"; return { person, a: ra, b: rb, differs: ra !== rb }; });
  return rows.sort((x, y) => Number(y.differs) - Number(x.differs) || x.person.localeCompare(y.person));
}
