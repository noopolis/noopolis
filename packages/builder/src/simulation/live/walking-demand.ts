import type { PopulationSettings } from "@noopolis/model";
import type { LiveWorld } from "./live-routines.ts";

type Day = NonNullable<PopulationSettings["walkingDay"]>;

// ODiN aggregates all walking time by trip departure period, not the number outdoors.
// Apportion each bin's person-minutes by the measured weekday traffic within that bin.
// Synthetic residential estimates are not additional counters.
export function hourlyWalkers(day: Day, people: number): number[] {
  const sensors = day.streets.filter(s => !s.estimated);
  const totals = Array.from({ length: 24 }, (_, i) => sensors.reduce((sum, s) => sum + s.crossings[i]!, 0));
  const result: number[] = [];
  let from = 0;
  for (const [i, to] of [7, 9, 12, 16, 18, 24].entries()) {
    const weight = totals.slice(from, to).reduce((a, b) => a + b, 0);
    for (let h = from; h < to; h++) {
      const share = weight > 0 ? totals[h]! / weight : 1 / (to - from);
      result.push(Math.round(people * day.walkingMinutes[i]! * share / 60));
    }
    from = to;
  }
  return result;
}

export function walkingDemand(day: Day, nav: NonNullable<LiveWorld["navigation"]>, roles: Record<string, string>, people: number) {
  const nodes = nav.nodes as number[][];
  const eligible = (groups: string[]) => Object.keys(roles).filter(id => groups.includes(roles[id]!) && !id.endsWith("-riders"));
  const visits = day.streets.flatMap(({ groups, approachSeconds, line: [x, z, dx, dz], crossings }) => {
    const cohorts = eligible(groups);
    const edges: number[][] = [];
    for (const [a, b] of nav.links ?? []) {
      if (typeof a !== "number" || typeof b !== "number" || a >= b) continue;
      const p = nodes[a]!, q = nodes[b]!;
      const u = p[0]! - x, v = p[2]! - z, sx = q[0]! - p[0]!, sz = q[2]! - p[2]!;
      const start = u * dx + v * dz, span = sx * dx + sz * dz;
      if ((start >= 0) === (start + span >= 0)) continue;
      const t = -start / span;
      if (Math.abs((u + t * sx) * dz - (v + t * sz) * dx) <= 4) edges.push([a, b]);
    }
    return cohorts.length && edges.length ? [{ cohorts, edges, approach_seconds: approachSeconds ?? 0, departures: crossings, anchor: "work", stay_minutes: 25 }] : [];
  });
  const flexible = eligible(day.flexible);
  return { version: 1, walkers: hourlyWalkers(day, people),
    visits: [...visits, ...(flexible.length ? [{ cohorts: flexible, anchor: "work", stay_minutes: 20 }] : [])] };
}
