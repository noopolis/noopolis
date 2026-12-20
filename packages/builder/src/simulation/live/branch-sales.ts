// What each What if arm settled in money, and how two arms compare. Each arm settles on a world of its own, opened
// from that arm's design at tick 0 and stepped forward only, so its record holds one session, no receipt from the live
// run or another arm, and payment ids that repeat across arms (pay-1 in A is not pay-1 in B). Every figure is a count
// or a sum of settled payments and wages. An arm with none says so; "not measured" is kept apart from zero.
import type { Payment } from "@noopolis/model";

export interface ArmWage { tick: number; staff: string; place: string; sum: number }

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
  /** Replay of the arm's record from its opening: empty when every balance follows. */
  problems: string[];
  /** The tick range the window covers, inclusive of `from`. */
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
  ];
  const at = (arm: ArmSales): Payment[] => arm.payments.filter((p) => p.place === place);
  return { sameOpening, sameBefore, faults, place: { a: tally(at(a)), b: tally(at(b)) }, city: { a: tally(a.payments), b: tally(b.payments) },
    wages: { a: tally(a.wages), b: tally(b.wages) } };
}
