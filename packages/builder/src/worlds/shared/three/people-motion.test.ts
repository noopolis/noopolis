import assert from "node:assert/strict";
import { Ray, Vector3 } from "three";
import { beforeAll, test } from "vitest";
import { act, bone, markedSlot, robotSeatHeight, skinMatrices, skinPoint, trafficPoint, type MeshSkin, type Point } from "../layout/index.ts";
import { lookModel } from "./body-look-models.ts";
import { BodyDraws } from "./body-draws.ts";
import { restingPose } from "./body-rest-acting.ts";
import type { BodyInstance } from "./scene-frame.ts";
import { loadedBodyModels, preloadBodyModels } from "./body-models.ts";
import type { CityMesh } from "./city-mesh.ts";
import { crowdStride, peopleMotion } from "./people-motion.ts";
import { robotBodyFrame } from "./robot-body-render.ts";
import { trafficInstances } from "./traffic-models.ts";

beforeAll(async () => preloadBodyModels(["people-mid", "people-near"]));

const gap = (first: Point, second: Point): number => Math.hypot(...first.map((value, axis) => value - second[axis]!));
const points = (mesh: CityMesh): Point[] => [...new Set(mesh.faces.flatMap((face) => face.points))];
const move = (mesh: CityMesh, pose: Float32Array, point: Point): Point =>
  trafficPoint(point, { at: [0, 0, 0], turn: [1, 0], scale: 1, step: 0, mesh, pose });
const joint = (skin: MeshSkin, pose: Float32Array, number: number): Point => skinPoint(skin.rest.joints[number]!, number, number, pose);
const cycle = Array.from({ length: 32 }, (_, frame) => Math.PI * frame / 16);

test("both Blender levels bind all four frames, hands, knees and shoes to the pose texture", () => {
  for (const file of ["people-mid", "people-near"]) {
    const models = loadedBodyModels(file)!;
    for (const name of ["woman", "man", "child", "elder", "arms", "legs", "head", "quilt", "apron", "coat", "jacket", "dress", "skirt"])
      assert.ok(models.meshes.get(name)?.indices.length, name);
    const joints = new Set<number>();
    for (const mesh of models.meshes.values()) for (let index = 0; index < mesh.fields.length; index += 4) {
      const first = Math.round(mesh.fields[index + 1]! * 255);
      assert.ok(first > 0 && first <= bone.prop);
      joints.add(first);
    }
    assert.equal(joints.size, bone.prop);
  }
  for (const id of ["walk-29", "walk-186", "walk-3", "walk-0"]) {
    const person = lookModel("person", id, "standing", id === "walk-0")!;
    const count = (meshes: readonly CityMesh[]): number => meshes.reduce((sum, mesh) => sum + mesh.vertexCount, 0);
    assert.ok(count(person.close) > count(person.near) * 2);
    for (const mesh of [...person.close, ...person.near]) {
      if (mesh.skin?.bone !== undefined) continue;
      assert.equal(mesh.skin?.buffer?.length, mesh.vertexCount * 2);
      assert.equal(mesh.normals?.length, mesh.vertexCount * 3);
    }
  }
});

test("256 walkers instance their parts with just one texture row per person", () => {
  const person = lookModel("person", "walk-29")!, draws = new BodyDraws();
  const parts = person.near.slice(0, 4).map((mesh) =>
    ({ shape: new Float32Array(mesh.vertices), bones: mesh.skin!.buffer, normals: mesh.normals }));
  const people = Array.from({ length: 256 }, (_, i) => {
    const pose = peopleMotion(person.near[0]!.skin!, Math.sin(i), Math.cos(i), [], person.carry!);
    return parts.map((part): BodyInstance => ({ ...part, pose, at: [i, 0, 0], turn: [1, 0], scale: 1, step: 0,
      ink: person.ink, deformation: null }));
  });
  draws.begin();
  const groups = draws.draw(people.flat());
  assert.equal(groups.length, parts.length);
  for (const group of groups) {
    assert.equal(group.instanceCount, people.length);
    assert.equal(group.getAttribute("bones").count, group.getAttribute("position").count);
    for (let i = 0; i < people.length; i++) assert.equal(group.getAttribute("itemPose").getX(i), i + 1);
  }
  assert.equal(draws.uniforms.bodyPoses.value.image.height, people.length);
  draws.end();
  draws.dispose();
});

