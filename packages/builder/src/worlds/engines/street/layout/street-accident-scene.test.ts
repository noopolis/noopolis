import assert from "node:assert/strict";
import { test } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import type { ThroughFlow } from "../../../core/index.ts";
import { visibleFlowVehicles } from "./street-traffic-routes.ts";
import { roadDrivers } from "./street-car-following.ts";
import { isCrashTouch } from "./street-box-overlap.ts";
import { crashPieces, pieceSweepState } from "../../../shared/layout/index.ts";
import { PEOPLE_SCALE } from "./city-map-levels.ts";
import { bystanders } from "./street-accident-bystanders.ts";
import { readMotion, recordMotion } from "./street-accident-record.ts";
import { streetAccidents } from "./street-accidents.ts";
import { accidentScene, clearOfAccident, passingTraffic } from "./street-accident-scene.ts";
import { rearTransitLimit } from "./street-accident-clearance.ts";
import { prepareAccidentView, appendRoadTrafficPoses, buildSessionRoadTraffic, roadClock } from "./street-traffic-placement.ts";

const points = Array.from({ length: 60 }, (_, i) => [i * 50, i % 2]);
const links = points.slice(1).flatMap((_, i) => [i, i + 1]);
const meta = { road: { nodes: points.flat().join(","), links: links.join(",") } };
const streets = { city: "paris", sections: points.map(() => "river"), names: { river: "River Street" } };
const view = buildSessionRoadTraffic(meta)!;
const flow: ThroughFlow = { from: 2760, every: 60, counts: { car: Array(16).fill(320), taxi: Array(16).fill(80) } };
const accidents = streetAccidents(meta, streets, "town", 0, 15)!(flow, {});
const road = { city: "paris", start: 0, seed: "town", accidents };
const hit = accidents[0]!;
const at = (seconds: number) => accidentScene(view, road, hit.tick + seconds / 15, 15, PEOPLE_SCALE).poses;
const by = (s: number, i: number) => at(s).find(p => p.id === hit.cars[i]!.id)!;

test("the two moving cars keep their ids and places as they leave traffic", () => {
  for (const i of [0, 1]) {
    const before = by(-.0001, i), after = by(.0001, i);
    assert.ok(before.damage && after.damage);
    assert.ok(Math.hypot(before.at![0]! - after.at![0]!, before.at![2]! - after.at![2]!) * CITY_UNIT < .01);
    assert.ok(Math.abs(before.heading! - after.heading!) < .01);
  }
  assert.equal(by(0, 0).damage!.pose.share, 0);
  assert.ok(by(8, 0).damage!.pose.share > .9);
});

test("braking drivers wait, police flash, one damaged car leaves, one goes under tow, the lane clears", () => {
  const following = hit.queue[0]!;
  assert.ok(at(45).some(p => p.id === following.id && p.waiting));
  assert.ok(at(45).some(p => p.response?.flash));
  assert.ok(by(92, 1).moving && by(92, 1).damage!.pose.share > .9);
  assert.ok(!by(92, 0).moving);
  assert.ok(at(149).some(p => p.id?.startsWith("response/tow/") && p.tow?.kind === "flatbed" && p.tow.loaded));
  assert.ok(by(149, 0).moving);
  assert.ok(at(170).some(p => p.id === following.id && p.moving));
  assert.equal(at(200).length, 0);
});

test("saved traffic shows the same impact once at every playback speed and viewing distance", async () => {
  await prepareAccidentView(1, null);
  const draw = (pace: number, radius: number) => {
    const through: ThroughFlow = JSON.parse(JSON.stringify({ ...flow, road }));
    const clock = roadClock()({ renderTick: hit.contact + .01, tickSeconds: 15, playbackSecondsPerTick: pace,
      flows: { byProfile: {}, byCorridor: {}, through } });
    const [x, z] = hit.impact;
    return appendRoadTrafficPoses(view, [], { seed: "different camera", ...clock }, [x - radius, x + radius, z - radius, z + radius],
      clock.tick, PEOPLE_SCALE, "city").filter(p => hit.cars.some(car => car.id === p.id));
  };
  const full = draw(15, 10000);
  assert.equal(full.length, 2);
  assert.deepEqual(draw(.25, 20), full);
  assert.deepEqual(draw(.05, 20), full);
});

