// The carved stones of the Colosseum in the room they have: no door reaches through the outer wall, a beast stands free on its
// seat, and nobody in the full house sits or stands in one.
import { describe, expect, it } from "vitest";
import { citySolids } from "../../../shared/layout/index.ts";
import type { CarvedModel, StoneArrays } from "../../../shared/three/index.ts";
import { cityMapFor } from "../layout/city-map-crop.ts";
import { CITY_UNIT as M } from "../layout/city-map-format.ts";
import { drawColosseumCavea } from "../layout/colosseum-cavea.ts";
import { colosseumPeople, colosseumSeating } from "../layout/colosseum-crowd.ts";
import { COLONNADE, colosseumSite, SEAT_DOORS } from "../layout/colosseum-plan.ts";
import { CUTTINGS, ENDS, PARAPET, slopeBeside, stonePlaces, type StoneName, type StonePlace } from "../layout/colosseum-stones.ts";
import { ROME_SHOW } from "../layout/rome-show-hours.ts";
import { colosseumStoneModels } from "./colosseum-stone-kit.ts";

type V = readonly [number, number, number];
const map = cityMapFor("rome"), b = map.buildings.find(({ name }) => name === "Amphitheatrum Flavium")!, site = colosseumSite(map, b), places = stonePlaces(site), models = (await colosseumStoneModels())!;
/** Metres in the frame of a stone: to its right, up, and the way its front looks. */
const own = ({ at: [ox, oy, oz], front: [fx, fz] }: StonePlace, [x, y, z]: V): V => [((x - ox) * fz - (z - oz) * fx) * M, (y - oy) * M, ((x - ox) * fx + (z - oz) * fz) * M];
const corners = ({ position: p }: StoneArrays): V[] => Array.from({ length: p.length / 3 }, (_, i) => [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!]);
const every = (name: StoneName): V[] => models.get(name)!.levels.flatMap(({ arrays }) => corners(arrays));
const span = (points: readonly V[], k: 0 | 1 | 2): readonly [number, number] => points.reduce<readonly [number, number]>(([a, z], p) => [Math.min(a, p[k]), Math.max(z, p[k])], [Infinity, -Infinity]);
const isEnd = (name: StoneName): boolean => (ENDS as readonly StoneName[]).includes(name);
/** The box round a beast in metres, on its place. */
const boxes = new Map(ENDS.map((name) => { const points = every(name); return [name as StoneName, [span(points, 0), span(points, 1), span(points, 2)] as const]; }));
const cuttings = places.filter(({ name }) => name.startsWith("cutting")), beasts = places.filter(({ name }) => isEnd(name));

describe("a door in a wall", () => {
  it("stays inside the outer wall, and the one at the top is shut in its niche", () => {
    const doors = SEAT_DOORS.filter(({ kind }) => kind === "wall"), stones = places.filter(({ name }) => name.startsWith("gate"));
    expect(stones.map(({ name }) => name)).toEqual(doors.map(({ radius }) => radius === COLONNADE.back ? "gate-shut" : "gate"));
    const back = new Map(["gate", "gate-shut"].map((name) => [name, span(every(name as StoneName), 2)[0]]));
    stones.forEach((stone, i) => { const facade = own(stone, site.at(doors[i]!.bay, 0, doors[i]!.floor))[2]; expect(back.get(stone.name)! * stone.deep, `${doors[i]!.serves} ${doors[i]!.bay}`).toBeGreaterThan(facade + .3); });
    // The wall goes straight behind the frame, and the frame stands out of it on both sides.
    const solid = citySolids(); drawColosseumCavea(solid, site);
    stones.forEach((stone, i) => {
      const walls = solid.faces.map(({ points }) => points.map((p) => own(stone, p as unknown as V))).filter((p) => p.every(([x, , z]) => Math.abs(x) < 9 && Math.abs(z) < .8) && Math.max(...p.map(([, y]) => y)) > 1.9 && Math.min(...p.map(([, y]) => y)) < .01);
      for (const x of [-.87, -.75, .75, .87]) {
        const z = Math.max(...walls.map((p) => { const foot = p.filter(([, y]) => y < .01).sort((a, b) => a[0] - b[0]), [a, c] = [foot[0]!, foot.at(-1)!]; return x < a[0] || x > c[0] ? -Infinity : a[2] + (c[2] - a[2]) * (x - a[0]) / (c[0] - a[0]); }));
        expect(z, `${doors[i]!.serves} ${doors[i]!.bay} ${x}`).toBeLessThan(.012); expect(z).toBeGreaterThan(-.06);
      }
    });
    // Whoever looks in meets a leaf within a hand of the wall.
    for (const { arrays } of (models.get("gate-shut") as CarvedModel).levels) for (let x = -.66; x < .7; x += .11) for (let y = .1; y < 1.8; y += .13) {
      const hit = Array.from({ length: arrays.index.length / 3 }, (_, t) => [0, 1, 2].map((k) => { const v = arrays.index[t * 3 + k]! * 3; return [arrays.position[v]!, arrays.position[v + 1]!, arrays.position[v + 2]!] as const; }) as [V, V, V])
        .some(([p, q, r]) => { const side = (u: V, v: V): number => (v[0] - u[0]) * (y - u[1]) - (v[1] - u[1]) * (x - u[0]); return Math.min(p[2], q[2], r[2]) > -.2 && side(p, q) >= 0 && side(q, r) >= 0 && side(r, p) >= 0 && side(p, q) + side(q, r) + side(r, p) > 1e-9; });
      expect(hit, `${x} ${y}`).toBe(true);
    }
  });
});

