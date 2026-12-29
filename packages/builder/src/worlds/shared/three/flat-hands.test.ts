import assert from "node:assert/strict";
import { test } from "vitest";
import { RawShaderMaterial, type Mesh, type Object3D } from "three";
import { restLegLength, restSkeleton, type PlacedFixture, type Triple } from "../layout/index.ts";
import { atCounter, cooking, washing, worktop } from "./flat-hands.ts";
import { poseResident } from "./flat-rig.ts";
import { Tools } from "./flat-utensils.ts";
import type { TrafficItem } from "./scene-input.ts";

const measures = { armZ: .118, legZ: .051, legR: .049, tune: .095 };
const rest = restSkeleton("standing", measures);
const f = (name: string): PlacedFixture => ({ name, at: [21, 3, 5], scale: name === "basin" ? [.75, .71, .8] : [1, .71, 1], heading: 4.1 });
const actor = { scale: 1, character: { measures, rest, legs: restLegLength(rest) } } as TrafficItem;
const distance = (a: Triple, b: Triple) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test("at every counter both wrists stay within a palm of their targets and the soles stay on the floor", () => {
  for (const scale of [.95, 1, 1.05]) for (const name of ["cooker-60", "sink-60", "basin"]) {
    const fixture = f(name), top = worktop(fixture);
    const acts = new Set<string>();
    for (let frame = 0; frame < 28 * 12; frame++) {
      const t = frame / 12;
      const task = name === "cooker-60" ? cooking(t) : washing(t, name === "sink-60");
      acts.add(task.act);
      const item = atCounter({ ...actor, scale }, fixture, task), pose = item.character!.targets!;
      const world = ([x, y, z]: Triple): Triple => [item.at[0]! + scale * (x * top.c - z * top.s), item.at[1]! + scale * y, item.at[2]! + scale * (x * top.s + z * top.c)];
      for (const side of [0, 1] as const) {
        const d = distance(world(pose.arms[side].end), top.point(side ? task.right : task.left));
        assert.ok(d <= .104, name + " " + task.act + " wrist " + side + " is " + d + " away at " + t);
        for (const p of pose.legs[side].sole!) assert.ok(Math.abs(world(p)[1] - fixture.at[1]!) < .001);
      }
    }
    const all = name === "cooker-60" ? ["cut", "stir", "lift", "serve"] : name === "basin" ? ["soap", "rub", "rinse", "dry"] : ["scrub"];
    assert.deepEqual(acts, new Set(all));
  }
});

test("the pan lifts to pour, fingers move with spoon, soap, towel and sponge", () => {
  assert.ok(cooking(21).tools.find(p => p.name === "pan")!.at[1] > .16);
  assert.deepEqual(cooking(12).right, cooking(12).tools.find(p => p.name === "spoon")!.at);
  assert.ok(distance(washing(1, false).right, washing(1, false).tools[0]!.at) < .12);
  assert.ok(distance(washing(15, false).right, washing(15, false).tools[1]!.at) < .08);
  assert.ok(distance(washing(5, true).right, washing(5, true).tools[1]!.at) < .03);
});

test("both builds follow the same joints with separate proportions, every bone has a unit rotation", () => {
  const draw = atCounter(actor, f("cooker-60"), cooking(5)).character!;
  const sizes = [false, true].map(tall => {
    const data = new Int16Array(67 * 8);
    const scale = poseResident(data, draw, tall);
    for (let i = 0; i < 65; i++) assert.ok(Math.abs(Math.hypot(...data.subarray(i * 8, i * 8 + 4)) / 32767 - 1) < .001);
    return scale;
  });
  assert.notEqual(sizes[0], sizes[1]);
});

test("a counter shares geometry across the cycle and releases every tool", () => {
  const material = new RawShaderMaterial(), tools = new Tools(material), list: Object3D[] = [];
  const fixture = f("cooker-60");
  for (let t = 0; t < 28; t++) tools.show(list, fixture, cooking(t).tools);
  const meshes = new Set(list as Mesh[]);
  assert.equal(meshes.size, 6);
  let freed = 0;
  for (const mesh of meshes) mesh.geometry.addEventListener("dispose", () => freed++);
  tools.dispose();
  assert.equal(freed, meshes.size);
  material.dispose();
});
