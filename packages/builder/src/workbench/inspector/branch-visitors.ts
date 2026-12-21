// Each visitor's own record in a What if pair: when they came in each arm and, where the run has Banking and they hold
// an account, whether they paid, left unserved or were still inside when the matched window closed. A visitor is
// anyone who entered in the ticks both arms reached from the moment on, crowd included; a visit that began before the
// moment is history, not a visit of the window. A visitor of one arm only reads "No visit" in the other.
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

/** One row per visitor of either arm, those whose record differs first. `at` is the moment's tick. */
export function visitorRows(trial: BranchTrial, place: string, at: number): VisitorRow[] {
  const money = trial.sales;
  const arm = (key: "a" | "b"): Map<string, string> => {
    const out = new Map<string, string>(), add = (person: string, text: string): void => void out.set(person, [out.get(person), text].filter(Boolean).join("; "));
    const visits = money ? money[key].visits.filter((v) => v.place === place && v.arrived >= at) : [];
    const served = new Set(visits.map((v) => v.person));
    for (const visit of visits) add(visit.person, visitText(visit, money![key]));
    // Who has no visit record (a crowd member, someone without an account): the entry alone, service not tracked.
    for (const { person, minute } of trial.comparison[key].arrivals) if (!served.has(person)) add(person, "In " + hhmm(minute) + (money ? ", service not tracked" : ""));
    return out;
  };
  const a = arm("a"), b = arm("b");
  const people = [...new Set([...a.keys(), ...b.keys()])];
  const rows = people.map((person) => { const ra = a.get(person) ?? "No visit", rb = b.get(person) ?? "No visit"; return { person, a: ra, b: rb, differs: ra !== rb }; });
  return rows.sort((x, y) => Number(y.differs) - Number(x.differs) || x.person.localeCompare(y.person));
}
