// The Colosseum after its measured drawings: its size and section, the gates on the axes, and the ways of its people.
import { describe, expect, it } from "vitest";
import { citySolids, WAYS } from "../../../shared/layout/index.ts";
import { awningForSun, awningHides, FURLED, REACH, SPREAD, STRIPS } from "./colosseum-awning.ts";
import { drawColosseumCavea } from "./colosseum-cavea.ts";
import { colosseumArrivals, colosseumPeople, colosseumSeating, LONGEST, wayIn, wayOfSeat } from "./colosseum-crowd.ts";
import { drawColosseumFoot, drawColosseumOutside, PAVING } from "./colosseum-outside.ts";
import { BAYS, colosseumSite, cuttingAt, cuttingBay, cuttingEnd, CUT_ROWS, EMPEROR_SIDE, ENTRY_BAYS, GATE, gateNumber, HALF_A, HALF_B, RANKS, SEAT_DOORS, STOREYS, TOP } from "./colosseum-plan.ts";
import { STATUE_PLACES } from "./colosseum-statues.ts";
import { cityMapFor } from "./city-map-crop.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { ROME_SHOW } from "./rome-show-hours.ts";

const map = cityMapFor("rome"), b = map.buildings.find(({ name }) => name === "Amphitheatrum Flavium")!, site = colosseumSite(map, b);
const drawn = (draw: typeof drawColosseumCavea): readonly (readonly [number, number, number])[] => {
  const m = citySolids();
  draw(m, site);
  const [cx, , cz] = site.put(0, 0, 0);
  return m.faces.flatMap(({ points }) => points.map(([x = 0, y = 0, z = 0]) => { const [u, h, v] = site.along(x - cx, y - site.y0, z - cz); return [u * M, h * M, v * M] as const; }));
};
const cavea = drawn(drawColosseumCavea), outside = drawn(drawColosseumOutside);

