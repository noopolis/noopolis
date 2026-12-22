import assert from "node:assert/strict";
import { Ray, Triangle, Vector3 } from "three";
import { describe, it } from "vitest";
import { Surface } from "../../../shared/three/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { PLATFORM_OVER_TRACK, VIADUCT_TRACK_Y } from "../layout/city-map-levels.ts";
import { pointInRing, projectOnSegment } from "../layout/city-map-plane.ts";
import { BackdropSink, type Point3 } from "./city-backdrop-sink.ts";
import { columns, stationFrame } from "./berlin-friedrichstrasse.ts";
import { stationHall } from "./berlin-station-hall.ts";
import { streetDetailCeiling } from "./city-backdrop.ts";
import { cityDetail } from "./city-detail.ts";
import { DetailIndex, TILE } from "./city-detail-index.ts";
import { analyzePlatformHole, platformStairRoute } from "./city-platform-openings.ts";
import { drawDetailRails } from "./city-detail-rails.ts";

const map = cityMap("berlin"), index = new DetailIndex(map);
const platform = map.cover[3849]!;
const y = VIADUCT_TRACK_Y + PLATFORM_OVER_TRACK;
const tile = (x: number, z: number): [number, number] =>
  [Math.floor((x - index.left) / TILE), Math.floor((z - index.near) / TILE)];
