import assert from "node:assert/strict";
import { it } from "vitest";
import { CITY_UNIT, validateSociety } from "@noopolis/model";
import { amsterdamSociety } from "../../../../simulation/cities/index.ts";
import type { ThroughFlow } from "../../../core/index.ts";
import { PEOPLE_SCALE, RESIDENT_SCALE, ROAD_Y } from "./city-map-levels.ts";
import { packSessionTrafficRoad, type CityRoadTrafficPlan } from "./city-traffic-codec.ts";
import { installCityRoadTraffic } from "./city-traffic-lower.ts";
import { boxOverlap } from "./street-car-following.ts";
import { appendRoadTrafficPoses, buildSessionRoadTraffic, roadClock, type RoadTrafficPose } from "./street-traffic-placement.ts";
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
    const canvas = { parentElement: pane, width: 800, height: 600, getContext: () => null } as unknown as HTMLCanvasElement;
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

it("keeps legacy recordings identical, makes jumps repeatable, obeys red on entry, and avoids parked/transit/cycle obstacles", () => {
  // Goal A: legacy frame without flows.through bypasses roadClock/drivers completely.
  const legacyClock = roadClock();
  const legacyRoad = legacyClock({ renderTick: 12.5, tickSeconds: 15, playbackSecondsPerTick: 15, flows: { byProfile: { car: 8 }, byCorridor: {} } });
  assert.equal(legacyRoad.drivers, undefined);
  assert.equal(legacyRoad.tick, 12.5);
  assert.equal(legacyRoad.through, undefined);

  // Goal B: two jumps to the same tick match to 0 m and agree with continuous play.
  const flow = flowAt(0, () => 24);
  const stepTo = (clock: ReturnType<typeof roadClock>, from: number, to: number) => {
    let out = new Map<string, RoadTrafficPose>();
    for (let t = from; t <= to + 1e-9; t += .25) {
      const r = clock({ renderTick: t, tickSeconds: 15, playbackSecondsPerTick: .25, flows: { byProfile: {}, byCorridor: {}, through: flow } });
      out = draw(t, flow, r as never);
    }
    return out;
  };
  const contClock = roadClock(), atCont = stepTo(contClock, 0, 20);
  stepTo(contClock, 20.25, 35);
  const backJump = stepTo(contClock, 20, 20), freshJump = stepTo(roadClock(), 20, 20);
  assert.equal(backJump.size, freshJump.size);
  for (const [id, p] of backJump) assert.equal(metres(p, freshJump.get(id)!), 0);
  let within1m = 0, maxDiff = 0;
  for (const [id, p] of atCont) {
    const q = backJump.get(id); assert.ok(q, `missing ${id} after jump`);
    const d = metres(p, q); if (d <= 1) within1m++; if (d > maxDiff) maxDiff = d;
  }
  assert.ok(within1m / atCont.size >= .95 && maxDiff <= 10, `${within1m}/${atCont.size}, max ${maxDiff} m`);

  // Goal C & D: appearing near a red light stays behind stop line, and cars avoid parked cars, buses and bikes.
  const obsView = buildSessionRoadTraffic({
    signals: [light("a", 5, 0)] as never,
    places: { p0: { id: "p0", label: "p0", kind: "street", at: [150, ROAD_Y, .4], capacity: 1, spots: [[150, ROAD_Y, .4, 0]] } },
    road: { nodes: nodes.slice(0, 22).join(","), links: links.slice(0, 20).join(","), signalNodes: { 5: 0 } },
  })!;
  const bus: RoadTrafficPose = { id: "bus/0", mode: "bus", at: [320, ROAD_Y, .4], heading: 0, scale };
  const c = roadClock(), dm = 1 / CITY_UNIT;
  // Cycle link directly along the road lane.
  const cycleLinks = [80, .4, 220, .4, 4, 0, 0, 0, 0];
  for (let frame = 0; frame < 60; frame++) {
    const t = frame * (1 / 30 / 15);
    const road = c({ renderTick: t, tickSeconds: 15, playbackSecondsPerTick: 15, flows: { byProfile: {}, byCorridor: {}, through: flow }, cycleLinks });
    const poses = appendRoadTrafficPoses(obsView, [bus], { parkedAt: { p0: { car: 1 } }, seed: "town", ...road }, everywhere, road.tick, scale, "city");
    const cars = poses.filter((p) => p.id?.startsWith("flow/") && ((p as { alpha?: number }).alpha ?? 1) === 1);
    const parked = poses.find((p) => p.parked)!;
    for (const car of cars) {
      const ch = car.heading ?? 0, cx = car.at![0]!, cz = car.at![2]!;
      assert.equal(boxOverlap(cx, cz, Math.cos(ch), Math.sin(ch), 4.5 * dm / 2, 1.88 * dm / 2, parked.at![0]!, parked.at![2]!, 1, 0, 4.5 * dm / 2, 1.88 * dm / 2, 0), 0);
      assert.equal(boxOverlap(cx, cz, Math.cos(ch), Math.sin(ch), 4.5 * dm / 2, 1.88 * dm / 2, bus.at![0]!, bus.at![2]!, 1, 0, 12 * dm / 2, 2.55 * dm / 2, 0), 0);
    }
  }
});