test("open eyes clear the Blender sockets and sleeping faces have no exposed irises", () => {
  for (const id of ["walk-29", "walk-186", "walk-3", "walk-0"]) {
    const person = lookModel("person", id, "standing", id === "walk-0")!;
    const head = person.close[3]!, face = person.face("neutral")!;
    const irises = face.faces.filter((triangle) => markedSlot(...triangle.paint.rgb)?.slot === 8).flatMap((triangle) => triangle.points);
    for (const side of [-1, 1]) {
      const eye = irises.filter((point) => point[2]! * side > 0);
      assert.ok(eye.length > 0);
      const front = eye.reduce((best, point) => point[0]! > best[0]! ? point : best);
      const ray = new Ray(new Vector3(...front), new Vector3(1, 0, 0));
      for (const triangle of head.faces) {
        const [a, b, c] = triangle.points.map((point) => new Vector3(...point));
        assert.equal(ray.intersectTriangle(a!, b!, c!, false, new Vector3()), null, id + " buried iris");
      }
    }
    const sleeping = lookModel("person", id, "sleeping", id === "walk-0")!;
    assert.ok(!sleeping.near[1]!.faces.some((triangle) => markedSlot(...triangle.paint.rgb)?.slot === 8));
  }
});

test("the cap covers the crown and shirt tails stay inside trousers", () => {
  const covered = (clothes: CityMesh, point: Point, direction: Vector3): boolean => {
    const ray = new Ray(new Vector3(...point), direction);
    return clothes.faces.some(({ points: [a, b, c] }) => ray.intersectTriangle(
      new Vector3(...a!), new Vector3(...b!), new Vector3(...c!), false, new Vector3()));
  };
  const elder = lookModel("person", "walk-3")!.close;
  const crown = points(elder[3]!).filter((p) => p[1]! > .925);
  assert.ok(crown.length > 10);
  for (const point of crown) assert.ok(covered(elder[4]!, point, new Vector3(0, 1, 0)), "exposed scalp " + point);
  for (const id of ["walk-29", "walk-186"]) {
    const parts = lookModel("person", id)!.close;
    const tail = points(parts[0]!).filter((p) => p[1]! < .46);
    assert.ok(tail.length > 10);
    for (const p of tail) assert.ok(covered(parts[4]!, p, new Vector3(Math.sign(p[0]!) || 1, 0, 0)), "exposed fabric " + p);
  }
});

test("one GPU pose moves every part, arms oppose legs and the lifted foot alternates on passing", () => {
  const camera = { w: 800, h: 800, scale: 100, down: [0, -1, 0] as const, project: () => ({ x: 400, y: 400, depth: 0 }) };
  for (const phase of cycle) {
    const [walker] = trafficInstances([{ id: "walk-29", mode: "walk", at: [0, 0, 0], moving: true, step: Math.sin(phase), passing: Math.cos(phase) }],
      "modern", {}, undefined, () => "person");
    assert.ok(walker);
    const parts = robotBodyFrame(camera, walker.mesh, null, [walker], Infinity, null, { tick: 2 }).traffic!;
    const body = parts[0]!, skin = body.mesh.skin!, pose = "pose" in body && body.pose;
    assert.ok(pose && skin.buffer);
    assert.ok(parts.every((part) => "pose" in part && part.pose === pose && !part.step));
    for (const side of [0, 1]) {
      const hand = joint(skin, pose, bone.hand[side]!), foot = joint(skin, pose, bone.foot[side]!);
      const hip = joint(skin, pose, bone.thigh[side]!), shoulder = joint(skin, pose, bone.upperArm[side]!);
      if (Math.abs(Math.sin(phase)) > .45) {
        assert.ok((hand[0]! - .024) * foot[0]! < 0);
        assert.ok((shoulder[0]! + .001) * hip[0]! < 0);
      }
      if (Math.abs(Math.cos(phase)) > .99)
        assert.equal(foot[1]! > .08, Math.cos(phase) * (side ? 1 : -1) > 0);
    }
  }
});

