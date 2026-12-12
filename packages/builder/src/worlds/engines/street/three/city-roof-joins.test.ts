// Where two real roofs meet: no roof reaches over its neighbour's ground (only an eave over open ground passes its
// walls), and between neighbours of different heights a wall closes the step from the lower roof line to the higher.
import assert from "node:assert/strict";
import { test } from "vitest";
import { inFootprint, type Point2 } from "../../../shared/layout/index.ts";
import { projectOnSegment } from "../layout/city-map-plane.ts";
import { cityMap, type MapBuilding } from "../layout/city-map-data.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { roofHeight } from "../layout/city-map-roof-model.ts";
import { drawBuildings, shellOf } from "./city-backdrop-buildings.ts";
import { BackdropSink, FacadeSink } from "./city-backdrop-sink.ts";
import { EAVE } from "./city-roof-eaves.ts";
import { roofTrimmer } from "./city-roof-trim.ts";
import type { TileSpan } from "../../../shared/three/index.ts";

const map = cityMap("amsterdam");
// The canal houses round the Herengracht's bend: old, deep and joined wall to wall.
const inBox = (b: MapBuilding, [x0, x1, z0, z1]: readonly number[]): boolean =>
  !b.hidden && b.outline !== true && b.centre[0] > x0! && b.centre[0] < x1! && b.centre[1] > z0! && b.centre[1] < z1!;
const owned = map.buildings.filter((b) => inBox(b, [-300, -230, 290, 360]) && b.rings[0]!.length >= 3);
const around = map.buildings.filter((b) => inBox(b, [-310, -220, 280, 370]) && b.rings[0]!.length >= 3);
const outlineOf = (b: MapBuilding): MapBuilding | undefined => b.partOf === undefined ? undefined : map.buildings[b.partOf];
const sink = new BackdropSink(), facades = new FacadeSink(), spans = new Map<number, TileSpan>();
drawBuildings(sink, { facades, red: new Map(), spans }, owned, around, outlineOf, {}, map);
const walls = facades.result();
const roofed = owned.filter((b) => b.roofModel && spans.has(b.index));
// Each roof's trim as the street detail draws it, after its roof, so one span holds both.
const trimmed = new BackdropSink(), trim = roofTrimmer(around.map((b) => shellOf(b, outlineOf(b) ?? b)));
const roofs = sink.result(), spansOf = new Map<number, [number, number]>();
for (const b of roofed) {
  const [from, to] = spans.get(b.index)!, start = trimmed.floats / 6;
  const [into, at] = trimmed.room((to - from) * 6);
  into.set(roofs.subarray(from * 6, to * 6), at);
  trim(trimmed, shellOf(b, outlineOf(b) ?? b));
  spansOf.set(b.index, [start, trimmed.floats / 6]);
}
const flats = trimmed.result();

// How far inside a footprint a point lies (0 outside it).
function depthIn(b: MapBuilding, p: Point2): number {
  if (!inFootprint(p, b.rings)) return 0;
  return Math.min(...b.rings.flatMap((ring) => ring.map((a, i) => projectOnSegment(p, a, ring[(i + 1) % ring.length]!).distance)));
}
const distanceTo = (b: MapBuilding, p: Point2): number => inFootprint(p, b.rings) ? 0
  : Math.min(...b.rings.flatMap((ring) => ring.map((a, i) => projectOnSegment(p, a, ring[(i + 1) % ring.length]!).distance)));

test("a real roof stays over its own ground, and only an eave passes its walls", () => {
  assert.ok(roofed.length >= 60, `${roofed.length} roofs`);
  const over: string[] = [];
  for (const b of roofed) {
    const [from, to] = spansOf.get(b.index)!, others = around.filter((o) => o !== b && Math.abs(o.centre[0] - b.centre[0]) < 30 && Math.abs(o.centre[1] - b.centre[1]) < 30);
    for (let v = from; v < to; v++) {
      const p: Point2 = [flats[v * 6]!, flats[v * 6 + 2]!];
      const past = distanceTo(b, p);
      if (past > EAVE + 0.06) over.push(`#${b.index} reaches ${past.toFixed(2)} past its walls`);
      // Mapped footprints may overlap by a sliver; what the roof adds past its own walls must stay off the neighbour's.
      const under = past > 0.005 ? others.find((o) => depthIn(o, p) > 0.02) : undefined;
      if (under) over.push(`#${b.index} reaches ${depthIn(under, p).toFixed(2)} over #${under.index}`);
    }
  }
  assert.deepEqual([...new Set(over)].slice(0, 12), []);
});

test("a wall closes the step between neighbouring roofs of different heights", () => {
  // Each wall quad of a building: its foot from p to r and its top and bottom at either end.
  const quads = new Map<number, { p: Point2; r: Point2; lo: [number, number]; hi: [number, number] }[]>();
  for (const b of roofed) {
    const [, , from, to] = spans.get(b.index)!, list = [];
    for (let v = from; v + 5 < to; v += 6) {
      const at = (k: number): [number, number, number] => [walls[(v + k) * 10]!, walls[(v + k) * 10 + 1]!, walls[(v + k) * 10 + 2]!];
      const [p0, r0, r1, , , p1] = [0, 1, 2, 3, 4, 5].map(at) as [number, number, number][];
      list.push({ p: [p0![0], p0![2]] as Point2, r: [r0![0], r0![2]] as Point2, lo: [p0![1], r0![1]] as [number, number], hi: [p1![1], r1![1]] as [number, number] });
    }
    quads.set(b.index, list);
  }
  const covered = (b: MapBuilding, q: Point2): [number, number][] => (quads.get(b.index) ?? []).flatMap(({ p, r, lo, hi }) => {
    const { distance, t } = projectOnSegment(q, p, r);
    return distance < 0.01 ? [[lo[0] + (lo[1] - lo[0]) * t, hi[0] + (hi[1] - hi[0]) * t] as [number, number]] : [];
  });
  const open: string[] = [];
  let steps = 0;
  for (const a of roofed) for (const b of roofed) {
    if (a.index >= b.index || Math.abs(a.centre[0] - b.centre[0]) > 25 || Math.abs(a.centre[1] - b.centre[1]) > 25) continue;
    // Points on a's walls that lie on b's walls too.
    for (const ring of a.rings) ring.forEach((s, i) => {
      const e = ring[(i + 1) % ring.length]!, length = Math.hypot(e[0] - s[0], e[1] - s[1]);
      for (let d = 0.15; d < length - 0.15; d += 0.25) {
        const q: Point2 = [s[0] + (e[0] - s[0]) * d / length, s[1] + (e[1] - s[1]) * d / length];
        if (distanceTo(b, q) > 0.005 || depthIn(b, q) > 0.005) continue;
        const ha = GROUND_Y + roofHeight(a.roofModel!, q[0], q[1]), hb = GROUND_Y + roofHeight(b.roofModel!, q[0], q[1]);
        const [lo, hi] = [Math.min(ha, hb), Math.max(ha, hb)];
        if (hi - lo < 0.1) continue;
        steps++;
        const spans = [...covered(a, q), ...covered(b, q)].sort((x, y) => x[0] - y[0]);
        let reach = lo + 0.03;
        for (const [l, h] of spans) if (l <= reach) reach = Math.max(reach, h);
        if (reach < hi - 0.03) open.push(`#${a.index}/#${b.index} at ${q.map((v) => v.toFixed(1))} open from ${reach.toFixed(2)} to ${hi.toFixed(2)}`);
      }
    });
  }
  assert.ok(steps >= 100, `${steps} steps`);
  assert.deepEqual(open.slice(0, 12), []);
});
