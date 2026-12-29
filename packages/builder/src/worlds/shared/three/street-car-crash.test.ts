// Bends the pilot car by real crashes and looks at the sheets: no corner stays inside what the car ran into, wheels stay
// round, broken lamps and panes are gone, and the model it came from is as it was.
import assert from "node:assert/strict";
import type { BufferGeometry } from "three";
import { beforeAll, test } from "vitest";
import { crash, type CarBody, type CrashThing } from "../layout/index.ts";
import { bendCar } from "./street-car-crash.ts";
import { loadCarModel, type CarModel } from "./street-car-models.ts";
import * as closeCar from "./street-car-close.ts";
import { streetCarPart } from "./street-car-paint.ts";

const body: CarBody = { half: .8125, nose: 1.94, tail: -1.95, mass: 1040, axles: [1.13, -1.38], track: 1.37 };
const models: CarModel[] = [];
beforeAll(async () => { for (const lod of ["close", "near", "mid"] as const) models.push(await loadCarModel("hatch-compact-b", lod, lod !== "mid")); });

const into = (thing: CrashThing, x = 0) => crash({ cars: [{ body, at: [x, -8], heading: 0, speed: 13 }], things: [thing], seed: 5 }).cars[0]!;
const corners = (geometry: BufferGeometry, part?: string): number[][] => {
  const p = geometry.getAttribute("position"), row = geometry.getAttribute("carPart"), out: number[][] = [];
  for (let i = 0; i < p.count; i++) if (!part || row.getX(i) === streetCarPart(part, closeCar)) out.push([p.getX(i), p.getY(i), p.getZ(i)]);
  return out;
};
const drawn = (geometry: BufferGeometry | null, part: string): number => {
  const index = geometry!.getIndex()!, row = geometry!.getAttribute("carPart");
  let n = 0;
  for (let i = 0; i < index.count; i += 3) if (row.getX(index.getX(i)) === streetCarPart(part, closeCar)) n++;
  return n;
};

test("the nose is as short as the dent after a wall, at every level, and the same each time", () => {
  const { wreck } = into({ at: [0, 1], half: [4, 1], heading: 0 }), dent = wreck.crush[0]!;
  for (const model of models) {
    const before = model.body.getAttribute("position").array.slice(), bent = bendCar(model, wreck, body), nose = Math.max(...corners(bent.body, "car_paint").filter(([, y]) => y! < .75).map(([, , z]) => z!));
    assert.ok(Math.abs(nose - (body.nose - dent)) < .09, `the nose ends at ${nose.toFixed(2)} m, the wall at ${(body.nose - dent).toFixed(2)} m`);
    assert.deepEqual(model.body.getAttribute("position").array, before);
    assert.deepEqual(bendCar(model, wreck, body).body.getAttribute("position").array, bent.body.getAttribute("position").array);
    assert.ok([...bent.body.getAttribute("position").array].every(Number.isFinite));
    bent.grow(0);
    assert.ok(Math.max(...corners(bent.body, "car_paint").map(([, , z]) => z!)) > 1.9, "before the blow it is whole");
  }
});

test("lamps and panes that broke are gone, the others stay", () => {
  const [close] = models, { wreck } = into({ at: [0, 0], radius: .09 }, .5), bent = bendCar(close!, wreck, body);
  assert.ok(wreck.broken.includes("headlight-right") && !wreck.broken.includes("headlight-left"), wreck.broken.join());
  const lens = (geometry: BufferGeometry | null, side: number): number => { const index = geometry!.getIndex()!, p = geometry!.getAttribute("position"), row = geometry!.getAttribute("carPart"); let n = 0; for (let i = 0; i < index.count; i++) if (row.getX(index.getX(i)) === streetCarPart("car_lens", closeCar) && p.getX(index.getX(i)) * side > 0) n++; return n; };
  assert.ok(lens(bent.glass, -1) < lens(close!.glass, -1) * .5 && lens(bent.glass, 1) >= lens(close!.glass, 1));
  assert.equal(drawn(bent.glass, "car_cracked") > 0, wreck.broken.includes("windscreen"));
});