test("approaching traffic does not back through another slot and the tow truck has room on bends", () => {
  for (let t = -10; t <= 164; t += .25) {
    const cars = at(t);
    for (const [index, car] of cars.entries()) for (const other of cars.slice(index + 1)) {
      if (isCrashTouch(car, other)) continue;
      assert.ok(clearOfAccident(car, [other], PEOPLE_SCALE), car.id + " and " + other.id + " at " + t);
    }
  }
});

test("undented cars fit between bumpers, and opposing traffic stays visible in the next lane", () => {
  for (let t = -1; t < 10; t += .03) {
    const pair = at(t).filter(p => p.damage), a = pair[0]!, b = pair[1]!;
    assert.ok(clearOfAccident({ ...a, scale: a.scale! * .99999 }, [b], PEOPLE_SCALE));
  }
  const car = { at: [2, 0, 3], heading: 0, mode: "car" };
  assert.ok(clearOfAccident({ ...car, at: [2, 0, 4], heading: Math.PI }, [car], PEOPLE_SCALE));
  assert.ok(!clearOfAccident({ ...car, at: [2, 0, 4], heading: Math.PI / 2 }, [car], PEOPLE_SCALE));
});

test("a missed pair can use fresh traffic in the same hour, never a later one", () => {
  const visit = () => streetAccidents(meta, streets, "town", 0, 15)!;
  const again = visit(), later = visit();
  for (const plan of [again, later]) assert.deepEqual(plan({ ...flow, counts: {} }, {}), []);
  const next = again({ ...flow, from: flow.from + flow.every }, {});
  assert.equal(next.find(a => a.seed === hit.seed)?.seed, hit.seed);
  assert.ok(!later({ ...flow, from: flow.from + 2 * flow.every }, {}).some(a => a.seed === hit.seed));
});

test("a warning triangle stands behind the queue until police arrive and both damaged cars signal", () => {
  const triangle = at(20).find(p => p.tow?.kind === "triangle")!;
  const tail = at(20).find(p => p.id === hit.queue.at(-1)?.id)!;
  assert.ok(Math.hypot(triangle.at![0]! - tail.at![0]!, triangle.at![2]! - tail.at![2]!) * CITY_UNIT > 8);
  assert.ok(!at(38).some(p => p.tow?.kind === "triangle"));
  for (const i of [0, 1]) {
    const states = Array.from({ length: 10 }, (_, n) => by(20 + n / 10, i).damage!.pose.blink);
    assert.ok(states.some(Boolean) && states.includes(false));
  }
});

test("a flatbed lifts the wreck clear and carries it on its deck with its beacon flashing", () => {
  const lights = new Set<boolean>();
  for (const t of [143, 143.5, 144, 146, 150]) {
    const flat = at(t).find(p => p.tow?.kind === "flatbed")!;
    const car = by(t, 0);
    assert.ok(flat.tow?.kind === "flatbed" && flat.tow.loaded);
    lights.add(flat.tow.amber);
    assert.ok(Math.abs((car.at![1]! - flat.at![1]!) * CITY_UNIT - .96) < 1e-6);
    assert.ok(Math.abs(Math.hypot(car.at![0]! - flat.at![0]!, car.at![2]! - flat.at![2]!) * CITY_UNIT - 1.25) < 1e-6);
    assert.equal(car.heading, flat.heading);
  }
  assert.equal(lights.size, 2);
});

test("a driver behind a wreck measures the full drawn body, not the shorter travel scale", () => {
  const drivers = roadDrivers(), lengths: Record<string, number> = {};
  const enter = drivers.enter;
  drivers.enter = (car, dist, hidden) => {
    lengths[car.id.split("/")[1]!] = car.long * CITY_UNIT;
    return enter(car, dist, hidden);
  };
  const through = { flow: { ...flow, road }, tick: hit.tick, pace: 18.75 };
  visibleFlowVehicles(view.routes, view.totalRouteLength, view.signals, view.driveSide,
    { car: 8, van: 8 }, {}, [-30, 4000, -30, 30], 0, PEOPLE_SCALE, "city", "town", undefined, .8, through, drivers, { reserved: new Set(hit.cars.map(c => c.id)) });
  assert.ok(Math.abs(lengths["car"]! - 4.7) < 1e-6);
  assert.ok(Math.abs(lengths["van"]! - 5.93) < 1e-6);
});

