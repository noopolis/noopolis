// The first thing that differs between a What if pair's arms, after the moment and inside the ticks both reached: who
// stood where (the comparison's first difference), the weather, a setting arm B alone applied (a credit limit), a
// payment or a wage one arm settled that the other did not, or a till balance that parts. Arms that walk alike can
// still part on the sky or on money, so "no change" is said only when none of them differs.
import { clockTime, type Payment } from "@noopolis/model";
import type { ArmSales, ArmWage, BranchTrial } from "../../simulation/live/index.ts";

/** What kind of difference it was: who stood where, the sky, a setting B alone applied or a payment one arm alone settled. */
export type ChangeKind = "movement" | "sky" | "setting" | "payment" | "wage" | "balance";
/** The earliest difference: its tick and clock minute, each kind found then with a short account, and the detail lines. */
export interface FirstChange { tick: number; minute: number; kinds: ChangeKind[]; said: string[]; lines: string[] }
interface Found { tick: number; minute: number; kind: ChangeKind; said: string; lines: string[] }

const hhmm = (minute: number): string => clockTime(((Math.floor(minute) % 1440) + 1440) % 1440);
const key = (p: Payment): string => [p.tick, p.buyer, p.place, p.amount, p.method].join(" ");
const wageKey = (w: ArmWage): string => [w.tick, w.staff, w.place, w.sum].join(" ");

/** Each item in one list and not the other, with its arm, earliest first. */
function apartOf<T extends { tick: number }>(a: T[], b: T[], keyOf: (item: T) => string): (readonly ["A" | "B", T])[] {
  const inA = new Set(a.map(keyOf)), inB = new Set(b.map(keyOf));
  return [...a.filter((x) => !inB.has(keyOf(x))).map((x) => ["A", x] as const), ...b.filter((x) => !inA.has(keyOf(x))).map((x) => ["B", x] as const)]
    .sort((x, y) => x[1].tick - y[1].tick);
}

/** A till's balance in an arm at `tick`: its last change by then, else its balance at the moment. */
const tillAt = (arm: ArmSales, till: string, tick: number): number | undefined =>
  arm.tillTrail.filter(([t, id]) => id === till && t <= tick).at(-1)?.[2] ?? arm.tills.find((t) => t.till === till)?.start;

/** The first matched reading whose weather differs between the arms, with each arm's rain then. */
export function weatherApart(trial: BranchTrial): { tick: number; minute: number; a: number; b: number } | undefined {
  const b = new Map(trial.readings.b.map((r) => [r.tick, r]));
  for (const ra of trial.readings.a) {
    const rb = b.get(ra.tick), wa = ra.needs.weather, wb = rb?.needs.weather;
    if (rb && wa && wb && (wa.rain !== wb.rain || wa.cloud !== wb.cloud)) return { tick: ra.tick, minute: ra.needs.localMinute, a: wa.rain, b: wb.rain };
  }
  return undefined;
}

/** The earliest difference inside the ticks both arms reached, with what differed then; undefined when the arms never
 *  part there. The headline reads the same answer, so the two never disagree. */
