import assert from "node:assert/strict";
import { it } from "vitest";
import { CITY_UNIT, validateSociety } from "@noopolis/model";
import { amsterdamSociety } from "../../../../simulation/cities/index.ts";
import { frameTransition } from "../../../../simulation/live/index.ts";
import type { ThroughFlow } from "../../../core/index.ts";
import { standInCanvas } from "../../../core/canvas-test-support.ts";
import { PEOPLE_SCALE, RESIDENT_SCALE, ROAD_Y } from "./city-map-levels.ts";
import { packSessionTrafficRoad, type CityRoadTrafficPlan } from "./city-traffic-codec.ts";
import { installCityRoadTraffic } from "./city-traffic-lower.ts";
import { boxOverlap } from "./street-box-overlap.ts";
import { roadDrivers } from "./street-car-following.ts";
import { placeRiders } from "./street-cycle-riders.ts";
import { appendRoadTrafficPoses, buildSessionRoadTraffic, roadClock, type RoadTrafficPose } from "./street-traffic-placement.ts";
import { crowdClock } from "./street-walk-pace.ts";
import { STREETS_BY_HOUR, vehiclesByHour } from "./through-traffic.ts";
import { streetLive } from "../view/street-live.ts";

// Two one-way avenues of 1,200 m with a light in the middle of each.
const nodes: number[] = [], links: number[] = [];
for (const z of [0, 200]) for (let i = 0; i <= 10; i++) {
  const n = nodes.length / 2;
  nodes.push(i * 50, z);
  if (i) links.push(n - 1, n);
}
const light = (id: string, node: number, z: number) => ({ id, node, at: [250, 0, z] as const, poleAt: [252, 0, z + 2] as const, heading: 0, cycleTicks: 16, openTicks: 8, offsetTicks: node });
const view = buildSessionRoadTraffic({ signals: [light("a", 5, 0), light("b", 16, 200)] as never, road: { nodes: nodes.join(","), links: links.join(","), signalNodes: { 5: 0, 16: 1 } } })!;
const everywhere = [-1e6, 1e6, -1e6, 1e6] as const, scale = .73;
const draw = (tick: number, flow: ThroughFlow | undefined, road = { tick, tickSeconds: 15, through: flow && { flow, tick, pace: 1 } }, car = 0): Map<string, RoadTrafficPose> =>
  new Map(appendRoadTrafficPoses(view, [], { flowsByProfile: { car }, seed: "town", ...road }, everywhere, road.tick, scale, "city").filter(({ id }) => id?.startsWith("flow/")).map((pose) => [pose.id!, pose]));
const metres = (a: RoadTrafficPose, b: RoadTrafficPose): number => Math.hypot(a.at![0]! - b.at![0]!, a.at![2]! - b.at![2]!) * CITY_UNIT;
const flowAt = (tick: number, day: (quarter: number) => number): ThroughFlow => {
  const quarter = Math.floor(tick / 60);
  return { from: quarter * 60, every: 60, counts: { car: Array.from({ length: 16 }, (_, back) => day(quarter - back)) } };
};

it("a modern city has vehicles at every hour, about as many as counted", () => {
  const { car, van, taxi } = vehiclesByHour("berlin", 12), all = car.map((n, hour) => n + van[hour]! + taxi[hour]!), most = Math.max(...all);
  assert.ok(most > 140 && most < 170, `${most} in the fullest hour`);
  assert.ok(all[12]! > most * .7 && all[3]! > 5 && all[3]! < most * .3);
  assert.equal(STREETS_BY_HOUR.length, 24);
});

it("through vehicles come and go only at the ends of a road, however their number changes", () => {
  const day = (quarter: number): number => [30, 4, 22, 9, 40, 0, 17][((quarter % 7) + 7) % 7]!;
  let before = draw(0, flowAt(0, day)), changes = 0;
  const atEnd = ({ at }: RoadTrafficPose): boolean => Math.min(at![0]!, 500 - at![0]!) * CITY_UNIT < 60;
  for (let tick = .5; tick < 700; tick += .5) {
    const now = draw(tick, flowAt(tick, day));
    for (const [id, pose] of now) if (!before.has(id)) { changes++; assert.ok(atEnd(pose), `${id} appears at ${pose.at![0]} at tick ${tick}`); }
    for (const [id, pose] of before) if (!now.has(id)) assert.ok(atEnd(pose), `${id} is gone from ${pose.at![0]} at tick ${tick}`);
    before = now;
  }
  assert.ok(changes > 10, `${changes} came`);
});

