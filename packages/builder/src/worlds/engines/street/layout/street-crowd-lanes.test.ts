import { describe, expect, it, vi } from "vitest";
import type { StreetEdge } from "../../../shared/layout/index.ts";
import { placeLanes } from "./street-crowd-lanes.ts";
import { buildCrowdWalkIndex, placeVisibleCrowd } from "./street-crowd-placement.ts";
import { CrowdRoom, type CrowdGround } from "./street-crowd-room.ts";
import { unitsPerCrowdStep } from "./street-walk-pace.ts";

const M = 2.4;
type Spot = { x: number; z: number; heading: number; size: number };
const way = (from: [number, number], to: [number, number]): StreetEdge =>
  ({ from: [from[0], .33, from[1]], to: [to[0], .33, to[1]], length: Math.hypot(to[0] - from[0], to[1] - from[1]), surface: "sidewalk" }) as StreetEdge;
// A pavement 5 m wide that turns a corner, a side way from its middle, and the pavement across the street. Houses stand
// behind z = -1.2, the kerb runs at z = .9, and a row of trees stands on the line where most people used to walk.
const edges = [way([0, 0], [60, 0]), way([60, 0], [120, 0]), way([120, 0], [120, 50]), way([60, 0], [60, -40]), way([0, 9], [100, 9])];
const trees = Array.from({ length: 14 }, (_, i): [number, number] => [4 + i * 4, .3]);
const ground: CrowdGround = {
  blocked: (x, z) => (z > .9 && z < 8 && x < 119) || (z < -1.2 && (x < 59 || x > 61) && z > -30 && x < 119),
  wall: (x, z) => z < -1.2 && (x < 59 || x > 61) && z > -30 && x < 119,
  house: () => false,
  thing: (x, z) => trees.some(([a, b]) => Math.hypot(a - x, b - z) < .58 / M),
  shift: () => [0, 0],
  stamp: () => 0,
};
const index = buildCrowdWalkIndex(edges, []);
const links = [0, 0, 60, 0, 3000, 60, 0, 120, 0, 40];

function people(tick: number, room = new CrowdRoom(index, ground), seed = "lanes", share = 1): Map<string, Spot> {
  const out = new Map<string, Spot>();
  for (let frame = 0; frame < 12; frame++) {
    out.clear();
    placeVisibleCrowd({ index, share, bounds: [-20, 140, -60, 60], crowd: { at: {}, travelling: 3300 }, recordedMoving: 0, seed, renderTick: tick, residentScale: .7, walkLinks: links, room,
      emit: (pose, _group, id, _moving, size = 1) => { out.set(id, { x: pose[0]!, z: pose[2]!, heading: pose[3]!, size }); } });
  }
  return out;
}
const party = (id: string): string => { const [kind, path, slot] = id.split("."); return kind === "crowd" ? `${path}.${Math.floor(Number(slot) / 3)}` : `${kind}.${path}`; };

