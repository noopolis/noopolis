import { expect, test } from "vitest";
import { inFootprint, type Point2 } from "../../../shared/layout/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { BackdropIndex } from "./city-backdrop-index.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import { DRESSING_DEPTH, drawRomanFronts, openShop } from "./rome-street-dressing.ts";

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
  for (const { at: [x, , z], yaw, masonry } of sink.props) {
    const awning = (masonry?.length ?? 1) < 1 || (masonry?.length ?? 1) > 1, out = awning ? .36 : DRESSING_DEPTH;
    const p: Point2 = [x - Math.sin(yaw) * out, z + Math.cos(yaw) * out];
    const road = detail.nearestRoad(...p, 5);
    if (road && road.distance < detail.groundHalf(road.line, ...p)) wrong.push(`${p.join(", ")} in a street`);
    if (map.buildingsNear(...p).some((b) => !b.outline && !b.hidden && inFootprint(p, b.rings))) wrong.push(`${p.join(", ")} in a building`);
    if (!awning && map.furniture.some((f) => Math.hypot(f.at[0] - p[0], f.at[1] - p[1]) < .2)) wrong.push(`${p.join(", ")} in street furniture`);
  }
  expect(wrong).toEqual([]);
}, 60_000);

test("long walls of courtyard houses let some rooms as shops, never all", () => {
  let open = 0;
  for (let seed = 0; seed < 100; seed++) for (let col = 0; col < 10; col++) if (openShop(seed, col, 3)) open++;
  expect(open).toBeGreaterThan(150);
  expect(open).toBeLessThan(500);
});