export function firstChange(trial: BranchTrial, at: number, nameOf: (id: string) => string, placeName: (id: string) => string): FirstChange | undefined {
  const c = trial.comparison, found: Found[] = [], end = at + c.coverage.shared;
  if (c.first) found.push({ tick: c.first.tick, minute: c.first.minute, kind: "movement",
    said: c.first.moved.length ? "the arms part in who stood where" : "something happened in one arm only (" + [...c.first.onlyB.map((e) => "B: " + e), ...c.first.onlyA.map((e) => "A: " + e)].slice(0, 2).join(", ") + ")", lines: [
    ...c.first.moved.slice(0, 6).map((m) => nameOf(m.person) + ": " + m.a + " in A, " + m.b + " in B"),
    ...c.first.onlyB.slice(0, 6).map((line) => "Only in B: " + line), ...c.first.onlyA.slice(0, 6).map((line) => "Only in A: " + line)] });
  const sky = weatherApart(trial);
  if (sky) found.push({ tick: sky.tick, minute: sky.minute, kind: "sky", said: "the sky differs, rain " + Math.round(sky.a * 100) + "% in A and " + Math.round(sky.b * 100) + "% in B", lines: ["The sky: rain " + Math.round(sky.a * 100) + "% in A, " + Math.round(sky.b * 100) + "% in B"] });
  const sales = trial.sales, perTick = trial.readings.a[0]?.tickMinutes;
  if (sales) {
    const minuteOf = (tick: number): number | undefined => (perTick === undefined ? undefined : c.a.fromMinute + (tick - at) * perTick);
    // A limit only one arm set: arm B's change, or arm A's when the change was applied to A.
    const limit = apartOf(sales.a.limits ?? [], sales.b.limits ?? [], (l) => l.tick + " " + l.limit)[0], limitMinute = limit && minuteOf(limit[1].tick);
    if (limit && limitMinute !== undefined) {
      const [arm, own] = limit;
      found.push({ tick: own.tick, minute: limitMinute, kind: "setting", said: arm + " alone set every credit card limit to " + own.limit + " (" + own.accounts + " accounts)",
        lines: ["Only in " + arm + ": every credit card limit set to " + own.limit + " (" + own.accounts + " accounts)"] });
    }
    const paid = apartOf(sales.a.payments, sales.b.payments, key), earliest = paid[0]?.[1];
    if (earliest) found.push({ tick: earliest.tick, minute: earliest.minute, kind: "payment", said: "a payment settled in one arm only", lines: paid.filter(([, p]) => p.tick === earliest.tick)
      .map(([arm, p]) => "Only in " + arm + ": " + nameOf(p.buyer) + " paid " + p.amount + " by " + p.method + " at " + placeName(p.place)) });
    const wages = apartOf(sales.a.wages, sales.b.wages, wageKey), wage = wages[0]?.[1], wageMinute = wage && minuteOf(wage.tick);
    if (wage && wageMinute !== undefined) {
      const then = wages.filter(([, w]) => w.tick === wage.tick);
      found.push({ tick: wage.tick, minute: wageMinute, kind: "wage", lines: then.map(([arm, w]) => "Only in " + arm + ": " + nameOf(w.staff) + " earned " + w.sum + " at " + placeName(w.place)),
        said: then.map(([arm, w]) => arm + " alone paid " + nameOf(w.staff) + " " + w.sum + " in wages").join(" and ") });
    }
    const trail = apartOf(sales.a.tillTrail.map(([tick, till, balance]) => ({ tick, till, balance })), sales.b.tillTrail.map(([tick, till, balance]) => ({ tick, till, balance })),
      (t) => t.tick + " " + t.till + " " + t.balance)[0]?.[1], trailMinute = trail && minuteOf(trail.tick);
    if (trail && trailMinute !== undefined) {
      const a = tillAt(sales.a, trail.till, trail.tick), b = tillAt(sales.b, trail.till, trail.tick), where = placeName(trail.till.replace(/^place:/, ""));
      if (a !== b) found.push({ tick: trail.tick, minute: trailMinute, kind: "balance", said: where + "'s till holds " + a + " in A and " + b + " in B",
        lines: [where + "'s till: " + a + " in A, " + b + " in B"] });
    }
  }
  const inside = found.filter((f) => f.tick >= at && f.tick < end);
  if (!inside.length) return undefined;
  const tick = Math.min(...inside.map((f) => f.tick)), then = inside.filter((f) => f.tick === tick);
  return { tick, minute: then[0]!.minute, kinds: then.map((f) => f.kind), said: then.map((f) => f.said), lines: then.flatMap((f) => f.lines) };
}

export const firstChangeTime = (change: FirstChange | undefined): string => (change ? hhmm(change.minute) : "None");
