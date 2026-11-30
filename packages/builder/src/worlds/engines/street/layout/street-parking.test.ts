// @ts-nocheck
import assert from "node:assert/strict";
import { test } from "vitest";
import { canalMetropolis } from "../../../../simulation/catalog/index.ts";
import { metropolisScene, neighborhoodScene } from "../three/street-models.ts";
import { composeStreetNetwork, streetNetwork } from "./street-network.ts";
import { createStreetRouter } from "../three/street-paths.ts";
import { sampledPath } from "../../../shared/layout/street-paths-graph.ts";

const close = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < .00001);
const heading = (a, b) => Math.atan2(b[2] - a[2], b[0] - a[0]);
const aligned = (a, b) => Math.cos(a - b) > .99999;
const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));

// Perpendicular-axis projections provide an independent check on the actual occupied polygons.
function corners([x, , z], angle, length, width) {
  const dx = Math.cos(angle), dz = Math.sin(angle);
  return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([i, j]) =>
    [x + i * dx * length / 2 - j * dz * width / 2, z + i * dz * length / 2 + j * dx * width / 2]);
}
function crosses(a, b) {
  for (const polygon of [a, b]) for (let i = 0; i < 2; i++) {
    const p = polygon[i], q = polygon[i + 1], dx = p[1] - q[1], dz = q[0] - p[0];
    const project = pts => pts.map(([x, z]) => dx * x + dz * z);
    const a1 = project(a), b1 = project(b);
    if (Math.max(...a1) < Math.min(...b1) || Math.max(...b1) < Math.min(...a1)) return false;
  }
  return true;
}
function strip(edge, width) {
  const { from, to } = edge, along = Math.hypot(to[0] - from[0], to[2] - from[2]);
  return corners(from.map((v, i) => (v + to[i]) / 2), heading(from, to), along, width);
}
function trajectory(points, mode = "drive") {
  return sampledPath(points.slice(1).map((to, i) => ({
    from: points[i], to, mode, length: distance(points[i], to), surface: "parking",
  })));
}

test("every generated bay clears buildings, road lanes, crosswalks, other cars and their turning bodies", () => {
  for (const build of [metropolisScene, neighborhoodScene]) {
    const city = build(canalMetropolis(3)), network = city.streetPaths, scale = city.residentScale;
    const bays = [...network.parking.values()], footprint = s => corners(s.at, s.heading, s.length, s.width);
    assert.ok(bays.length >= 6, "enough space for several residents even in the pilot");
    const roads = network.road.edges.map(e => strip(e, 1.19 * scale));
    const rails = network.track.edges.map(e => strip(e, 1.23 * scale));
    const paths = network.walk.edges.filter(e => e.surface !== "parking-access")
      .map(e => strip(e, e.surface === "crossing" ? 1.05 : .68));
    const buildings = [...city.buildings.values()].map(b => corners([b.x, 0, b.z], 0, b.shell.width, b.shell.depth));
    const obstacles = [...roads, ...rails, ...paths, ...buildings];
    const occupied = bays.map(footprint);
    for (const [index, bay] of bays.entries()) {
      assert.ok(bay.length >= 2.44 * scale && bay.width >= 1.19 * scale);
      assert.ok(obstacles.every(p => !crosses(occupied[index], p)), "physical walls and movement surfaces remain free");
      assert.ok(occupied.every((p, j) => j === index || !crosses(occupied[index], p)), "parked bays never touch");
      for (const points of [bay.approach, bay.departure]) {
        const path = trajectory(points);
        for (let t = 0; t <= 24; t++) {
          const { at, heading } = path.at(t / 24), car = corners(at, heading, 2.44 * scale, 1.19 * scale);
          assert.ok(occupied.every((p, j) => j === index || !crosses(car, p)), "turning car clears every parked neighbor");
        }
      }
    }
  }
});