test("opposing lanes cannot share a slot beside an accident, including at a cell edge", () => {
  const car = { at: [13.9, .316, 0], heading: 0, mode: "car" };
  const free = passingTraffic([car], PEOPLE_SCALE);
  assert.ok(!free({ ...car, at: [16.4, .316, 0], mode: "bus" }));
  assert.ok(free({ ...car, at: [13.9, .316, 1.2] }));
  assert.ok(!free({ ...car, at: [14.1, .316, 1.9], heading: Math.PI }));
  assert.ok(free({ ...car, at: [14.1, .316, 2.2], heading: Math.PI }));
  assert.ok(free({ ...car, at: [14.1, -3, 0], mode: "tram" }));
});

test("an unnamed link uses a nearby street for directions and keeps its own closure", () => {
  const links = points.map((_, n) => n % 2 ? "bridge" : "bank");
  const plan = (names: Record<string, string>) => streetAccidents(meta, { ...streets, sections: links, names }, "town", 0, 15)!(flow, {})[0]!;
  const street = plan({});
  const other = street.section === "road/bank" ? "bridge" : "bank";
  const signed = plan({ [other]: "River Street" });
  assert.equal(street.street, "an unnamed road");
  assert.equal(signed.street, "an unnamed road near River Street");
  assert.equal(signed.section, street.section);
});

test("a rewind restores the same cars, place, riders and queue from a saved frame", async () => {
  await prepareAccidentView(1, null);
  const clock = roadClock(), saved = JSON.stringify({ ...flow, road }), [x, z] = hit.impact;
  function show(when: number, speed: number, radius: number) {
    const through: ThroughFlow = JSON.parse(saved);
    const moment = clock({ renderTick: when, tickSeconds: 15, playbackSecondsPerTick: speed,
      flows: { byProfile: {}, byCorridor: {}, through } });
    const cars = appendRoadTrafficPoses(view, [], { seed: "another viewer", ...moment }, [x - radius, x + radius, z - radius, z + radius],
      moment.tick, PEOPLE_SCALE, "city");
    return cars.filter(p => p.damage || hit.queue.some(c => c.id === p.id));
  }
  const time = hit.contact + .01;
  show(time - .05, 15, 150);
  const first = show(time, 15, 150);
  assert.deepEqual(first.map(p => p.id), [...hit.cars, ...hit.queue].map(c => c.id));
  assert.ok(first[0]?.damage?.pose.share);
  show(time + 4, .25, 30);
  show(hit.clear + 1, .05, 4000);
  assert.deepEqual(show(time, .5, 4000), first);
  show(hit.tick - 1, 15, 90);
  assert.deepEqual(show(time, 15, 150), first);
});

test("traffic leaves room for the damaged body even with a narrower stand-in", () => {
  const car = by(4, 0), width = car.damage!.body.half + .915;
  const passing = (gap: number) => ({ mode: "car", heading: 0, at: [0, .316, (width + gap) / CITY_UNIT] });
  const scene = [{ ...car, at: [0, .316, 0], heading: 0, scale: PEOPLE_SCALE * .75 }];
  assert.ok(!clearOfAccident(passing(-.005), scene, PEOPLE_SCALE));
  assert.ok(clearOfAccident(passing(.01), scene, PEOPLE_SCALE));
});

test("two requests on different sections of one route leave time for recovery and the next approach", () => {
  const links = points.map((_, n) => "river/" + n);
  const plan = streetAccidents(meta, { ...streets, sections: links }, "recovery346", 0, 15)!;
  const found = plan({ ...flow, from: 4560 }, {}).sort((a, b) => a.tick - b.tick);
  assert.equal(found.length, 2);
  assert.equal(found[0]!.cars[0]!.route, found[1]!.cars[0]!.route);
  assert.ok(found[0]!.clear <= found[1]!.tick - 4);
});

test("both drivers wait at the kerb during the police visit, car 1 drives away and car 0 boards the tow truck", () => {
  const people = (seconds: number) => bystanders(at(seconds))?.drivers;
  assert.deepEqual(people(3), []);
  const waiting = people(42)!;
  const driver0Id = "driver/" + by(42, 0).damage!.dents.seed;
  assert.deepEqual(waiting.map(w => w.id), [0, 1].map(i => "driver/" + by(42, i).damage!.dents.seed));
  assert.notEqual(waiting[0]!.id, waiting[1]!.id);
  assert.ok(waiting.every(w => !w.moving));
  assert.deepEqual(people(73), waiting);
  assert.ok(people(85.9)![1]!.moving);
  // Car 0's driver remains on the pavement after car 1 leaves, then walks to the tow truck cab and boards.
  assert.deepEqual(people(90)!.map(w => w.id), [driver0Id]);
  assert.equal(by(90, 1).damage!.driver, undefined);
  assert.ok(people(142.2)!.some(w => w.id === driver0Id && w.moving));
  assert.deepEqual(people(144), []);
  assert.equal(by(144, 0).damage!.driver, "gone");
  const flat = at(144).find(p => p.tow?.kind === "flatbed")!;
  assert.equal(flat.tow?.kind === "flatbed" && flat.tow.passenger, driver0Id);
  assert.deepEqual(people(42), waiting);
});

