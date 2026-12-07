import assert from "node:assert/strict";
import { test } from "vitest";
import { amsterdamGrid } from "../../../../simulation/catalog/index.ts";
import { metropolisScene, neighborhoodScene } from "./street-models.ts";
import { composeStreetNetwork, streetNetwork } from "./street-network.ts";
import { createStreetRouter } from "./street-paths.ts";
import { sampledPath } from "../../../shared/layout/street-paths-graph.ts";
import type { Point2, PathEdge, Point3, Transform } from "./street-path-types.ts";
import type { StreetParkingBay } from "./street-parking.ts";
import { must } from "../../../shared/layout/layout-test-support.ts";
import type { RouterCity } from "./street-scene.ts";

const close = (a: readonly number[], b: readonly number[]): boolean => a.every((v, i) => Math.abs(v - must(b[i])) < .00001);
const heading = (a: Point3, b: Point3): number => Math.atan2(b[2] - a[2], b[0] - a[0]);
const aligned = (a: number, b: number): boolean => Math.cos(a - b) > .99999;
const distance = (a: readonly number[], b: readonly number[]): number => Math.hypot(...a.map((v, i) => v - must(b[i])));

// Perpendicular-axis projections provide an independent check on the actual occupied polygons.
function corners([x, , z]: Point3, angle: number, length: number, width: number): Point2[] {
  const dx = Math.cos(angle), dz = Math.sin(angle);
  const signs: Point2[] = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
  return signs.map(([i, j]): Point2 =>
    [x + i * dx * length / 2 - j * dz * width / 2, z + i * dz * length / 2 + j * dx * width / 2]);
}
function crosses(a: Point2[], b: Point2[]): boolean {
  for (const polygon of [a, b]) for (let i = 0; i < 2; i++) {
    const p = must(polygon[i]), q = must(polygon[i + 1]), dx = p[1] - q[1], dz = q[0] - p[0];
    const project = (pts: Point2[]) => pts.map(([x, z]) => dx * x + dz * z);
    const a1 = project(a), b1 = project(b);
    if (Math.max(...a1) < Math.min(...b1) || Math.max(...b1) < Math.min(...a1)) return false;
  }
  return true;
}
function strip(edge: PathEdge, width: number): Point2[] {
  const { from, to } = edge, along = Math.hypot(to[0] - from[0], to[2] - from[2]);
  return corners(from.map((v, i) => (v + must(to[i])) / 2) as Point3, heading(from, to), along, width);
}
function trajectory(points: Point3[], mode = "drive") {
  return must(sampledPath(points.slice(1).map((to, i) => ({
    from: must(points[i]), to, mode, length: distance(must(points[i]), to), surface: "parking",
  }))));
}

test("every generated bay clears buildings, road lanes, crosswalks, other cars and their turning bodies", () => {
  for (const build of [metropolisScene, neighborhoodScene]) {
    const city = build(amsterdamGrid(3, { layout: "metropolis" })), network = city.streetPaths, scale = must(city.residentScale);
    const bays = [...network.parking.values()], footprint = (s: StreetParkingBay) => corners(s.at, s.heading, s.length, s.width);
    assert.ok(bays.length >= 6, "enough space for several residents even in the pilot");
    const roads = network.road.edges.map(e => strip(e, 1.19 * scale));
    const rails = network.track.edges.map(e => strip(e, 1.23 * scale));
    const paths = network.walk.edges.filter(e => e.surface !== "parking-access")
      .map(e => strip(e, e.surface === "crossing" ? 1.05 : .68));
    const buildings = [...city.buildings.values()].map(b => corners([b.x, 0, b.z], 0, b.shell.width, b.shell.depth));
    const obstacles = [...roads, ...rails, ...paths, ...buildings];
    const occupied = bays.map(footprint);
    for (const [index, bay] of bays.entries()) {
      const [minLength, minWidth] = bay.kind === "bicycle" ? [1.72 * scale, 0.62 * scale] : [2.44 * scale, 1.19 * scale];
      assert.ok(bay.length >= minLength && bay.width >= minWidth);
      assert.ok(obstacles.every(p => !crosses(must(occupied[index]), p)), "physical walls and movement surfaces remain free");
      assert.ok(occupied.every((p, j) => j === index || !crosses(must(occupied[index]), p)), "parked bays never touch");
      for (const points of [bay.approach, bay.departure]) {
        const path = trajectory(points, bay.kind === "bicycle" ? "cycle" : "drive");
        for (let t = 0; t <= 24; t++) {
          const { at, heading } = path.at(t / 24), vehicle = corners(at, heading, minLength, minWidth);
          assert.ok(occupied.every((p, j) => j === index || !crosses(vehicle, p)), "turning vehicle clears every parked neighbor");
        }
      }
    }
  }
});

