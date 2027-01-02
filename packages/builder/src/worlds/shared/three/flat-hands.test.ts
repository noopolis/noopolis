import assert from "node:assert/strict";
import { test } from "vitest";
import { Quaternion, RawShaderMaterial, Vector3, type Mesh, type Object3D } from "three";
import { bedMotion, sleeperMatrices, linenAt, restLegLength, restSkeleton, type LinenPlan, type PlacedFixture, type Triple } from "../layout/index.ts";
import { atCounter, cooking, washing, worktop } from "./flat-hands.ts";
import { poseResident, tuckedIn } from "./flat-rig.ts";
import { tendBed } from "./linen-hands.ts";
import { Tools } from "./flat-utensils.ts";
import type { TrafficItem } from "./scene-input.ts";

const measures = { armZ: .118, legZ: .051, legR: .049, tune: .095 };
const rest = restSkeleton("standing", measures);
const f = (name: string): PlacedFixture => ({ name, at: [21, 3, 5], scale: name === "basin" ? [.75, .71, .8] : [1, .71, 1], heading: 4.1 });
const actor = { scale: 1, character: { measures, rest, legs: restLegLength(rest) } } as TrafficItem;
const distance = (a: Triple, b: Triple) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test("at every counter both wrists stay within a palm of their targets and the soles stay on the floor", () => {
  for (const scale of [.95, 1, 1.05, 1.215]) for (const name of ["cooker-60", "sink-60", "basin"]) {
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

test("the keeper turns to the basket after lifting the linen and returns to a different reach for the pillows", () => {
  const bed: LinenPlan["keeper"] = { id: "resident", at: [0, .31, -.34], heading: 0, scale: 1,
    cover: { id: "resident", edge: -1, length: 1.81, width: 1.84, height: .31, offset: -.34 } };
  const plan: LinenPlan = { keeper: bed, berths: [bed], start: 452, replace: 562, habit: "wash" };
  const draw = (t: number) => tendBed({ ...actor, at: [-.38, 0, -1.09], scale: 1.21 }, linenAt(plan, t), t);
  const gather = draw(455.5), drop = draw(457.1), upright = draw(565);
  assert.ok(gather.turn[0]! < .1 && drop.turn[0]! > .8);
  assert.notDeepEqual(gather.pose, drop.pose);
  assert.notDeepEqual(upright.pose, drop.pose);
  assert.ok(drop.pose!.every(Number.isFinite));
});

test("fingers bend at successive joints on the handle, loosen under running water and hang half closed when empty", () => {
  const character = atCounter(actor, f("cooker-60"), cooking(9)).character!;
  const pose = (grip: "cook" | "wash" | undefined) => {
    const data = new Int16Array(67 * 8);
    poseResident(data, { ...character, time: .4, grip, held: undefined }, true);
    return data;
  };
  const open = pose(undefined), cookingHand = pose("cook"), wash = pose("wash");
  for (const i of [12, 16, 20, 24, 36, 40, 44, 48]) {
    const segment = (pose: Int16Array, j = i) => pose.slice(j * 8, j * 8 + 4);
    const [empty, closed] = [open, cookingHand].map(pose => {
      const [a, b] = [segment(pose), segment(pose, i + 1)].map(q => new Quaternion().fromArray([...q]).normalize());
      return a!.angleTo(b!);
    });
    assert.ok(empty! > .12 && empty! < .35, "empty hand bends " + empty);
    assert.ok(closed! > 2 * empty!, "hand on the handle bends " + closed);
    assert.notDeepEqual(segment(cookingHand), segment(cookingHand, i + 1));
    assert.notDeepEqual(segment(cookingHand), segment(wash));
  }
});

test("the opposing palms meet at the tap, then travel together to the towel", () => {
  const basin = f("basin"), top = worktop(basin);
  const flow = top.point([0, .03, -.044]);
  for (const second of [4, 5, 6, 8, 10, 11]) {
    const hands = washing(second, false);
    assert.ok(distance(top.point(hands.left), flow) < .021);
    assert.ok(distance(top.point(hands.right), flow) < .021);
    const pose = atCounter(actor, basin, hands).character!.targets!;
    assert.deepEqual(pose.palms, [[0, 1, 0], [0, -1, 0]]);
  }
  const dry = washing(15, false);
  for (const hand of [dry.left, dry.right]) assert.ok(distance(hand, dry.tools[1]!.at) < .074);
});

test("sleep releases the standing foot constraint and the same pose plants both soles on getting up", () => {
  const cover = { id: "sleeper", edge: -1, length: 1.81, width: 1.84, height: .31, offset: -.34 };
  for (const exit of [0, .1, .32, .5, .82, 1]) {
    const sleep = bedMotion(cover, cover.id, 420, exit);
    const pose = sleeperMatrices({ rest, measures }, sleep, 1.21, 0, 1);
    const draw = tuckedIn({ ...actor.character!, pose }, sleep);
    for (const foot of draw.targets!.legs) {
      assert.equal(!!foot.sole, exit >= .7);
      if (exit === 0) assert.ok(foot.end[1] <= .115);
    }
    if (exit === 0) for (const arm of draw.targets!.arms) assert.ok(arm.end[1] < .19 && arm.tip[1] < arm.end[1]);
  }
});

test("seated soles stay parallel to the floor at both chair and sofa heights", () => {
  const seat = restSkeleton("seated", measures);
  for (const tall of [false, true]) for (const floor of [-.106, -.028, .035]) {
    const data = new Int16Array(67 * 8);
    const scale = poseResident(data, { ...actor.character!, rest: seat, surfaces: { seat: .305, floor, front: .192 } }, tall);
    for (const index of [61, 64]) {
      const first = index * 8;
      assert.deepEqual([...data.slice(first, first + 4)], [0, 0, 0, 32767]);
      const sole = (data[first + 5]! * 4 / 32767 - (tall ? .003 : 0)) * scale;
      assert.ok(Math.abs(sole - floor) < .0002);
    }
  }
});

test("both hips stay over the seat and both thighs reach a bent knee", () => {
  const rest = restSkeleton("seated", measures);
  for (const tall of [false, true]) for (const [floor, lip, depth] of [
    [.035, .246, .52], [-.011667, .09, .42], [-.028333, .231, .47],
  ] as const) {
    const data = new Int16Array(67 * 8);
    const surfaces = { floor, seat: .305, ...(lip === .231 && { front: .23 / 1.2, back: .2 }) };
    const scale = poseResident(data, { ...actor.character!, rest, surfaces }, tall) * 1.2;
    const posed = (bone: number, x: number, y: number, z: number) => {
      const row = (i: number) => data[bone * 8 + i]! / 32767;
      const rotation = new Quaternion(row(0), row(1), row(2), row(3)).normalize();
      return new Vector3(x, y, z).applyQuaternion(rotation)
        .add(new Vector3(row(4), row(5), row(6)).multiplyScalar(4)).multiplyScalar(scale);
    };
    for (const sign of [-1, 1]) {
      const b = sign > 0 ? 59 : 62;
      const hip = tall ? posed(b, sign * .109, .92, -.033) : posed(b, sign * .1, .85, -.008);
      const knee = tall ? posed(b + 1, sign * .151, .501, .001) : posed(b + 1, sign * .125, .463, .027);
      const ankle = tall ? posed(b + 2, sign * .195, .071, -.01) : posed(b + 2, sign * .168, .07, .005);
      assert.ok(lip - hip.z > .1 && lip - hip.z < depth - .1);
      const thigh = hip.sub(knee), calf = ankle.sub(knee);
      assert.ok(Math.abs(Math.asin(thigh.y / thigh.length())) < Math.PI / 12);
      assert.ok(Math.abs(thigh.angleTo(calf) - Math.PI / 2) < Math.PI / 12);
    }
  }
});

test("washing keeps the worktop origin independent of the old palm goal", () => {
  for (const [t, dishes, keys] of [
    [1, false, ["", "pump"]], [3, false, ["", ""]], [15, false, ["towelLeft", "towelRight"]],
    [4, true, ["dishLeft", "sponge"]],
  ] as const) {
    const hands = washing(t, dishes), fixture = f(dishes ? "sink-60" : "basin");
    const scale = 1.21, unit = worktop(fixture).unit;
    const { holds } = atCounter({ ...actor, scale }, fixture, hands).character! as Parameters<typeof poseResident>[1];
    assert.ok(holds);
    for (const side of [0, 1] as const) {
      const hold: (typeof holds)[number] = holds[side];
      assert.ok(!hold.name);
      assert.equal(hold.weight ? hold.handKey : "", keys[side]);
      if (!hold.weight) continue;
      const name = hold.handKey.replace(/(Right|Left)$/, "");
      const tool = hands.tools.find(part => part.name === name)!;
      const offset = new Vector3(...hold.origin!).multiplyScalar(scale / unit);
      const at = offset.add(new Vector3(...(side ? hands.right : hands.left)));
      assert.ok(at.distanceTo(new Vector3(...tool.at)) < 1e-8);
    }
  }
});
