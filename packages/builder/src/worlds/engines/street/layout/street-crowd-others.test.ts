import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import type { StreetEdge } from "../../../shared/layout/index.ts";
import { othersAlong, type Standing } from "./street-crowd-others.ts";
import { buildCrowdWalkIndex, placeVisibleCrowd } from "./street-crowd-placement.ts";
import { CrowdRoom, ROOM_STRIDE, type WalkRoom } from "./street-crowd-room.ts";
import { busyAt } from "./street-walk-pace.ts";

const M = 2.4;
const way = (x: number, z: number, u: number, v: number): StreetEdge =>
  ({ from: [x, .33, z], to: [u, .33, v], length: Math.hypot(u - x, v - z), surface: "sidewalk" }) as StreetEdge;
// Two pavements 5 m wide with a street of 16 m between them. The simulation sends everybody along the first.
const index = buildCrowdWalkIndex([way(0, 0, 100, 0), way(0, 9, 100, 9)], []);
const room = new CrowdRoom(index, { blocked: (_x, z) => z < -1.2 || z > 10.2 || (z > .9 && z < 8.1), wall: () => false, house: () => false, thing: () => false, shift: () => [0, 0], stamp: () => 0 });
const others = [{ x: 30, y: .33, z: -.2 }, { x: 47, y: .33, z: .1 }, { x: 70, y: .33, z: 9.1 }];

function people(tick: number, travelling: number, minute = 480, standing: typeof others = []): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  for (let frame = 0; frame < 6; frame++) {
    out.length = 0;
    placeVisibleCrowd({ index, room, minute, others: standing, bounds: [-20, 140, -60, 60], crowd: { at: {}, travelling }, recordedMoving: 0, seed: "street", renderTick: tick, residentScale: .7,
      walkLinks: [0, 0, 100, 0, travelling], emit: (pose) => { out.push({ x: pose[0]!, z: pose[2]! }); } });
  }
  return out;
}

describe("a crowd among others", () => {
  it("walks round whoever stands in its way", () => {
    let nearest = Infinity, without = Infinity;
    for (let tick = 0; tick < 300; tick += 1.7) for (const at of others) {
      for (const p of people(tick, 3000, 480, others)) nearest = Math.min(nearest, Math.hypot(p.x - at.x, p.z - at.z) * M);
      for (const p of people(tick, 3000)) without = Math.min(without, Math.hypot(p.x - at.x, p.z - at.z) * M);
    }
    expect(nearest).toBeGreaterThan(.45);
    expect(without).toBeLessThan(.3);
  });

  it("leaves everyone on another level alone", () => {
    expect(people(40, 3000, 480, [{ x: 30, y: 4, z: 0 }])).toEqual(people(40, 3000));
  });

  it("shares a street's people between its two pavements", () => {
    const all = people(40, 60), near = all.filter((p) => p.z < 4).length, far = all.length - near;
    expect(near).toBeGreaterThan(12);
    expect(far).toBeGreaterThan(near * .5);
  });

  it("divides the ground between two ways that run close beside each other", () => {
    const twin = buildCrowdWalkIndex([way(0, 0, 100, 0), way(0, .65, 100, .65)].map((edge) => ({ ...edge, surface: "pavement" }) as StreetEdge), []);
    const open = new CrowdRoom(twin, { blocked: (_x, z) => Math.abs(z) > 1.5, wall: () => false, house: () => false, thing: () => false, shift: () => [0, 0], stamp: () => 0 });
    open.begin(1e6);
    const [a, b] = twin.polylines.map((walk) => open.of(walk)) as [WalkRoom, WalkRoom];
    const across = ({ nodes }: WalkRoom, i: number): number[] => [5, 6].map((k) => nodes[i * ROOM_STRIDE + 2]! + nodes[i * ROOM_STRIDE + 4]! * nodes[i * ROOM_STRIDE + k]!);
    for (let i = 10; i < a.count - 10; i++) expect((Math.min(...across(b, i)) - Math.max(...across(a, i))) * M).toBeGreaterThan(.45);
  });

  it("leaves no long stretch of a street empty while another is full", () => {
    const x = people(40, 160).map((p) => p.x).filter((v) => v > 2 && v < 98).sort((a, b) => a - b), tenths = Array.from({ length: 8 }, (_, i) => x.filter((v) => v >= 2 + i * 12 && v < 14 + i * 12).length);
    expect(Math.min(...tenths)).toBeGreaterThan(x.length / 8 * .5);
    expect(Math.max(...tenths)).toBeLessThan(x.length / 8 * 1.7);
  });

  it("is busiest on the way to work and home, and quiet at night", () => {
    const [morning, noon, evening, night] = [495, 750, 1060, 1320].map((minute) => people(40, 3000, minute).length) as [number, number, number, number];
    expect(morning).toBeGreaterThan(noon * 1.25);
    expect(evening).toBeGreaterThan(noon * 1.25);
    expect(night).toBeLessThan(noon * .7);
    expect(busyAt(undefined)).toBe(1);
    expect(busyAt(1440)).toBeCloseTo(busyAt(0));
  });
});

