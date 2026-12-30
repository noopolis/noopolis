import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { RawShaderMaterial, Raycaster, Vector3, type Mesh, type Object3D } from "three";
import { citySolids, placeFixture, type PlacedFixture } from "../layout/index.ts";
import { preloadInteriorKit } from "./interior-kit-files.ts";
import { FlatLayer } from "./flat-detail.ts";
import { cooking, washing } from "./flat-hands.ts";
import { Fittings, ovenPane, runningWater, stoveControls, washstand, workingBurner } from "./flat-fittings.ts";
import { utensil, type Pieces } from "./flat-utensils.ts";

const place = (name: string): PlacedFixture => ({ id: name, name, scale: [1, .71, 1], heading: Math.PI / 2, at: [3, 1, 0] });

function points(pieces: Pieces) {
  const material = new RawShaderMaterial(), { geometry } = pieces.mesh(material);
  const a = geometry.getAttribute("position"), b = geometry.getAttribute("color"), n = geometry.getAttribute("normal");
  const vertices = Array.from({ length: a.count }, (_, i) => ({
    x: a.getX(i), y: a.getY(i), z: a.getZ(i), r: b.getX(i), g: b.getY(i), nx: n.getX(i), ny: n.getY(i),
  }));
  geometry.dispose(); material.dispose();
  return vertices;
}

test("the oven has one flat dark pane, with a warm centre only in use", () => {
  const f = place("cooker-60");
  const off = points(ovenPane(f, false)), on = points(ovenPane(f, true));
  assert.equal(new Set(on.map(v => v.z)).size, 1);
  assert.equal(new Set(on.map(v => v.x + "," + v.y)).size, on.length);
  assert.equal(on.length, off.length);
  assert.ok(off.every(v => v.r < .16 && v.g < .18));
  assert.ok(on.some(v => v.r > .6 && v.g < .4));
  assert.ok(on.filter(v => v.r > .6).length < on.length * .1);
});

test("only the ring beneath the pan heats and only its control rotates", () => {
  const off = points(stoveControls(false)), on = points(stoveControls(true));
  const pan = cooking(11).tools.find(v => v.name === "pan")!.at;
  const glow = on.filter(v => v.r > .66 && v.g < .52);
  assert.ok(off.every(v => v.r <= .66 || v.g >= .52));
  const ring = glow.filter(v => v.y > -.001), mark = glow.filter(v => v.y < -.02);
  assert.ok(ring.length && mark.length);
  assert.ok(ring.every(v => Math.hypot(v.x - pan[0], v.z - pan[2]) < .08));
  const knob = -.22 + workingBurner.knob * .11;
  assert.ok(mark.every(v => v.x > knob && v.x < knob + .02));
  assert.deepEqual(off.filter(v => v.x > -.17 && v.y < -.02), on.filter(v => v.x > -.17 && v.y < -.02));
});

test("the basin curves down to a perforated drain, with an open centre and a round mixer", () => {
  const basin = points(washstand());
  const bowl = basin.filter(v => Math.hypot(v.x / .16, (v.z - .004) / .11) < .98 && v.y > -.1);
  assert.ok(bowl.filter(v => v.y < -.08 && v.r < .2).length > 20);
  // A probe lowered between the spout and rim must reach the bottom, not a cap over the bowl.
  const sink = washstand().mesh(new RawShaderMaterial());
  for (const x of [-.08, -.04, 0, .04, .08]) {
    const ray = new Raycaster(new Vector3(x, .05, .004), new Vector3(0, -1, 0));
    const hit = ray.intersectObject(sink)[0];
    assert.ok(hit && hit.point.y < -.075 && hit.point.y > -.1);
  }
  sink.geometry.dispose(); (sink.material as RawShaderMaterial).dispose();

  const china = bowl.filter(v => v.ny > .6 && v.y < -.08 && Math.hypot(v.x, v.z - .004) > .0195);
  assert.ok(china.length > 100 && china.every(v => v.r > .72 && v.r < .79));
  const tap = basin.filter(v => v.y > .075 && v.z < -.123 && Math.abs(v.x) < .025);
  assert.ok(new Set(tap.map(v => v.nx.toFixed(2))).size > 24);
  const stream = points(runningWater());
  assert.ok(stream.some(v => v.y > .07 && Math.abs(v.x) < .006));
  for (const sign of [-1, 1]) assert.ok(stream.some(v => v.y < -.075 && v.x * sign > .01));
  assert.ok(stream.every(v => Math.abs(v.x) < .023));
  assert.deepEqual(washing(6, false).tools.map(v => v.name), ["soap", "towel", "pump"]);
});

test("the tap runs only under the palms, drops fall, and repeated use frees every fitting", () => {
  const basin = place("basin"), stove = place("cooker-60"), material = new RawShaderMaterial();
  const kit = new Fittings(), meshes = new Set<Mesh>();
  const draw = (f: PlacedFixture, on: boolean, t: number) => {
    const list: Object3D[] = [];
    kit.emit(list, f, on, t, material);
    for (const mesh of list) meshes.add(mesh as Mesh);
    return list;
  };
  assert.equal(draw(basin, false, 6).length, 1);
  assert.equal(draw(basin, true, 1).length, 1);
  const wet = draw(basin, true, 6);
  assert.equal(wet.length, 3);
  const water = (wet[1] as Mesh).material as RawShaderMaterial;
  assert.equal(water, (wet[2] as Mesh).material);
  assert.notEqual(water, material);
  assert.equal(water.transparent, true);
  assert.equal(water.depthWrite, false);
  assert.ok(water.fragmentShader.includes("glint"));
  let released = 0;
  water.addEventListener("dispose", () => released++);
  const initial = wet[2]!.matrixWorld.elements[13]!;
  assert.ok(draw(basin, true, 6.1)[2]!.matrixWorld.elements[13]! < initial);
  assert.equal(draw(basin, true, 15).length, 1);
  for (let i = 0; i < 10; i++) draw(stove, i % 2 === 0, i);
  assert.equal(meshes.size, 7);
  let disposed = 0;
  for (const mesh of meshes) mesh.geometry.addEventListener("dispose", () => disposed++);
  kit.dispose(); material.dispose();
  assert.equal(disposed, meshes.size);
  assert.equal(released, 1);
});

