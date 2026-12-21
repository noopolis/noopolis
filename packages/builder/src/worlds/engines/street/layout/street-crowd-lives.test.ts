import { expect, test } from "vitest";
import { CITY_UNIT, crowdMember, memberTask, type PopulationDay, type PopulationWalk } from "@noopolis/model";
import { normalizeCrowdSample } from "../../../core/index.ts";
import { occupants, pavementRoom, resolvePeople, type PersonPosition } from "./street-crowd-lives.ts";

function day(): PopulationDay {
  const walks = [1, -1].map((dir, i): PopulationWalk => ({
    start: "home", to: "market", members: Array.from({ length: 10 }, (_, j) => "cashiers." + (10 * i + j)),
    anchors: { home: "home", work: "market" }, path: [-5 * dir, 0, 5 * dir, 0], approach: [-15 * dir, 0],
  }));
  return {
    version: 1, walks, stays: { cashiers: "\x00".repeat(20) }, places: ["home", "market"],
    bindings: { cashiers: { home: "\x01".repeat(20), work: "\x02".repeat(20) } },
    clock: { minute: 540, seed: "a", uses: { market: "market" }, roles: { cashiers: "cashiers" } },
  };
}

function resolve(data: PopulationDay, t: number, span = 100) {
  const people: PersonPosition[] = [];
  resolvePeople(data, t, [-span, span, -span, span], [], p => people.push(p));
  return people;
}

test("opposing streams pass on their right without contact in any frame", () => {
  const sample = day();
  for (let frame = 0; frame <= 60; frame++) {
    const people = resolve(sample, frame / 60);
    expect(new Set(people.map(p => p.id)).size).toBe(20);
    for (let i = 0; i < people.length; i++) {
      const p = people[i]!;
      expect(p.to).toBe("market");
      expect(crowdMember(sample, p.id)).toMatchObject({ home: "home", role: "cashiers", work: p.to, at: undefined });
      for (let j = 0; j < i; j++) {
        const q = people[j]!;
        expect(Math.hypot(p.x - q.x, p.z - q.z) * CITY_UNIT).toBeGreaterThanOrEqual(0.6);
      }
    }
  }
  expect(resolve(sample, 1)[0]!.x).toBeGreaterThan(resolve(sample, 1)[10]!.x);
});

test("zoom, eviction and seek preserve identity and destination on arrival", () => {
  const sample = day(), first = resolve(sample, 0.6, 8);
  expect(first).toHaveLength(20);
  resolve(sample, 0.6, 2000);
  expect(resolve(structuredClone(sample), 0.6, 8)).toEqual(first);
  const arrived = structuredClone(sample);
  arrived.walks = [];
  arrived.stays.cashiers = "\x02".repeat(20);
  expect(occupants(arrived, "market", 20)).toEqual(first.map(p => p.id));
  const actions = [0, 1, 2, 3].map(step => memberTask(arrived, first[0]!.id, 540 + step / 12).activity);
  expect(actions).toContain("scanning");
  expect(actions).not.toContain("talking");
});

test("old packets stay unchanged and malformed walks cannot enter the renderer", () => {
  const legacy = { travelling: 2, at: { park: 5 } };
  expect(normalizeCrowdSample(legacy)).toEqual(legacy);
  const detail = day();
  expect(normalizeCrowdSample({ ...legacy, detail })?.detail).toBe(detail);
  const damaged = structuredClone(detail);
  damaged.walks[0]!.to = "";
  expect(normalizeCrowdSample({ ...legacy, detail: damaged })?.detail).toBeUndefined();
});

test("park visitors use the mapped resting places before the surrounding floor", () => {
  const sample = day();
  sample.clock!.uses.market = "park";
  sample.walks = [];
  sample.stays.cashiers = "\x02".repeat(3);
  const rest = [[2, .5, 1], [1, .6, 2], [-2, .7, -1]] as const;
  const area = { id: "market", x: 0, y: .33, z: 0, halfW: 10, halfD: 10, rest };
  const people: PersonPosition[] = [];
  resolvePeople(sample, 1, [-20, 20, -20, 20], [area], person => people.push(person),
    (x, z) => x === 1 && z === 2);
  expect(people.map(person => person.id)).toEqual(["cashiers.0", "cashiers.1", "cashiers.2"]);
  expect(people.map(({ x, y, z }) => [x, y, z]).slice(0, 2)).toEqual([rest[0], rest[2]]);
  expect(people[2]?.y).toBe(area.y);
});

