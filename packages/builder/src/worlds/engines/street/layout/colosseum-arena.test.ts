// The edge of the Colosseum's arena: its wall of marble with rollers and nets, the two boxes, and the carved stones.
import { describe, expect, it } from "vitest";
import { ancientPaint, citySolids } from "../../../shared/layout/index.ts";
import { drawBoxes } from "./colosseum-box.ts";
import { drawCarving } from "./colosseum-carvings.ts";
import { colosseumSeating } from "./colosseum-crowd.ts";
import { ovalDepth, ovalPoint, BAYS, BOX, colosseumSite, depthOf, EMPEROR_SIDE, PODIUM, SAND } from "./colosseum-plan.ts";
import { drawArenaNets, drawArenaWall } from "./colosseum-podium.ts";
import { cityMapFor } from "./city-map-crop.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";

const map = cityMapFor("rome"), b = map.buildings.find(({ name }) => name === "Amphitheatrum Flavium")!, site = colosseumSite(map, b), [cx, , cz] = site.put(0, 0, 0);
/** East, south and up in metres. */
const local = ([x = 0, y = 0, z = 0]: readonly number[]): readonly [number, number, number] => { const [u, h, v] = site.along(x - cx, y - site.y0, z - cz); return [u * M, v * M, h * M]; };
const drawn = (draw: (m: ReturnType<typeof citySolids>) => void) => { const m = citySolids(); draw(m); return m.faces.map(({ points, paint }) => ({ paint, at: points.map(local) })); };
/** Metres inside the arena wall. */
const over = (u: number, v: number): number => ovalDepth(u, v) - depthOf(PODIUM.front);

describe("the wall round the arena", () => {
  const wall = drawn((m) => { for (let bay = 0; bay < BAYS; bay++) drawArenaWall(m, site, bay); });
  it("is faced with marble from the sand to its coping", () => {
    const face = wall.filter(({ at }) => at.every(([u, v, h]) => Math.abs(over(u, v)) < .12 && h > SAND + .5 && h < PODIUM.parapet - .4));
    expect(face.length).toBeGreaterThan(BAYS * 10);
    expect(new Set(face.map(({ paint }) => paint.finish))).toEqual(new Set(["whiteMarble", "colouredMarble", undefined]));
    expect(face.some(({ paint }) => paint.finish === "plaster")).toBe(false);
  });
  it("has nets that lean over the sand and leave the view of the front row free", () => {
    const nets = drawn((m) => { drawArenaNets(m, site); }).flatMap(({ at }) => at);
    expect(Math.max(...nets.map(([u, v]) => over(u, v)))).toBeCloseTo(1.6, 1);
    // The eyes of the front row are 1.2 m over the seat; from there the middle of the arena stays in sight over every wire.
    const eye = [PODIUM.front + 2.2, PODIUM.floor + .47 + 1.2] as const, blind = (h: number, out: number): number => eye[1] + (h - eye[1]) * (eye[0] / (eye[0] - PODIUM.front + out));
    for (const [u, v, h] of nets) expect(blind(h, Math.max(0, over(u, v)))).toBeLessThan(PODIUM.parapet + 1.2);
  });
});

describe("the boxes on the short axis", () => {
  it("are as wide and deep as the platform found, the emperor's in purple in the north", () => {
    const faces = drawn((m) => { drawBoxes(m, site); }), purple = faces.filter(({ paint }) => paint.css === "rgb(106,36,80)").flatMap(({ at }) => at);
    expect(purple.length).toBeGreaterThan(0); expect(purple.every(([, v]) => v * EMPEROR_SIDE > 0)).toBe(true);
    const floors = faces.flatMap(({ at }) => at).filter(([, , h]) => Math.abs(h - BOX.floor) < .001);
    expect(Math.max(...floors.map(([u]) => Math.abs(u)))).toBeLessThan(BOX.half + .1);
    expect(Math.max(...floors.map(([, v]) => Math.abs(v)))).toBeCloseTo(PODIUM.front + BOX.deep, 1);
  });
  it("hold their people between the walls, higher than the senators", () => {
    const seats = colosseumSeating(map, b), box = seats.filter(({ rank }) => rank === "box").map(({ at }) => local(at)), senators = seats.filter(({ rank }) => rank === "podium").map(({ at }) => local(at));
    expect(box).toHaveLength(8); expect(box.filter(([, v]) => v < 0)).toHaveLength(5);
    for (const [u, v] of box) { expect(Math.abs(u)).toBeLessThan(BOX.half - .8); expect(Math.abs(v)).toBeGreaterThan(PODIUM.front + 1); expect(Math.abs(v)).toBeLessThan(PODIUM.front + BOX.deep); }
    expect(Math.min(...box.map(([, , h]) => h))).toBeGreaterThan(Math.max(...senators.map(([, , h]) => h)));
    for (const [u, v] of senators) expect(Math.abs(u) < BOX.half && Math.abs(v) > 20).toBe(false);
  });
});

it("the carved stones keep their size and look the way they are turned", () => {
  const [u, v] = ovalPoint(3, 0), at: [number, number, number] = [u / M, 0, v / M], m = citySolids();
  drawCarving(m, "griffin", at, [0, 1], 1, ancientPaint("whiteMarble", "#e8e2d6"));
  const points = m.faces.flatMap(({ points: p }) => p.map(([x = 0, y = 0, z = 0]) => [x * M - u, y * M, z * M - v] as const));
  expect(Math.max(...points.map(([, y]) => y))).toBeCloseTo(1.07, 1);
  // Its beak is before it, and both sides are alike.
  expect(Math.max(...points.map(([, , z]) => z))).toBeGreaterThan(.38); expect(Math.max(...points.map(([x]) => x))).toBeCloseTo(-Math.min(...points.map(([x]) => x)), 1);
});