describe("the crowd on a pavement's whole width", () => {
  const room = new CrowdRoom(index, ground);

  it("samples whole anonymous parties in place without moving the people that remain", () => {
    const all = people(10, room), small = people(10, room, "lanes", .25);
    expect(small.size).toBeGreaterThan(0);
    expect(small.size).toBeLessThan(all.size / 2);
    for (const [id, pose] of small) expect(pose).toEqual(all.get(id));
  });

  it("never lets two people come closer than 45 cm, or 49 cm in one party, at any moment", () => {
    for (let tick = 0; tick < 400; tick += 7.3) {
      const all = [...people(tick, room)];
      expect(all.length).toBeGreaterThan(60);
      let close = "";
      for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) {
        const [a, p] = all[i]!, [b, q] = all[j]!, apart = Math.hypot(p.x - q.x, p.z - q.z) * M;
        if (apart < (party(a) === party(b) ? .49 : .45)) close = `${a} and ${b} at ${tick}: ${apart} m`;
      }
      expect(close).toBe("");
    }
  });

  it("uses the width there is, in both directions, and nobody walks into a tree, a wall or the street", () => {
    const all = [...people(50, room).values()], street = all.filter((p) => p.x > 3 && p.x < 57 && Math.abs(p.z) < 3);
    const across = street.map((p) => p.z * M);
    expect(Math.max(...across) - Math.min(...across)).toBeGreaterThan(1.8);
    const east = street.filter((p) => Math.abs(p.heading) < 1).length / street.length;
    expect(east).toBeGreaterThan(.25);
    expect(east).toBeLessThan(.75);
    for (const p of all) expect(ground.thing(p.x, p.z) || ground.blocked(p.x, p.z, true), `${p.x} ${p.z}`).toBe(false);
  });

  it("carries as many people as a busy pavement does and sends more to the other side of the street", () => {
    const all = [...people(50, room).values()], metres = 60 * M;
    const near = all.filter((p) => p.x < 60 && p.z < 3 && p.z > -3).length, over = all.filter((p) => p.z > 7 && p.z < 12 && p.x < 100).length;
    expect(near / metres).toBeLessThan(.6);
    expect(near / metres).toBeGreaterThan(.15);
    expect(over).toBeGreaterThan(20);
  });

  it("moves everyone smoothly: at most 5 cm to the side in a fifteenth of a second", () => {
    const step = 1 / 15 / 5, pace = unitsPerCrowdStep(.7) * step * M;
    for (let tick = 0; tick < 200; tick += 9.7) {
      const before = people(tick, room), after = people(tick + step, room);
      for (const [id, p] of before) {
        const q = after.get(id);
        if (!q || Math.hypot(q.x - p.x, q.z - p.z) > 3) continue;
        const dx = (q.x - p.x) * M, dz = (q.z - p.z) * M;
        expect(Math.abs(dz * Math.cos(p.heading) - dx * Math.sin(p.heading)), id).toBeLessThan(.05);
        expect(Math.hypot(dx, dz), id).toBeLessThan(pace * 1.9);
      }
    }
  });

  it("draws the same people from the same seed and moment, whatever was drawn before", () => {
    const again = new CrowdRoom(index, ground);
    people(900, again);
    expect([...people(50, again)]).toEqual([...people(50, room)]);
    expect([...people(50, room, "other")]).not.toEqual([...people(50, room)]);
  });
});

it("resumes a pavement after a slow frame and reuses the finished path until the ground changes", () => {
  let now = 0, stamp = 0, probes = 0;
  const clock = vi.spyOn(performance, "now").mockImplementation(() => now);
  try {
    const walk = index.polylines[0]!, full = new CrowdRoom(index, ground);
    full.begin(Infinity);
    const expected = full.of(walk);
    const room = new CrowdRoom(index, { ...ground, stamp: () => stamp,
      blocked(...args) { now += .1; probes++; return ground.blocked(...args); },
    });
    const slice = () => { now += 1000; room.begin(undefined, 2); return room.of(walk); };
    const strip = slice();
    expect(room.settled).toBe(false);
    expect(slice()).toBe(strip);
    expect(room.settled).toBe(false);
    for (let i = 0; i < expected.count && !room.settled; i++) slice();
    const done = slice(), spent = probes;
    expect(done).toEqual(expected);
    expect(slice()).toBe(done);
    expect(probes).toBe(spent);
    stamp++;
    expect(slice()).toBe(done);
    expect(probes).toBeGreaterThan(spent);
    // A normal paint resumes at the regular rate, even after the touch budget ran out.
    room.begin(Infinity);
    expect(room.of(walk)).not.toBe(done);
    expect(room.settled).toBe(true);
  } finally { clock.mockRestore(); }
});

it("keeps a temporary walk out of a building while the pavement is still being measured", () => {
  const paths = buildCrowdWalkIndex([way([0, 0], [60, 0])], []);
  const house = (x: number) => x > 20 && x < 40;
  const check = vi.fn(house);
  const room = new CrowdRoom(paths, { ...ground, house: check, blocked: house, wall: house });
  room.begin(0);
  const drawn: number[] = [];
  const place = () => placeLanes({ room, bounds: [-1, 61, -2, 2], seedHash: 1, renderTick: 0, baseSpeed: 1, groups: ["blue"],
    bands: [], busy: 1, emit: pose => drawn.push(pose[0]!) }, paths.polylines[0]!, 200, undefined, 200);
  place();
  expect(room.settled).toBe(false);
  expect(drawn.some(x => x < 20)).toBe(true);
  expect(drawn.some(x => x > 40)).toBe(true);
  expect(drawn.filter(house)).toEqual([]);
  check.mockClear();
  place();
  expect(check).not.toHaveBeenCalled();
});
