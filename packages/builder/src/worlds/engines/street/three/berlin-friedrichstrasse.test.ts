import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { Surface } from "../../../shared/three/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { PLATFORM_OVER_TRACK, VIADUCT_TRACK_Y } from "../layout/city-map-levels.ts";
import { pointInRing } from "../layout/city-map-plane.ts";
import { BackdropSink, type Point3 } from "./city-backdrop-sink.ts";
import { cityDetail } from "./city-detail.ts";
import { DetailIndex, TILE } from "./city-detail-index.ts";
import { drawDetailRails } from "./city-detail-rails.ts";

const map = cityMap("berlin"), index = new DetailIndex(map);
const platform = map.cover[3849]!;
const y = VIADUCT_TRACK_Y + PLATFORM_OVER_TRACK;
const tile = (x: number, z: number): [number, number] =>
  [Math.floor((x - index.left) / TILE), Math.floor((z - index.near) / TILE)];
const owner = tile(-303.65, -83.4);
const detail = cityDetail(() => index);

function vertices(raw: Float32Array): Point3[] {
  const out: Point3[] = [];
  for (let i = 0; i < raw.length; i += 6) out.push([raw[i]!, raw[i + 1]!, raw[i + 2]!]);
  return out;
}

// Choose only the mapped rail, independent of neighbouring overhead spans.
function track(id: number): Point3[] {
  const sink = new BackdropSink(4096, map.city);
  const line = index.railMapIndices.indexOf(id);
  const segments = index.railLines[line]!.points.slice(1).map((_, i) => i);
  drawDetailRails(sink, index, { ...index.items(...owner), platforms: [], rails: [{ line, segments }] });
  return vertices(sink.result());
}

describe("Friedrichstraße Stadtbahn", () => {
  it("uses side contact on both S-Bahn tracks, keeping overhead contact on the regional pair", () => {
    for (const id of [378, 372]) {
      const rail = track(id);
      assert.ok(!rail.some(([, h]) => h > VIADUCT_TRACK_Y + 0.4), "wire or mast on the S-Bahn");
      const cover = rail.filter(([, h]) => h > VIADUCT_TRACK_Y + 0.08 && h < VIADUCT_TRACK_Y + 0.18);
      assert.ok(cover.length > 10, "missing conductor cover");
    }
    for (const id of [380, 382]) {
      assert.ok(track(id).some(([, h]) => Math.abs((h - VIADUCT_TRACK_Y) * CITY_UNIT - 5.5) < 0.05));
    }
  });

  it("puts rail seats between the 600 mm sleepers and rail heads, outside the running face", () => {
    const seats = track(378).filter(([x, h, z]) => {
      const v = ((z + 86) * 0.944 - (x + 308.7) * 0.329) * CITY_UNIT;
      const drop = (VIADUCT_TRACK_Y - h) * CITY_UNIT;
      return x > -322 && x < -309 && Math.abs(Math.abs(v) - 0.718) < 0.2 && drop > 0.05 && drop < 0.16;
    });
    assert.ok(seats.length > 200, "bare rail webs");
  });

  it("keeps the slab finish and grooved strip on the island, outside each mapped opening", () => {
    const ground = detail.build(...owner).ground!;
    const materials = new Set<number>();
    for (let i = 0; i < ground.length; i += 21) {
      if (ground[i + 1]! < y) continue;
      const x = (ground[i]! + ground[i + 7]! + ground[i + 14]!) / 3;
      const z = (ground[i + 2]! + ground[i + 9]! + ground[i + 16]!) / 3;
      assert.ok(pointInRing([x, z], platform.rings[0]!));
      assert.ok(!platform.rings.slice(1).some(hole => pointInRing([x, z], hole)), "floor over access well");
      assert.ok(ground[i + 1]! - y < 0.01);
      materials.add(Math.floor(ground[i + 6]!));
    }
    assert.ok(materials.has(Surface.slabs) && materials.has(Surface.vereda), "missing stone or fluted paving");
  });

  it("spans both station roofs above the train envelope, with a clear boarding lane", () => {
    const sink = new BackdropSink(4096, map.city);
    drawDetailRails(sink, index, { ...index.items(...owner), platforms: [platform], rails: [] });
    const all = vertices(sink.result());
    const ridge = all.filter(([, h]) => h > VIADUCT_TRACK_Y + 10 / CITY_UNIT);
    for (const z of [-83, -71]) assert.ok(ridge.some(([x, , p]) => Math.abs(x + 309) < 4 && Math.abs(z - p) < 4));
    assert.ok(!all.some(([x, h, z]) => h > y + 0.02 && h < y + 2.8 / CITY_UNIT &&
      x > -315 && x < -307 && pointInRing([x, z], platform.rings[0]!)));
  });
});