const owner = tile(-303.65, -83.4);
const detail = cityDetail(() => index, streetDetailCeiling(map));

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
    let bed = false;
    for (let i = 0; i < ground.length; i += 21) {
      if (Math.floor(ground[i + 6]!) === Surface.gravel && Math.abs(ground[i + 1]! - VIADUCT_TRACK_Y + 0.197 / CITY_UNIT) < 0.001) bed = true;
      if (ground[i + 1]! < y) continue;
      const x = (ground[i]! + ground[i + 7]! + ground[i + 14]!) / 3;
      const z = (ground[i + 2]! + ground[i + 9]! + ground[i + 16]!) / 3;
      assert.ok(pointInRing([x, z], platform.rings[0]!));
      assert.ok(!platform.rings.slice(1).some(hole => pointInRing([x, z], hole)), "floor over access well");
      assert.ok(ground[i + 1]! - y < 0.01);
      materials.add(Math.floor(ground[i + 6]!));
    }
    assert.ok(bed, "missing ballast at rail height");
    assert.ok(materials.has(Surface.slabs) && materials.has(Surface.vereda), "missing stone or fluted paving");
  });

  it("spans both station roofs above the train envelope, with a clear boarding lane", () => {
    const sink = new BackdropSink(4096, map.city);
    for (const id of [3848, 3849]) {
      drawDetailRails(sink, index, { ...index.items(...owner), platforms: [map.cover[id]!], rails: [] });
    }
    const all = vertices(sink.result());
    const ridge = all.filter(([, h]) => h > VIADUCT_TRACK_Y + 10 / CITY_UNIT);
    for (const z of [-83, -71]) assert.ok(ridge.some(([x, , p]) => Math.abs(x + 309) < 4 && Math.abs(z - p) < 4));
    assert.ok(!all.some(([x, h, z]) => h > y + 0.02 && h < y + 2.8 / CITY_UNIT &&
      x > -315 && x < -307 && pointInRing([x, z], platform.rings[0]!)));
  });

  it("reads 6 from both ends of the island, with the upper stroke on the viewer's left", () => {
    const sink = new BackdropSink(4096, map.city);
    stationHall(sink, false);
    const [north, divider] = columns(-12);
    const mid = (north + divider) / 2 + 0.48;
    const sides = new Set<number>();
    for (const [x, h, z] of vertices(sink.result())) {
      const [u, v] = stationFrame([x, z]);
      const aboveCentre = (h - VIADUCT_TRACK_Y) * CITY_UNIT - 5.5;
      if (Math.abs(u + 12) > 0.04 || Math.abs(v - mid) > 0.12 || Math.abs(aboveCentre - 0.22) > 0.001) continue;
      const side = Math.sign(u + 12);
      assert.ok(side * (v - mid) > 0, "mirrored platform number");
      sides.add(side);
    }
    assert.equal(sides.size, 2);
  });

  it("keeps the shed piers outside the conductor supports along both curving tracks", () => {
    const sink = new BackdropSink(4096, map.city);
    stationHall(sink, false);
    stationHall(sink, true);
    for (const [x, h, z] of vertices(sink.result())) {
      if ((h - VIADUCT_TRACK_Y) * CITY_UNIT > 4.8) continue;
      for (const id of [372, 378]) {
        const { points } = map.rails[id]!;
        for (let i = 1; i < points.length; i++) {
          const { distance } = projectOnSegment([x, z], points[i - 1]!, points[i]!);
          assert.ok(distance * CITY_UNIT >= 1.9, `pier only ${distance * CITY_UNIT} m from rail centre on ${id}`);
        }
      }
    }
  });

  it("keeps both doorways, the rising camera and every stair exit clear of solid faces", () => {
    const sink = new BackdropSink(4096, map.city);
    for (const cell of [tile(-335, -88), owner]) drawDetailRails(sink, index, index.items(...cell));
    // Boarding and rise eyes, plus the two S7 door thresholds and standing passenger.
    const boarding = new Vector3(-306.018, 4.256, -81.309), rise = new Vector3(-306.848, 5.44, -81.451);
    const rays: { ray: Ray; length: number }[] = [];
    function check(from: Vector3, to: Vector3): void {
      rays.push({ ray: new Ray(from, to.clone().sub(from).normalize()), length: to.distanceTo(from) });
    }
    for (const [x, z] of [[-307.64, -84.96], [-310.13, -85.944], [-309.103, -84.861]] as const) {
      for (const h of [0.12, 0.9, 1.7]) check(boarding, new Vector3(x, y + h / CITY_UNIT, z));
    }
    check(rise, new Vector3(-309.103, y + 0.6, -84.861));
    for (const ring of platform.rings.slice(1)) {
      const hole = analyzePlatformHole(ring)!;
      for (const lane of [-0.34, 0.34]) {
        for (const [x, h, z] of platformStairRoute(hole, y, lane)) {
          check(new Vector3(x, h + 0.05, z), new Vector3(x, h + 2.1 / CITY_UNIT, z));
        }
      }
    }
    const raw = sink.result(), face = new Triangle(), hit = new Vector3();
    for (let i = 0; i < raw.length; i += 18) {
      face.a.fromArray(raw, i);
      face.b.fromArray(raw, i + 6);
      face.c.fromArray(raw, i + 12);
      if (Math.min(face.a.y, face.b.y, face.c.y) > 5.6 || Math.max(face.a.y, face.b.y, face.c.y) < 3) continue;
      for (const { ray, length } of rays) {
        if (ray.intersectTriangle(face.a, face.b, face.c, false, hit)) assert.ok(hit.distanceTo(ray.origin) > length);
      }
      for (const eye of [boarding, rise]) assert.ok(face.closestPointToPoint(eye, hit).distanceTo(eye) > 0.11);
    }
  });

  it("keeps the shed and approaches inside their tile bounds and the detail vertex budget", () => {
    for (const [col, row] of [tile(-335, -88), owner, tile(-275, -75)]) {
      const [left, right, near, far] = detail.box(col, row)!;
      const raw = detail.build(col, row).flats;
      assert.ok(raw.length / 6 <= 75_000, `tile ${col},${row} has ${raw.length / 6} vertices`);
      assert.ok(raw.every(Number.isFinite));
      for (const [x, h, z] of vertices(raw)) {
        assert.ok(x >= left && x <= right && z >= near && z <= far && h >= detail.floor && h <= detail.ceiling,
          `vertex ${x},${h},${z} outside tile ${col},${row}`);
      }
    }
  });

  it("provides mooring hardware and a railing on the station's Spree bank", () => {
    const near = vertices(detail.build(...tile(-333, -108)).flats).filter(([x, , z]) =>
      x > -338 && x < -330 && Math.abs(z + 115.5 + (x + 325) * 32.1 / 32.6) < 0.4);
    assert.ok(near.some(([, h]) => h > 0.4 && h < 0.51), "mooring");
    assert.ok(near.some(([, h]) => h > 0.72 && h < 0.82), "rail");
  });
});
