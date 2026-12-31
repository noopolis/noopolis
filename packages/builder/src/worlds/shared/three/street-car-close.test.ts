// Looks at the close files of the street cars: their size and light, their true width at every level, the wheel on the
// other side, and that a cabin comes only for the few cars beside the eye.
import assert from "node:assert/strict";
import { statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type BufferGeometry, ShaderLib, Vector3, Vector4 } from "three";
import { beforeAll, test } from "vitest";
import { eyeCamera } from "../layout/index.ts";
import { CLOSE_CARS, CLOSE_REACH, STREET_CAR_IDS, type StreetCarPlacement } from "./street-car-catalog.ts";
import * as closeCar from "./street-car-close.ts";
import { StreetCarLayer } from "./street-car-layer.ts";
import { loadCarModel, type CarModel } from "./street-car-models.ts";
import { clearCarPart, streetCarMaterial, streetCarPart } from "./street-car-paint.ts";

const rowOf = (name: string): number => streetCarPart(name, closeCar);
const size = (id: string, lod: string): number => statSync(fileURLToPath(new URL(`./street-cars/${id}-${lod}.glb`, import.meta.url))).size;
const box = (geometry: BufferGeometry, ...parts: string[]): { low: Vector3; high: Vector3; count: number } => {
  const position = geometry.getAttribute("position"), part = geometry.getAttribute("carPart"), rows = parts.map(rowOf), v = new Vector3();
  const low = new Vector3(Infinity, Infinity, Infinity), high = new Vector3(-Infinity, -Infinity, -Infinity);
  let count = 0;
  for (let i = 0; i < position.count; i++) if (rows.includes(part.getX(i))) { v.fromBufferAttribute(position, i); low.min(v); high.max(v); count++; }
  return { low, high, count };
};
const models = new Map<string, CarModel>();
beforeAll(async () => {
  for (const id of CLOSE_CARS) {
    models.set(id, await loadCarModel(id, "close", true));
    models.set(`${id}:right`, await loadCarModel(id, "close", true, true));
  }
});

test("a close file is at most 700 KB and holds a lit cabin, brakes and clear glass", () => {
  for (const id of CLOSE_CARS) {
    assert.ok(STREET_CAR_IDS.includes(id) && size(id, "close") <= 700 * 1024, `${id} ${Math.round(size(id, "close") / 1024)} KB`);
    const { body, glass } = models.get(id)!, light = body.getAttribute("carLight"), part = body.getAttribute("carPart");
    for (const part of Object.keys(closeCar.CLOSE_PARTS)) {
      if (["car_stone", "car_hide", "car_suede", "car_welt", "car_cracked"].includes(part)) continue;
      const name = closeCar.upholstery(id, part);
      assert.ok(box(clearCarPart(rowOf(name), closeCar) ? glass! : body, name).count > 0, `${id} has ${name}`);
    }
    const seal = glass!.getAttribute("carLight"), rows = glass!.getAttribute("carPart");
    let border = 0;
    for (let i = 0; i < seal.count; i++) {
      if (rows.getX(i) !== rowOf("car_window")) continue;
      const d = Math.min(seal.getX(i), seal.getY(i), seal.getZ(i));
      assert.ok(d >= 0);
      if (d === 0) border++;
    }
    assert.ok(border >= 24, id + " has rubber at the edges of the windows");
    let inside = 0, out = 0, seats = 0, paint = 0;
    for (let i = 0; i < part.count; i++) {
      if (part.getX(i) === rowOf("car_carpet")) { inside += light.getW(i) ** 2; seats++; }
      if (part.getX(i) === rowOf("car_paint")) { out += light.getW(i) ** 2; paint++; }
    }
    assert.ok(inside / seats < .25 && out / paint > .5, `${id} carpet ${(inside / seats).toFixed(2)}, paint ${(out / paint).toFixed(2)}`);
  }
});