test("a passing car leaves room for a driver on foot without moving the driver", () => {
  const car = { ...by(41, 0), at: [0, .316, 0], heading: 0 };
  const person = bystanders([car])!.drivers[0]!;
  const passing = { mode: "car", heading: 0, at: [0, .316, person.at[2]!] };
  assert.ok(clearOfAccident(passing, [car], PEOPLE_SCALE));
  assert.ok(!passingTraffic([car], PEOPLE_SCALE)(passing));
  assert.ok(passingTraffic([car], PEOPLE_SCALE)({ ...passing, at: [0, .316, -person.at[2]!] }));
});

test("the recorded dent grows identically across small floating point differences between workers", () => {
  const { made } = readMotion(hit.motion);
  const other = { ...made, cars: made.cars.map(car => ({ ...car, growth: car.growth.map(v => v + 5e-14) })) };
  assert.ok(recordMotion(made, hit) === recordMotion(other, hit));
});


test("neither a driver already on screen nor a new arrival can take a recorded slot", () => {
  const drivers = roadDrivers(), reserved = new Set(hit.cars.map(c => c.id));
  const draw = (tick: number, exclude?: Set<string>) => visibleFlowVehicles(view.routes, view.totalRouteLength,
    view.signals, view.driveSide, {}, {}, [-30, 4000, -30, 30], tick, PEOPLE_SCALE, "city", "town", undefined, .8,
    { flow, tick: hit.tick, pace: 18.75 }, drivers, { reserved: exclude });
  const present = draw(0).find(p => reserved.has(p.id));
  assert.ok(present);
  assert.ok(!draw(0, reserved).some(p => reserved.has(p.id)));
  drivers.clear();
  draw(.5, reserved);
  assert.ok(hit.cars.every(car => !drivers.has(car.id)));
});

test("a driver waiting by a diagonal lane keeps the same room at a passing car's corner", () => {
  const h = Math.PI / 4, u = 1 / CITY_UNIT;
  const person = { mode: "walk", at: [0, .33, 0] };
  const car = { mode: "car", heading: h, scale: PEOPLE_SCALE,
    at: [(3.02 - 1.57) * Math.cos(h) * u, .316, (3.02 + 1.57) * Math.sin(h) * u] };
  assert.ok(!clearOfAccident(car, [person], PEOPLE_SCALE));
});