it("side streets stay quiet: through traffic takes the main streets", () => {
  const quiet = buildSessionRoadTraffic({ signals: [] as never, road: { nodes: nodes.join(","), links: links.join(","), sides: "0".repeat(10) + "1".repeat(10), sideShare: .25 } })!;
  const cars = appendRoadTrafficPoses(quiet, [], { flowsByProfile: {}, seed: "town", tickSeconds: 15, through: { flow: flowAt(0, () => 50), tick: 0, pace: 1 } }, everywhere, 0, scale, "city").filter(({ id }) => id?.startsWith("flow/"));
  const [main, side] = [0, 1].map((street) => cars.filter(({ at }) => Math.round(at![2]! / 200) === street).length);
  assert.ok(main! >= 36 && side! >= 7 && side! <= 10, `${main} and ${side}`);
});

it("a recording without through traffic has none, and the residents drive as they did", () => {
  assert.equal(draw(100, undefined).size, 0);
  const alone = draw(100, undefined, undefined, 12);
  assert.equal(alone.size, 12);
});

it("played in real time a car drives as fast as in town, played fast the road keeps the session's clock", () => {
  const speeds = (playback: number, screen: number): number[] => {
    const clock = roadClock(), flow = flowAt(0, () => 30), at = (tick: number) => draw(tick, flow, clock({ renderTick: tick, tickSeconds: 15, playbackSecondsPerTick: playback, flows: { byProfile: {}, byCorridor: {}, through: flow } }) as never);
    at(0);
    const a = at(.1 * screen / playback), b = at(.2 * screen / playback);
    return [...a].flatMap(([id, pose]) => { const next = b.get(id); return next ? [metres(pose, next) / (.1 * screen)] : []; }).sort((x, y) => x - y);
  };
  const real = speeds(15, 1), typical = real[Math.floor(real.length / 2)]!;
  assert.ok(typical > 30 / 3.6 && typical < 50 / 3.6, `${(typical * 3.6).toFixed(0)} km/h in real time`);
  const clock = roadClock();
  for (const tick of [0, 1, 1.4, 2, 90, 91]) assert.equal(clock({ renderTick: tick, tickSeconds: 15, playbackSecondsPerTick: .25 }).tick, tick);
});

it("no car jumps when the playback speed changes", () => {
  const clock = roadClock(), flow = flowAt(0, () => 40);
  let tick = 0, before: Map<string, RoadTrafficPose> | undefined;
  for (let frame = 0; frame < 1500; frame++) {
    const playback = [15, .25, 1.5, 15, .25][Math.floor(frame / 300)]!, step = 1 / 60 / playback;
    tick += step;
    const now = draw(tick, flow, clock({ renderTick: tick, tickSeconds: 15, playbackSecondsPerTick: playback, flows: { byProfile: {}, byCorridor: {}, through: flow } }) as never);
    // A car covers at most .7 m a frame, and 1.6 times that on its way back to its place.
    if (before) for (const [id, pose] of now) { const was = before.get(id); if (was && Math.min(pose.at![0]!, 500 - pose.at![0]!) > 25) assert.ok(metres(was, pose) < 1.2, `${id} moves ${metres(was, pose).toFixed(1)} m in frame ${frame}`); }
    before = now;
  }
});

it("in real time every car keeps its distance and stops at a red light", () => {
  const clock = roadClock(), flow: ThroughFlow = { ...flowAt(0, () => 14), counts: { car: Array(16).fill(14), van: Array(16).fill(6), taxi: Array(16).fill(6) } };
  let tick = 0, inside = 0, stood = 0, before: Map<string, RoadTrafficPose> | undefined;
  for (let frame = 0; frame < 3600; frame++) {
    tick += 1 / 30 / 15;
    const road = clock({ renderTick: tick, tickSeconds: 15, playbackSecondsPerTick: 15, flows: { byProfile: {}, byCorridor: {}, through: flow } }), now = draw(tick, flow, road as never), cars = [...now.values()].filter((car) => ((car as { alpha?: number }).alpha ?? 1) === 1);
    for (const [i, a] of cars.entries()) for (const b of cars.slice(i + 1)) if (metres(a, b) < 4.5) inside++;
    for (const [node, z] of [[5, 0], [16, 200]] as const) {
      const red = (((Math.floor(road.tick) - node) % 16) + 16) % 16 >= 8;
      for (const [id, pose] of now) {
        const was = before?.get(id);
        if (!was || Math.abs(pose.at![2]! - z) > 3) continue;
        if (red && was.at![0]! < 249.2 && pose.at![0]! >= 249.2 && pose.at![0]! < 252) assert.ok((((road.tick - node) % 16) + 16) % 16 < 9.5, `${id} runs the red light`);
        if (red && metres(was, pose) < .01) stood++;
      }
    }
    before = now;
  }
  assert.equal(inside, 0);
  assert.ok(stood > 200, `${stood} moments of standing at a red light`);
});

