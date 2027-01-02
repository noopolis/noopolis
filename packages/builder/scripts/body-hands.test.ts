import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { BufferAttribute, BufferGeometry, Quaternion, Vector3 } from "three";
import { test } from "vitest";
import { checkAngles } from "./body-grip-check.ts";
import { handData } from "../src/worlds/shared/three/flat-hand-data.ts";
import { applyHand, selectedHand } from "../src/worlds/shared/three/flat-hand.ts";
import { handShapes, updateHands } from "../src/worlds/shared/three/flat-hand-shapes.ts";
import { BONES, openPack, readNear } from "../src/worlds/shared/three/library/pack.ts";

// A tape follows the convex hull of a section. Cauchy's perimeter formula
// gives the same length from the mean projected width, including at UV seams.
function sleeveLength(mesh: Awaited<ReturnType<typeof readNear>>, start: Vector3, end: Vector3, fraction: number) {
  const centre = start.clone().lerp(end, fraction), axis = end.clone().sub(start).normalize();
  const across = axis.clone().cross(new Vector3(0, 0, 1)).normalize(), up = axis.clone().cross(across);
  const { places, index, span } = mesh;
  const point = (i: number) => new Vector3().fromArray(places, 4 * i).multiplyScalar(span[1] / 65535).addScalar(span[0]).sub(centre);
  const ring: Vector3[] = [];
  for (let i = 0; i < index.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = point(index[i + j]!);
      if (a.lengthSq() > .15 ** 2) continue;
      const b = point(index[i + (j + 1) % 3]!);
      const x = a.dot(axis), y = b.dot(axis);
      if (x <= 0 && y > 0 && a.lerp(b, x / (x - y)).lengthSq() < .093 ** 2) ring.push(a);
    }
  }
  assert.ok(ring.length > 6);
  let length = 0;
  for (let i = 0; i < 32; i++) {
    const angle = Math.PI * i / 32;
    const direction = across.clone().multiplyScalar(Math.cos(angle)).addScaledVector(up, Math.sin(angle));
    const widths = ring.map(p => p.dot(direction));
    length += Math.max(...widths) - Math.min(...widths);
  }
  return Math.PI * length / 32;
}

for (const tall of [false, true]) {
  const name = tall ? "beige" : "white", data = handData(tall);
  test(name + " stays inside recorded limits and rejects foreign joint frames", () => {
    for (const pose of Object.values(data.neutral)) checkAngles(pose);
    for (const grip of Object.values(data.contacts)) checkAngles(grip.fingers);
    const dst = new Int16Array(BONES * 8);
    for (const sign of [-1, 1]) {
      applyHand(dst, tall, sign, new Vector3(), new Quaternion(), data.contacts.knife!.fingers);
      assert.equal(selectedHand(dst, sign)?.fingers, data.contacts.knife!.fingers);
      applyHand(dst, tall, sign, new Vector3(), new Quaternion(), Array(15).fill([0, 0, 0, 0]));
      assert.equal(selectedHand(dst, sign)?.fingers, data.neutral.rest);
    }
  });

  for (const small of [true, false]) test(name + (small ? " light" : " near") + " isolates the cuff and holds both handles", async () => {
    const file = "jumper-" + name + "-home" + (small ? "-small" : "") + ".bin";
    const bytes = await readFile(new URL("../src/worlds/shared/three/heads/files/" + file, import.meta.url));
    const mesh = await readNear(bytes);
    const { places, joints, weights, span, index } = mesh;
    for (const sign of [-1, 1]) {
      const shoulder = tall ? new Vector3(sign * .187, 1.38, -.008) : new Vector3(sign * .159, 1.317, -.005);
      const elbow = tall ? new Vector3(sign * .351, 1.191, -.01) : new Vector3(sign * .324, 1.138, -.001);
      const wrist = new Vector3(...data.wrist);
      wrist.x *= -sign;
      const upper = sleeveLength(mesh, shoulder, elbow, .5) - (tall ? .316 : .276);
      const lower = sleeveLength(mesh, elbow, wrist, .2) - (tall ? .282 : .246);
      for (const ease of [upper, lower]) assert.ok(ease >= .04 && ease <= .06, file + " sleeve ease " + ease);
    }
    const count = Number(openPack(bytes).list.handSize);
    const first = places.length / 4 - 2 * count;
    assert.ok(first > 0 && count > 0);
    // Any remaining thumb weight on the sleeve pulls it toward the local hand origin.
    for (let k = 0; k < first * 4; k++) {
      const j = joints[k]!;
      if (weights[k] && (j >= 10 && j < 30 || j >= 34 && j < 54)) assert.fail(file + " sleeve uses hand joint " + j);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(places, 4, true));
    geometry.setIndex(new BufferAttribute(index, 1));
    geometry.addGroup(0, index.length, 0);
    geometry.setDrawRange(0, index.length);
    const body = { rows: { mesh: { geometry } } } as Parameters<typeof handShapes>[0];
    await handShapes(body, bytes, tall, { value: [0, 1, 0] });
    const dst = new Int16Array(BONES * 8);
    for (const key of ["pan", "knife"] as const) {
      const sign = key === "pan" ? 1 : -1;
      const { propFromWrist, fingers } = data.contacts[key]!;
      const wrist = new Vector3(...propFromWrist.position);
      const turn = new Quaternion(...propFromWrist.rotation);
      turn.toArray().forEach((value, i) => { dst[(sign > 0 ? 8 : 32) * 8 + i] = Math.round(value * 32767); });
      applyHand(dst, tall, sign, wrist, turn, fingers);
      updateHands(body, dst);
      const offset = first + (sign > 0 ? count : 0);
      const scale = .587431694 / (tall ? .42083333 : 5 / 12);
      const radius = scale * (key === "pan" ? .012 : .0092);
      const length = scale * (key === "pan" ? .075 : .052);
      let nearest = Infinity;
      for (let i = offset; i < offset + count; i++) {
        const p = new Vector3().fromArray(places, 4 * i).multiplyScalar(span[1] / 65535).addScalar(span[0]);
        const point = new Vector3();
        for (let k = i * 4; k < i * 4 + 4; k++) {
          if (!weights[k]) continue;
          const slot = joints[k]! * 8;
          const q = new Quaternion().fromArray(dst, slot).normalize();
          const translation = new Vector3().fromArray(dst, slot + 4).multiplyScalar(4 / 32767);
          point.addScaledVector(p.clone().applyQuaternion(q).add(translation), weights[k]! / 255);
        }
        if (Math.abs(point.z) < length) nearest = Math.min(nearest, Math.hypot(point.x, point.y) - radius);
      }
      assert.ok(Math.abs(nearest) < .0015, file + " " + key + " gap " + nearest);
    }
    updateHands(body, dst, [0, 0, 5], 1);
    if (small) assert.equal(geometry.drawRange.count, index.length);
    else assert.ok(geometry.drawRange.count < index.length);
    updateHands(body, dst, [0, 0, 1], 1);
    assert.equal(geometry.drawRange.count, index.length);
    geometry.dispose();
  });
}