test("police and tow drive forward with seated officers, tow reverses at most 10 m for loading, and queue hands off with zero jump", async () => {
  await prepareAccidentView(1, null);
  const clock = roadClock(), bounds: [number, number, number, number] = [-100, 4000, -100, 100];
  let policeRev = 0, towRev = 0, maxQueueStepM = 0;
  const prev = new Map<string, [number, number]>();
  let sawOfficers = false;
  for (let s = 14; s <= 210; s += 0.1) {
    const rt = hit.tick + s / 15;
    const moment = clock({ renderTick: rt, tickSeconds: 15, playbackSecondsPerTick: 15, flows: { byProfile: {}, byCorridor: {}, through: { ...flow, road } } });
    const poses = appendRoadTrafficPoses(view, [], { seed: "town", ...moment }, bounds, moment.tick, PEOPLE_SCALE, "city");
    const frameIds = new Set<string>();
    for (const p of poses) {
      if (!p.at || !p.id) continue;
      assert.ok(!frameIds.has(p.id), `duplicate pose ${p.id} at t=${s.toFixed(1)}`);
      frameIds.add(p.id);
      if (p.id.startsWith("response/police/")) {
        if (p.riderCount === 2 && p.railSeats?.[0] && p.railSeats?.[2]) sawOfficers = true;
        const before = prev.get(p.id);
        if (before) {
          const fwd = ((p.at[0]! - before[0]) * Math.cos(p.heading!) + (p.at[2]! - before[1]) * Math.sin(p.heading!)) * CITY_UNIT;
          if (fwd < -0.02) policeRev += -fwd;
        }
        prev.set(p.id, [p.at[0]!, p.at[2]!]);
      } else if (p.id.startsWith("response/tow/")) {
        const before = prev.get(p.id);
        if (before) {
          const fwd = ((p.at[0]! - before[0]) * Math.cos(p.heading!) + (p.at[2]! - before[1]) * Math.sin(p.heading!)) * CITY_UNIT;
          if (fwd < -0.02) towRev += -fwd;
        }
        prev.set(p.id, [p.at[0]!, p.at[2]!]);
      } else if (hit.queue.some(q => q.id === p.id)) {
        const before = prev.get(p.id);
        if (before) {
          const ds = Math.hypot(p.at[0]! - before[0], p.at[2]! - before[1]) * CITY_UNIT;
          if (ds > maxQueueStepM) maxQueueStepM = ds;
        }
        prev.set(p.id, [p.at[0]!, p.at[2]!]);
      }
    }
  }
  assert.ok(sawOfficers);
  assert.equal(policeRev, 0);
  assert.ok(towRev > 0 && towRev <= 10, `expected 0 < towRev <= 10 m, got ${towRev}`);
  assert.ok(maxQueueStepM < 1.5, `expected smooth queue handoff without jump, max 0.1s step ${maxQueueStepM} m`);
});

test("hilly terrain lifts accident vehicles, police, tow truck, triangle and debris onto the ground", () => {
  const hilly = {
    city: "evian", hasTerrain: true, groundOffset: () => 17.2,
    ways: [], rails: [], water: [], cover: [], trees: [], furniture: [], barriers: [], buildingsNear: () => [],
  } as unknown as import("./city-map-data.ts").CityMap;
  const poses = accidentScene(view, road, hit.tick + 42 / 15, 15, PEOPLE_SCALE, hilly).poses;
  assert.ok(poses.length >= 3);
  for (const p of poses) assert.ok(Math.abs(p.at![1]! - (0.316 + 0.092 + 17.2)) < 0.02, `${p.id} y=${p.at![1]}`);
  const car0 = poses.find(p => p.id === hit.cars[0]!.id)!;
  assert.ok(Math.abs(car0.damage!.debris!.y! - (0.316 + 0.102 + 17.2)) < 0.02);
});

test("same-lane police stops behind a queued bus instead of overlapping it", () => {
  const route = view.routes[0]!;
  const qTail = 40;
  const baseStop = qTail - 7.5 / CITY_UNIT;
  const busD = qTail - 14 / CITY_UNIT;
  const busPt = route.points;
  const bx = busPt[0]! + busD, bz = busPt[1]! + 0.56 * PEOPLE_SCALE;
  const cap = rearTransitLimit(route, qTail, baseStop, baseStop - 30 / CITY_UNIT, true, "right", PEOPLE_SCALE, [
    { x: bx, z: bz, long: 6 / CITY_UNIT, wide: 1.28 / CITY_UNIT },
  ]);
  assert.ok(cap <= busD - (6 + 3.5) / CITY_UNIT, `expected police stop behind bus (${busD}), got ${cap}`);
});

test("when barriers block both sides of the lane, the tow truck approaches from ahead without hitting the rear police car", () => {
  const walled = {
    city: "walled", hasTerrain: false, groundOffset: () => 0,
    ways: [], rails: [], water: [], cover: [], trees: [], furniture: [],
    barriers: [
      { kind: "wall", points: [[0, -1.6], [3000, -1.6]] },
      { kind: "wall", points: [[0, 2.2], [3000, 2.2]] },
    ],
    buildingsNear: () => [],
  } as unknown as import("./city-map-data.ts").CityMap;
  for (let s = 94; s <= 145; s += 0.5) {
    const poses = accidentScene(view, road, hit.tick + s / 15, 15, PEOPLE_SCALE, walled).poses;
    for (let i = 0; i < poses.length; i++) for (let j = i + 1; j < poses.length; j++) {
      if (isCrashTouch(poses[i]!, poses[j]!)) continue;
      assert.ok(clearOfAccident(poses[i]!, [poses[j]!], PEOPLE_SCALE), `${poses[i]!.id} vs ${poses[j]!.id} at ${s}`);
    }
  }
  assert.ok(accidentScene(view, road, hit.tick + 135 / 15, 15, PEOPLE_SCALE, walled).poses.some(p => p.tow?.kind === "flatbed"));
});