describe("finding those met along a walk", () => {
  // A bent walk of 90 nodes with room on both sides.
  const nodes = new Float32Array(90 * ROOM_STRIDE), step = .4;
  for (let i = 0; i < 90; i++) nodes.set([i * step, .33, Math.sin(i / 12) * 3, 0, 1, -1.5, 1.5], i * ROOM_STRIDE);
  const room = { nodes, count: 90, step } as unknown as WalkRoom, walk = { minX: 0, maxX: 36, minZ: -3, maxZ: 3 } as Parameters<NonNullable<ReturnType<typeof othersAlong>>>[0];
  let seed = 7;
  const chance = (): number => (seed = seed * 16807 % 2147483647) / 2147483647;
  const standing: Standing[] = Array.from({ length: 400 }, () => ({ x: chance() * 44 - 4, y: .33, z: chance() * 12 - 6 })).sort((a, b) => a.x - b.x);

  it("takes the same node as a search step by step: every fourth one, then those around the best", () => {
    const found = (at: Standing): number[] => [...othersAlong([at])!(walk, room) ?? []];
    let met = 0;
    for (const at of standing) {
      const away = (i: number): number => (at.x - nodes[i * ROOM_STRIDE]!) ** 2 + (at.z - nodes[i * ROOM_STRIDE + 2]!) ** 2;
      const first = (list: number[]): number => list.reduce((best, i) => away(i) < away(best) ? i : best);
      const coarse = first(Array.from({ length: 23 }, (_, i) => i * 4)), around = Array.from({ length: 9 }, (_, i) => coarse - 4 + i).filter((i) => i >= 0 && i < 90);
      const node = first([coarse, ...around]), along = found(at)[0];
      if (along === undefined) continue;
      met++;
      expect(along).toBe(node * step + (at.x - nodes[node * ROOM_STRIDE]!));
    }
    expect(met).toBeGreaterThan(100);
  });

  it("makes nothing for those it passes", () => {
    setFlagsFromString("--expose-gc");
    const gc = runInNewContext("gc") as () => void;
    // All of them stand too far across to be met.
    const all = othersAlong(standing.map(({ x }) => ({ x, y: .33, z: 7 })))!, wide = { ...walk, maxZ: 9 } as typeof walk;
    for (let i = 0; i < 3000; i++) all(wide, room);
    const made = Array.from({ length: 5 }, () => {
      gc();
      const before = process.memoryUsage().heapUsed;
      for (let i = 0; i < 100; i++) all(wide, room);
      return process.memoryUsage().heapUsed - before;
    }).sort((a, b) => a - b)[2]!;
    expect(made / (100 * standing.length), "bytes for each of them").toBeLessThan(4);
  });
});
