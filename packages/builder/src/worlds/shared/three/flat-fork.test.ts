import { Box3, Quaternion, RawShaderMaterial, Ray, Triangle, Vector3 } from "three";
import { expect, test } from "vitest";
import { gripMesh } from "./flat-grip-test-support.ts";
import { applyHand } from "./flat-hand.ts";
import { handContact } from "./flat-hand-data.ts";
import { HeldProps } from "./flat-props.ts";
import { skinned } from "./flat-sit-test-support.ts";

const props = new HeldProps(), material = new RawShaderMaterial();
const mesh = props.get("fork", material).geometry;
const vertex = mesh.getAttribute("position"), index = mesh.index!;
const triangles: Triangle[] = [];
for (let i = 0; i < index.count; i += 3) {
  const corner = (j: number) => new Vector3().fromBufferAttribute(vertex, index.getX(j));
  triangles.push(new Triangle(corner(i), corner(i + 1), corner(i + 2)));
}
props.dispose();
material.dispose();

test("the dinner fork is full length with four thin, curved tines", () => {
  mesh.computeBoundingBox();
  const box = mesh.boundingBox!;
  expect(box.max.z - box.min.z).toBeGreaterThan(.19);
  expect(box.max.z - box.min.z).toBeLessThan(.20);
  const tines = triangles.flatMap(t => [t.a, t.b, t.c]).filter(p => p.z > .08);
  expect(Math.max(...tines.map(p => p.y)) - Math.min(...tines.map(p => p.y))).toBeGreaterThan(.004);
  for (const x of [-.01, -.003, .003, .01]) {
    const points = tines.filter(p => Math.abs(p.x - x) < .003).map(p => p.x);
    expect(Math.max(...points) - Math.min(...points)).toBeLessThan(.0036);
    expect(points.length).toBeGreaterThan(5);
  }
});

// A face can cut across the handle even if all three corners clear it.
function crosses(a: Triangle, b: Triangle, ray: Ray, on: Vector3): boolean {
  const edge = (from: Vector3, to: Vector3) => {
    ray.origin.copy(from);
    ray.direction.subVectors(to, from).normalize();
    return ray.intersectTriangle(b.a, b.b, b.c, false, on) && from.distanceToSquared(on) <= from.distanceToSquared(to);
  };
  return !!(edge(a.a, a.b) || edge(a.b, a.c) || edge(a.c, a.a));
}

const bounds = triangles.map(t => new Box3().setFromPoints([t.a, t.b, t.c]));
const fork = bounds.reduce((box, b) => box.union(b), new Box3());

// In the fork frame the fingers stay fixed for the full bite. flat-meal.test checks
// the moving wrist against that same frame from pickup through withdrawal.
for (const tall of [false, true]) for (const phone of [false, true]) {
  test("fork contact on the dressed hand, tall=" + tall + " phone=" + phone, async () => {
    const skin = await gripMesh(tall, phone), data = new Int16Array(67 * 8);
    const grip = handContact(tall, "fork")!, { position, rotation } = grip.propFromWrist;
    applyHand(data, tall, -1, new Vector3(...position), new Quaternion(...rotation), grip.fingers);
    const q = new Quaternion(), offset = new Vector3();
    const body = skin(data);
    const { places, bones } = skinned(body, { point(bone, p) {
      return p.applyQuaternion(q.fromArray(data, bone * 8).normalize())
        .add(offset.fromArray(data, bone * 8 + 4).multiplyScalar(4 / 32767)).multiplyScalar(tall ? 1.01 : 1);
    } });
    const on = new Vector3(), p = new Vector3(), ray = new Ray(p, new Vector3(.003, 1, .007).normalize());
    let thumbTip = -Infinity, indexTip = -Infinity;
    let thumb = Infinity, finger = Infinity, outer = Infinity, minimum = Infinity;
    for (let i = 0; i < bones.length; i++) {
      const bone = bones[i]!;
      if (bone < 35 || bone > 53 || bone === 39) continue;
      p.fromArray(places, 3 * i);
      p.x = -p.x;
      if (bone === 53) thumbTip = Math.max(thumbTip, p.z);
      if (bone === 38) indexTip = Math.max(indexTip, p.z);
      if (bone >= 44 && bone <= 50) outer = Math.min(outer, fork.distanceToPoint(p));
      if (Math.abs(p.x) > .022 || Math.abs(p.y) > .016) continue;
      let best = Infinity, crossings = 0;
      for (const tri of triangles) {
        if (Math.min(tri.a.z, tri.b.z, tri.c.z) > p.z + .01 || Math.max(tri.a.z, tri.b.z, tri.c.z) < p.z - .01) continue;
        if (ray.intersectTriangle(tri.a, tri.b, tri.c, false, on)) crossings++;
        tri.closestPointToPoint(p, on);
        best = Math.min(best, p.distanceTo(on));
      }
      minimum = Math.min(minimum, crossings % 2 ? -best : best);
      if (bone === 53) thumb = Math.min(thumb, best);
      if (bone === 38) finger = Math.min(finger, best);
    }
    const corner = (i: number, v: Vector3) => {
      v.fromArray(places, body.index[i]! * 3);
      v.x = -v.x;
    };
    const face = new Triangle(), box = new Box3();
    for (let i = 0; i < body.index.length; i += 3) {
      const bone = bones[body.index[i]!]!;
      if (bone < 35 || bone > 53) continue;
      corner(i, face.a);
      corner(i + 1, face.b);
      corner(i + 2, face.c);
      box.setFromPoints([face.a, face.b, face.c]);
      if (!box.intersectsBox(fork)) continue;
      for (let j = 0; j < triangles.length; j++) {
        if (!box.intersectsBox(bounds[j]!)) continue;
        const t = triangles[j]!;
        expect(crosses(face, t, ray, on) || crosses(t, face, ray, on), "hand triangle " + i + " intersects fork " + j).toBe(false);
      }
    }
    const label = JSON.stringify({ thumb, finger, outer, minimum });
    expect(indexTip - thumbTip).toBeGreaterThan(.003);
    expect(outer).toBeGreaterThan(.005);
    expect(Math.max(thumb, finger), label).toBeLessThan(.002);
    expect(minimum, label).toBeGreaterThanOrEqual(0);
  });
}

// Clip 596 at frame 96, local rotations in the right hand bind frame.
const curled = [
  [.188913, .382440, .552195, .716333], [.241658, .385520, .579689, .675971],
  [.218485, .349570, .523908, .745376], [.067188, .421323, .599611, .677082],
  [.219359, .357821, .568385, .707661], [.218725, .356787, .566743, .709693],
];
for (const tall of [false, true]) {
  test("the ring and little fingers keep the recorded curl, tall=" + tall, () => {
    const fingers = handContact(tall, "fork")!.fingers;
    for (const [i, turn] of curled.entries()) {
      const current = new Quaternion().fromArray(fingers[i + 6]!).normalize();
      const degrees = current.angleTo(new Quaternion().fromArray(turn).normalize()) * 180 / Math.PI;
      // The ring fingertip bends 81 degrees in the take. Its rig limit is 63.136.
      expect(degrees).toBeLessThan(i === 2 ? 18 : 10);
    }
  });
}