test("a car has its true width at every level, its wheels stay round and its plates 52 cm wide", async () => {
  const measurements: Record<(typeof STREET_CAR_IDS)[number], number> = { "hatch-compact-b": 1.625, "estate-mid": 1.8, "suv-compact-a": 1.85,
    "hatch-compact-a": 1.68, "hatch-city": 1.56, "estate-compact": 1.746, "suv-compact-b": 1.88, "van-delivery-a": 1.97,
    "saloon-mid": 1.82, "box-city": 1.475, "pickup-crew": 2.03, "suv-large": 2.03, "hatch-classic": 1.65 };
  for (const id of CLOSE_CARS) for (const lod of ["close", "near", "mid", "far"] as const) {
    const { body } = await loadCarModel(id, lod, false), sheet = box(body, "car_paint"), tyre = box(body, "car_tyre");
    // The door skins, below the mirrors: the widest sheet by the middle of the car.
    const position = body.getAttribute("position"), part = body.getAttribute("carPart");
    let door = 0;
    for (let i = 0; i < position.count; i++) if (part.getX(i) === rowOf("car_paint") && Math.abs(position.getZ(i)) < 1.2 && position.getY(i) < .8) door = Math.max(door, Math.abs(position.getX(i)));
    assert.ok(Math.abs(door * 2 / measurements[id] - 1) < (lod === "far" ? .045 : .025), `${id} ${lod} ${(door * 2).toFixed(3)} m`);
    assert.ok(Math.abs(sheet.high.x + sheet.low.x) < .06, `${id} ${lod} symmetric body`);
    for (const sign of [-1, 1]) {
      let left = Infinity, right = -Infinity;
      for (let i = 0; i < position.count; i++) if (part.getX(i) === rowOf("car_plate_yellow") && position.getZ(i) * sign > 0) {
        left = Math.min(left, position.getX(i)); right = Math.max(right, position.getX(i));
      }
      assert.ok(Math.abs(right - left - .52) < .01, `${id} ${lod} plate at ${sign}`);
    }
    assert.ok(tyre.high.x - tyre.low.x < measurements[id] - .005, `${id} ${lod} wheels straight under the sheet, ${(tyre.high.x - tyre.low.x).toFixed(3)} m`);
  }
});

test("with the wheel on the right the cabin turns over, but dials and pedals keep their order", () => {
  for (const id of CLOSE_CARS) {
    const left = models.get(id)!.body, right = models.get(`${id}:right`)!.body;
    const needle = [left, right].map((g) => box(g, "car_needle"));
    assert.ok(needle[0]!.low.x > .1 && needle[1]!.high.x < -.1);
    assert.ok(Math.abs((needle[0]!.low.x - needle[1]!.low.x) - (needle[0]!.high.x - needle[1]!.high.x)) < 1e-4, "the dials move, they do not turn over");
    // Every triangle still faces the way its corners do.
    for (const g of [left, right]) {
      const p = g.getAttribute("position"), n = g.getAttribute("normal"), index = g.getIndex()!, [a, b, c, m] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
      let agree = 0;
      for (let i = 0; i < index.count; i += 3) {
        a.fromBufferAttribute(p, index.getX(i)); b.fromBufferAttribute(p, index.getX(i + 1)).sub(a); c.fromBufferAttribute(p, index.getX(i + 2)).sub(a);
        if (b.cross(c).dot(m.fromBufferAttribute(n, index.getX(i))) >= 0) agree++;
      }
      assert.ok(agree * 3 / index.count > .97, `${id} ${(agree * 3 / index.count).toFixed(3)}`);
    }
  }
});

test("two recessed round outlets meet the centre pad above the radio on every dashboard", () => {
  for (const id of CLOSE_CARS) {
    const { body } = models.get(id)!, part = body.getAttribute("carPart"), p = body.getAttribute("position");
    const rings = [new Set<number>(), new Set<number>()];
    for (let i = 0; i < p.count; i++) {
      if (part.getX(i) !== rowOf("car_steel") || p.getZ(i) < .35 || p.getY(i) < .88) continue;
      const x = p.getX(i);
      if (Math.abs(Math.abs(x) - .073) < .04) rings[Number(x > 0)]!.add(Math.round(p.getX(i) * 1000));
    }
    assert.ok(rings.every(r => r.size >= 16), id + " has two curved vent rims");
  }
});

test("the same lit cabin parts can have pale leather or charcoal seat trim", () => {
  const finishes = new Set<string>();
  for (const id of CLOSE_CARS) {
    for (const part of ["car_cloth", "car_fabric"]) finishes.add(closeCar.upholstery(id, part));
  }
  assert.equal(closeCar.upholstery("estate-mid", "car_cloth"), "car_stone");
  assert.equal(closeCar.upholstery("suv-compact-a", "car_cloth"), "car_cloth");
  assert.equal(finishes.size, 6);
  for (const finish of finishes) assert.ok(closeCar.CLOSE_PARTS[finish]);
});

