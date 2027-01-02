import { biteCentre, biteHeight, portions, vegetable } from "./flat-bites.ts";
import { restingFork } from "./flat-sip.ts";
import { dinnerFork } from "./flat-fork.ts";
import assert from "node:assert/strict";
import { Box3, Matrix4, Mesh, type Object3D, RawShaderMaterial, Vector3 } from "three";
import { test, vi } from "vitest";
import { citySolids, fixtureSheet, linenAt, placeFixture, type OpenFlat, type PlacedBed } from "../layout/index.ts";
import { cityMesh } from "./city-mesh.ts";
import { preloadInteriorKit } from "./interior-kit-files.ts";
import { tableSetting } from "./flat-furniture.ts";
import { FlatRoom } from "./flat-room.ts";
import { HeldProps, makeProp, placeProp, propFrame, propMatrix } from "./flat-props.ts";

const unit = .417, plan = .587;
const bed: PlacedBed = { id: "bed", at: [2, .31, 0], heading: 0, scale: plan,
  cover: { id: "bed", edge: 1, length: 1.81 * plan, width: 1.35 * plan, height: .31, offset: 0 } };

function kitchen(angle: number): OpenFlat {
  return { beds: [linenAt({ keeper: bed, berths: [bed], start: 452, replace: 562, habit: "make" }, 180)],
    fixtures: [{ name: "dining-table", at: [0, 0, 0], heading: angle + Math.PI / 2, scale: [.6 * plan, .63 / .76 * plan, plan] },
      { name: "sink-60", at: [2, 0, 0], heading: 0, scale: [plan, unit, plan] }], near: true, lockdown: true };
}

test("the close table replaces the distant dishes instead of drawing both", () => {
  const room = new FlatRoom(), flat = kitchen(0), material = new RawShaderMaterial();
  room.prepare(flat);
  const list: Object3D[] = [];
  room.dining.add(new Float32Array(36), new Map([["galley/table", [[0, 3]]], ["galley/setting", [[3, 6]]]]), flat);
  room.dining.emit(list, material);
  assert.ok(room.replaced.has("galley/setting"));
  assert.ok(list[0] instanceof Mesh);
  assert.equal(list[0].geometry.getAttribute("position").count, 3);
  room.dispose(); material.dispose();
});

// Measure only the triangles drawn, in the table's frame, regardless of its world heading.
function bounds(mesh: Mesh, toTable: Matrix4, group: (v: Vector3) => string, boxes: Map<string, Box3>) {
  const g = mesh.geometry, points = g.getAttribute("position"), index = g.index!, { start, count } = g.drawRange;
  const transform = new Matrix4().multiplyMatrices(toTable, mesh.matrixWorld), v = new Vector3();
  for (let i = start; i < Math.min(index.count, start + count); i++) {
    v.fromBufferAttribute(points, index.getX(i)).applyMatrix4(transform);
    const key = group(v);
    if (!boxes.has(key)) boxes.set(key, new Box3());
    boxes.get(key)!.expandByPoint(v);
  }
}

test("no two table objects overlap at meals, work, repairs or on leaving either place", () => {
  const angle = 1.11, c = Math.cos(angle), s = Math.sin(angle), toTable = new Matrix4().makeRotationY(angle);
  const room = new FlatRoom(), material = new RawShaderMaterial(), props = [new HeldProps(), new HeldProps()];
  room.prepare(kitchen(angle));
  const held: Mesh[] = [];
  vi.spyOn(room.people, "emit").mockImplementation(list => { list.push(...held); });
  const actions = ["laptop", "lamp", "fork", undefined] as const;
  for (const left of actions) for (const right of actions) {
    const boxes = new Map<string, Box3>();
    held.length = 0;
    for (const [i, name] of [left, right].entries()) {
      if (!name) continue;
      const side = i ? 1 : -1, x = side * .6 * plan, mesh = props[i]!.get(name, material);
      placeProp(mesh, { at: [x * c, 0, x * s], turn: [-side * c, -side * s], scale: unit, mesh: cityMesh(), step: 0, ink: [] },
        unit, 0, propFrame(name, 0, .42));
      held.push(mesh);
      bounds(mesh, toTable, () => name + side, boxes);
      if (name === "fork") {
        const cup = props[i]!.get("cup", material);
        placeProp(cup, { at: [x * c, 0, x * s], turn: [-side * c, -side * s], scale: unit, mesh: cityMesh(), step: 0, ink: [] },
          unit, 0, propFrame("cup", 0, .42));
        held.push(cup);
        bounds(cup, toTable, () => "cup" + side, boxes);
      }
    }
    const list: Object3D[] = [];
    room.emit(list, material);
    const table = list[held.length];
    assert.ok(table instanceof Mesh);
    bounds(table, toTable, ({ x, z }) => {
      if (z < .1) return "plate" + Math.sign(x);
      return x < 0 ? z < .16 ? "flask" : "gourd" : z < .16 ? "mug" : "paper";
    }, boxes);
    for (const key of ["flask", "gourd", "paper"]) assert.ok(boxes.has(key));
    assert.ok(!boxes.has("mug")); // Coffee is now a separate prop.
    for (const [name, box] of boxes) {
      if (name.startsWith("fork")) continue; // Held above the table.
      assert.ok(Math.max(-box.min.x, box.max.x) <= .42 * plan, name + " over the seat edge");
      assert.ok(Math.max(-box.min.z, box.max.z) <= .425 * plan, name + " over the side edge");
    }
    for (const [a, box] of boxes) for (const [b, other] of boxes) {
      if (a < b) assert.ok(!box.intersectsBox(other), `${left}/${right}: ${a} touches ${b}`);
    }
    for (const [i, prop] of [left, right].entries()) assert.equal(boxes.has("plate" + (i ? 1 : -1)), !prop || prop === "fork");
  }
  for (const prop of props) prop.dispose();
  room.dispose(); material.dispose();
});