test("tow operator sweeps broken pieces smoothly to the side during hooking so none remain before departure", () => {
  const during = at(132);
  const tow = during.find(p => p.tow?.kind === "flatbed");
  assert.ok(tow && tow.tow?.kind === "flatbed" && tow.tow.sweeping, "tow operator steps out to sweep during hooking");
  const walkers = bystanders(during)!.drivers;
  assert.ok(walkers.some(w => w.id.startsWith("response/tow/") && w.moving), "sweeper walks across debris during hooking");
  const deb = during.find(p => p.damage?.debris)?.damage?.debris;
  assert.ok(deb?.sweep, "debris carries a sweep schedule during hooking");
  const pieces = crashPieces(deb.crash, deb.bodies);
  assert.ok(pieces.length > 0);
  // Intact before sweep starts, progressive behind walker mid-sweep, never popping in one 0.2 s step, 100% gone by t=138 & t=143.9.
  assert.ok(pieces.every(p => pieceSweepState(p.to[0], p.to[2], 125, deb.sweep).keep === 1));
  let sweptMid = 0, stillMid = 0, movedSide = 0;
  for (const p of pieces) {
    const mid = pieceSweepState(p.to[0], p.to[2], 133, deb.sweep);
    if (mid.keep < .5) sweptMid++; else stillMid++;
    if (mid.dx * deb.sweep.side[0] + mid.dz * deb.sweep.side[1] > .05) movedSide++;
    let prev = 1;
    for (let t = 129; t <= 139; t += .2) {
      const k = pieceSweepState(p.to[0], p.to[2], t, deb.sweep).keep;
      assert.ok(Math.abs(prev - k) < .25, `piece popped between frames at t=${t.toFixed(1)}`);
      prev = k;
    }
    assert.equal(pieceSweepState(p.to[0], p.to[2], 138, deb.sweep).keep, 0, "all pieces gone by tow-truck moment");
    assert.equal(pieceSweepState(p.to[0], p.to[2], 143.9, deb.sweep).keep, 0, "all pieces gone before tow truck leaves");
  }
  assert.ok(sweptMid > 0 && stillMid > 0 && movedSide > 0, `expected progressive sideward sweep (${sweptMid}/${stillMid}/${movedSide})`);
  const after = at(143);
  const towAfter = after.find(p => p.tow?.kind === "flatbed");
  assert.ok(towAfter && towAfter.tow?.kind === "flatbed" && !towAfter.tow.sweeping, "tow operator returns to cab before departure");
  assert.ok(!bystanders(after)?.drivers.some(w => w.id.startsWith("response/tow/")), "sweeper is back in the cab before tow leaves");
});

test("police and flatbed never drive through standing drivers or stopped buses in the unified obstacle field", () => {
  // Barrier blocks the left passing side; kerb side has standing stepped-out drivers, so police must NOT drive over drivers on the kerb.
  const kerbTestMap = {
    city: "kerb-test", hasTerrain: false, groundOffset: () => 0,
    ways: [{ kind: "street", flags: 0, layer: 0, lanes: 2, points: [[-50, 0], [3000, 0]] }],
    rails: [], water: [], cover: [], trees: [], furniture: [],
    barriers: [{ kind: "wall", points: [[-50, -0.4], [3000, -0.4]] }],
    buildingsNear: () => [],
  } as unknown as import("./city-map-data.ts").CityMap;
  for (let s = 14; s <= 145; s += 0.5) {
    const poses = accidentScene(view, road, hit.tick + s / 15, 15, PEOPLE_SCALE, kerbTestMap).poses;
    const drvs = bystanders(poses, kerbTestMap)?.drivers ?? [];
    for (const v of poses) {
      if (!v.at || v.damage || v.mode === "signal") continue;
      const hl = v.tow?.kind === "flatbed" ? 4.5 : 2.35, hw = v.tow?.kind === "flatbed" ? 1.15 : 0.95;
      const c = Math.cos(v.heading ?? 0), sn = Math.sin(v.heading ?? 0);
      for (const d of drvs) {
        if (v.tow?.kind === "flatbed" && s >= 123 && (d.id.startsWith("response/tow/") || s >= 132)) continue;
        const dx = (d.at[0]! - v.at[0]!) * CITY_UNIT, dz = (d.at[2]! - v.at[2]!) * CITY_UNIT;
        const dist = Math.hypot(Math.max(0, Math.abs(dx * c + dz * sn) - hl), Math.max(0, Math.abs(-dx * sn + dz * c) - hw));
        assert.ok(dist >= 0.20, `${v.id} drove through ${d.id} at s=${s} (dist=${dist.toFixed(2)}m)`);
      }
    }
  }
});