test("the open room replaces both old lights, the old window, porcelain and water, leaving the doors", async () => {
  await preloadInteriorKit();
  const layer = new FlatLayer(), fixtures = [place("basin"), place("cooker-60")];
  const flat = { beds: [], fixtures, near: true, lockdown: true };
  const prepare = () => layer.prepare(flat, [], { pending: false }, 0);
  await vi.waitFor(() => assert.ok(prepare()));
  const hidden = layer.visible(null, true)!;
  for (const name of ["basin", "cooker-60"] as const) {
    const kit = citySolids();
    assert.ok(placeFixture(kit, name, [0, 0, 0], Math.PI / 2, { id: name, detail: "near" }));
    const replaced = kit.faces.filter(face => face.figure && hidden.has(face.figure));
    const remaining = kit.faces.filter(face => !face.figure || !hidden.has(face.figure));
    assert.ok(hidden.has(name + "/on"));
    assert.ok(replaced.length > 10 && remaining.length > 10);
    if (name === "basin") {
      assert.ok(replaced.some(face => face.points.every(p => Math.abs(p[1]! - .861) < .001)));
      assert.ok(remaining.every(face => face.points.every(p => p[1]! < .81 || p[1]! > 1)));
    } else {
      assert.ok(replaced.some(face => face.points.every(p => Math.abs(p[2]! - .309) < .001)));
      const glass = points(ovenPane(place(name), true))[0]!.z;
      const back = Math.max(...remaining.flatMap(face => face.points.filter(p => p[1]! < .64).map(p => p[2]!)));
      assert.ok(glass > back + .002 && glass < back + .005);
    }
  }
  flat.near = false;
  assert.equal(prepare(), undefined);
  assert.equal(layer.visible(null, true), null);
  layer.dispose();
});

test("soap stands on the basin and the towel leaves its rail only for the drying hands", () => {
  const soap = points(utensil("soap")), towel = points(utensil("towel"));
  for (let frame = 0; frame < 18 * 12; frame++) {
    const hands = washing(frame / 12, false);
    const bottle = hands.tools.find(t => t.name === "soap")!;
    const bottom = Math.min(...soap.map(p => p.y + bottle.at[1]));
    assert.ok(bottom >= .0039 && bottom < .005);
    const cloth = hands.tools.find(t => t.name === "towel")!;
    const [x, y, z] = cloth.at, angle = cloth.roll ?? 0;
    for (const p of towel) {
      const px = x + p.x * Math.cos(angle) - p.y * Math.sin(angle);
      const py = y + p.x * Math.sin(angle) + p.y * Math.cos(angle);
      assert.ok(px > .225 || py > .004, `through basin at frame ${frame}`);
    }
    if (frame < 12 * 12) assert.deepEqual(cloth.at, [.263, -.053, .079]);
    if (frame >= 14 * 12 && frame <= 16 * 12) {
      const [a, b, c] = hands.right;
      assert.ok(Math.hypot(a - x, b - y, c - z) < .02);
    }
  }
});

test("washing up uncaps the steel kitchen bowl and keeps the water on the moving dish", async () => {
  await preloadInteriorKit();
  const f = place("sink-60"), kit = citySolids();
  assert.ok(placeFixture(kit, "sink-60", [0, 0, 0], Math.PI / 2, { id: f.name }));
  const oldTop = kit.faces.filter(face => face.points.every(p => Math.abs(p[1]! - .86) < .001)
    && face.points.some(p => Math.abs(p[0]!) > .27) && face.points.some(p => p[2]! < -.25) && face.points.some(p => p[2]! > .25));
  assert.ok(oldTop.length > 0 && oldTop.every(face => face.figure === f.name + "/trim"));
  const material = new RawShaderMaterial(), taps = new Fittings();
  for (const t of [0, 1, 2, 4, 6, 8, 11]) {
    const list: Object3D[] = [];
    taps.emit(list, f, true, t, material);
    const [x, y] = washing(t, true).tools[0]!.at;
    const incoming = list[1]!.matrixWorld.elements, outgoing = list[2]!.matrixWorld.elements;
    assert.ok(Math.abs(incoming[13]! - incoming[5]! - 1 - .9 * .71 - y - .016 - x * Math.tan(.25)) < .0001);
    assert.ok(Math.abs(outgoing[12]! - 3 - x - .103) < .0001);
  }
  taps.dispose(); material.dispose();
});

test("one column narrows into the hands and a film under three millimetres thick drains away", () => {
  const flow = points(runningWater());
  const outlet = flow.filter(p => p.y > .07);
  assert.ok(outlet.length > 20);
  assert.ok(outlet.every(p => Math.abs(Math.hypot(p.x, p.z + .048) - .0053) < .0001));
  const below = flow.filter(p => p.y < 0);
  assert.ok(below.length > 30 && below.some(p => Math.abs(p.x) < .0001));
  assert.ok(Math.max(...below.map(p => p.z)) - Math.min(...below.map(p => p.z)) < .003);
});