test("the mug has a raised handle and one unobstructed coffee surface", () => {
  const material = new RawShaderMaterial();
  const g = makeProp("cup").mesh(material).geometry, p = g.getAttribute("position"), color = g.getAttribute("color");
  const handle = new Box3(), ceramic = new Box3(), coffee = new Box3(), v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    if (color.getY(i) < .3) coffee.expandByPoint(v);
    else if (v.x > .041) handle.expandByPoint(v);
    else ceramic.expandByPoint(v);
  }
  assert.ok(handle.min.y > -.03 && handle.max.y > .02);
  assert.ok(coffee.min.y > ceramic.min.y && coffee.max.y < ceramic.max.y);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    if (color.getY(i) >= .3 && v.y >= coffee.min.y) assert.ok(Math.hypot(v.x, v.z) > .035);
  }
  g.dispose(); material.dispose();
});

test("the wooden top has no raised strips above the surface supporting the dishes", async () => {
  await preloadInteriorKit();
  const height = fixtureSheet("dining-table").size[1]!;
  for (const detail of ["near", "far"] as const) {
    const mesh = citySolids();
    assert.ok(placeFixture(mesh, "dining-table", [0, 0, 0], 0, { detail }));
    const top = Math.max(...mesh.faces.flatMap(face => face.points.map(point => point[1]!)));
    assert.ok(Math.abs(top - height) < .00005, `${detail} tabletop at ${top}, expected ${height}`);
  }
});

test("touching the food with a fork keeps the place set", () => {
  const room = new FlatRoom(), material = new RawShaderMaterial(), props = new HeldProps();
  const flat = kitchen(0), setting = tableSetting(flat.fixtures[0]!);
  room.prepare(flat);
  const fork = props.get("fork", material);
  const x = -.6 * plan, reach = (-x - setting.width) / unit;
  placeProp(fork, { at: [x, 0, 0], turn: [1, 0], scale: unit, mesh: cityMesh(), step: 0, ink: [] },
    unit, 0, { ...propFrame("fork", 0, .42), x: 0, y: .75 + .025 * setting.unit / unit, z: reach - .1055, tilt: 0 });
  vi.spyOn(room.people, "emit").mockImplementation(list => { list.push(fork); });
  const list: Object3D[] = [];
  room.emit(list, material);
  const table = list[1];
  assert.ok(table instanceof Mesh);
  const { start, count } = table.geometry.drawRange;
  assert.equal(start, 0);
  assert.ok(count >= table.geometry.index!.count);
  props.dispose(); room.dispose(); material.dispose();
});

test("the fork rests across the plate clear of the food and the raised rim", () => {
  const setting = tableSetting(kitchen(0).fixtures[0]!);
  const plate = (.6 * plan - setting.width) / unit, scale = setting.unit / unit;
  const fork = dinnerFork(), points = fork.getAttribute("position"), frame = propMatrix(restingFork);
  const food = Array.from({ length: portions }, (_, i) => vegetable(i, .066, portions));
  const contact = [Infinity, Infinity];
  for (let i = 0; i < points.count; i++) {
    const v = new Vector3().fromBufferAttribute(points, i).applyMatrix4(frame);
    v.sub(new Vector3(0, .75, plate)).divideScalar(scale);
    const r = Math.hypot(v.x, v.z);
    const rim = Math.hypot(r - .138, v.y - .029) - .002;
    const surface = r < .104 ? .02 : .02 + .011 * Math.min(1, (r - .104) / .037);
    const gap = Math.min(rim, v.y - surface);
    assert.ok(r < .145 && gap >= 0);
    const end = points.getZ(i) > 0 ? 1 : 0;
    contact[end] = Math.min(contact[end]!, gap);
    for (const piece of food) {
      assert.ok(Math.hypot((v.x - piece.x) / 1.5, v.y - biteCentre, (v.z - piece.z) / 1.5) > biteHeight);
    }
  }
  assert.ok(contact.every(g => g * scale < .002));
  fork.dispose();
});