test("the heel lands before the toes, the trailing heel lifts and the wrist follows the elbow", () => {
  const person = lookModel("person", "walk-186")!, legs = person.close[2]!, skin = legs.skin!;
  const stride = peopleMotion(skin, 1, 0, [], {});
  for (const side of [-1, 1]) {
    const shoe = points(legs).filter((p) => p[2]! * side > 0 && p[1]! < .003);
    const height = (front: boolean): number => Math.min(...shoe.filter((p) => front ? p[0]! > .08 : p[0]! < -.02)
      .map((p) => move(legs, stride, p)[1]!));
    assert.ok((height(true) - height(false)) * side > .012);
    assert.ok(Math.abs(Math.min(height(true), height(false))) < .009);
  }
  const passing = peopleMotion(skin, 0, 1, [], {}), other = peopleMotion(skin, 0, -1, [], {});
  const hand = bone.hand[1]!;
  assert.ok(joint(skin, passing, hand)[0]! - joint(skin, other, hand)[0]! > .025);
  assert.ok(joint(skin, passing, bone.head)[1]! > joint(skin, stride, bone.head)[1]! + .02);
  const inhale = peopleMotion(skin, 0, 0, [1], {}), exhale = peopleMotion(skin, 0, 0, [-1], {});
  assert.ok(gap(joint(skin, inhale, bone.head), joint(skin, exhale, bone.head)) > .005);
});

test("the strap touches the shoulder through a full swinging stride and the tote and case stay in the palm", () => {
  for (const id of ["walk-29", "walk-2", "walk-4"]) {
    const model = lookModel("person", id)!, [body, arms, , , ...worn] = model.close;
    const skin = body!.skin!, shoulder = model.carry!.shoulder;
    const bag = worn.find((mesh) => mesh.skin?.buffer?.[0] === (shoulder ? bone.prop : bone.hand[0]))!;
    const strap = points(bag).filter((point) => point[1]! > (shoulder ? .76 : .376));
    const contact = points(arms!).filter((point) => point[2]! < 0 && (shoulder ? point[1]! > .74 : Math.abs(point[1]! - .381) < .02));
    const swings = [];
    for (const phase of cycle) {
      const pose = peopleMotion(skin, Math.sin(phase), Math.cos(phase), [], model.carry!);
      const surface = contact.map((point) => move(arms!, pose, point));
      const distance = Math.min(...strap.map((point) => {
        const handle = move(bag, pose, point);
        return Math.min(...surface.map((other) => gap(handle, other)));
      }));
      assert.ok(distance < .012, id + " grip " + distance);
      swings.push(move(bag, pose, points(bag)[0]!)[0]!);
    }
    assert.ok(Math.max(...swings) - Math.min(...swings) > .035);
  }
});

test("the small handbag drapes over the shoulder and only swings below the armhole", () => {
  const person = lookModel("person", "walk-29")!;
  for (const level of [person.near, person.close]) {
    const bag = level.find((mesh) => mesh.skin?.buffer?.[0] === bone.prop)!;
    const strap = points(bag).filter((p) => p[1]! > .746);
    const purse = points(bag).filter((p) => p[1]! < .52);
    const length = (axis: number): number => Math.max(...purse.map((p) => p[axis]!)) - Math.min(...purse.map((p) => p[axis]!));
    assert.ok(length(0) > .09 && length(0) < .13 && length(1) > .065 && length(1) < .095);
    assert.ok(strap.length > 10 && strap.every((p) => bag.skin!.weights!.get(p)![0] === bone.chest));
    const shoulder = points(level[1]!).filter((p) => p[2]! < 0 && p[1]! > .745);
    for (const phase of cycle) {
      const pose = peopleMotion(level[0]!.skin!, Math.sin(phase), Math.cos(phase), [], person.carry!);
      const top = Math.max(...shoulder.map((p) => move(level[1]!, pose, p)[1]!));
      const high = Math.max(...strap.map((p) => move(bag, pose, p)[1]!));
      assert.ok(high >= top - .003 && high <= top + .009, "strap height " + (high - top));
    }
  }
});