it("eases the road clock smoothly across speed changes instead of snapping", () => {
  const clock = roadClock(), flow = flowAt(0, () => 20);
  const at = (tick: number, playback: number) => clock({ renderTick: tick, tickSeconds: 15, playbackSecondsPerTick: playback, flows: { byProfile: {}, byCorridor: {}, through: flow } });
  at(0, 15);
  const slow = at(.2, 15).through!.pace;
  assert.ok(slow > 18 && slow < 19.5, `real-time pace ${slow}`);
  const mid = at(1.2, .25).through!.pace;
  assert.ok(mid > .35 && mid < .85, `expected eased pace partway to 1, got ${mid}`);
  let settled = mid;
  for (let t = 2.2; t <= 25; t += 1) settled = at(t, .25).through!.pace;
  assert.ok(settled > .98 && settled < 1.02, `expected settled pace near 1, got ${settled}`);
});

it("packs side-street flags and side-street share into session road metadata", () => {
  const plan = {
    cityId: "berlin",
    nodes: [{ index: 0, at: [0, 0, 0], heading: 0 }, { index: 1, at: [50, 0, 0], heading: 0 }, { index: 2, at: [100, 0, 0], heading: 0 }],
    links: [
      { from: 0, to: 1, section: "rm/main", classes: ["car"], lanes: 2, oneway: false },
      { from: 1, to: 2, section: "rs/side", classes: ["car"], lanes: 1, oneway: false },
    ],
    signals: [],
  } as unknown as CityRoadTrafficPlan;
  const packed = packSessionTrafficRoad(plan, .7, 1.875, 4.5);
  assert.equal(packed.sides, "01");
  assert.equal(packed.sideShare, .25);
});

it("lowers a 24-hour vehicle day onto a modern city session and omits it when cars have zero share", () => {
  const lower = (behavior?: { modeShare: { car: number } }) => {
    const world = { navigation: { nodes: [[0, 0, 0], [10, 0, 0], [20, 0, 0]], links: [[0, 1, "walk/a"], [1, 2, "walk/a"]] }, places: { a: { at: 0 } } };
    const session: { startMinute: number; vehiclesByHour?: Record<string, number[]> } = { startMinute: 630 };
    installCityRoadTraffic(validateSociety(amsterdamSociety()), world, session, behavior as never, PEOPLE_SCALE);
    return session.vehiclesByHour;
  };
  const modern = lower();
  assert.equal(modern?.["car"]?.length, 24);
  assert.ok(Math.max(...(modern?.["car"] ?? [0])) > 10);
  assert.equal(lower({ modeShare: { car: 0 } }), undefined);
});

