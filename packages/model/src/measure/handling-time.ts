import type { BehaviorTrace } from "./behavior-types.ts";

export type Placement = { t: number; agent: string; item: string; kind: "take" | "put" };

/** Group records per actor at whole-second resolution. A batch of groceries can
 * move together. The number of rows is not a count of separate hand motions. */
export function handlingTimes<T extends Placement>(events: readonly T[]) {
  const bins = new Map<string, T[]>();
  for (const e of events) {
    const key = JSON.stringify([e.agent, Math.floor(e.t)]);
    const bucket = bins.get(key) ?? [];
    bucket.push(e);
    bins.set(key, bucket);
  }
  const histogram: Record<string, number> = {};
  const groups = [];
  for (const bucket of bins.values()) {
    const n = String(bucket.length);
    histogram[n] = (histogram[n] ?? 0) + 1;
    if (bucket.length < 2) continue;
    const takes = new Set(bucket.filter(e => e.kind === "take").map(e => e.item));
    const puts = new Set(bucket.filter(e => e.kind === "put").map(e => e.item));
    groups.push({ bucket, mixed: !!takes.size && !!puts.size,
      sameLabel: [...takes].some(item => !!item && puts.has(item)) });
  }
  return { events: events.length, bins: bins.size, histogram, groups };
}

export function handlingEvidence(trace: BehaviorTrace) {
  const rows = (trace.transfers ?? []).flatMap(e => e.kind === "hand" ? [] : [{
    ...e, kind: e.kind === "take" ? "take" as const : "put" as const,
  }]);
  const { events, bins, histogram, groups } = handlingTimes(rows);
  return { events, bins, histogram, resolutionSec: trace.simSecondsPerTick ?? null,
    groups: groups.flatMap(({ bucket, mixed, sameLabel }) => {
      const first = bucket[0], last = bucket.at(-1);
      if (!first || !last) return [];
      const surfaces = new Set(bucket.filter(e => !e.from && e.spot).map(e => e.place + "/" + e.spot));
      const sameObject = bucket.some(e => e.kind === "take" && e.itemId && bucket.some(b => b.kind === "put" && b.itemId === e.itemId));
      return [{ earlier: first.t, t: last.t, clock: first.clock, agent: first.agent, mixed, sameLabel, sameObject, surfaces: [...surfaces],
        moves: bucket.map(({ item, kind, spot, from }) => ({ item, kind, spot, from })) }];
    }) };
}
