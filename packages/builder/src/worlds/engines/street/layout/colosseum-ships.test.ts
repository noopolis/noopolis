// The show with ships in the Colosseum: the ships have room, only the two rams touch another ship, the men are all
// accounted for, and the arena is as before when it is over.
import { describe, expect, it } from "vitest";
import { ARENA_A, ARENA_B, depthOf, ovalPoint, PODIUM, SAND } from "./colosseum-plan.ts";
import { DOCK } from "./colosseum-ships-basin.ts";
import { HOME, rowed, SHIPS, shipAt, STRIKES, type ShipAt } from "./colosseum-ships-course.ts";
import { HANDS, handAt, jumps, onBoard, OPEN_DOORS, type HandAt } from "./colosseum-ships-crew.ts";
import { floorAway, HULL, SHOW, thrill, WATER_DEEP, WATER_TOP, waterAt } from "./colosseum-ships-plan.ts";

type Spot = readonly [number, number];
const outline = (s: ShipAt): readonly Spot[] => {
  const c = Math.cos(s.heading), n = Math.sin(s.heading), half = HULL.wide / 2, bow = HULL.long / 2 + HULL.ram;
  return ([[-HULL.long / 2, -half], [bow, -half], [bow, half], [-HULL.long / 2, half]] as const).map(([a, b]) => [s.u + a * c - b * n, s.v + a * n + b * c]);
};
/** How far two outlines lie into each other, metres; below zero the gap between them. */
function overlap(p: readonly Spot[], q: readonly Spot[]): number {
  let least = Infinity;
  for (const ring of [p, q]) ring.forEach(([u, v], i) => {
    const [a, b] = ring[(i + 1) % 4]!, long = Math.hypot(b - v, a - u), on = (list: readonly Spot[]): number[] => list.map(([x, y]) => (x * (b - v) - y * (a - u)) / long), m = on(p), o = on(q);
    least = Math.min(least, Math.max(...m) - Math.min(...o), Math.max(...o) - Math.min(...m));
  });
  return least;
}
const times = Array.from({ length: SHOW.end * 5 + 1 }, (_, i) => i / 5);

describe("the arena in the year 80", () => {
  it("has its sand before and after, and never lets the water in while a board lies over it", () => {
    expect([floorAway(0), floorAway(SHOW.end), waterAt(0), waterAt(SHOW.end)]).toEqual([0, 0, undefined, undefined]);
    for (const t of times) if (waterAt(t) !== undefined) expect(floorAway(t)).toBe(1);
    expect(waterAt(SHOW.fight)).toBeCloseTo(WATER_TOP, 5);
    expect(SAND - WATER_TOP).toBeCloseTo(.5, 5);
  });
  it("floats the ships from the moment they enter until the last is in its dock", () => {
    expect(HOME).toBeLessThanOrEqual(SHOW.drain);
    for (const ship of SHIPS) for (const t of times) if (shipAt(ship, t)) expect(waterAt(t)! - WATER_TOP + WATER_DEEP).toBeGreaterThan(HULL.draught + .1);
    expect(DOCK.half * 2).toBeGreaterThan(HULL.wide + 1);
  });
});

describe("the fleets", () => {
  it("keep clear of each other and of the wall, but for the two rams", () => {
    const touched = new Set<string>();
    for (const t of times) {
      const out = SHIPS.map((ship) => { const s = shipAt(ship, t); return s && outline(s); });
      out.forEach((p, i) => {
        if (!p) return;
        for (const [u, v] of p) if (Math.abs(u) < 34) expect(Math.hypot(u / ARENA_A, v / ARENA_B)).toBeLessThan(1);
        out.slice(i + 1).forEach((q, k) => { if (q && overlap(p, q) > 0) touched.add(`${i}-${i + 1 + k}`); });
      });
    }
    expect([...touched]).toEqual(SHIPS.filter(({ role, id, foe }) => role === "rams" && id < foe).map(({ id, foe }) => `${id}-${foe}`).concat("2-6").sort());
  });
  it("move no faster than a crew can row, and their oars follow the way made", () => {
    for (const ship of SHIPS) for (const t of times) { const s = shipAt(ship, t); if (s) expect(Math.abs(s.speed)).toBeLessThan(4.6); }
    expect(rowed(SHIPS[1]!, STRIKES[0]!) - rowed(SHIPS[1]!, STRIKES[0]! - 5)).toBeGreaterThan(8);
  });
  it("stir the house most when a ram strikes", () => {
    expect(thrill(0, STRIKES)).toBe(0);
    expect(thrill(STRIKES[0]! + .1, STRIKES)).toBeGreaterThan(.9);
  });
});

describe("the men", () => {
  const place = (at: HandAt, t: number): readonly [number, number, number] => at.at ?? onBoard(shipAt(SHIPS[at.aboard!.ship]!, t)!, at.aboard!.at, waterAt(t) ?? 0);
  it("are eighteen to a ship and eight of the arena", () => {
    expect(HANDS.length).toBe(SHIPS.length * 18 + 8);
    expect(new Set(HANDS.map(({ id }) => id)).size).toBe(HANDS.length);
  });
  it("leave the sand before the first board goes", () => {
    for (const hand of HANDS.filter(({ job }) => job === "staff")) { expect(handAt(hand, .1)).toBeDefined(); expect(handAt(hand, SHOW.open)).toBeUndefined(); }
  });
  it("stand and swim apart from each other", () => {
    for (const t of times) {
      const all = HANDS.flatMap((hand) => { const at = handAt(hand, t); return at && hand.job !== "row" || at?.at ? [{ hand, p: place(at!, t) }] : []; });
      all.forEach(({ hand, p }, i) => { for (const { hand: other, p: q } of all.slice(0, i)) expect(Math.hypot(p[0] - q[0], p[1] - q[1]), `${hand.id} and ${other.id} at ${t}`).toBeGreaterThan(.38); });
    }
  });
  it("are never lost: each comes out of a dock and goes back into one, or climbs out at an open door", () => {
    const doors = OPEN_DOORS.map((bay) => ovalPoint(bay, depthOf(PODIUM.front)));
    for (const hand of HANDS.filter(({ job }) => job !== "staff")) {
      const seen = times.flatMap((t) => { const at = handAt(hand, t); return at ? [[t, at] as const] : []; });
      // No gap on the way, and no leap longer than a jump.
      for (let i = 1; i < seen.length; i++) {
        const [t0, a] = seen[i - 1]!, [t1, b] = seen[i]!, p = place(a, t0), q = place(b, t1);
        expect(t1 - t0, hand.id).toBeCloseTo(.2, 5);
        if (hand.job !== "row" || !a.aboard) expect(Math.hypot(p[0] - q[0], p[1] - q[1]), `${hand.id} at ${t1}`).toBeLessThan(1.3);
      }
      const [t, last] = seen.at(-1)!, [u, v] = place(last, t);
      if (jumps(hand)) expect(Math.min(...doors.map(([x, y]) => Math.hypot(x - u, y - v))), hand.id).toBeLessThan(1.6);
      else expect(Math.abs(u), hand.id).toBeGreaterThan(ARENA_A);
    }
    expect(HANDS.filter(jumps).length).toBe(16);
  });
});