it("streetLive emits through traffic at the road clock's pace and leaves legacy frames unchanged", () => {
  const g = globalThis as { document?: unknown; getComputedStyle?: unknown; matchMedia?: unknown };
  const prevDoc = g.document, prevStyle = g.getComputedStyle, prevMedia = g.matchMedia;
  const stubEl = () => ({ className: "", textContent: "", dataset: {} as Record<string, string>, style: {} as Record<string, string>, closest: () => null, getContext: () => null, setAttribute() {}, append() {}, querySelector: () => null, remove() {}, addEventListener() {}, removeEventListener() {}, isConnected: false });
  const pane = stubEl();
  g.document = { createElement: stubEl };
  g.getComputedStyle = () => ({ fontFamily: "sans-serif" });
  g.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  try {
    const canvas = standInCanvas({ parentElement: pane as unknown as HTMLElement, width: 800, height: 600, getContext: () => null });
    const project = validateSociety(amsterdamSociety());
    const city = {
      id: "amsterdam", mapCity: "amsterdam", bounds: [-500, 500, -500, 500], residentScale: RESIDENT_SCALE,
      buildings: new Map(), places: new Map(), paths: [], streetPaths: { stops: {} }, streetRouter: { route: () => [] },
    } as never;
    const walkers = {
      prepareCrowd: function* () {},
      prepare: ({ vehicles }: { vehicles: readonly RoadTrafficPose[] }) => ({ robots: [], vehicles, dots: 0, drawnWalkers: 0, drawnDots: 0, drawnRobots: 0 }),
    } as never;
    const live = streetLive(canvas, city, project, (() => ({ at: [0, 0, 0], heading: 0 })) as never, walkers);
    const camera = { w: 800, h: 600, ox: 400, oy: 300, scale: 1, right: [1, 0, 0], down: [0, -1, 0], front: [0, -1, 0], anchor: [250, 0, 100], project: () => ({ x: 400, y: 300, depth: 0 }) } as never;
    const traffic = { driveSide: "right" as const, signals: [light("a", 5, 0), light("b", 16, 200)], places: {}, road: { nodes: nodes.join(","), links: links.join(","), signalNodes: { 5: 0, 16: 1 } } };
    const flow = flowAt(0, () => 24);
    const frameAt = (renderTick: number, withThrough: boolean) => ({
      tick: Math.floor(renderTick), renderTick, tickSeconds: 15, playbackSecondsPerTick: 15,
      agents: [], vehicles: [], traffic,
      flows: { byProfile: {}, byCorridor: {}, ...(withThrough && { through: flow }) },
    });
    live.set(frameAt(0, true));
    live.traffic(undefined, camera);
    const first = new Map(live.drawnVehicles.filter((v) => v.id?.startsWith("flow/") && +(v.id.split("/")[3] ?? 0) >= 10000).map((v) => [v.id!, v]));
    assert.ok(first.size >= 10, `expected through cars in streetLive, got ${first.size}`);
    live.set(frameAt(.05, true));
    live.traffic(undefined, camera);
    const moved = live.drawnVehicles
      .filter((v) => v.id && first.has(v.id))
      .map((v) => metres(first.get(v.id!) as RoadTrafficPose, v as RoadTrafficPose))
      .sort((a, b) => b - a);
    assert.ok((moved[0] ?? 0) > 4, `expected roadClock pace (>4 m in 0.75 s), got ${moved[0]}`);
    live.set(frameAt(1, false));
    live.traffic(undefined, camera);
    const legacy = live.drawnVehicles.filter((v) => v.id?.startsWith("flow/") && +(v.id.split("/")[3] ?? 0) >= 10000);
    assert.equal(legacy.length, 0);
    live.dispose();
  } finally {
    g.document = prevDoc;
    g.getComputedStyle = prevStyle;
    g.matchMedia = prevMedia;
  }
});

