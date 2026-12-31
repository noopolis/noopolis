// Bends the pilot car by real crashes and looks at the sheets: no corner stays inside what the car ran into, wheels stay
// round, broken lamps and panes are gone, and the model it came from is as it was.
import assert from "node:assert/strict";
import type { BufferGeometry } from "three";
import { beforeAll, test } from "vitest";
import { crash, type CarBody, type CrashThing } from "../layout/index.ts";
import { bendCar, BentCars } from "./street-car-crash.ts";
import { crashTilt } from "./street-car-layer.ts";
import { CrashPieces } from "./street-car-pieces.ts";
import { detailedCrash } from "./street-car-traffic.ts";
import { personOf } from "./look-person-traits.ts";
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

test("the sheet breaks along hard edges, nothing is drawn out like dough, and the bay under the open bonnet is not empty", () => {
  const [close] = models, { wreck } = into({ at: [0, 1], half: [4, 1], heading: 0 }), bent = bendCar(close!, wreck, body), index = bent.body.getIndex()!, now = bent.body.getAttribute("position").array.slice(), slope = bent.body.getAttribute("normal");
  bent.grow(0);
  const was = bent.body.getAttribute("position").array, paint = streetCarPart("car_paint", closeCar), row = bent.body.getAttribute("carPart"), far = (p: ArrayLike<number>, a: number, b: number): number => Math.hypot(p[a * 3]! - p[b * 3]!, p[a * 3 + 1]! - p[b * 3 + 1]!, p[a * 3 + 2]! - p[b * 3 + 2]!);
  let long = 0, all = 0;
  const slopes = new Map<string, number[][]>();
  for (let i = 0; i < index.count; i++) {
    const a = index.getX(i), b = index.getX(i % 3 === 2 ? i - 2 : i + 1);
    if (row.getX(a) !== paint) continue;
    if (far(was, a, b) > .02) { all++; if (far(now, a, b) > far(was, a, b) * 1.5) long++; }
    const at = [0, 1, 2].map((k) => now[a * 3 + k]!.toFixed(3)).join();
    if (now[a * 3 + 1]! > .85 && now[a * 3 + 2]! > 1) (slopes.get(at) ?? slopes.set(at, []).get(at)!).push([slope.getX(a), slope.getY(a), slope.getZ(a)]);
  }
  assert.ok(long / all < .015, `${long} of ${all} edges grew by half`);
  const hard = [...slopes.values()].filter((list) => list.some((a) => list.some((b) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]! < .82))).length;
  assert.ok(hard > 12, `${hard} corners on a hard edge of the bonnet`);
  assert.ok(drawn(bent.body, "car_steel") > drawn(close!.body, "car_steel"));
});

test("lamps and panes that broke are gone, the others stay", () => {
  const [close] = models, { wreck } = into({ at: [0, 0], radius: .09 }, .5), bent = bendCar(close!, wreck, body);
  assert.ok(wreck.broken.includes("headlight-right") && !wreck.broken.includes("headlight-left"), wreck.broken.join());
  const lens = (geometry: BufferGeometry | null, side: number): number => { const index = geometry!.getIndex()!, p = geometry!.getAttribute("position"), row = geometry!.getAttribute("carPart"); let n = 0; for (let i = 0; i < index.count; i++) if (row.getX(index.getX(i)) === streetCarPart("car_lens", closeCar) && p.getX(index.getX(i)) * side > 0) n++; return n; };
  assert.ok(lens(bent.glass, -1) < lens(close!.glass, -1) * .5 && lens(bent.glass, 1) >= lens(close!.glass, 1));
  assert.equal(drawn(bent.glass, "car_cracked") > 0, wreck.broken.includes("windscreen"));
});

test("twenty collisions keep at most twelve bent cars and dispose the oldest first", () => {
  const dropped: string[] = [], cache = new BentCars(key => dropped.push(key));
  const source = models[2]!, sample = into({ at: [0, 0], radius: .15 });
  const defects = Array.from({ length: 40 }, (_, seed) => ({ body, dents: { ...sample.wreck, seed }, share: 1, blink: false }));
  let disposed = 0;
  try {
    for (const [i, wreck] of defects.entries()) {
      if (i === 12) cache.of("car", source, defects[0]!);
      const [, bent] = cache.of("car", source, wreck);
      bent.body.addEventListener("dispose", () => { disposed++; });
      assert.equal(disposed, Math.max(0, i + 1 - 12));
    }
    assert.deepEqual(dropped, [
      ...Array.from({ length: 11 }, (_, n) => "car:crash" + (n + 2)),
      "car:crash1",
      ...Array.from({ length: 16 }, (_, n) => "car:crash" + (n + 13)),
    ]);
  } finally { cache.dispose(); }
  assert.equal(disposed, 40);
});

test("crashTilt keeps all four wheels within 2 cm of the road even at heavy impact pitch and roll", () => {
  for (const [rawDip, rawLean] of [[0.2, 0.2], [-0.2, -0.2], [0.06, -0.05]] as const) {
    const [dip, lean, lift] = crashTilt(rawDip, rawLean);
    for (const axleZ of body.axles) for (const sideX of [-body.track / 2, body.track / 2]) {
      const wheelY = lift - axleZ * Math.sin(dip) + sideX * Math.sin(lean);
      assert.ok(Math.abs(wheelY) <= 0.02, `wheel (${sideX},${axleZ}) lifted ${(wheelY * 100).toFixed(2)} cm`);
    }
  }
});

test("detailedCrash preserves crashed taxi body colour and roof sign, skips empty stain pools, and strips driver bags", () => {
  const sample = into({ at: [0, 0], radius: .15 });
  const fleet = { road: { taxi: { body: "#f0c832", sign: "#ffe055", stripe: "#1a1a1a" } } } as never;
  const out = detailedCrash([{
    id: "flow/taxi/0/1", mode: "taxi", at: [0, 0.316, 0], turn: [1, 0], scale: 1, step: 0, ink: [0, 0, 0], mesh: {} as never, fleet,
    damage: { pose: { x: 0, z: 0, heading: 0, dip: 0.02, lean: 0, jerk: [0, 0] as const, share: 1, blink: true }, body, dents: sample.wreck, right: false },
  }], [0, 2, 10]);
  assert.equal(out.cars.length, 1);
  assert.equal(out.cars[0]!.paintHex, 0xf0c832);
  assert.equal(out.rest.length, 1, "taxi roof sign mesh must be emitted alongside detailed crashed taxi");
  const pieces = new CrashPieces([], 2.4, { value: [1, 0, 0] }, []);
  assert.equal(pieces.pools.length, 0);
  pieces.dispose();
  for (let i = 0; i < 40; i++) {
    const p = personOf(`driver/${1000 + i}`, false);
    assert.equal(p.bag, "none");
    assert.equal(p.cane, false);
  }
});