test("the backpack rests on the back and follows the chest through a turn", () => {
  const person = lookModel("person", "walk-22")!;
  for (const parts of [person.near, person.close]) {
    const body = parts[0]!, pack = parts.find((part) => part.skin?.buffer?.[0] === bone.chest)!, skin = body.skin!;
    const back = points(body).filter((p) => p[0]! < 0 && p[1]! > .54 && p[1]! < .71);
    const pad = points(pack).filter((p) => p[0]! > -.08 && p[0]! < -.05 && p[1]! < .71);
    assert.ok(pad.length > 0);
    assert.ok(points(pack).every((p) => pack.skin!.weights!.get(p)![0] === bone.chest));
    for (const phase of cycle) {
      const pose = peopleMotion(skin, Math.sin(phase), Math.cos(phase), [], person.carry!);
      const surface = back.map((p) => move(body, pose, p));
      const contact = pad.some((p) => {
        const front = move(pack, pose, p);
        return surface.some((q) => gap(front, q) < .022);
      });
      assert.ok(contact);
    }
  }
});

test("the tray stays level on the right palm, including during idle gestures", () => {
  const model = lookModel("person", "max-blackwood", "standing", false, { settled: "hook", tray: "full", carry: "apron" })!;
  const [body, arms] = model.close, tray = model.close.find((mesh) => mesh.skin?.bone === bone.hand[1])!;
  const palm = points(arms!).filter((point) => point[2]! > 0 && point[1]! < .411 && point[1]! > .38);
  for (const phase of cycle) {
    const pose = peopleMotion(body!.skin!, Math.sin(phase), Math.cos(phase), [.6, .3, .1, .6, 1, .9], model.carry!, true, phase);
    const rim = tray.faces[0]!.points.map((point) => move(tray, pose, point));
    const level = rim[0]![1]!;
    assert.ok(rim.every((point) => Math.abs(point[1]! - level) < 1e-5));
    const hand = palm.map((point) => move(arms!, pose, point));
    assert.ok(Math.abs(Math.max(...hand.map((point) => point[1]!)) - level) < .004);
    assert.ok(hand.every((point) => Math.hypot(point[0]! - .23, point[2]! - body!.skin!.measures.armZ + .05) < .14));
  }
});

test("both shins clear the cushion with the feet down at the start of the couple's conversation", () => {
  const model = lookModel("person", "mara", "seated")!, skin = model.close[0]!.skin!;
  const place = { kind: "sofa", back: .24, front: .23, armrest: -1 } as const;
  const mate = { id: "julian", side: 1, gap: .98 } as const;
  const { pose } = restingPose(skin, "mara", place, 6, mate, () => false, false)!;
  const down = [0, 1].filter((side) => joint(skin, pose, bone.foot[side]!)[1]! < skin.rest.seat - .15);
  assert.equal(down.length, 2);
  for (const index of down) {
    const knee = joint(skin, pose, bone.shin[index]!);
    assert.ok(knee[0]! > place.front + .035, "supporting knee at " + knee[0]);
  }
});