test("mechanical park occupants act silently on remembered crowding", () => {
  const sample = day();
  sample.clock!.uses.market = "park";
  sample.walks = [];
  sample.stays.cashiers = "\x02".repeat(20);
  const observed = new Set<string>();
  for (let i = 0; i < 20; i++) {
    const id = "cashiers." + i;
    const phases = [0, 1, 2, 3].map(phase => memberTask(sample, id, 540 + phase / 12));
    const choice = phases.find(p => p.phase === 0)!;
    expect(choice.activity).toBe(choice.memory.memory === "crowded bench" ? "standing" : "sitting");
    expect(phases.every(p => p.activity !== "talking" && p.activity !== "listening")).toBe(true);
    observed.add(choice.activity);
  }
  expect(observed).toEqual(new Set(["standing", "sitting"]));
});

test("occupied space causes a queue along the path and preserves the lane at a corner", () => {
  const data = day();
  data.walks = [{ ...data.walks[0]!, path: [-5, 0, 0, 0, 0, 1.5], approach: [-15, 0] }];
  const reserved = { x: -0.18, z: 1.5 }, people: PersonPosition[] = [];
  resolvePeople(data, 1, [-30, 30, -30, 30], [], p => people.push(p), undefined, 15, [reserved]);
  expect(people).toHaveLength(10);
  for (const p of people) {
    expect(Math.hypot(p.x - reserved.x, p.z - reserved.z) * CITY_UNIT).toBeGreaterThanOrEqual(0.6);
    expect(Math.min(Math.abs(p.x), Math.abs(p.z))).toBeLessThan(0.21);
  }
});

test("one packet forms loose pairs, uses both sides and permits passing at different speeds", () => {
  const sample = day();
  const members = Array.from({ length: 60 }, (_, i) => "cashiers." + i);
  sample.walks = [{ ...sample.walks[0]!, members, approach: [-70, 0] }];
  const first = resolve(sample, 0), halfway = resolve(sample, 0.5);
  expect(first).toHaveLength(members.length);
  expect(halfway.map(person => person.id)).toEqual(members);
  const lanes = [-1, 1].map(side => first.filter(p => p.z * side > 0).sort((a, b) => a.x - b.x));
  for (const lane of lanes) {
    expect(lane.length).toBeGreaterThan(members.length * 0.2);
    const gaps = lane.slice(1).map((p, i) => (p.x - lane[i]!.x) * CITY_UNIT);
    const mean = gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length;
    const variance = gaps.reduce((sum, gap) => sum + (gap - mean) ** 2, 0) / gaps.length;
    expect(variance).toBeGreaterThan(0.1);
  }
  const pairs = first.filter((p, i) => i && Math.abs(first[i - 1]!.x - p.x) * CITY_UNIT < 0.3);
  expect(pairs.length).toBeGreaterThan(5);
  const speeds = halfway.map((p, i) => (p.x - first[i]!.x) * CITY_UNIT / 7.5);
  expect(Math.max(...speeds) - Math.min(...speeds)).toBeGreaterThan(0.1);
  expect(halfway.some((p, i) => i && p.x > halfway[i - 1]!.x && first[i]!.x < first[i - 1]!.x)).toBe(true);
});

test("closed buildings and distant walkers need no personal poses", () => {
  const data = day();
  const far: PopulationWalk = { ...data.walks[0]!, path: [500, 500, 510, 500], approach: [] };
  Object.defineProperty(far, "members", { get() { throw Error("expanded distant people"); } });
  data.walks = [far];
  data.stays.cashiers = "\x02".repeat(20);
  Object.defineProperty(data.stays, "unused", { enumerable: true, get() { throw Error("read a closed building"); } });
  expect(resolve(data, 0.5, 10)).toEqual([]);
  const room = day();
  room.walks = [];
  room.stays.cashiers = "\x02".repeat(20);
  expect(occupants(room, "market", 1)).toEqual(["cashiers.0"]);
  expect(occupants(room, "market", 3)).toEqual(["cashiers.0", "cashiers.1", "cashiers.2"]);
  expect(occupants(room, "market", 1)).toEqual(["cashiers.0"]);
});

test("nested and interrupted draws do not share obstacles, even after the grid grows", () => {
  const sample = day(), expected = resolve(sample, .5), actual: PersonPosition[] = [];
  const reserved = Array.from({ length: 1100 }, (_, i) => ({ x: i + 100, z: -100 }));
  resolvePeople(sample, .5, [-100, 100, -100, 100], [], person => {
    if (!actual.length) expect(resolve(sample, .5)).toEqual(expected);
    actual.push(person);
  }, undefined, 15, reserved);
  expect(actual).toEqual(expected);
  expect(() => resolvePeople(sample, .5, [-100, 100, -100, 100], [], () => { throw Error("cancel"); })).toThrow("cancel");
  expect(resolve(sample, .5)).toEqual(expected);
});

