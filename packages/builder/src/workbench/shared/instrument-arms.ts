// Spending and Spread for each arm of a branched run, from the records each arm wrote: its settled payments and its
// transmission ledger. The window starts at the branch moment (history both arms share is left out) and ends at the
// last tick every arm reached (an arm that ran longer has an unmatched tail, left out too). An arm with no records
// is "none": not measured, never a zero.
import type { Payment } from "@noopolis/model";
import type { LedgerEvent, MessageRecord } from "./message-spread.ts";
import { spreadView, type SpreadView } from "./spread-view.ts";

/** Ticks from `from` up to and including `to`: the part of the run both arms lived. */
export interface ArmWindow { from: number; to: number }

/** The last tick every arm that has records reached, or undefined when none has (nothing to match). */
export function matchedEnd(lastTicks: readonly (number | undefined)[]): number | undefined {
  const known = lastTicks.filter((t): t is number => t !== undefined);
  return known.length === 0 ? undefined : Math.min(...known);
}

export interface SpendArmInput { id: string; /** Undefined: the arm recorded no payments (not measured). */ payments: readonly Payment[] | undefined; banking: boolean | undefined; lastTick?: number }
export type SpendArm =
  | { id: string; coverage: "none"; reason: string }
  | { id: string; coverage: "measured"; amount: number; count: number; buyers: number; /** Payments dropped as before the window or after it. */ outside: { before: number; after: number } };

const reversed = (w: ArmWindow): boolean => !(w.from <= w.to);

export function summarizeArmSpending(arms: readonly SpendArmInput[], window: ArmWindow): SpendArm[] {
  return arms.map((arm): SpendArm => {
    if (reversed(window)) return { id: arm.id, coverage: "none", reason: "the window ends before it starts" };
    if (arm.payments === undefined) return { id: arm.id, coverage: "none", reason: "no payment record for this arm" };
    if (arm.banking === false) return { id: arm.id, coverage: "none", reason: "no Banking in this arm, so no payment can happen" };
    const before = arm.payments.filter((p) => p.tick < window.from).length;
    const after = arm.payments.filter((p) => p.tick > window.to).length;
    const mine = arm.payments.filter((p) => p.tick >= window.from && p.tick <= window.to);
    return { id: arm.id, coverage: "measured", amount: mine.reduce((sum, p) => sum + p.amount, 0), count: mine.length, buyers: new Set(mine.map((p) => p.buyer)).size, outside: { before, after } };
  });
}

export interface SpreadArmInput { id: string; /** Undefined: the arm kept no transmission ledger (not measured). */ events: readonly LedgerEvent[] | undefined; /** The arm's accepted message records by id; without them no share is verified. */ accepted?: ReadonlyMap<string, MessageRecord> | undefined }
/** `empty`: the arm kept a ledger and no bulletin was sent in the window, which is a record of nothing, not a missing record. */
export type SpreadArm = { id: string; coverage: "none"; reason: string } | { id: string; coverage: "empty" } | { id: string; coverage: "measured"; view: SpreadView };

const inWindow = (e: LedgerEvent, w: ArmWindow): boolean => e.payload.tick >= w.from && e.payload.tick <= w.to;

/**
 * Each arm's Spread view over the window only. A bulletin sent before the window is inherited history: every event of
 * it is dropped, its later receipts and shares too, so neither arm is credited with it.
 */
export function summarizeArmSpread(arms: readonly SpreadArmInput[], tracked: ReadonlySet<string>, window: ArmWindow, placeIds?: readonly string[]): SpreadArm[] {
  return arms.map((arm): SpreadArm => {
    if (reversed(window)) return { id: arm.id, coverage: "none", reason: "the window ends before it starts" };
    if (arm.events === undefined) return { id: arm.id, coverage: "none", reason: "no transmission ledger for this arm" };
    const inherited = new Set(arm.events.filter((e) => e.kind === "transmission.origin" && e.payload.tick < window.from).map((e) => e.payload.value.id));
    const mine = arm.events.filter((e) => inWindow(e, window) && !inherited.has(e.payload.value.id));
    const view = spreadView(mine, tracked, placeIds, arm.accepted);
    return view.availability === "none" ? { id: arm.id, coverage: "empty" } : { id: arm.id, coverage: "measured", view };
  });
}
