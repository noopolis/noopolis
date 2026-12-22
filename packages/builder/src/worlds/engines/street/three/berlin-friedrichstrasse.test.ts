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
import { berlinPlatformPropInstances } from "./berlin-platform-props.ts";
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

  it("keeps the slab finish and grooved strip on the island, outside each mapped opening, with no flat patches or grid gravel", () => {
    const ground = detail.build(...owner).ground!;
    const materials = new Set<number>();
    let bed = false;
    for (let i = 0; i < ground.length; i += 21) {
      const mat = Math.floor(ground[i + 6]!);
      if (Math.abs(ground[i + 1]! - (VIADUCT_TRACK_Y - 0.197 / CITY_UNIT)) < 0.002) {
        assert.notEqual(mat, Surface.gravel, "avoid pixel-grid gravel shader on close track ballast");
        if (mat === Surface.asphalt || mat === Surface.woods) bed = true;
      }
      if (ground[i + 1]! < y) continue;
      const x = (ground[i]! + ground[i + 7]! + ground[i + 14]!) / 3;
      const z = (ground[i + 2]! + ground[i + 9]! + ground[i + 16]!) / 3;
      assert.ok(pointInRing([x, z], platform.rings[0]!));
      assert.ok(!platform.rings.slice(1).some(hole => pointInRing([x, z], hole)), "floor over access well");
      assert.ok(ground[i + 1]! - y < 0.01);
      assert.notEqual(mat, Surface.plain, "avoid flat untextured plain patches on platform paving");
      assert.notEqual(mat, Surface.asphalt, "avoid blotchy asphalt squares on platform paving");
      materials.add(mat);
    }
    assert.ok(bed, "missing organic ballast at rail height");
    assert.ok(materials.has(Surface.stationSlabs) && materials.has(Surface.vereda), "missing thin-joint station slabs or fluted paving");
    assert.ok(!materials.has(Surface.ashlar) && !materials.has(Surface.slabs), "avoid oversized ashlar or wide-joint slabs on platform");
  });

  it("lights the service hatches with the platform floor instead of leaving unlit lids on it", () => {
    const corridor = (x: number, z: number): boolean => {
      const [u, v] = stationFrame([x, z]);
      return u > -12 && u < 16 && Math.abs(v - 5.2) < 0.4;
    };
    const { flats, ground } = detail.build(...owner);
    assert.ok(!vertices(flats).some(([x, h, z]) => h >= y && h < y + 0.01 && corridor(x, z)), "flat lid on the lit floor");
    let rims = 0;
    for (let i = 0; i < ground!.length; i += 7) {
      const [x, h, z, r] = ground!.subarray(i, i + 4);
      if (h! >= y && corridor(x!, z!) && Math.abs(r! - 0x88 / 255) < 0.002 && Math.floor(ground![i + 6]!) === Surface.stationSlabs) rims++;
    }
    assert.ok(rims >= 6, `expected lit flush hatch frames on GroundSink, got ${rims}`);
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
      if (Math.abs(u + 12) < 0.082 || Math.abs(u + 12) > 0.095 || Math.abs(v - mid) > 0.25 || aboveCentre < 0.08 || aboveCentre > 0.125) continue;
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

  it("frames the north glass wall with dense horizontal transoms, roof purlins and arched gable screens", () => {
    const sink = new BackdropSink(4096, map.city);
    stationHall(sink, false);
    const all = vertices(sink.result());
    const transomHeights = new Set<number>();
    let gableHigh = 0;
    for (const [x, h, z] of all) {
      const [u, v] = stationFrame([x, z]);
      const hm = (h - VIADUCT_TRACK_Y) * CITY_UNIT;
      const [north] = columns(u);
      if (u > -19 && u < -5 && Math.abs(v - north) < 0.18 && hm > 1.5 && hm < 7.3) {
        transomHeights.add(Math.round(hm * 2) / 2);
      }
      if ((Math.abs(u + 68) < 0.25 || Math.abs(u - 58) < 0.25) && hm > 5.8 && hm < 12.2 && v > north + 1 && v < 14) {
        gableHigh++;
      }
    }
    assert.ok(transomHeights.size >= 6, `expected >= 6 glazing transom rows, got ${transomHeights.size}`);
    assert.ok(gableHigh >= 24, `expected arched gable screen mullions above train clearance, got ${gableHigh}`);
  });

  it("gives the station clock a 3D drum, backlit opal face, red second hand and departure board", () => {
    const sink = new BackdropSink(4096, map.city);
    stationHall(sink, false);
    const raw = sink.result();
    const [north, divider] = columns(-12);
    const clockV = (north + divider) / 2 - 0.5;
    let minU = Infinity, maxU = -Infinity, litDial = 0, redHand = 0, board = 0;
    for (let i = 0; i < raw.length; i += 6) {
      const [u, v] = stationFrame([raw[i]!, raw[i + 2]!]);
      const hm = (raw[i + 1]! - VIADUCT_TRACK_Y) * CITY_UNIT;
      const r = raw[i + 3]!, g = raw[i + 4]!, b = raw[i + 5]!;
      if (Math.abs(u + 12) < 0.25 && Math.abs(v - clockV) < 0.45 && Math.abs(hm - 5.5) < 0.48) {
        if (u < minU) minU = u;
        if (u > maxU) maxU = u;
        if (b < -2.5 && r > 0.6 && g > 0.6) litDial++;
        if (r > 0.65 && g < 0.25 && b >= 0 && b < 0.25) redHand++;
      }
      if (Math.abs(u + 12) < 0.25 && Math.abs(v - (north + divider) / 2) < 1.2 && hm > 4.4 && hm < 5.1) board++;
    }
    assert.ok(maxU - minU >= 0.16, `clock drum depth too thin: ${(maxU - minU).toFixed(3)}m`);
    assert.ok(litDial >= 36, `expected backlit opal dial vertices, got ${litDial}`);
    assert.ok(redHand >= 6, `expected red second hand vertices, got ${redHand}`);
    assert.ok(board >= 12, `expected suspended departure indicator below clock, got ${board}`);
  });

  it("furnishes the Friedrichstrasse platform spine with benches, bins, signs, vitrines and evening lamps", () => {
    const raw = detail.build(...owner).flats;
    let spineLow = 0, spineSigns = 0, eveningCenterLamps = 0;
    for (let i = 0; i < raw.length; i += 6) {
      const [u, v] = stationFrame([raw[i]!, raw[i + 2]!]);
      const hm = (raw[i + 1]! - VIADUCT_TRACK_Y) * CITY_UNIT;
      const b = raw[i + 5]!;
      if (u > -42 && u < 42 && v > 5.5 && v < 8.5) {
        if (hm > 0.8 && hm < 2.2) spineLow++;
        if (hm > 2.6 && hm < 4.9 && b < -1) spineSigns++;
        if (hm > 8.6 && hm < 8.9 && b < -1 && b > -2.5) eveningCenterLamps++;
      }
    }
    assert.ok(spineLow >= 80, `expected platform spine stair guards and glass screens, got ${spineLow}`);
    assert.ok(spineSigns >= 12, `expected backlit overhead exit signs, got ${spineSigns}`);
    assert.ok(eveningCenterLamps >= 12, `expected center-spine evening lamps, got ${eveningCenterLamps}`);
    const props = berlinPlatformPropInstances(platform);
    assert.ok(props.filter((p) => p.id.includes("bench")).length >= 4, "expected sculpted wire-mesh benches");
    assert.ok(props.filter((p) => p.id.includes("bin")).length >= 4, "expected sculpted curved-lid bins");
    assert.ok(props.filter((p) => p.id.includes("vitrine")).length >= 2, "expected sculpted Information cases");
    assert.ok(props.filter((p) => p.id.includes("berlin-ad-")).length >= 2, "expected perforated-post ad boards");
    assert.ok(props.filter((p) => p.id.includes("berlin-track")).length >= 4, "expected stair-side track 5/6 signs");
    for (const p of props) {
      assert.ok((p.mesh?.radius ?? 0) > 0.5, `missing culling radius on ${p.id}`);
      assert.ok((p.mesh?.vertices.length ?? 0) > 200, `expected sculpted mesh on ${p.id}`);
    }
  });

  it("provides mooring hardware and a railing on the station's Spree bank", () => {
    const near = vertices(detail.build(...tile(-333, -108)).flats).filter(([x, , z]) =>
      x > -338 && x < -330 && Math.abs(z + 115.5 + (x + 325) * 32.1 / 32.6) < 0.4);
    assert.ok(near.some(([, h]) => h > 0.4 && h < 0.51), "mooring");
    assert.ok(near.some(([, h]) => h > 0.72 && h < 0.82), "rail");
  });
});