test("a person travelling alone stays within one stride of the recorded position", () => {
  const sample = day(), walk = sample.walks[0]!;
  for (const id of walk.members) {
    const solo = { ...sample, walks: [{ ...walk, members: [id] }] };
    for (const t of [0, 0.5, 1]) {
      const [person] = resolve(solo, t);
      expect(Math.abs(person!.x - (-5 + 10 * t)) * CITY_UNIT).toBeLessThanOrEqual(1.25);
    }
  }
});

test("simultaneous two-person trips do not leave as one crowd", () => {
  const sample = day(), walk = sample.walks[0]!;
  let singles = 0, pairs = 0, larger = 0;
  for (let i = 0; i < 80; i++) {
    const walks = Array.from({ length: 4 }, (_, j) => {
      const first = 8 * i + 2 * j;
      return { ...walk, members: ["cashiers." + first, "cashiers." + (first + 1)] };
    });
    const people = resolve({ ...sample, walks }, 0.5);
    expect(people).toHaveLength(8);
    const remaining = new Set(people);
    for (const p of remaining) {
      const group = [p];
      remaining.delete(p);
      for (const a of group) for (const b of remaining) {
        if (Math.hypot(a.x - b.x, a.z - b.z) * CITY_UNIT > 1.35) continue;
        remaining.delete(b);
        group.push(b);
      }
      if (group.length === 1) singles++;
      else if (group.length === 2) pairs++;
      else larger++;
    }
  }
  expect(singles).toBeGreaterThan(pairs + larger);
  expect(pairs).toBeGreaterThan(larger);
});

test("mapped pedestrian streets use their width and narrow before a crossing", () => {
  const room = pavementRoom([
    { id: "shops", label: "", kind: "walkway", surface: "pavement", points: [[-16, 0, 0], [16, 0, 0]], halfWidth: 0.85, walkWidth: 2.6 },
    { id: "kerb", label: "", kind: "walkway", surface: "sidewalk", points: [[-16, 0, 1], [16, 0, 1]], halfWidth: 0.34 },
  ]);
  expect(room(0, 0, 1, 0)).toBeGreaterThan(0.9);
  expect(room(15.7, 0, -1, 0)).toBeCloseTo(0.1);
  expect(room(0, 0, 0, 1)).toBe(0);
  expect(room(0, 1, 1, 0)).toBe(0);
  const sample = day(), people: PersonPosition[] = [];
  resolvePeople(sample, 0.5, [-25, 25, -25, 25], [], p => people.push(p), undefined, 15, [], undefined, room);
  expect(people).toHaveLength(20);
  expect(people.every(p => Math.abs(p.z) <= 1.14)).toBe(true);
  for (const sign of [-1, 1]) expect(people.some(p => sign * p.z > 0.6)).toBe(true);
});

test("pace and release offsets stay continuous across a recorded tick", () => {
  const sample = day(), next = day();
  for (const walk of next.walks) {
    const [x, , end] = walk.path;
    walk.path = [end!, 0, end! * 3, 0];
    walk.approach = [x!, 0, ...walk.approach];
  }
  next.clock!.minute += 0.25;
  const end = resolve(sample, 1), start = resolve(next, 0);
  expect(start).toHaveLength(end.length);
  for (const [i, p] of start.entries()) {
    expect(p.id).toBe(end[i]!.id);
    expect(p.x).toBeCloseTo(end[i]!.x, 8);
    expect(p.z).toBeCloseTo(end[i]!.z, 8);
  }
});

test("partners stay abreast but a stranger moving in the same direction gets extra space", () => {
  const sample = day();
  sample.walks = [{ ...sample.walks[0]!, members: ["cashiers.4", "cashiers.5"] }];
  const [leader, partner] = resolve(sample, 0.5);
  expect(Math.abs(leader!.x - partner!.x)).toBeLessThan(0.015);

  function withStranger(heading?: number) {
    const people: PersonPosition[] = [];
    const obstacle = { x: leader!.x + 0.5, z: leader!.z, ...(heading === undefined ? {} : { heading }) };
    resolvePeople(sample, 0.5, [-100, 100, -100, 100], [], p => people.push(p), undefined, 15, [obstacle]);
    return leader!.x - people[0]!.x;
  }
  expect(withStranger(0)).toBeCloseTo(1.8 / CITY_UNIT - 0.5, 10);
  expect(withStranger(Math.PI)).toBeLessThan(0.01);
  expect(withStranger()).toBe(withStranger(Math.PI));
});

test("detailed footsteps advance with path distance rather than an independent clock", () => {
  const sample = day();
  sample.walks = [{ ...sample.walks[0]!, members: ["cashiers.0"] }];
  const a = resolve(sample, .3)[0]!, b = resolve(sample, .7)[0]!;
  expect(b.stride! - a.stride!).toBeCloseTo(b.x - a.x);
});