test("service vehicles enter from out of sight (>=130m or route start) on curved roads and never reverse over 15m", () => {
  // Build a U-bend route (in world units, 1 unit = CITY_UNIT m) where 160 m along the curve is ~60 m straight-line from impact.
  const u = (m: number) => m / CITY_UNIT;
  const pts: number[][] = [];
  for (let i = 0; i <= 12; i++) pts.push([u(i * 15), 0]);
  for (let i = 1; i <= 6; i++) pts.push([u(180 + Math.sin(i * Math.PI / 6) * 28), u(28 - Math.cos(i * Math.PI / 6) * 28)]);
  for (let i = 1; i <= 14; i++) pts.push([u(180 - i * 15), u(56)]);
  const lks = pts.slice(1).flatMap((_, i) => [i, i + 1]);
  const cMeta = { road: { nodes: pts.flat().join(","), links: lks.join(",") } };
  const cView = buildSessionRoadTraffic(cMeta)!;
  const r0 = cView.routes[0]!, imp = [u(150), u(56)] as [number, number];
  const cRoad = {
    city: "florence", start: 0, seed: "bend",
    accidents: [{ ...hit, impact: imp, at: imp,
      cars: hit.cars.map((c, i) => ({ ...c, route: 0, distance: u(180 + 88 + 30 - i * 8) })),
      queue: [] }],
  };
  const rStart = [r0.points[0]!, r0.points[1]!] as const;
  let firstPolDist = Infinity, firstPolStart = Infinity, firstPolAlpha = 1;
  let firstFbDist = Infinity, firstFbStart = Infinity, firstFbAlpha = 1;
  let fbRevM = 0, lastFb: { x: number; z: number; h: number } | null = null;
  for (let s = 0; s <= 145; s += 0.2) {
    const poses = accidentScene(cView, cRoad, hit.tick + s / 15, 15, PEOPLE_SCALE).poses;
    const pol = poses.find(p => p.id?.startsWith("response/police/"));
    if (pol?.at && firstPolDist === Infinity) {
      firstPolDist = Math.hypot(pol.at[0]! - imp[0], pol.at[2]! - imp[1]) * CITY_UNIT;
      firstPolStart = Math.hypot(pol.at[0]! - rStart[0], pol.at[2]! - rStart[1]) * CITY_UNIT;
      firstPolAlpha = pol.alpha ?? 1;
    }
    const fb = poses.find(p => p.tow?.kind === "flatbed");
    if (fb?.at) {
      if (firstFbDist === Infinity) {
        firstFbDist = Math.hypot(fb.at[0]! - imp[0], fb.at[2]! - imp[1]) * CITY_UNIT;
        firstFbStart = Math.hypot(fb.at[0]! - rStart[0], fb.at[2]! - rStart[1]) * CITY_UNIT;
        firstFbAlpha = fb.alpha ?? 1;
      }
      if (lastFb) {
        const fwd = ((fb.at[0]! - lastFb.x) * Math.cos(fb.heading ?? 0) + (fb.at[2]! - lastFb.z) * Math.sin(fb.heading ?? 0)) * CITY_UNIT;
        if (fwd < -0.02) fbRevM += -fwd;
      }
      lastFb = { x: fb.at[0]!, z: fb.at[2]!, h: fb.heading ?? 0 };
    }
  }
  assert.ok(firstPolDist >= 130 || firstPolStart <= 15 || firstPolAlpha < 0.99,
    `police popped in mid-road at ${firstPolDist.toFixed(1)}m from impact (${firstPolStart.toFixed(1)}m from start)`);
  assert.ok(firstFbDist >= 130 || firstFbStart <= 15 || firstFbAlpha < 0.99,
    `flatbed popped in mid-road at ${firstFbDist.toFixed(1)}m from impact (${firstFbStart.toFixed(1)}m from start)`);
  assert.ok(fbRevM <= 15, `flatbed reversed ${fbRevM.toFixed(1)}m (>15m)`);
});
