// The sentence a What if result opens with and its coverage line. Movement and money are both outcomes: arms that walk
// alike yet settle different sales did not run the same. Every tick named is one both arms actually reached.
import { clockTime } from "@noopolis/model";
import type { BranchComparison, BranchPlan, SalesComparison } from "../../simulation/live/index.ts";

const clock = (minute: number): string => clockTime(((Math.floor(minute) % 1440) + 1440) % 1440);
const plural = (n: number, one: string, many = one + "s"): string => n + " " + (n === 1 ? one : many);
const sales = (t: { count: number; sum: number }): string => plural(t.count, "sale") + " for " + t.sum;

/** `rainFrom`: the clock minute the arms' weather first differs, when it does. */
export function branchHeadline(c: BranchComparison, place: string, money?: SalesComparison, rainFrom?: number): string {
  if (!c.coverage.complete) return "Incomplete: the arms did not reach the end of the window, so no conclusion is drawn.";
  const settled = money && !money.faults.length ? money : undefined;
  const moneyDiffers = !!settled && (settled.place.a.count !== settled.place.b.count || settled.place.a.sum !== settled.place.b.sum
    || settled.city.a.count !== settled.city.b.count || settled.city.a.sum !== settled.city.b.sum);
  if (c.identical && !moneyDiffers && rainFrom === undefined) return "Both arms ran the same. The change made no difference here.";
  if (c.identical && !moneyDiffers) return "The same movement in both arms, but the sky differed from " + clock(rainFrom!) + " in this run.";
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
  if (!c.identical && !moneyDiffers && staffA === staffB && !moved && !visitors && c.first) parts.push("but the arms first differ in the city at " + clock(c.first.minute));
  if (moneyDiffers && settled) {
    const where = settled.place.a.count !== settled.place.b.count || settled.place.a.sum !== settled.place.b.sum ? settled.place : settled.city;
    parts.push((c.identical ? "but B settled " : "B settled ") + sales(where.b) + " against A's " + sales(where.a) + (where === settled.place ? " at " + place : " in the city"));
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
