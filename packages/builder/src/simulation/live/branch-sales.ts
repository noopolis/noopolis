// What each What if arm settled in money, and how two arms compare. Each arm settles on a world of its own, opened
// from that arm's design at tick 0 and stepped forward only, so its record holds one session, no receipt from the live
// run or another arm, and payment ids that repeat across arms (pay-1 in A is not pay-1 in B). Every figure is a count
// or a sum of settled payments and wages. An arm with none says so; "not measured" is kept apart from zero.
import type { Payment } from "@noopolis/model";

export interface ArmWage { tick: number; staff: string; place: string; sum: number }
/** A till over the window: its balance at the moment and at the end, the window's sales into it and wages out of it. */
export interface ArmTill { till: string; start: number; end: number; taken: number; paid: number }

/** One visit to a place by someone not on its staff: when they came in, when they paid (served) and when they left. */
export interface ArmVisit { person: string; place: string; arrived: number; arrivedMinute: number; served?: number; servedMinute?: number; left?: number }

/** Service at the watched place over the window, from visits that began in it. */
export interface ServiceTally {
  /** Visits that began in the window: the denominator. */
  visits: number;
  /** Of those, served before the window closed, with each one's wait in minutes, arrival to payment. */
  served: number;
  waits: number[];
  medianWait: number | undefined;
  /** Left without paying in the window. */
  leftUnserved: number;
  /** Still in the place unserved when the window closed. */
  waiting: number;
}

export interface ArmSales {
  /** Whether Banking ran in the arm. False: no sale or wage can settle. */
  banking: boolean;
  /** Every account's balance as the arm's opening entry wrote it. */
  opening: Record<string, number>;
  /** Settled before the moment: both arms must hold the same. */
  before: Payment[];
  wagesBefore: ArmWage[];
  /** Settled from the moment to the end of the window. */
  payments: Payment[];
  wages: ArmWage[];
  /** Session entries the arm's world wrote; an arm only steps forward, so any is a fault. */
  sessions: number;
  /** Replay of the arm's record from its own opening entry: empty when every payment and balance follows. */
  problems: string[];
  /** Each till's window, to reconcile: end - start = taken - paid. */
  tills: ArmTill[];
  /** Every visit by someone not on the place's staff, from tick 0. */
  visits: ArmVisit[];
  /** The ticks the window covers: from `from` up to, not including, `to`, as the arrivals count them. */
  from: number;
  to: number;
}

export interface SalesTally { count: number; sum: number; buyers: number }

export interface SalesComparison {
  /** Both arms opened with the same accounts and balances. */
  sameOpening: boolean;
  /** Both arms settled the same sales and wages before the moment. */
  sameBefore: boolean;
  /** Everything that makes the comparison unsafe to read; empty when it holds. */
  faults: string[];
  place: { a: SalesTally; b: SalesTally };
  city: { a: SalesTally; b: SalesTally };
  wages: { a: SalesTally; b: SalesTally };
  service: { a: ServiceTally; b: ServiceTally };
}

const tally = (payments: readonly { buyer?: string; staff?: string; amount?: number; sum?: number }[]): SalesTally => ({
  count: payments.length,
  sum: payments.reduce((total, p) => total + (p.amount ?? p.sum ?? 0), 0),
  buyers: new Set(payments.map((p) => p.buyer ?? p.staff)).size,
});

// Payment ids number each arm's own sales, so history is compared by what settled, never by id.
const settled = (p: Payment): string => [p.session, p.tick, p.place, p.buyer, p.amount, p.method, p.item ?? "", p.sellerBalance, p.buyerBalance].join("|");
const paid = (w: ArmWage): string => [w.tick, w.staff, w.place, w.sum].join("|");
const sameList = <T>(a: readonly T[], b: readonly T[], key: (item: T) => string): boolean => a.length === b.length && a.every((item, i) => key(item) === key(b[i]!));
const sameRecord = (a: Record<string, number>, b: Record<string, number>): boolean =>
  Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([id, balance]) => b[id] === balance);

const median = (values: readonly number[]): number | undefined => {
  if (!values.length) return undefined;
  const sorted = [...values].sort((x, y) => x - y), mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
};

/** Service at `place` from the visits that began in the arm's window; outcomes after it closes are not counted. */
export function serviceAt(arm: ArmSales, place: string): ServiceTally {
  const begun = arm.visits.filter((v) => v.place === place && v.arrived >= arm.from && v.arrived < arm.to);
  const served = begun.filter((v) => v.served !== undefined && v.served < arm.to);
  const left = begun.filter((v) => !served.includes(v) && v.left !== undefined && v.left < arm.to);
  const waits = served.map((v) => Math.round(((v.servedMinute ?? v.arrivedMinute) - v.arrivedMinute) * 10) / 10);
  return { visits: begun.length, served: served.length, waits, medianWait: median(waits), leftUnserved: left.length, waiting: begun.length - served.length - left.length };
}

/** Tills whose window change is not what their window sales and wages make it. */
const unreconciled = (arm: ArmSales): string[] => arm.tills.flatMap((t) =>
  (t.end - t.start === t.taken - t.paid ? [] : [t.till + " moved " + (t.end - t.start) + " but took " + t.taken + " and paid " + t.paid + "."]));

/** Compares two arms' money over the same window at `place`. */
export function compareSales(a: ArmSales, b: ArmSales, place: string): SalesComparison {
  const sameOpening = sameRecord(a.opening, b.opening);
  const sameBefore = sameList(a.before, b.before, settled) && sameList(a.wagesBefore, b.wagesBefore, paid);
  const faults = [
    ...(a.banking !== b.banking ? ["Banking runs in one arm only."] : []),
    ...(!sameOpening ? ["The arms opened with different balances."] : []),
    ...(!sameBefore ? ["The arms settled different payments before the moment."] : []),
    ...(a.from !== b.from || a.to !== b.to ? ["The arms cover different windows."] : []),
    ...(a.sessions || b.sessions ? ["An arm's clock went back, so its record holds more than one session."] : []),
    ...[...a.problems.map((p) => "A: " + p), ...b.problems.map((p) => "B: " + p)],
    ...[...unreconciled(a).map((t) => "A: " + t), ...unreconciled(b).map((t) => "B: " + t)],
  ];
  const at = (arm: ArmSales): Payment[] => arm.payments.filter((p) => p.place === place);
  return { sameOpening, sameBefore, faults, place: { a: tally(at(a)), b: tally(at(b)) }, city: { a: tally(a.payments), b: tally(b.payments) },
    wages: { a: tally(a.wages), b: tally(b.wages) }, service: { a: serviceAt(a, place), b: serviceAt(b, place) } };
}
