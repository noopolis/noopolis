import assert from "node:assert/strict";
import { it } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import type { ThroughFlow } from "../../../core/index.ts";
import { appendRoadTrafficPoses, buildSessionRoadTraffic, roadClock, type RoadTrafficPose } from "./street-traffic-placement.ts";
import { STREETS_BY_HOUR, vehiclesByHour } from "./through-traffic.ts";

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
