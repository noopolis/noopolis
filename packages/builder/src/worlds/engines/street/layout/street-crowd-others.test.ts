import { describe, expect, it } from "vitest";
import type { StreetEdge } from "../../../shared/layout/index.ts";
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
