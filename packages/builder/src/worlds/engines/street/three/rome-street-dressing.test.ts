import { expect, test } from "vitest";
import { inFootprint, type Point2 } from "../../../shared/layout/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { BackdropIndex } from "./city-backdrop-index.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import { DRESSING_DEPTH, drawRomanFronts, openShop, SILL, treadsTo } from "./rome-street-dressing.ts";

// How far a model reaches out from the wall, by its corners (x, y, z and a colour each).
const reachOf = (near: Float32Array): number => near.reduce((most, v, i) => i % 6 === 2 ? Math.max(most, v) : most, 0);

test("shops of Rome have awnings and jars in the detailed look only, clear of streets, buildings and street furniture", () => {
  const map = cityMap("rome"), index = new BackdropIndex(map, new Set(), true);
  while (!index.prepare());
  const detail = index.detail!, sink = new BackdropSink(1 << 10, "rome");
  // Three streets of plain houses: the Subura, the Oppian and the plain of Mars.
  for (const box of [[60, 160, -140, -40], [260, 360, -60, 40], [-420, -320, -220, -120]] as const)
    drawRomanFronts(sink, map, detail, index.housesIn([...box]));
  expect(sink.props.length).toBeGreaterThan(60);
  expect(sink.floats).toBe(0);
  expect(new Set(sink.props.map((p) => p.look))).toEqual(new Set(["detailed"]));
  // A handful of shared models, so a street of pieces is a few draws.
  expect(new Set(sink.props.map((p) => p.near)).size).toBeLessThan(12);
  const wrong: string[] = [];
  for (const { at: [x, , z], yaw, masonry, near } of sink.props) {
    const awning = (masonry?.length ?? 1) !== 1, out = awning ? reachOf(near) : DRESSING_DEPTH;
    const p: Point2 = [x - Math.sin(yaw) * out, z + Math.cos(yaw) * out];
    const road = detail.nearestRoad(...p, 5);
    if (road && road.distance < detail.groundHalf(road.line, ...p)) wrong.push(`${p.join(", ")} in a street`);
    if (map.buildingsNear(...p).some((b) => !b.outline && !b.hidden && inFootprint(p, b.rings))) wrong.push(`${p.join(", ")} in a building`);
    if (!awning && map.furniture.some((f) => Math.hypot(f.at[0] - p[0], f.at[1] - p[1]) < .2)) wrong.push(`${p.join(", ")} in street furniture`);
  }
  expect(wrong).toEqual([]);
}, 60_000);

test("worn blocks lead from the walk up to the thresholds that lie above it, and stop at them", () => {
  const map = cityMap("rome"), index = new BackdropIndex(map, new Set(), true);
  while (!index.prepare());
  const sink = new BackdropSink(1 << 10, "rome");
  drawRomanFronts(sink, map, index.detail!, index.housesIn([60, 160, -140, -40]));
  const steps = sink.props.filter((p) => p.masonry!.heightScale !== 1);
  expect(steps.length).toBeGreaterThan(40);
  const sills = new Set(map.buildings.map((b) => (GROUND_Y + b.base + SILL).toFixed(4)));
  for (const { at, masonry, near } of steps) {
    const rise = masonry!.heightScale!, treads = treadsTo(rise);
    expect(sills.has((at[1] + rise).toFixed(4))).toBe(true);
    expect(rise / (treads + 1)).toBeLessThan(.116);
    expect(reachOf(near)).toBeLessThan(.4);
  }
  expect([.05, .11, .2, .4, .6].map(treadsTo)).toEqual([0, 0, 1, 3, 0]);
}, 60_000);

test("long walls of courtyard houses let some rooms as shops, never all", () => {
  let open = 0;
  for (let seed = 0; seed < 100; seed++) for (let col = 0; col < 10; col++) if (openShop(seed, col, 3)) open++;
  expect(open).toBeGreaterThan(150);
  expect(open).toBeLessThan(500);
});
