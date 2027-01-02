import { household } from "./flat-household.ts";
import assert from "node:assert/strict";
import { test } from "vitest";
import { DstColorFactor, OneFactor, RawShaderMaterial, Raycaster, Vector3, ZeroFactor } from "three";
import { type OpenFlat, type PlacedBed, type PlaceFrame, type PlacedFixture, MODEL_PER_METRE, linenAt } from "../layout/index.ts";
import { lightField, FlatLight } from "./flat-light.ts";
import { crossing, inSight, local, roomPlan, type Wall } from "./flat-plan.ts";
import { FlatWalls, doors } from "./flat-walls.ts";
import { fridgeDoor } from "./flat-kitchen.ts";
import { boardWidth, tileWidth } from "./flat-surfaces.ts";

const frame: PlaceFrame = {
  layout: { scale: 1, room: [6, 3], rows: 2, hall: [-1, 1], hallRun: [-3, 3], stairX: -2 },
  x: 1, z: 2, yaw: Math.PI / 2, levels: [0, 3], rings: [[[-3, -3], [3, -3], [3, 3], [-3, 3]]],
  windows: [[0, -3], [0, 3]], party: [[[-3, 3], [3, 3]]],
};
const keeper: PlacedBed = { id: "one", at: [1, .6, 2], scale: 1 / MODEL_PER_METRE, heading: 0,
  cover: { id: "one", width: 1.6, height: .6, length: 1.81, edge: 0, offset: 0 } };
const floor = { frame, ceiling: 2.7, partitions: [
  [[1, .75, -1], [1, .75, 1.5]], [[1, .75, 2.5], [1, .75, 5]],
], passages: [{ bounds: [-2, 4, -1, 2], door: [1, 0, 2] }] } as const;
function example(): OpenFlat {
  return {
    beds: [linenAt({ keeper, berths: [keeper], start: 475, replace: 600, habit: "make" }, 600)],
    near: true, fixtures: [], floor: { frame, ceiling: floor.ceiling,
      partitions: floor.partitions.map(([a, b]) => [[...a], [...b]]),
      passages: floor.passages.map(p => ({ bounds: [...p.bounds], door: [...p.door] })) },
  };
}

test("true widths and window locations survive the turn into a building plan", () => {
  const plan = roomPlan(example())!;
  assert.ok(boardWidth >= .07 && boardWidth <= .14);
  assert.ok(tileWidth >= .15 && tileWidth <= .2);
  assert.deepEqual(local(plan, [1, 0, 3]).map(v => Math.round(v * 100)), [100, 0]);
  assert.equal(plan.walls.flatMap(w => w.windows).length, 1);
  assert.equal(doors(plan.walls).length, 1);
  assert.ok(Math.abs(doors(plan.walls)[0]!.length - 1) < .001);
  assert.equal(roomPlan({ ...example(), floor: undefined }), undefined);
});

test("an indoor sight line never cuts out a partition, even with a resident behind it", () => {
  const w: Wall = { start: [1, -3], along: [0, 1], length: 6, outer: false, windows: [], base: .73 };
  assert.equal(crossing(w, [0, 0], [2, 2]), 4);
  assert.equal(crossing(w, [2, 2], [0, 0]), 4);
  assert.equal(crossing(w, [0, 0], [.8, 2]), -1);
  assert.equal(crossing(w, [0, 4], [3, 4]), -1);
  const plan = roomPlan(example())!, material = new RawShaderMaterial(), walls = new FlatWalls(plan, material);
  const g = walls.mesh.geometry;
  const overhead = g.drawRange.count;
  walls.reveal([-2, 1], 1.6, [[-2, 2]]);
  const full = g.drawRange.count;
  assert.ok(full > overhead);
  walls.reveal([-2, 1], 1.6, [[-2, -2]]);
  assert.equal(g.drawRange.count, full);
  for (const y of [.7, 1.6]) {
    walls.reveal([-2, 1], y, [[-2, -2]]);
    assert.equal(walls.mesh.visible, true);
    assert.equal(g.drawRange.count, full);
  }
  walls.reveal([-4, 1], 1.6, [[-2, 1]]);
  assert.equal(walls.mesh.visible, false);
  assert.ok(g.drawRange.count < full);
  walls.reveal([-2, 1], 2.71, []);
  assert.equal(walls.mesh.visible, false);
  assert.equal(g.drawRange.count, overhead);
  walls.reveal([-2, 1], 1.6, [[-2, 2]]);
  assert.equal(g.drawRange.count, full);
  assert.ok(g.getAttribute("position").array.every(Number.isFinite));
  walls.dispose(); material.dispose();
});