test("multiple drivers reach separate bays at a shared office and resume from the exact parked positions", () => {
  for (const build of [metropolisScene, neighborhoodScene]) {
    const city = build(canalMetropolis(3)), router = createStreetRouter(city);
    const occupied = new Set(), home = "home-alder", work = "lockside-works";
    function select(siteId, vehicleId) {
      const slot = router.parking(siteId, vehicleId, occupied);
      assert.ok(slot && !occupied.has(slot.id));
      occupied.add(slot.id);
      return slot;
    }
    const start = select(home, "my-car");
    for (const driver of ["first", "second", "third"]) select(work, driver);
    const finish = select(work, "my-car");
    for (const [from, to, a, b] of [[home, work, start, finish], [work, home, finish, start]]) {
      const path = router(from, to, "Car", { vehicleId: "my-car", fromParking: a.id, toParking: b.id });
      assert.equal(path, router(from, to, "drive", { fromParking: a, toParking: b }));
      assert.ok(close(path.at(0).at, city.places.get(from).building.entrance));
      assert.ok(close(path.at(1).at, city.places.get(to).building.entrance));
      const { start: enter, end: exit, entry, exit: parked } = path.driveRange;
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
        const car = corners(at, heading, 2.44 * city.residentScale, 1.19 * city.residentScale);
        assert.ok(neighbors.every(p => !crosses(p, car)), "a complete drive clears nearby parked cars");
      }
      for (let i = 1; i < path.legs.length; i++)
        assert.ok(close(path.legs[i - 1].to, path.legs[i].from), "no gap at any mode change");
    }
    assert.equal(router(home, work, "car", { fromParking: null, toParking: finish }), null);
    assert.equal(router(home, work, "car", { fromParking: "invented", toParking: finish }), null);
    assert.equal(router.parking(work, "late", new Set(router.parkingSpaces(work).map(s => s.id))), null);
    assert.equal(router.parking("missing-site", "car"), null);
    assert.ok(router.services.every(s => s.mode === "rail"));
  }
});

function oneWayStreet(move, site, roman = false) {
  const net = streetNetwork({ roman }), p = (x, z) => move([x, 0, z]);
  net.road.link(p(0, 0), p(34, 0), "lane");
  net.road.link(p(34, 0), p(34, -6), "lane");
  net.road.link(p(34, -6), p(0, -6), "lane");
  net.road.link(p(0, -6), p(0, 0), "lane");
  for (const [start, end] of [[0, 7], [7, 25], [25, 34]]) net.walk.link(p(start, 3), p(end, 3), "sidewalk");
  for (const [x, id] of [[7, site + "-house"], [25, site + "-office"]]) {
    const entrance = p(x, 6);
    net.walk.link(p(x, 3), entrance, "door");
    net.ports.set(id, { walk: entrance });
  }
  return net;
}
const transform = (angle, scale, dx, dy, dz) => ([x, y, z]) => [
  dx + scale * (x * Math.cos(angle) - z * Math.sin(angle)), dy + y * scale,
  dz + scale * (x * Math.sin(angle) + z * Math.cos(angle)),
];

test("an oblique custom street supplies its own bays and nested regions preserve position, size and direction", () => {
  const skew = transform(.33, 1, 3, 0, -2), net = oneWayStreet(skew, "quay", true);
  const router = createStreetRouter({ streetPaths: net });
  const slots = router.parkingSpaces("quay-house");
  assert.ok(slots.length >= 3);
  const a = router.parking("quay-house", "cart"), b = router.parking("quay-office", "cart", new Set([a.id]));
  assert.equal(a.length, 3.22);
  assert.ok(aligned(a.heading, .33));
  const trip = router("quay-house", "quay-office", "Cart", { fromParking: a, toParking: b });
  assert.ok(trip.legs.some(l => l.surface === "parking" && l.mode === "cart"));
  const county = streetNetwork(), world = streetNetwork();
  const inCounty = transform(Math.PI / 2, .8, 70, 2, 15), inWorld = transform(-.23, 1.4, -33, 4, 28);
  composeStreetNetwork(county, net, "port", inCounty);
  composeStreetNetwork(county, oneWayStreet(skew, "duplicate", true), "duplicate", inCounty);
  assert.equal(county.parking.size, slots.length, "overlapping embedded geometry cannot offer the same space twice");
  composeStreetNetwork(world, county, "valley", inWorld);
  const placed = createStreetRouter({ streetPaths: world });
  const x = placed.parking("quay-house", "cart"), y = placed.parking("quay-office", "cart", new Set([x.id]));
  assert.equal(x.id, "valley/port/" + a.id);
  assert.ok(close(x.at, inWorld(inCounty(a.at))));
  assert.ok(close([x.length, x.width], [a.length * .8 * 1.4, a.width * .8 * 1.4]));
  assert.ok(aligned(x.heading, a.heading + Math.PI / 2 - .23));
  const drive = placed("quay-house", "quay-office", "cart", { fromParking: x.id, toParking: y.id });
  assert.ok(drive.legs.some(l => l.mode === "cart" && close(l.from, x.at)));
  assert.ok(drive.legs.some(l => l.mode === "cart" && close(l.to, y.at)));
  assert.equal(placed("quay-house", "quay-office", "cart", { fromParking: a.id, toParking: y.id }), null);
});