test("the close shader keeps every line it changes", () => {
  const uniforms = { eye: { value: new Vector3() }, light: { value: new Vector4() }, plate: { value: new Vector4() }, depth: { value: [0, 1, -2] }, night: { lightMap: { value: null } } };
  for (const glass of [false, true]) {
    const shader = { uniforms: {}, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
    streetCarMaterial(null, uniforms, glass, closeCar).onBeforeCompile(shader as never, null as never);
    assert.match(shader.fragmentShader, /carSees\(directLight\.direction\)/);
    assert.ok(shader.fragmentShader.includes("step(23.5, vCarPaint.a)"));
    const plain = { uniforms: {}, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
    streetCarMaterial(null, uniforms, glass).onBeforeCompile(plain as never, null as never);
    assert.ok(plain.fragmentShader.includes("vCarPaint.a>=24."));
    if (glass) assert.match(shader.fragmentShader, /mix\(tint, \.93, carEdge\)/);
    else {
      assert.ok(shader.vertexShader.includes(`if (int(carPart + .5) == ${streetCarPart("car_gap")}) transformed = vec3(0.);`),
        "neither door nor lid guides draw over the panels");
      assert.match(shader.fragmentShader, /distanceToDoor = vec2\(lid, bumper\)/, "rear edges share the filtered door coverage");
      assert.match(shader.fragmentShader, /fwidth\(distanceToDoor\)/, "filter the signed distance before taking its absolute value");
      assert.match(shader.fragmentShader, /halfGap = .0022/, "4.4 mm between the two painted edges");
      assert.match(shader.fragmentShader, /cross\(vCarTurn\[1\], normal\)/, "the sun tangent follows the belt around the tailgate");
      assert.match(shader.fragmentShader, /nonPerturbedNormal = normal/, "clearcoat follows the same sheet as the pigment");
      assert.match(shader.fragmentShader, /carShoulder/, "the reflection turns at the shoulder of each body");
      assert.doesNotMatch(shader.vertexShader, /gl_Position\.xy [+=]/, "a door gap has no minimum screen width");
      assert.match(shader.fragmentShader, /outgoingLight \*= mix\(\.38, 1\., smoothstep/, "the paint in a gap fades to the panel");
      assert.match(shader.fragmentShader, /mix\(byDay, \.18 \* outgoingLight, uCarLight.z\)/, "seats stay in linear light at night");
    }
  }
});

test("only cars beside the eye fetch a cabin, eight at most show one, and dispose lets all go", async () => {
  const layer = new StreetCarLayer(), [id = "hatch-compact-b"] = CLOSE_CARS, inner = layer as unknown as { models: Map<string, CarModel | null>; batches: Map<string, { count: number }> };
  const row = (from: number, count: number): StreetCarPlacement[] => Array.from({ length: count }, (_, i) => ({ id, at: [(i % 4) * .9, 0, from + Math.floor(i / 4) * 2], yaw: 0, paintHex: 0x808080, scale: 1 / 2.4 }));
  const lighting = { gain: [1, 1, 1], glow: 0 } as never, view = eyeCamera([1, .7, 0], Math.PI, 0, 70, 1200, 800);
  const draw = async (cars: StreetCarPlacement[]): Promise<void> => {
    for (let i = 0; i < 100; i++) { layer.emit([{ tile: { cars } }] as never, view, lighting, []); if (i > 3 && [...inner.models.values()].every(Boolean)) return; await new Promise((r) => { setTimeout(r, 20); }); }
  };
  await draw(row(CLOSE_REACH + 1, 4));
  assert.equal(inner.models.has(`${id}:close`), false, "no cabin is fetched for a car farther off");
  await draw(row(1.5, 12));
  assert.equal(inner.batches.get(`${id}:close`)?.count, 8);
  assert.equal(inner.batches.get(`${id}:close:glass`)?.count, 8);
  layer.dispose();
  assert.equal(inner.models.size + inner.batches.size, 0);
});

test("changing places releases both buffers of each cabin and admits only the four nearest kinds", async () => {
  const layer = new StreetCarLayer(), lighting = { gain: [1, 1, 1], glow: 0 } as const;
  const inner = layer as unknown as { models: Map<string, CarModel | null>; batches: Map<string, { mesh: { geometry: BufferGeometry } }> };
  const view = eyeCamera([0, .7, 0], Math.PI, 0, 70, 1200, 800);
  const close = () => [...inner.models.keys()].filter((name) => name.includes(":close"));
  const places = (start: number) => Array.from({ length: 6 }, (_, index): StreetCarPlacement => ({
    id: STREET_CAR_IDS[(start + index) % STREET_CAR_IDS.length]!, at: [0, 0, 1 + .6 * index], yaw: 0, paintHex: 0x334455, scale: 1 / 2.4,
  }));
  const released = new Set<BufferGeometry>();
  let last: BufferGeometry[] = [];
  try {
    for (let i = 0; i < 10; i++) {
      const cars = places(i * 4);
      for (let j = 0; j < 80; j++) {
        layer.emit([{ tile: { cars } }] as never, view, lighting, []);
        assert.ok(close().length <= 4);
        if (j >= 2 && [...inner.models.values()].every(Boolean)) break;
        await new Promise((resolve) => { setTimeout(resolve, 5); });
      }
      assert.deepEqual(close().sort(), cars.slice(0, 4).map(({ id }) => id + ":close").sort());
      for (const old of last) assert.ok(released.has(old));
      last = [...inner.batches].filter(([key]) => key.includes(":close")).map(([, batch]) => batch.mesh.geometry);
      assert.equal(last.length, 8);
      for (const g of last) g.addEventListener("dispose", () => { if (g.index && g.hasAttribute("position")) released.add(g); });
    }
  } finally { layer.dispose(); }
  assert.equal(released.size, 80);
});