test("only the daylight seen through a real opening receives the indoor exposure", () => {
  const plan = roomPlan(example())!, base = new RawShaderMaterial();
  const walls = new FlatWalls(plan, base);
  const { windows } = walls;
  const hits = (y: number, z: number, dx = 1) =>
    new Raycaster(new Vector3(1, y, z), new Vector3(dx, 0, 0)).intersectObject(windows);
  walls.reveal([0, 0], 1.6, [], 1);
  assert.ok(windows.visible);
  assert.ok(hits(1.6, 2.1).length > 0);
  assert.equal(hits(.5, 2).length, 0);
  assert.equal(hits(1.6, 3).length, 0);
  assert.equal(hits(1.6, 2, -1).length, 0);
  const { material } = windows;
  assert.ok(material.depthTest && !material.depthWrite);
  assert.equal(material.blendSrc, DstColorFactor);
  assert.equal(material.blendDst, ZeroFactor);
  assert.equal(material.blendDstAlpha, OneFactor);
  const gain = () => Number(material.uniforms["gain"]!.value);
  const day = gain();
  assert.ok(day > 2 && day < 4);
  walls.reveal([0, 0], 1.6, [], .5);
  assert.ok(gain() > 1 && gain() < day);
  walls.reveal([0, 0], 1.6, [], 0);
  assert.equal(gain(), 1);
  assert.equal(windows.visible, false);
  walls.reveal([0, -4], 1.6, [], 1);
  assert.equal(windows.visible, false);
  walls.reveal([0, 0], 2.8, [], 1);
  assert.equal(windows.visible, false);
  let released = 0;
  windows.geometry.addEventListener("dispose", () => released++);
  material.addEventListener("dispose", () => released++);
  walls.dispose(); base.dispose();
  assert.equal(released, 2);
});

test("the window lights its side, a lamp lights its pool, the sun selects only facing panes", () => {
  const plan = roomPlan(example())!, { field, shade, bounce } = lightField(plan);
  const { data, width } = field.image;
  assert.ok(data);
  const at = (row: number, col: number, channel: number) => data[(row * width + col) * 4 + channel]!;
  assert.ok(at(4, 48, 2) > 3 * at(86, 48, 2));
  assert.ok(at(24, 48, 3) > 3 * at(24, 2, 3));
  field.dispose(); shade.dispose(); bounce.dispose();
  const light = new FlatLight(plan);
  light.update([0, 0], [1, .6, 0]);
  assert.ok(light.panes[0]!.w > .9);
  light.update([0, 0], [-1, .6, 0]);
  assert.equal(light.panes[0]!.w, 0);
  let releases = 0;
  light.map.field.addEventListener("dispose", () => releases++);
  light.dispose();
  assert.equal(releases, 1);
});

test("the drawing follows the fridge hinge while the door is in use", () => {
  const f: PlacedFixture = { name: "fridge", id: "k", at: [1, 0, 2], heading: Math.PI / 2, scale: [1, 1, 1] };
  const material = new RawShaderMaterial(), door = fridgeDoor(f, material);
  door.place();
  const closed = door.mesh.matrixWorld.clone();
  door.place(new Set(["k/off"]));
  assert.ok(!closed.equals(door.mesh.matrixWorld));
  assert.ok(new Vector3().applyMatrix4(closed).equals(new Vector3().applyMatrix4(door.mesh.matrixWorld)));
  assert.ok(new Vector3(-.5, 0, 0).applyMatrix4(door.mesh.matrixWorld).z > 2.7);
  door.mesh.geometry.dispose(); material.dispose();
});

test("someone behind the camera or well to one side leaves the wall intact", () => {
  const view = { ...example(), eye: [1, 1.6, 2], front: [0, 0, 1] };
  assert.ok(inSight(view, [1, 0, -1], 1));
  assert.ok(!inSight(view, [1, 0, 4], 1));
  assert.ok(!inSight(view, [3, 0, -1], 1));
  assert.ok(!inSight(view, [1, 3, -1], 1));
});

test("low furniture darkens the boards only under and around its footprint", () => {
  const plan = roomPlan(example())!;
  plan.shade.push({ x: 0, z: 0, cos: 1, sin: 0, w: 1, d: .75, alpha: .54 });
  const { field, shade, bounce } = lightField(plan);
  const { data, width } = shade.image;
  assert.ok(data);
  assert.ok(data[width / 2 * width + width / 2]! < 140);
  assert.equal(data[width / 2 * width + 5], 255);
  field.dispose(); shade.dispose(); bounce.dispose();
});

