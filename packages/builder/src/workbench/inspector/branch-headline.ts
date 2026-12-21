// The sentence a What if result opens with and its coverage line. Movement and money are both outcomes: arms that walk
// alike yet settle different sales did not run the same. Every tick named is one both arms actually reached.
import { clockTime } from "@noopolis/model";
import type { BranchComparison, BranchPlan, SalesComparison } from "../../simulation/live/index.ts";
import type { FirstChange } from "./branch-first-change.ts";

const clock = (minute: number): string => clockTime(((Math.floor(minute) % 1440) + 1440) % 1440);
const plural = (n: number, one: string, many = one + "s"): string => n + " " + (n === 1 ? one : many);
const sales = (t: { count: number; sum: number }): string => plural(t.count, "sale") + " for " + t.sum;

/** Why the window was cut: it asked for more than the run's session holds, so it ends on the session's last tick. */
export function cutText(plan: Pick<BranchPlan, "at" | "window">, fromMinute: number, minutesPerTick: number | undefined): string {
  const last = plan.at + plan.window - 1;
  return "The window asked for ran past the end of this run's session, so both arms compare only to tick " + last
    + (minutesPerTick === undefined ? "" : " (" + clock(fromMinute + (plan.window - 1) * minutesPerTick) + ")") + ", the session's last tick.";
}

/** The clock minute the change starts when that is at or past the window's end, so it cannot show inside it. */
export function lateStart(plan: Pick<BranchPlan, "at" | "window" | "change">, fromMinute: number, minutesPerTick: number): number | undefined {
  const after = "after" in plan.change ? plan.change.after ?? 0 : 0;
  return plan.at + Math.round(after / minutesPerTick) >= plan.at + plan.window ? fromMinute + after : undefined;
}

/** The opening sentence. `change` is the first difference the result lists (the same answer, so they agree); `late`
 *  is when the change starts if that is past the window. Equality is said only when no difference was recorded. The
 *  sentence reads the changed arm against the one as it is, whichever arm `changed` names. */
export function branchHeadline(arms: BranchComparison, place: string, paid?: SalesComparison, change?: FirstChange, late?: number, changed: "A" | "B" = "B"): string {
  const flip = changed === "A", c = flip ? { ...arms, a: arms.b, b: arms.a } : arms, sameArm = changed === "A" ? "B" : "A";
  const swap = <T>(pair: { a: T; b: T }): { a: T; b: T } => (flip ? { a: pair.b, b: pair.a } : pair);
  const money = paid && flip ? { ...paid, place: swap(paid.place), city: swap(paid.city) } : paid;
  if (!c.coverage.complete) return "Incomplete: the arms did not reach the end of the window, so no conclusion is drawn.";
  const settled = money && !money.faults.length ? money : undefined;
  const moneyDiffers = !!settled && (settled.place.a.count !== settled.place.b.count || settled.place.a.sum !== settled.place.b.sum
    || settled.city.a.count !== settled.city.b.count || settled.city.a.sum !== settled.city.b.sum);
  if (c.identical && !moneyDiffers && !change) return late === undefined ? "Both arms ran the same. The change made no difference here."
    : "The change starts at " + clock(late) + ", after the window ends, so nothing in the window could differ. Compare for longer to see it.";
  if (c.identical && !moneyDiffers && change) return "The same movement" + (settled ? " and sales" : "") + " in both arms, but from " + clock(change.minute) + " " + change.said.join(" and ") + " in this run.";
  const parts: string[] = [];
  if (c.identical) parts.push("the same movement in both arms");
  const staffA = c.a.staffing.at(-1)?.staff.length ?? 0, staffB = c.b.staffing.at(-1)?.staff.length ?? 0;
  if (!c.identical && staffA !== staffB) parts.push(staffB + " on shift instead of " + staffA);
  const moved = c.b.entries - c.a.entries, visitors = c.b.visitors.length - c.a.visitors.length;
  if (!c.identical) {
    if (moved) parts.push(Math.abs(moved) + (moved > 0 ? " more " : " fewer ") + (Math.abs(moved) === 1 ? "entry" : "entries") + " at " + place);
    else parts.push("the same " + plural(c.a.entries, "entry", "entries") + " at " + place);
    if (visitors && !moved) parts.push(Math.abs(visitors) + (visitors > 0 ? " more " : " fewer ") + (Math.abs(visitors) === 1 ? "visitor" : "visitors"));
  }
  // The place counts alike but the city did not: say when it first differed, so no difference reads as none.
  const from = change?.minute ?? c.first?.minute;
  if (!c.identical && !moneyDiffers && staffA === staffB && !moved && !visitors && from !== undefined) parts.push("but the arms first differ in the city at " + clock(from));
  if (moneyDiffers && settled) {
    const where = settled.place.a.count !== settled.place.b.count || settled.place.a.sum !== settled.place.b.sum ? settled.place : settled.city;
    parts.push((c.identical ? "but " : "") + changed + " settled " + sales(where.b) + " against " + sameArm + "'s " + sales(where.a) + (where === settled.place ? " at " + place : " in the city"));
  }
  const text = parts.join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1) + " in this run.";
}

/** The window asked for and the last tick each arm reached, both inclusive. */
export function coverageText(plan: Pick<BranchPlan, "at" | "window">, c: BranchComparison): string {
  const last = (end: number): number => end - 1;
  return "Window tick " + plan.at + " to " + last(plan.at + plan.window) + ". Arm A reached tick " + last(c.coverage.a) + ", arm B tick " + last(c.coverage.b)
    + (c.coverage.complete ? ": both reached the end." : ": counts cover only tick " + plan.at + " to " + last(plan.at + c.coverage.shared) + ", the ticks both reached.");
}