test("multiple drivers reach separate bays at a shared office and resume from the exact parked positions", () => {
  for (const build of [metropolisScene, neighborhoodScene]) {
    const city = build(amsterdamGrid(3, { layout: "metropolis" })), router = createStreetRouter(city);
    const occupied = new Set<string>(), home = "home-de-vries", work = "zeedijk-press";
    function select(siteId: string, vehicleId: string): StreetParkingBay {
      const slot = router.parking(siteId, vehicleId, occupied);
      assert.ok(slot && !occupied.has(slot.id));
      occupied.add(slot.id);
      return slot;
    }
    const start = select(home, "my-car");
    for (const driver of ["first", "second", "third"]) select(work, driver);
    const finish = select(work, "my-car");
    const trips: [string, string, StreetParkingBay, StreetParkingBay][] = [[home, work, start, finish], [work, home, finish, start]];
    for (const [from, to, a, b] of trips) {
      const path = must(router(from, to, "Car", { vehicleId: "my-car", fromParking: a.id, toParking: b.id }));
      assert.equal(path, router(from, to, "drive", { fromParking: a, toParking: b }));
      assert.ok(close(path.at(0).at, must(must(city.places).get(from)).building.entrance));
      assert.ok(close(path.at(1).at, must(must(city.places).get(to)).building.entrance));
      const { start: enter, end: exit, entry, exit: parked } = must(path.driveRange);
      assert.ok(enter > 0 && exit < path.length);
      assert.ok(close(entry.at, a.at) && close(parked.at, b.at));
      assert.ok(aligned(entry.heading, a.heading) && aligned(parked.heading, b.heading));
      assert.ok(path.legs.some(l => l.surface === "parking-access" && close(l.to, a.at)));
      assert.ok(path.legs.some(l => l.surface === "parking-access" && close(l.from, b.at)));
      const road = city.streetPaths.road.edges.filter(e => e.surface === "lane");
      assert.ok(road.some(e => close(e.from, a.leave) && aligned(heading(e.from, e.to), a.heading)));
      assert.ok(road.some(e => close(e.to, b.enter) && aligned(heading(e.from, e.to), b.heading)));
      const neighbors = [...city.streetPaths.parking.values()].filter(s => s !== a && s !== b)
        .map(s => corners(s.at, s.heading, s.length, s.width));
      for (let d = enter; d < exit; d += .22) {
        const { at, heading } = path.atDistance(d + .00001);
        const car = corners(at, heading, 2.44 * must(city.residentScale), 1.19 * must(city.residentScale));
        assert.ok(neighbors.every(p => !crosses(p, car)), "a complete drive clears nearby parked cars");
      }
      for (let i = 1; i < path.legs.length; i++)
        assert.ok(close(must(path.legs[i - 1]).to, must(path.legs[i]).from), "no gap at any mode change");
    }
    assert.equal(router(home, work, "car", { fromParking: null, toParking: finish }), null);
    assert.equal(router(home, work, "car", { fromParking: "invented", toParking: finish }), null);
    assert.equal(router.parking(work, "late", new Set(router.parkingSpaces(work).map(s => s.id))), null);
    assert.equal(router.parking("missing-site", "car"), null);
    assert.ok(router.services.every(s => s.mode === "rail"));
  }
});

function oneWayStreet(move: Transform, site: string, roman = false) {
  const net = streetNetwork({ roman }), p = (x: number, z: number): Point3 => move([x, 0, z]);
  net.road.link(p(0, 0), p(34, 0), "lane");
  net.road.link(p(34, 0), p(34, -6), "lane");
  net.road.link(p(34, -6), p(0, -6), "lane");
  net.road.link(p(0, -6), p(0, 0), "lane");
  const spans: [number, number][] = [[0, 7], [7, 25], [25, 34]];
  for (const [start, end] of spans) net.walk.link(p(start, 3), p(end, 3), "sidewalk");
  const doors: [number, string][] = [[7, site + "-house"], [25, site + "-office"]];
  for (const [x, id] of doors) {
    const entrance = p(x, 6);
    net.walk.link(p(x, 3), entrance, "door");
    net.ports.set(id, { walk: entrance });
  }
  return net;
}
const transform = (angle: number, scale: number, dx: number, dy: number, dz: number): Transform => ([x, y, z]) => [
  dx + scale * (x * Math.cos(angle) - z * Math.sin(angle)), dy + y * scale,
  dz + scale * (x * Math.sin(angle) + z * Math.cos(angle)),
];

