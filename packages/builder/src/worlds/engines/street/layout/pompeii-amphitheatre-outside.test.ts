// Guards for the ground round the Amphitheatre on a day of games: stands, carts, sellers, buyers and soldiers are there
// in the hours of the show only, on level free ground, and nothing stands inside another thing or in the way of the crowd.
import assert from "node:assert/strict";
import { test } from "vitest";
import { inFootprint } from "../../../shared/layout/index.ts";
import { cityMap } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { AMPHITHEATRE_PLAN as P, AMPHITHEATRE_STAIRS, amphitheatreFrame } from "./pompeii-amphitheatre-plan.ts";
import { CARTS, GUARDS, OUTSIDE_HOURS, STANDS, outsidePeople } from "./pompeii-amphitheatre-outside.ts";
import { spectatorsAt } from "./pompeii-amphitheatre-stands.ts";
import { streetLevel } from "./pompeii-street-level.ts";
import type { MovingPerson } from "./pompeii-venue-crowd.ts";
import { AMPHITHEATRE, venueBuilding } from "./pompeii-venue-schedule.ts";

const map = cityMap("pompeii"), b = venueBuilding(map, AMPHITHEATRE)!, f = amphitheatreFrame(map, b);
type UV = readonly [number, number];
const uv = ([x = 0, , z = 0]: readonly number[]): UV => [((x - f.cx) * f.ux + (z - f.cz) * f.uz) * M, ((x - f.cx) * f.vx + (z - f.cz) * f.vz) * M];
const outside = (minute: number): MovingPerson[] => { const out: MovingPerson[] = []; outsidePeople(map, b, minute, (p) => out.push(p)); return out; };
const level = ([u, v]: UV): number => { const [x, z] = f.at(u, v); return (streetLevel(map, x, z) - map.groundOffset(x, z)) * M; };

/** A thing on the ground: its middle, which way it faces, and how far it reaches ahead, behind and aside, metres. */
interface Thing { readonly name: string; readonly uv: UV; readonly faces: number; readonly ahead: number; readonly behind: number; readonly aside: number }
const THINGS: readonly Thing[] = [
  ...STANDS.map((s, i): Thing => ({ name: `stand ${i}`, ...s, ahead: 0.45, behind: 0.45, aside: 1.1 })),
  ...CARTS.map((c, i): Thing => ({ name: `cart ${i}`, ...c, ahead: 2.6, behind: 1.75, aside: 0.85 })),
];
const world = (t: Thing, ahead: number, aside: number): UV => { const c = Math.cos(t.faces), s = Math.sin(t.faces); return [t.uv[0] + c * ahead - s * aside, t.uv[1] + s * ahead + c * aside]; };
/** How far a point lies from a thing; 0 inside it. */
const from = (t: Thing, [u, v]: UV): number => {
  const c = Math.cos(t.faces), s = Math.sin(t.faces), du = u - t.uv[0], dv = v - t.uv[1], x = du * c + dv * s, y = -du * s + dv * c;
  return Math.hypot(Math.max(0, x - t.ahead, -t.behind - x), Math.max(0, Math.abs(y) - t.aside));
};
const edge = (t: Thing): UV[] => [t.ahead, (t.ahead - t.behind) / 2, -t.behind].flatMap((a) => [-t.aside, 0, t.aside].map((s) => world(t, a, s)));
const toLine = ([u, v]: UV, a: UV, c: UV): number => {
  const du = c[0] - a[0], dv = c[1] - a[1], t = Math.max(0, Math.min(1, ((u - a[0]) * du + (v - a[1]) * dv) / (du * du + dv * dv)));
  return Math.hypot(u - a[0] - du * t, v - a[1] - dv * t);
};

test("sellers, buyers and soldiers are outside in the hours of the show and at no other time", () => {
  for (const minute of [180, 600, OUTSIDE_HOURS.from - 1, OUTSIDE_HOURS.to + 1, 1330]) assert.equal(outside(minute).length, 0, `nobody at ${minute}`);
  const during = outside(900);
  assert.ok(during.length > STANDS.length + GUARDS.length + 10, `${during.length} people outside`);
  assert.equal(during.filter((p) => p.id.includes(".guard.")).length, GUARDS.length);
  assert.ok(outside(OUTSIDE_HOURS.from + 0.002).every((p) => (p.alpha ?? 1) < 1) && outside(OUTSIDE_HOURS.from + 0.006).some((p) => (p.alpha ?? 1) === 1), "they come into view in a blink");
});

test("stands and carts stand level on free ground, clear of walls, trees, stairs and each other", () => {
  THINGS.forEach((t, i) => {
    const heights = edge(t).map(level);
    assert.ok(Math.max(...heights) - Math.min(...heights) < 0.03, `${t.name} stands on two levels: ${heights.map((h) => h.toFixed(2)).join(" ")}`);
    for (const p of edge(t)) {
      const [x, z] = f.at(...p);
      assert.ok(!map.buildings.some((q) => inFootprint([x, z], q.rings) && !q.hidden), `${t.name} is inside a building`);
      assert.ok((p[0] / (P.outerMajorM / 2)) ** 2 + (p[1] / (P.outerMinorM / 2)) ** 2 > 1, `${t.name} is inside the Amphitheatre`);
      for (const s of AMPHITHEATRE_STAIRS) assert.ok(toLine(p, s.footUV, s.topUV) > s.widthM + 0.3, `${t.name} is in ${s.id}`);
    }
    for (const [x, z] of map.trees) { const d = from(t, uv([x, 0, z])); assert.ok(d > 0.6, `${t.name} is ${d.toFixed(2)} m from a tree`); }
    for (const o of THINGS.slice(i + 1)) for (const p of edge(o)) assert.ok(from(t, p) > 0.5, `${t.name} touches ${o.name}`);
  });
});

test("nobody outside is inside another person, a stand or a cart, or half in the pavement", () => {
  for (const minute of [800, 830, 860, 900, 1000, 1021, 1022, 1025, 1030, 1050]) {
    const here = outside(minute).map((p) => ({ id: p.id, uv: uv(p.at) })), walking: UV[] = [];
    spectatorsAt(map, b, minute, (p) => { const q = uv(p.at); if ((q[0] / 69) ** 2 + (q[1] / 53.5) ** 2 > 1) walking.push(q); });
    here.forEach((p, i) => {
      for (const t of THINGS) assert.ok(from(t, p.uv) > 0.18, `${p.id} is inside ${t.name}`);
      for (const q of here.slice(i + 1)) assert.ok(Math.hypot(p.uv[0] - q.uv[0], p.uv[1] - q.uv[1]) > 0.42, `${p.id} is inside ${q.id}`);
      for (const q of walking) assert.ok(Math.hypot(p.uv[0] - q[0], p.uv[1] - q[1]) > 0.42, `someone walks through ${p.id} at ${minute}`);
      const heights = Array.from({ length: 8 }, (_, k): number => level([p.uv[0] + 0.4 * Math.cos((k * Math.PI) / 4), p.uv[1] + 0.4 * Math.sin((k * Math.PI) / 4)]));
      assert.ok(Math.max(...heights) - Math.min(...heights) < 0.03, `${p.id} stands on the edge of a pavement`);
    });
    for (const t of THINGS) for (const q of walking) assert.ok(from(t, q) > 0.3, `someone walks into ${t.name} at ${minute}`);
  }
});