it("keeps legacy recordings identical, makes jumps repeatable, and warms up paused camera moves", () => {
  // Legacy frame without flows.through bypasses roadClock and drivers completely.
  const legacyClock = roadClock();
  const legacyRoad = legacyClock({ renderTick: 12.5, tickSeconds: 15, playbackSecondsPerTick: 15, flows: { byProfile: { car: 8 }, byCorridor: {} } });
  assert.equal(legacyRoad.drivers, undefined);
  assert.equal(legacyRoad.tick, 12.5);
  assert.equal(legacyRoad.through, undefined);

  // Two jumps to the same tick match to 0 m and warm up to match continuous 1x play.
  const flow = flowAt(0, () => 40);
  const stepTo = (clock: ReturnType<typeof roadClock>, from: number, to: number, step = 1 / 15) => {
    let out = new Map<string, RoadTrafficPose>();
    for (let t = from; t <= to + 1e-9; t += step) {
      const r = clock({ renderTick: t, tickSeconds: 15, playbackSecondsPerTick: 15, flows: { byProfile: {}, byCorridor: {}, through: flow } });
      out = draw(t, flow, r as never);
    }
    return out;
  };
  const contClock = roadClock(), atCont = stepTo(contClock, 0, 2);
  stepTo(contClock, 2 + 1 / 15, 3);
  const backJump = stepTo(contClock, 2, 2, 1), freshJump = stepTo(roadClock(), 2, 2, 1);
  assert.equal(backJump.size, freshJump.size);
  for (const [id, p] of backJump) assert.equal(metres(p, freshJump.get(id)!), 0);
  let within1m = 0, maxDiff = 0;
  for (const [id, p] of atCont) {
    const q = backJump.get(id); assert.ok(q, `missing ${id} after jump`);
    const d = metres(p, q); if (d <= 1) within1m++; if (d > maxDiff) maxDiff = d;
  }
  assert.ok(within1m / atCont.size >= .95 && maxDiff <= 10, `${within1m}/${atCont.size}, max ${maxDiff} m`);

  // Moving the camera while paused (at tick 0 and tick 2) fills newly visible roads identically to opening there.
  const boxA = [0, 140, -40, 40] as const, boxB = [320, 500, 160, 240] as const;
  for (const pausedTick of [0, 2]) {
    const freshC = roadClock(), freshR = freshC({ renderTick: pausedTick, tickSeconds: 15, playbackSecondsPerTick: 15, flows: { byProfile: {}, byCorridor: {}, through: flow } });
    const freshB = appendRoadTrafficPoses(view, [], { seed: "town", ...freshR }, boxB, freshR.tick, scale, "city").filter((p) => p.id?.startsWith("flow/"));
    assert.ok(freshB.length >= 4, `expected cars in boxB at tick ${pausedTick}, got ${freshB.length}`);
    const panC = roadClock();
    const r1 = panC({ renderTick: pausedTick, tickSeconds: 15, playbackSecondsPerTick: 15, flows: { byProfile: {}, byCorridor: {}, through: flow } });
    appendRoadTrafficPoses(view, [], { seed: "town", ...r1 }, boxA, r1.tick, scale, "city");
    const r2 = panC({ renderTick: pausedTick, tickSeconds: 15, playbackSecondsPerTick: 15, flows: { byProfile: {}, byCorridor: {}, through: flow } });
    const pannedB = appendRoadTrafficPoses(view, [], { seed: "town", ...r2 }, boxB, r2.tick, scale, "city").filter((p) => p.id?.startsWith("flow/"));
    assert.equal(pannedB.length, freshB.length, `paused pan at tick ${pausedTick} lost cars: ${pannedB.length} vs ${freshB.length}`);
    for (let i = 0; i < freshB.length; i++) assert.equal(metres(pannedB[i]!, freshB[i]!), 0);
  }
});

it("avoids parked cars, buses and cyclists without vanishing mid-street or running entry red lights", () => {
  const laneZ = 0.56 * scale, dm = 1 / CITY_UNIT, flow = flowAt(0, () => 36);
  const obsView = buildSessionRoadTraffic({
    signals: [light("a", 5, 0)] as never,
    places: { p0: { id: "p0", label: "p0", kind: "street", at: [140, ROAD_Y, laneZ], capacity: 1, spots: [[140, ROAD_Y, laneZ, 0]] } },
    road: { nodes: nodes.slice(0, 22).join(","), links: links.slice(0, 20).join(","), signalNodes: { 5: 0 } },
  })!;
  const bus: RoadTrafficPose = { id: "bus/0", mode: "bus", at: [340, ROAD_Y, laneZ + 2.0], heading: 0, scale };
  // Dense cyclists riding directly along the driving lane between x=180 and x=300.
  const cycleLinks = [180, laneZ, 300, laneZ, 18, 0, 0, 0, 0];
  const c = roadClock(), inner = [60, 440, -35, 35] as const;
  let passedParked = false, passedBus = false, passedBike = false;
  let prev = new Map<string, RoadTrafficPose>();
  for (let frame = 0; frame < 300; frame++) {
    const t = frame * (1 / 30 / 15), cClock = crowdClock(t, 15);
    const road = c({ renderTick: t, tickSeconds: 15, playbackSecondsPerTick: 15, flows: { byProfile: {}, byCorridor: {}, through: flow }, cycleLinks });
    const poses = appendRoadTrafficPoses(obsView, [bus], { parkedAt: { p0: { car: 1 } }, cycleClock: cClock, residentScale: RESIDENT_SCALE, seed: "town", ...road }, everywhere, road.tick, scale, "city");
    const cars = poses.filter((p) => p.id?.startsWith("flow/") && ((p as { alpha?: number }).alpha ?? 1) === 1);
    const parked = poses.find((p) => p.parked)!;
    const riders: [number, number, number][] = [];
    placeRiders({ rows: cycleLinks, bounds: everywhere, clock: cClock, residentScale: RESIDENT_SCALE, y: ROAD_Y, maxTotal: 20000 }, (at) => riders.push([at[0]!, at[2]!, at[3]!]));
    const now = new Map(cars.map((car) => [car.id!, car]));
    for (const [id, was] of prev) {
      const wx = was.at![0]!, wz = was.at![2]!;
      if (wx > inner[0] + 20 && wx < inner[1] - 20 && Math.abs(wz) < 15) {
        assert.ok(now.has(id), `${id} vanished mid-street at frame ${frame} (${wx.toFixed(1)}, ${wz.toFixed(1)})`);
      }
    }
    for (const car of cars) {
      const ch = car.heading ?? 0, cx = car.at![0]!, cz = car.at![2]!, cc = Math.cos(ch), cs = Math.sin(ch);
      if (Math.abs(cx - 140) < 2) passedParked = true;
      if (Math.abs(cx - 340) < 4) passedBus = true;
      assert.equal(boxOverlap(cx, cz, cc, cs, 4.5 * dm / 2, 1.88 * dm / 2, parked.at![0]!, parked.at![2]!, 1, 0, 4.5 * dm / 2, 1.88 * dm / 2, 0), 0, `car ${car.id} hit parked at frame ${frame}`);
      assert.equal(boxOverlap(cx, cz, cc, cs, 4.5 * dm / 2, 1.88 * dm / 2, bus.at![0]!, bus.at![2]!, 1, 0, 12 * dm / 2, 2.55 * dm / 2, 0), 0, `car ${car.id} hit bus at frame ${frame}`);
      for (const [rx, rz, rh] of riders) {
        if (Math.abs(cx - rx) < 2) passedBike = true;
        assert.equal(boxOverlap(cx, cz, cc, cs, 4.5 * dm / 2, 1.88 * dm / 2, rx, rz, Math.cos(rh), Math.sin(rh), 1.75 * dm / 2, .56 * dm / 2, 0), 0, `car ${car.id} hit cyclist at frame ${frame}`);
      }
    }
    prev = now;
  }
  assert.ok(passedParked && passedBus && passedBike, `must exercise parked=${passedParked} bus=${passedBus} bike=${passedBike}`);
});