test("an oblique custom street supplies its own bays and nested regions preserve position, size and direction", () => {
  const skew = transform(.33, 1, 3, 0, -2), net = oneWayStreet(skew, "quay", true);
  const router = createStreetRouter({ streetPaths: net } as RouterCity);
  const slots = router.parkingSpaces("quay-house");
  assert.ok(slots.length >= 3);
  const a = must(router.parking("quay-house", "cart")), b = must(router.parking("quay-office", "cart", new Set([a.id])));
  assert.equal(a.length, 3.22);
  assert.ok(aligned(a.heading, .33));
  const trip = must(router("quay-house", "quay-office", "Cart", { fromParking: a, toParking: b }));
  assert.ok(trip.legs.some(l => l.surface === "parking" && l.mode === "cart"));
  const county = streetNetwork(), world = streetNetwork();
  const inCounty = transform(Math.PI / 2, .8, 70, 2, 15), inWorld = transform(-.23, 1.4, -33, 4, 28);
  composeStreetNetwork(county, net, "port", inCounty);
  composeStreetNetwork(county, oneWayStreet(skew, "duplicate", true), "duplicate", inCounty);
  assert.equal(county.parking.size, slots.length, "overlapping embedded geometry cannot offer the same space twice");
  composeStreetNetwork(world, county, "valley", inWorld);
  const placed = createStreetRouter({ streetPaths: world } as RouterCity);
  const x = must(placed.parking("quay-house", "cart")), y = must(placed.parking("quay-office", "cart", new Set([x.id])));
  assert.equal(x.id, "valley/port/" + a.id);
  assert.ok(close(x.at, inWorld(inCounty(a.at))));
  assert.ok(close([x.length, x.width], [a.length * .8 * 1.4, a.width * .8 * 1.4]));
  assert.ok(aligned(x.heading, a.heading + Math.PI / 2 - .23));
  const drive = must(placed("quay-house", "quay-office", "cart", { fromParking: x.id, toParking: y.id }));
  assert.ok(drive.legs.some(l => l.mode === "cart" && close(l.from, x.at)));
  assert.ok(drive.legs.some(l => l.mode === "cart" && close(l.to, y.at)));
  assert.equal(placed("quay-house", "quay-office", "cart", { fromParking: a.id, toParking: y.id }), null);
});