describe("a beast at the foot of a balustrade", () => {
  it("is at most 90 cm high", () => { for (const { name, size } of beasts) expect(boxes.get(name)![1][1] * size, name).toBeLessThanOrEqual(.9); });
  it("stands with its whole foot on stone", () => {
    const solid = citySolids(); drawColosseumCavea(solid, site);
    const over = beasts.flatMap((beast, i) => {
      // What lies level under it: the seat, and the stones of its cutting.
      const cutting = cuttings[i >> 1]!, [mx, my, mz] = own(cutting, beast.at), level = (face: readonly V[]): boolean => face.every(([, y]) => Math.abs(y) < .012), { arrays } = models.get(cutting.name)!.levels[0]!, p = corners(arrays).map(([x, y, z]): V => [x - mx, y - my, (z < 0 ? z * cutting.deep : z) - mz]);
      const floors = [...solid.faces.filter(({ points: [q] }) => Math.hypot(q![0]! - beast.at[0], q![2]! - beast.at[2]) * M < 9).map(({ points }) => points.map((q) => own(beast, q as unknown as V))), ...Array.from({ length: arrays.index.length / 3 }, (_, t) => [0, 1, 2].map((k) => p[arrays.index[t * 3 + k]!]!))].filter(level);
      const holds = ([x, , z]: V): boolean => floors.some((face) => face.reduce((odd, [ax, , az], k) => { const [bx, , bz] = face[(k + 1) % face.length]!; return (az > z) !== (bz > z) && x < ax + (bx - ax) * (z - az) / (bz - az) ? !odd : odd; }, false));
      const foot = every(beast.name).filter(([, y]) => y < .02).map(([x, y, z]): V => [x * beast.size, y, z * beast.size]);
      expect(foot.length, beast.name).toBeGreaterThan(3);
      return foot.every(holds) ? [] : [`${beast.name} ${CUTTINGS[i >> 1]!.serves} ${CUTTINGS[i >> 1]!.bay}`];
    });
    expect(beasts).toHaveLength(88); expect(over).toEqual([]);
  });
  it("stands free of the steps, the seats and the post", () => {
    const solid = citySolids(), touched = new Set<string>();
    drawColosseumCavea(solid, site);
    const faces = solid.faces.map(({ points }) => (points.length > 3 ? points : [...points, points[2]!]) as unknown as V[]);
    beasts.forEach((beast, i) => {
      const door = CUTTINGS[i >> 1]!, [[x0, x1], [, high], [z0, z1]] = boxes.get(beast.name)!, s = beast.size;
      const within = ([x, y, z]: V): boolean => x > x0 * s && x < x1 * s && y > .012 && y < high * s && z > z0 * s && z < z1 * s;
      const sampled = (points: readonly V[], n: number): boolean => { for (let a = 0; a <= n; a++) for (let c = 0; c <= 8; c++) { const u = a / n, v = c / 8, p = [0, 1, 2].map((k) => (points[0]![k]! * (1 - u) + points[1]![k]! * u) * (1 - v) + (points[3]![k]! * (1 - u) + points[2]![k]! * u) * v) as unknown as V; if (within(p)) return true; } return false; };
      for (const face of faces) if (Math.hypot(face[0]![0] - beast.at[0], face[0]![2] - beast.at[2]) * M < 8 && sampled(face.map((p) => own(beast, p)), 60)) touched.add(`${beast.name} ${door.serves} ${door.bay} in a row`);
      const cutting = cuttings[i >> 1]!, [mx, my, mz] = own(cutting, beast.at);
      for (const { arrays } of models.get(cutting.name)!.levels) { const p = corners(arrays).map(([x, y, z]): V => [x - mx, y - my, (z < 0 ? z * cutting.deep : z) - mz]); if (Array.from({ length: arrays.index.length / 3 }, (_, t) => [p[arrays.index[t * 3]!]!, p[arrays.index[t * 3 + 1]!]!, p[arrays.index[t * 3 + 2]!]!]).some(([u, v, w]) => Math.max(u![2], v![2], w![2]) > z0 * s && Math.max(u![1], v![1], w![1]) > .012 && sampled([u!, v!, w!, w!], 8))) touched.add(`${beast.name} ${door.serves} ${door.bay} in the post`); }
    });
    expect([...touched]).toEqual([]);
  });
  it("touches nobody in the full house, seated or on their feet, and neither does the balustrade", () => {
    const seats = colosseumSeating(map, b), people = new Map<string, { readonly id: string; readonly at: V; readonly ahead: number; readonly up: number }>(), stood = new Set<string>();
    // Through a wild show nearly everybody is on their feet once.
    for (let beat = 0; beat < 40; beat++) colosseumPeople(map, b, (ROME_SHOW.full + ROME_SHOW.leave) / 2, ({ at, posture }, { id }) => { if (posture !== "seated") stood.add(id); people.set(`${id} ${posture ?? "up"}`, { id, at: at as unknown as V, ahead: posture === "seated" ? .45 : 0, up: posture === "seated" ? .95 : 1.75 }); }, undefined, beat ? { level: 1, beat } : undefined);
    const few = seats.filter((seat) => seat.few);
    expect(new Set([...people.values()].map(({ id }) => id)).size).toBe(few.length); expect(stood.size).toBeGreaterThan(few.length * .9);
    // The dressed house fills the other places too: each of them seated, and on their feet a step ahead.
    for (const { id, at: [x, y, z], step, heading } of seats) {
      people.set(`${id} seated`, { id, at: [x, y, z], ahead: .45, up: .95 });
      for (const ahead of [0, .3 / M]) people.set(`${id} up ${ahead}`, { id, at: [x + Math.cos(heading) * ahead, y - step, z + Math.sin(heading) * ahead], ahead: 0, up: 1.75 });
    }
    expect(people.size).toBeGreaterThan(seats.length * 3 - 1);
    const BODY = .24, touches: string[] = [];
    cuttings.forEach((cutting, i) => {
      const door = CUTTINGS[i]!, { first, rise, deep } = slopeBeside(door), end = deep * cutting.deep, stones = beasts.slice(i * 2, i * 2 + 2).map((beast) => ({ middle: own(cutting, beast.at), box: boxes.get(beast.name)!, size: beast.size }));
      for (const { id, at, ahead, up } of people.values()) {
        if (Math.hypot(at[0] - cutting.at[0], at[2] - cutting.at[2]) * M > 9) continue;
        const [x, y, z] = own(cutting, at), apart = (from: number, to: number, v: number): number => Math.max(from - v, v - to, 0);
        // The body, and before it the knees of who sits.
        for (const step of ahead ? [0, .5, 1] : [0]) {
          const pz = z + step * ahead, hit = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number): boolean => y + up > y0 && y - (ahead ? .4 : 0) < y1 && Math.hypot(apart(x0, x1, x), apart(z0, z1, pz)) < BODY;
          for (const { middle: [mx, my, mz], box: [bx, by, bz], size } of stones) if (hit(mx + bx[0] * size, mx + bx[1] * size, mz + bz[0] * size, mz + bz[1] * size, my, my + by[1] * size)) touches.push(`${id} beast`);
          for (const side of [-1, 1]) if (hit(Math.min(side * PARAPET.inner, side * (PARAPET.outer + .06)), Math.max(side * PARAPET.inner, side * (PARAPET.outer + .06)), -end - .24, -.84, first, first + rise * deep + PARAPET.high)) touches.push(`${id} balustrade`);
        }
      }
    });
    expect([...new Set(touches)]).toEqual([]);
  });
});