it("never hides an already visible car mid-street when a sudden obstacle encloses its spot", () => {
  const d = roadDrivers(), at = (dist: number) => [dist, ROAD_Y, 0, 0] as const;
  const spec = { id: "flow/car/0/10000", place: 50, length: 500, pace: 3, long: 1.9, wide: 0.8, metre: 0.42, tickSeconds: 0.8, open: true, at, red: () => Infinity };
  d.begin(0); d.enter(spec, 50, false); d.interp(0);
  assert.equal(d.read(spec.id, 500, true, at)?.hidden, false);
  // Sudden obstacle wall covering all reachable lateral shifts on the next physics step.
  d.begin(.5);
  for (let z = -3; z <= 3; z += 1.2) d.block(50, z, 0, 6, 1.5, true);
  const next = d.drive({ ...spec, place: 51.5 });
  assert.equal(next?.hidden, false, "visible car must not vanish mid-street when enclosed");
});

it("paused flights and trips into unused corners of a diagonal flight match a fresh opening", () => {
  const flow = flowAt(0, () => 80);
  const boxAt = (x: number, z: number): readonly [number, number, number, number] => [x - 35, x + 35, z - 35, z + 35];
  const snap = (clock: ReturnType<typeof roadClock>, tick: number, box: readonly [number, number, number, number]) => {
    const r = clock({ renderTick: tick, tickSeconds: 15, playbackSecondsPerTick: 15, flows: { byProfile: {}, byCorridor: {}, through: flow } });
    return new Map(appendRoadTrafficPoses(view, [], { seed: "town", ...r }, box, r.tick, scale, "city").filter((p) => p.id?.startsWith("flow/")).map((p) => [p.id!, p]));
  };
  const same = (expected: Map<string, RoadTrafficPose>, got: Map<string, RoadTrafficPose>, label: string) => {
    assert.ok(expected.size >= 3, `${label}: expected >= 3 cars, got ${expected.size}`);
    assert.deepEqual([...got.keys()].sort(), [...expected.keys()].sort(), `${label}: car IDs differ (${got.size} vs ${expected.size})`);
    for (const [id, p] of expected) assert.ok(metres(p, got.get(id)!) < 1e-4, `${label}: ${id} moved ${metres(p, got.get(id)!)}`);
  };
  const pan = roadClock(), target = 2;
  for (let j = 0; j <= 30; j++) snap(pan, target - 1 + j / 30, boxAt(70, 0));
  const fly = (from: readonly [number, number], to: readonly [number, number], steps: number) => {
    let last = new Map<string, RoadTrafficPose>();
    for (let j = 1; j <= steps; j++) {
      const f = j / steps;
      last = snap(pan, target, boxAt(from[0] + (to[0] - from[0]) * f, from[1] + (to[1] - from[1]) * f));
    }
    return last;
  };
  // Diagonal flight from (70, 0) to (430, 200) spans [35, 465] x [-35, 235], enclosing the unseen corner (70, 200).
  same(snap(roadClock(), target, boxAt(430, 200)), fly([70, 0], [430, 200], 24), "diagonal flight arrival");
  snap(pan, target, boxAt(70, 0));
  const freshCorner = snap(roadClock(), target, boxAt(70, 200));
  same(freshCorner, snap(pan, target, boxAt(70, 200)), "direct move into unused corner");
  snap(pan, target, boxAt(70, 0));
  same(freshCorner, fly([70, 0], [70, 200], 12), "flight into unused corner");
});