test("the seated hips land on the seat, a sleeper on the pillow and the cook reaches the counter", () => {
  for (const id of ["walk-29", "walk-186", "walk-3", "walk-0"]) {
    const model = lookModel("person", id, "seated", id === "walk-0")!;
    const body = model.close[0]!, skin = body.skin!;
    const acted = act({ rest: skin.rest, measures: skin.measures, id, t: 12, place: { kind: "chair" } });
    const pose = skinMatrices(skin.rest, acted.solved);
    const bottom = Math.min(...points(body).map((point) => move(body, pose, point)[1]!));
    assert.ok(Math.abs(bottom * model.scale - robotSeatHeight) < .025, id + " seat " + bottom * model.scale);
    const sleeping = lookModel("person", id, "sleeping")!.close;
    assert.ok(Math.abs(Math.min(...points(sleeping[1]!).map((point) => point[1]!)) - .09) < .04);
  }
  const cook = lookModel("person", "mara", "standing", false, { settled: "hook" })!.close[0]!.skin!;
  const work = act({ rest: cook.rest, measures: cook.measures, id: "mara", t: 6, place: { kind: "stove", top: .61, front: .23 } });
  assert.ok(work.solved.at[bone.hand[1]!]![0] > .13);
  assert.ok(work.props.length);
});

test("the crowd's interpolated stride follows the wrists and ankles to less than a pixel", () => {
  for (const id of ["walk-29", "walk-2", "walk-186"]) {
    const person = lookModel("person", id)!, skin = person.near[0]!.skin!, carry = person.carry!;
    assert.equal(crowdStride(skin, .4, .4, carry), undefined);
    for (const t of cycle) {
      const step = Math.sin(t + .098), passing = Math.cos(t + .098);
      const full = peopleMotion(skin, step, passing, [], carry), small = crowdStride(skin, step, passing, carry)!;
      for (const b of [...bone.hand, ...bone.foot, bone.head, bone.prop])
        assert.ok(gap(joint(skin, full, b), joint(skin, small, b)) * 64 < 1, id + " joint " + b);
    }
  }
});

test("distant walkers keep their stride and colours in one instanced silhouette", () => {
  const people = trafficInstances(Array.from({ length: 256 }, (_, i) =>
    ({ id: "walk-" + i, at: [0, 0, 0] as const, mode: "walk", moving: true, step: Math.sin(i) })), "modern", {}, undefined, () => "person");
  const camera = { w: 800, h: 800, scale: 5, down: [0, -1, 0] as const, project: () => ({ x: 400, y: 400, depth: 0 }) };
  const items = robotBodyFrame(camera, people[0]!.mesh, null, people, Infinity).traffic!;
  assert.equal(items.length, people.length);
  assert.ok(new Set(items.map(item => item.mesh)).size <= 2);
  for (const [i, item] of items.entries()) {
    assert.equal(item.step, people[i]!.step);
    assert.equal(item.palette, people[i]!.body!.look!.palette);
    assert.ok(item.mesh.vertexCount < 600);
  }
});

test("adults keep the same proportions, loose cuffs and extended backswing at both detail levels", () => {
  for (const id of ["walk-29", "walk-186"]) {
    const look = lookModel("person", id)!;
    for (const level of [look.near, look.close]) {
      const [, arms, legs, head] = level;
      const ys = points(head!).map(p => p[1]!), crown = Math.max(...ys);
      const heads = crown / (crown - Math.min(...ys));
      assert.ok(heads > 7.3 && heads < 7.8, id + " heads " + heads);
      const shoulder = points(arms!).filter(p => p[1]! > .72);
      assert.ok(Math.max(...shoulder.map(p => p[1]!)) > .81 * crown);
      assert.ok(Math.max(...shoulder.map(p => p[2]!)) < .145 * crown);
      const hem = points(legs!).filter(p => Math.abs(p[1]! - .046) < .0001 && p[2]! > 0);
      assert.ok(Math.max(...hem.map(p => p[2]!)) > .08);
      const skin = arms!.skin!, pose = peopleMotion(skin, 1, 0, [], {});
      const elbow = joint(skin, pose, bone.forearm[1]!), wrist = joint(skin, pose, bone.hand[1]!);
      assert.ok(wrist[0]! < elbow[0]!, "the trailing wrist must stay behind the elbow");
    }
  }
});
