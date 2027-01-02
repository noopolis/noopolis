import type { fixtureOverlap } from "./fixture-overlap.ts";

export function fixtureTimeline<T>(fixtures: ReturnType<typeof fixtureOverlap>, step: number | undefined,
  pair: (event: { earlier: number; t: number }, label: string) => T) {
  return [
    ...fixtures.changes.repeated.map(r => pair(r, r.first + (r.action === "close" ? " closed" : " opened") + " the " + r.prop
      + " · " + r.agent + " repeated the change without an opposite change recorded in between")),
    ...fixtures.overlaps.map(r => pair({ earlier: r.t, t: Math.max(r.t, r.until - (step ?? 1)) },
      r.first + " · " + r.firstTask + " and " + r.second + " · " + r.secondTask + " · " + r.seconds + "s overlap"
      + (r.tool ? " · " + r.tool + " tool IDs" : "") + (r.material ? " · " + r.material + " material IDs" : "")
      + (r.jointSec === null ? " · no timed frames" : " · both visible doing the work for " + r.jointSec + "s"))),
  ];
}
