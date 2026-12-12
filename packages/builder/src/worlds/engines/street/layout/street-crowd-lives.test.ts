import { expect, test } from "vitest";
import { CITY_UNIT, crowdMember, memberTask, type PopulationDay, type PopulationWalk } from "@noopolis/model";
import { normalizeCrowdSample } from "../../../core/index.ts";
import { occupants, resolvePeople, type PersonPosition } from "./street-crowd-lives.ts";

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