describe("the measured body", () => {
  it("has the size of the plan", () => {
    const wall = outside.filter(([, h]) => h > 34 && h < 45), reach = (k: 0 | 2): number => Math.max(...wall.map((p) => Math.abs(p[k])));
    expect(reach(0)).toBeGreaterThan(HALF_A); expect(reach(0)).toBeLessThan(HALF_A + 1.3);
    expect(reach(2)).toBeGreaterThan(HALF_B); expect(reach(2)).toBeLessThan(HALF_B + 1.3);
    expect(Math.max(...outside.map((p) => p[1]))).toBeCloseTo(TOP, 0);
  });
  it("lays every board of the top rank along its wall", () => {
    const m = citySolids(), foot = site.y0 + (RANKS[4]!.height[0] - .1) / M;
    drawColosseumCavea(m, site);
    const boards = m.faces.filter(({ points, paint }) => paint.finish === "timber" && points.every(([, y = 0]) => y > foot));
    expect(boards.length).toBeGreaterThan(BAYS * 24);
    for (const { points, paint } of boards) {
      // The long side of a board's face lies on the row, level.
      const sides = points.map((p, i) => { const q = points[(i + 1) % points.length]!; return [q[0]! - p[0]!, q[2]! - p[2]!, Math.abs(q[1]! - p[1]!)] as const; }).filter(([, , rise]) => rise < 1e-6), [x, z] = sides.reduce((a, c) => Math.hypot(c[0], c[1]) > Math.hypot(a[0], a[1]) ? c : a);
      if (Math.hypot(x, z) * M < .8) continue;
      const angle = (paint.way ?? NaN) / WAYS * 2 * Math.PI;
      expect(Math.abs(Math.cos(angle) * z - Math.sin(angle) * x) / Math.hypot(x, z), "the grain and the row, as the sine between them").toBeLessThan(.03);
    }
  });
  it("follows the drawn section within 0.3 m", () => {
    // Radius on the short axis and height, read off the measured section.
    const section = [[24, -1.3], [24, 3], [28.1, 4], [43.6, 12.9], [46.9, 15], [61.8, 24.5], [63, 24.5], [64.4, 31.5], [69.1, 34.8], [70.9, 37], [76, 42.5], [77.2, 48.6]] as const;
    const south = cavea.filter(([u, , v]) => v > 0 && Math.abs(u) < 8).map(([u, h, v]) => {
      // Back onto the short axis along the oval the point lies on.
      let radius = v;
      for (let i = 0; i < 6; i++) { const a = HALF_A - (HALF_B - radius) * (HALF_A - 41.5) / (HALF_B - 24); radius = v / Math.sqrt(1 - (u / a) ** 2); }
      return [radius, h] as const;
    });
    for (const [r, h] of section) expect(Math.min(...south.map(([x, y]) => Math.hypot(x - r, y - h))), `${r} m out, ${h} m high`).toBeLessThan(.3);
  });
  it("has its four gates on the axes, the emperor's in the north, and numbers on the other 76 arches", () => {
    const [cx, , cz] = site.put(0, 0, 0), side = (bay: number): readonly number[] => { const [x, , z] = site.at(bay, 0, 0); return site.along(x - cx, 0, z - cz).map((n) => Math.round(n * M * 10) / 10 + 0); };
    expect(side(GATE.emperor)).toEqual([0, 0, -HALF_B]); expect(side(GATE.giver)).toEqual([0, 0, HALF_B]); expect(EMPEROR_SIDE).toBe(-1);
    expect(side(GATE.dead)).toEqual([HALF_A, 0, 0]); expect(side(GATE.parade)).toEqual([-HALF_A, 0, 0]);
    expect(site.at(GATE.emperor, 0, 0)[2]).toBeLessThan(cz);
    const numbers = Array.from({ length: BAYS }, (_, bay) => gateNumber(bay)).filter((n) => n !== undefined);
    expect(Object.values(GATE).map(gateNumber)).toEqual([undefined, undefined, undefined, undefined]);
    expect([...numbers].sort((p, q) => p - q)).toEqual(Array.from({ length: 76 }, (_, i) => i + 1));
    // The numbers that survive, 23 to 54, stand on the north side: 38 and 39 beside its gate.
    expect([gateNumber(19), gateNumber(61), gateNumber(59)]).toEqual([1, 38, 39]);
  });
  it("lays its paving under the streets and on top of the ground elsewhere", () => {
    const foot = drawn(drawColosseumFoot), edge = (bay: number): number => {
      const [cx, , cz] = site.put(0, 0, 0), [x, y, z] = site.at(bay, -PAVING, 0), [u, , v] = site.along(x - cx, y - site.y0, z - cz);
      return Math.max(...foot.filter((p) => Math.hypot(p[0] - u * M, p[2] - v * M) < .01).map((p) => p[1])) - site.ground(bay, -PAVING);
    };
    const bays = Array.from({ length: BAYS }, (_, i) => i + .25), streets = bays.filter((bay) => !site.free(bay, -PAVING));
    expect(streets.length).toBeGreaterThan(0); expect(streets.length).toBeLessThan(BAYS / 2);
    for (const bay of bays) if (streets.includes(bay)) expect(edge(bay)).toBeLessThan(0); else expect(edge(bay)).toBeGreaterThan(.05);
  });
  it("shows the 156 figures its museum counts, in all upper arches but four over the gates", () => {
    expect(STATUE_PLACES).toHaveLength(156);
    expect(STATUE_PLACES.every(({ bay, sill }) => STOREYS.slice(bay % 20 === 0 ? 2 : 1).some((s) => s.sill === sill))).toBe(true);
  });
});

