// The first thing that differs between a What if pair's arms, after the moment and inside the ticks both reached: who
// stood where (the comparison's first difference), the weather, a setting arm B alone applied (a credit limit) or a
// payment one arm settled that the other did not. Arms that walk alike can still part on the sky or on money, so "no
// change" is said only when none of them differs.
import { clockTime, type Payment } from "@noopolis/model";
import type { BranchTrial } from "../../simulation/live/index.ts";

export interface FirstChange { tick: number; minute: number; lines: string[] }

const hhmm = (minute: number): string => clockTime(((Math.floor(minute) % 1440) + 1440) % 1440);
const key = (p: Payment): string => [p.tick, p.buyer, p.place, p.amount, p.method].join(" ");

/** The first matched reading whose weather differs between the arms, with each arm's rain then. */
export function weatherApart(trial: BranchTrial): { tick: number; minute: number; a: number; b: number } | undefined {
  const b = new Map(trial.readings.b.map((r) => [r.tick, r]));
  for (const ra of trial.readings.a) {
    const rb = b.get(ra.tick), wa = ra.needs.weather, wb = rb?.needs.weather;
    if (rb && wa && wb && (wa.rain !== wb.rain || wa.cloud !== wb.cloud)) return { tick: ra.tick, minute: ra.needs.localMinute, a: wa.rain, b: wb.rain };
  }
  return undefined;
}

/** The earliest difference of the three, with what differed then; undefined when the arms never part. */
export function firstChange(trial: BranchTrial, at: number, nameOf: (id: string) => string, placeName: (id: string) => string): FirstChange | undefined {
  const c = trial.comparison, found: FirstChange[] = [];
  if (c.first) found.push({ tick: c.first.tick, minute: c.first.minute, lines: [
    ...c.first.moved.slice(0, 6).map((m) => nameOf(m.person) + ": " + m.a + " in A, " + m.b + " in B"),
    ...c.first.onlyB.slice(0, 6).map((line) => "Only in B: " + line), ...c.first.onlyA.slice(0, 6).map((line) => "Only in A: " + line)] });
  const sky = weatherApart(trial);
  if (sky) found.push({ tick: sky.tick, minute: sky.minute, lines: ["The sky: rain " + Math.round(sky.a * 100) + "% in A, " + Math.round(sky.b * 100) + "% in B"] });
  const sales = trial.sales, perTick = trial.readings.a[0]?.tickMinutes;
  if (sales) {
    const shared = new Set((sales.a.limits ?? []).map((l) => l.tick + " " + l.limit));
    const own = (sales.b.limits ?? []).find((l) => !shared.has(l.tick + " " + l.limit));
    if (own && perTick !== undefined) found.push({ tick: own.tick, minute: c.a.fromMinute + (own.tick - at) * perTick,
      lines: ["Only in B: every credit card limit set to " + own.limit + " (" + own.accounts + " accounts)"] });
    const inA = new Set(sales.a.payments.map(key)), inB = new Set(sales.b.payments.map(key));
    const apart = [...sales.a.payments.filter((p) => !inB.has(key(p))).map((p) => ["A", p] as const), ...sales.b.payments.filter((p) => !inA.has(key(p))).map((p) => ["B", p] as const)]
      .sort((x, y) => x[1].tick - y[1].tick);
    const earliest = apart[0]?.[1].tick;
    if (earliest !== undefined) found.push({ tick: earliest, minute: apart[0]![1].minute, lines: apart.filter(([, p]) => p.tick === earliest)
      .map(([arm, p]) => "Only in " + arm + ": " + nameOf(p.buyer) + " paid " + p.amount + " by " + p.method + " at " + placeName(p.place)) });
  }
  const tick = Math.min(...found.map((f) => f.tick));
  if (!found.length) return undefined;
  const then = found.filter((f) => f.tick === tick);
  return { tick, minute: then[0]!.minute, lines: then.flatMap((f) => f.lines) };
}

export const firstChangeTime = (change: FirstChange | undefined): string => (change ? hhmm(change.minute) : "None");
