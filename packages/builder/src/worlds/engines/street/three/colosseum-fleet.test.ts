// The boats for near eyes: as long as the ship of Pisa, light from afar, and their oars where the rowers' hands are.
import { expect, it } from "vitest";
import { HULL } from "../layout/colosseum-ships-plan.ts";
import { cityMapFor } from "../layout/city-map-crop.ts";
import { colosseumSite } from "../layout/colosseum-plan.ts";
import { boatHull, boatOar } from "./colosseum-boat.ts";
import { fleetParts, waterSheet } from "./colosseum-fleet.ts";
import { aboard, alongOar, galleyPose, PORT, sideAt } from "./colosseum-ships-hull.ts";

const M = 2.4, oars = Array.from({ length: HULL.oars * 2 }, (_, i) => ({ ahead: .3 - i * .04, dip: .2 + i * .01 }));

it("puts every oar into the hands of its rower, however the ship lies", () => {
  const list = .2, sunk = .3, [cos, sin] = [Math.cos(.7), Math.sin(.7)], at = [5, 1, -3] as const;
  const parts = fleetParts({ at, turn: [cos, sin], pose: galleyPose(list, sunk, 0, oars, 0), paint: [.4, .1, .1], id: 1, px: 100, shade: true, hull: { u: 0, v: 0, heading: 0, speed: 0, sunk, rowed: 0 } });
  expect(parts).toHaveLength(1 + HULL.oars * 2 + 2);
  for (const [n, side] of [[0, -1], [1, 1]] as const) for (let k = 0; k < HULL.oars; k++) for (const d of [-.88, -.6, 2]) {
    const { rows } = parts[1 + n * HULL.oars + k]!, [x, y, z] = aboard(alongOar(k, side, oars[n * HULL.oars + k]!, d), list, sunk);
    const want = [at[0] + (x * cos - z * sin) / M, at[1] + y / M, at[2] + (x * sin + z * cos) / M];
    want.forEach((v, r) => { expect(rows[r * 4 + 2]! * d + rows[r * 4 + 3]!, `oar ${k} on side ${side} at ${d}`).toBeCloseTo(v, 5); });
  }
});

it("builds a boat of the right size, whose far model costs a fraction of the near one", () => {
  const [near, far] = [boatHull(0), boatHull(1)], xs = near.position.filter((_, i) => i % 3 === 0), long = Math.max(...xs) - Math.min(...xs);
  expect(long).toBeGreaterThan(HULL.long);
  expect(long).toBeLessThan(HULL.long + 1.2);
  expect(near.index.length / 3).toBeLessThan(22_000);
  expect(far.index.length / 3).toBeLessThan(4_600);
  expect(boatOar(1, HULL.oar - PORT.inside, PORT.inside, .72, .19).index.length / 3).toBeLessThan(130);
});

it("turns no face of the planks away from who looks at them", () => {
  const { position: p, normal: n, index } = boatHull(0);
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i]! * 3, index[i + 1]! * 3, index[i + 2]! * 3], u = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!), v = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!);
    const flat = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], area = Math.hypot(...flat), own = [0, 1, 2].map((k) => n[index[i]! * 4 + k]! / 127);
    if (area > 1e-6) expect(flat.reduce((s, x, k) => s + x * own[k]!, 0) / area, `face ${i / 3}`).toBeGreaterThan(-.35);
  }
  expect(sideAt(0, 1, 1)[2]).toBeGreaterThan(0);
});

it("lays the water with its face up", () => {
  const map = cityMapFor("rome")!, p = waterSheet(colosseumSite(map, map.buildings.find(({ name }) => name === "Amphitheatrum Flavium")!));
  for (let i = 0; i < p.length; i += 9) expect((p[i + 5]! - p[i + 2]!) * (p[i + 6]! - p[i]!) - (p[i + 3]! - p[i]!) * (p[i + 8]! - p[i + 2]!), `triangle ${i / 9}`).toBeGreaterThan(0);
});