describe("the ways of the people", () => {
  const seats = colosseumSeating(map, b), few = seats.filter((s) => s.few), some = seats.filter((_, i) => i % 13 === 0);
  it("lead from the square through a numbered arch and a door between the rows to the seat", () => {
    expect(few.length).toBeGreaterThan(6000); expect(few.length).toBeLessThan(10_500);
    for (const seat of some) {
      const { legs, length } = wayOfSeat(site, seat), [out, hidden, inside] = legs, end = inside!.points.at(-1)!, door = seat.door;
      expect(length * M).toBeLessThan(LONGEST);
      expect(hidden!.hidden).toBe(true);
      if (!door || seat.rank === "box") continue;
      expect(ENTRY_BAYS[seat.rank]).toContain(seat.arch); expect(gateNumber(seat.arch)).toBeDefined();
      const from = door.kind === "wall" ? site.at(door.bay, HALF_B - door.radius, door.floor) : site.at(cuttingBay(door, cuttingEnd(door)), HALF_B - cuttingEnd(door), door.floor);
      inside!.points[0]!.forEach((n, k) => { expect(n).toBeCloseTo(from[k]!, 5); });
      expect(Math.hypot(end[0] - seat.at[0], end[2] - seat.at[2]) * M).toBeLessThan(.6);
      expect((seat.at[1] - end[1]) * M).toBeCloseTo(seat.step * M, 5);
      expect(out!.points.at(-1)![1]).toBeCloseTo(site.y0, 5);
    }
  });
  it("never cross a cutting along a row", () => {
    for (const rank of RANKS) for (const door of SEAT_DOORS.filter((d) => d.kind === "slope")) {
      const cut = cuttingAt(rank, door.bay);
      if (cut) for (let row = cut.row; row < cut.row + CUT_ROWS; row++) for (const side of [-1, 1]) {
        const { aisle } = wayIn(rank, row, door.bay + side * .4);
        const round = ((aisle - door.bay + BAYS * 1.5) % BAYS) - BAYS / 2;
        if (rank.id !== "podium" && cut.row > 0) expect(round * side, `${rank.id} ${row} ${door.bay}`).toBeGreaterThan(0);
      }
    }
  });
  it("fill the house in the morning and empty it before dusk", () => {
    const count = (minute: number): number => { let n = 0; colosseumPeople(map, b, minute, () => { n++; }); return n; };
    expect(count(ROME_SHOW.open - 5)).toBe(0); expect(count(ROME_SHOW.full + 1)).toBe(few.length); expect(count(12 * 60)).toBe(few.length);
    expect(count(ROME_SHOW.end + 5)).toBe(0);
    expect(count(8 * 60)).toBeGreaterThan(few.length * .3); expect(count(8 * 60)).toBeLessThan(few.length * .8);
  });
  it("take in the whole house, as those of the old figures", () => {
    const there = new Uint8Array(seats.length), count = (minute: number): readonly [number, number] => { let walks = 0; colosseumArrivals(map, b, minute, there, () => { walks++; }); return [there.reduce((n, v) => n + v, 0), walks]; };
    expect(count(12 * 60)).toEqual([seats.length, 0]); expect(count(ROME_SHOW.open - 5)).toEqual([0, 0]);
    const [sit, walk] = count(8 * 60);
    expect(sit).toBeGreaterThan(seats.length * .3); expect(sit).toBeLessThan(seats.length * .8); expect(walk).toBeGreaterThan(50); expect(walk).toBeLessThan(900);
  });
});

it("the awning goes in only as far as its shadow falls on seats, and follows the sun", () => {
  const sun = (altitude: number, azimuth: number): [number, number, number] => { const a = altitude * Math.PI / 180, z = azimuth * Math.PI / 180; return [Math.cos(a) * Math.sin(z), Math.sin(a), -Math.cos(a) * Math.cos(z)]; };
  const morning = awningForSun(sun(20, 125)), noon = awningForSun(sun(60, 180)), sum = (state: readonly number[], from: number, to: number): number => state.slice(from, to).reduce((n, x) => n + x, 0);
  expect(noon).toHaveLength(STRIPS); expect(Math.max(...noon)).toBe(REACH);
  expect(awningForSun([1, 0, 0])).toEqual(FURLED);
  expect(morning).not.toEqual(noon);
  expect(sum(noon, 0, 120)).toBeGreaterThan(0);
});

it("the awning hides the seats below it from an eye above, and nothing from an eye in the arena", () => {
  const above = [-150, 120, 150] as const, seats = [[0, -62, 30], [45, -50, 30], [-30, -55, 30], [0, 45, 16]] as const;
  for (const seat of seats) {
    expect(awningHides(SPREAD, above, seat), `${seat}`).toBe(true); expect(awningHides(FURLED, above, seat)).toBe(false);
    expect(awningHides(SPREAD, [0, 0, 1], seat)).toBe(false);
  }
  // The middle stays open: straight down one sees the sand, and through the ring the far first rows.
  expect(awningHides(SPREAD, [0, 0, 150], [10, 5, -1])).toBe(false); expect(awningHides(SPREAD, above, [60, 0, 14])).toBe(false);
});
