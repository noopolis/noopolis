// The trim of a real roof that shows only close by, so the street detail (city-detail-dressing.ts) draws it and the
// house tiles stay within their vertex budget: caps along its ridges and hips, and eaves with their gutters along its
// open walls (city-roof-eaves.ts). A wall with a neighbour against it, or a twin part's taller wall over it, is not open.
import type { Point2 } from "../../../shared/layout/index.ts";
import type { Shell } from "./city-backdrop-buildings.ts";
import { PartyWalls } from "./city-backdrop-party.ts";
import { drawRidgeCaps } from "./city-backdrop-real-roofs.ts";
import { covers, heightAt, splitAtRidge } from "./city-backdrop-roof-line.ts";
import type { BackdropSink } from "./city-backdrop-sink.ts";
import { drawEaves } from "./city-roof-eaves.ts";

/** The open runs of a shell's outer walls (no neighbour against them), split where its roof line folds or steps. */
export function openRuns(shell: Shell, party: PartyWalls<Shell>, skipEdges?: ReadonlySet<number>): [Point2, Point2][] {
  const ring = shell.building.rings[0] ?? [], out: [Point2, Point2][] = [];
  const tallest = (other: Shell, at: Point2): number => heightAt(other, at[0], at[1]);
  ring.forEach((a, i) => {
    if (skipEdges && (skipEdges.has(i) || skipEdges.has((i + ring.length - 1) % ring.length) || skipEdges.has((i + 1) % ring.length))) return;
    const b = ring[(i + 1) % ring.length]!, dx = b[0] - a[0], dz = b[1] - a[1];
    for (const { from, to, neighbour, twin } of party.stretches(shell, a, b, tallest, shell.group)) {
      if (neighbour) continue;
      const points = splitAtRidge(shell, [a[0] + dx * from, a[1] + dz * from], [a[0] + dx * to, a[1] + dz * to]);
      for (let k = 0; k + 1 < points.length; k++)
        if (!twin || !covers(twin, shell, points[k]!, points[k + 1]!)) out.push([points[k]!, points[k + 1]!]);
    }
  });
  return out;
}

/** A drawer of roofed buildings' trim, their walls judged against the `around` buildings' shells. */
export function roofTrimmer(around: readonly Shell[]): (sink: BackdropSink, shell: Shell, skipEdges?: ReadonlySet<number>) => void {
  const party = new PartyWalls<Shell>();
  for (const s of around) party.add(s, s.building.rings, s.group);
  return (sink, s, skipEdges) => {
    if (!s.model || !s.covers) return;
    drawRidgeCaps(sink, s.model, s.building.rings, s.covers);
    drawEaves(sink, s.model, s.building.rings, openRuns(s, party, skipEdges), s.covers, (q) => party.touches(s, q));
  };
}