it("keeps cars clear of a drawn bus moving continuously between session ticks", () => {
  const laneZ = 0.56 * scale, dm = 1 / CITY_UNIT, flow = flowAt(0, () => 40);
  const obsView = buildSessionRoadTraffic({
    signals: [light("a", 5, 0)] as never,
    road: { nodes: nodes.slice(0, 22).join(","), links: [...links.slice(0, 20), ...links.slice(0, 20).reverse()].join(","), signalNodes: { 5: 0 } },
  })!;
  // A bus moving at 6 m/s (37.5 world units per 15 s tick) straight along the lane through a signal queue.
  const busAt = (x: number) => ({ id: "line-bus/1", mode: "bus", service: "line-bus", at: [x, ROAD_Y, laneZ, 0] as [number, number, number, number] });
  const frameFor = (tick: number) => {
    const x0 = 160 + tick * 37.5, x1 = x0 + 37.5;
    const trail = Array.from({ length: 16 }, (_, k) => [x0 + (x1 - x0) * k / 15, ROAD_Y, laneZ, 0] as [number, number, number, number]);
    return { tick, loop: 0, agents: [], vehicles: [{ ...busAt(x1), trail }] };
  };
  const frames = [frameFor(0), frameFor(1), frameFor(2), frameFor(3)];
  const samplers = [frameTransition(frames[0]!, frames[1]!, true)!, frameTransition(frames[1]!, frames[2]!, true)!, frameTransition(frames[2]!, frames[3]!, true)!];
  const clock = roadClock(), bounds = [140, 320, -35, 35] as const;
  let passed = 0, worst = 0;
  for (let j = 0; j < 900; j++) {
    const t = j / 30 / 15, idx = Math.floor(t), frac = t - idx;
    const drawn = samplers[idx]!(frac).vehicles![0]!;
    const bus: RoadTrafficPose = { ...drawn, at: drawn.at!.slice(0, 3), heading: drawn.at![3]!, scale };
    const road = clock({ renderTick: t, tickSeconds: 15, playbackSecondsPerTick: 15, flows: { byProfile: {}, byCorridor: {}, through: flow } });
    const poses = appendRoadTrafficPoses(obsView, [bus], { seed: "town", ...road }, bounds, road.tick, scale, "city");
    const outBus = poses.find((p) => p.id === bus.id) ?? bus;
    for (const car of poses) {
      if (!car.id?.startsWith("flow/") || ((car as { alpha?: number }).alpha ?? 1) < 1) continue;
      if (Math.abs(car.at![0]! - outBus.at![0]!) < 2) passed++;
      const depth = boxOverlap(car.at![0]!, car.at![2]!, Math.cos(car.heading ?? 0), Math.sin(car.heading ?? 0), 4.5 * dm / 2, 1.88 * dm / 2, outBus.at![0]!, outBus.at![2]!, Math.cos(outBus.heading ?? 0), Math.sin(outBus.heading ?? 0), 12 * dm / 2, 2.55 * dm / 2, 0) * CITY_UNIT;
      if (depth > worst) worst = depth;
    }
  }
  assert.ok(passed > 20, `expected bus to pass cars, got ${passed} close frames`);
  assert.equal(worst, 0, `drawn bus overlapped a flow car by ${worst.toFixed(2)} m`);
});