test("bicycle bays are grouped into shared off-street multi-bike racks with one continuous pad and evenly spaced hoops", () => {
  for (const build of [metropolisScene, neighborhoodScene]) {
    const city = build(amsterdamGrid(3, { layout: "metropolis" })), network = city.streetPaths, scale = must(city.residentScale);
    const bikes = [...network.parking.values()].filter(s => s.kind === "bicycle");
    assert.ok(bikes.length >= 3, "off-street multi-bike rack stalls are available");
    const carriageways: Point2[][] = [];
    for (const section of network.roads) {
      for (let i = 1; i < section.points.length; i++) {
        const from = must(section.points[i - 1]), to = must(section.points[i]);
        carriageways.push(strip({ from, to, surface: "road", length: distance(from, to) }, section.halfWidth * 2));
      }
    }
    const paths = network.walk.edges.filter(e => e.surface !== "parking-access")
      .map(e => strip(e, e.surface === "crossing" ? 1.05 : .68));
    const racks = new Map<string, StreetParkingBay[]>();
    for (const bay of bikes) {
      assert.ok(bay.rack, "every bicycle bay belongs to a named shared rack");
      const group = racks.get(bay.rack) ?? [];
      group.push(bay);
      racks.set(bay.rack, group);
      const footprint = corners(bay.at, bay.heading, bay.length, bay.width);
      assert.ok(carriageways.every(road => !crosses(footprint, road)), "bicycle rack sits off the asphalt carriageway");
      assert.ok(paths.every(walk => !crosses(footprint, walk)), "bicycle rack clears pedestrian walkways");
      assert.ok(Math.abs(bay.at[1] - bay.foot[1]) < .01, "bicycle rack sits at raised sidewalk pad elevation");
      assert.ok(bay.at[1] > bay.enter[1], "bicycle rack sits above the car street");
    }
    assert.ok(racks.size >= 1, "at least one multi-bike rack corral is placed");
    for (const stalls of racks.values()) {
      assert.ok(stalls.length >= 3 && stalls.length <= 5, "each rack groups 3 to 5 side-by-side stalls");
      const ref = must(stalls[0]);
      const dx = Math.cos(ref.heading), dz = Math.sin(ref.heading), sx = -dz, sz = dx;
      const sides = stalls.map(b => {
        assert.ok(aligned(b.heading, ref.heading), "stalls in a rack face the same direction");
        return (b.at[0] - ref.at[0]) * sx + (b.at[2] - ref.at[2]) * sz;
      }).sort((a, b) => a - b);
      for (let i = 1; i < sides.length; i++) {
        const pitch = must(sides[i]) - must(sides[i - 1]);
        assert.ok(pitch >= .72 * scale && pitch <= .9 * scale, "adjacent stalls sit side-by-side at realistic rack pitch");
      }
      const minSide = must(sides[0]), maxSide = must(sides.at(-1)), midSide = (minSide + maxSide) / 2;
      const pitch = (maxSide - minSide) / (stalls.length - 1);
      const rowWidth = (maxSide - minSide) + pitch;
      const cx = ref.at[0] + sx * midSide, cz = ref.at[2] + sz * midSide, cy = ref.at[1];
      const rackFaces = city.mesh.faces.filter(face => {
        const fx = face.points.reduce((sum, p) => sum + must(p[0]), 0) / face.points.length;
        const fz = face.points.reduce((sum, p) => sum + must(p[2]), 0) / face.points.length;
        const along = Math.abs((fx - cx) * dx + (fz - cz) * dz);
        const side = Math.abs((fx - cx) * sx + (fz - cz) * sz);
        return along <= ref.length / 2 + .2 * scale && side <= rowWidth / 2 + .22 * scale;
      });
      // One continuous stone/concrete pad spans every stall in the rack.
      const padFaces = rackFaces.filter(f => {
        const ys = f.points.map(p => must(p[1]));
        if (!(Math.min(...ys) < cy && Math.max(...ys) > cy - .06 * scale)) return false;
        const proj = f.points.map(p => (must(p[0]) - cx) * sx + (must(p[2]) - cz) * sz);
        return Math.max(...proj) - Math.min(...proj) >= rowWidth;
      });
      assert.ok(padFaces.length >= 1, "renders one continuous stone pad spanning the full multi-bike rack");
      // Evenly spaced raised metallic inverted-U hoops flank and separate every stall.
      const hoopTopSides = rackFaces
        .filter(f => f.points.every(p => Math.abs(must(p[1]) - (cy + .676 * scale)) < .01 * scale))
        .map(f => {
          const fx = f.points.reduce((sum, p) => sum + must(p[0]), 0) / f.points.length;
          const fz = f.points.reduce((sum, p) => sum + must(p[2]), 0) / f.points.length;
          return Math.round(((fx - cx) * sx + (fz - cz) * sz) * 100) / 100;
        });
      const distinctHoops = [...new Set(hoopTopSides)].sort((a, b) => a - b);
      assert.equal(distinctHoops.length, stalls.length + 1, "renders one evenly spaced Sheffield hoop per side/divider");
      for (let i = 1; i < distinctHoops.length; i++) {
        const hoopGap = must(distinctHoops[i]) - must(distinctHoops[i - 1]);
        assert.ok(Math.abs(hoopGap - pitch) < .05 * scale, "hoops are evenly spaced at the stall pitch");
      }
      // Every bicycle stall must pull straight out past its neighbors before the Bezier turn starts.
      const minLength = 1.72 * scale;
      for (const stall of stalls) {
        const dep = trajectory(stall.departure, "cycle");
        const firstCurve = dep.legs.find(leg => leg.curve);
        assert.ok(firstCurve, "bicycle departure includes a turn onto the lane");
        const pullOut = (firstCurve.from[0] - stall.at[0]) * dx + (firstCurve.from[2] - stall.at[2]) * dz;
        assert.ok(pullOut >= minLength, `bicycle turn starts before clearing rack neighbors (${pullOut.toFixed(3)} < ${minLength.toFixed(3)})`);
        const app = trajectory(stall.approach, "cycle");
        const lastCurve = app.legs.findLast(leg => leg.curve);
        assert.ok(lastCurve, "bicycle approach includes a turn off the lane");
        const pullIn = (lastCurve.to[0] - stall.at[0]) * dx + (lastCurve.to[2] - stall.at[2]) * dz;
        assert.ok(pullIn >= minLength, `bicycle entry turn ends before clearing rack neighbors (${pullIn.toFixed(3)} < ${minLength.toFixed(3)})`);
      }
    }
  }
});