test("the cabinet leaves three millimetres between fronts in the stretched run", async () => {
  const { kitchenModule } = await import("./flat-kitchen.ts");
  const m = new RawShaderMaterial();
  for (const width of [1, 1.41]) {
    const mesh = kitchenModule({ name: "base-60", scale: [width, 1, width], at: [0, 0, 0], heading: 0 }, 1).mesh(m);
    const v = mesh.geometry.getAttribute("position"), color = mesh.geometry.getAttribute("color");
    const extents = [];
    for (let i = 0; i < v.count; i++) if (Math.round(color.getX(i) * 255) === 0x82 && v.getZ(i) > .3) {
      extents.push(v.getX(i));
    }
    const gap = width * (.6 - (Math.max(...extents) - Math.min(...extents)));
    assert.ok(Math.abs(gap - .003) < 1e-6);
    mesh.geometry.dispose();
  }
  m.dispose();
});

test("the fitted shelf clears the tap and the toilet has a continuous turned rim", async () => {
  const { toilet, vanity } = await import("./flat-bath.ts");
  const m = new RawShaderMaterial();
  const unit = .71, sink = vanity({ name: "basin", scale: [.75, unit, .8], at: [0, 0, 0], heading: 0 }).mesh(m);
  const c = sink.geometry.getAttribute("color"), pos = sink.geometry.getAttribute("position");
  const shelf: number[] = [];
  for (let i = 0; i < c.count; i++) if (Math.round(c.getX(i) * 255) === 0xa6) shelf.push(pos.getY(i));
  assert.ok(shelf.length && Math.min(...shelf) > .86 + .122 / unit + .07);
  const bowl = toilet().mesh(m), p = bowl.geometry.getAttribute("position");
  const rim = new Set<number>();
  for (let i = 0; i < p.count; i++) if (Math.abs(p.getY(i) - .382) < .001) {
    rim.add(Math.round(Math.atan2(p.getX(i), p.getZ(i) - .068) * 1000));
  }
  assert.ok(rim.size >= 48);
  sink.geometry.dispose(); bowl.geometry.dispose(); m.dispose();
});

test("turning off the lamps leaves the window field and textures intact", () => {
  const light = new FlatLight(roomPlan(example())!);
  const field = light.map.field;
  light.update([0, 0], [0, -1, 0], true);
  assert.equal(light.uniforms["homeLamps"]!.value, 0);
  assert.equal(light.uniforms["homeField"]!.value, field);
  light.update([0, 0], [0, -1, 0], false);
  assert.equal(light.uniforms["homeLamps"]!.value, 1);
  light.dispose();
});

test("the painted ceiling changes by less than three per cent over thirty centimetres", () => {
  const light = new FlatLight(roomPlan(example())!);
  const { bounce, bounds } = light.map, { width, data } = bounce.image;
  for (const axis of [0, 1]) {
    const stride = axis ? width : 1;
    const steps = Math.ceil(.30 * width * (axis ? bounds.w : bounds.z));
    for (let i = 0; i < width * width; i++) {
      if ((axis ? Math.floor(i / width) : i % width) + steps >= width) continue;
      for (const channel of [0, 1]) {
        const a = data![2 * i + channel]!, b = data![2 * (i + steps * stride) + channel]!;
        assert.ok(Math.abs(a / b - 1) < .03);
      }
    }
  }
  light.dispose();
});

test("furnishing a phone room over several frames builds the same surfaces", () => {
  const flat = example(), plan = roomPlan(flat)!, material = new RawShaderMaterial();
  flat.fixtures = [{ name: "sink-60", scale: [1, 1, 1], heading: 0, at: [1, 0, 1] }];
  const steps = household(flat, plan, material, true);
  assert.equal(steps.next().done, false);
  assert.equal(steps.next().done, false);
  const phone = steps.next(), desktop = household(flat, plan, material, false).next();
  assert.ok(phone.done && desktop.done);
  const a = phone.value.mesh.geometry, b = desktop.value.mesh.geometry;
  assert.ok(a.getAttribute("position").count > 0);
  assert.deepEqual(a.getAttribute("position").array, b.getAttribute("position").array);
  a.dispose(); b.dispose(); material.dispose();
});
