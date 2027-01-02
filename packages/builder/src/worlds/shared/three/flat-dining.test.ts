import { readFile } from "node:fs/promises";
import { Quaternion, Vector3 } from "three";
import { restSkeleton } from "../layout/index.ts";
import { loadHeadFile } from "./heads/files-node.ts";
import { openPack, unzip } from "./library/pack.ts";
import { poseResident } from "./flat-rig.ts";
import { clothesOf, skinned, Surface } from "./flat-sit-test-support.ts";
import { chairInset } from "./flat-furniture.ts";
import { handData } from "./flat-hand-data.ts";
import { armTwist, forearms } from "./flat-twist.ts";
import { expect, test } from "vitest";
import { seatedWork } from "./flat-meal.ts";
import { diningFork, chairFrame, decodeDining, diningPose, phoneFrameAt } from "./flat-dining.ts";

for (const name of ["mara", "julian"]) {
  test(name + " can sit, work without a phone and stand up at the same chair after seeking", async () => {
    const data = await decodeDining(await readFile(new URL("./dining-" + name + ".bin", import.meta.url)));
    const sample = (settled: number, rising = false) => diningPose(data, chairFrame({ settled, rising }), name === "julian");
    const start = sample(0), seated = sample(1), rise = sample(1, true);
    expect(start.slide).toBeCloseTo(-.32, 4);
    expect(seated.slide).toBe(0);
    expect(sample(0, true).slide).toBeCloseTo(-.32, 4);
    expect(seated.sample.hips.distanceTo(rise.sample.hips)).toBeLessThan(.001);
    expect(seated.phone).toBeUndefined();
    for (const [start, end, sign] of [[118, 150, 1], [315, 347, -1]] as const) {
      let height = diningPose(data, start, name === "julian").sample.hips.y;
      for (let frame = start + 1; frame <= end; frame++) {
        const pose = diningPose(data, frame, name === "julian").sample;
        expect((pose.hips.y - height) * sign).toBeGreaterThanOrEqual(-.0001);
        height = pose.hips.y;
      }
    }
    const phone = (t: number) => diningPose(data, phoneFrameAt(t, 600 - t), name === "julian", true);
    const held = phone(300).sample.wrists![1].held!;
    expect(held.key).toBe("reading");
    expect(held.weight).toBe(1);
    expect(phone(600).phone).toEqual(phone(0).phone);
    expect(phone(0).sample.wrists![1].held!.weight).toBe(0);
    expect(phone(600).sample.wrists![1].held!.weight).toBe(0);
  });
}

for (const tall of [false, true]) {
  const name = tall ? "julian" : "mara";
  test(name + " rests on the seat in the same place during a meal and while reading", async () => {
    const data = await decodeDining(await readFile(new URL("./dining-" + name + ".bin", import.meta.url)));
    const clothes = await clothesOf(tall), twist = armTwist(tall);
    const { part } = openPack((await loadHeadFile(tall ? "jumper-beige-home" : "jumper-white-home"))!);
    const offsets = new Int8Array(await unzip(part("seated"))), bind = clothes.places.slice();
    const measures = { armZ: .118, legZ: .051, legR: .049, tune: .095 };
    const rest = restSkeleton("seated", measures), q = new Quaternion(), t = new Vector3();
    const dst = new Int16Array(67 * 8);
    for (const frame of [150, 233, 315]) {
      const { sample } = diningPose(data, frame, tall, frame === 233);
      sample.seatedBase = frame !== 233;
      poseResident(dst, { id: name, character: "", measures, rest, legs: .385, metre: 1, time: 0,
        blink: false, talk: 0, surfaces: { floor: 0, seat: .45, top: .75 }, fittedHands: true, fittedSeat: true, sample }, tall, undefined, 1);
      twist.update(dst);
      const scale = twist.uniforms.seated.value * .00085 * 65535 / clothes.span[1];
      for (let k = 0; k < offsets.length; k++) {
        const i = Math.floor(k / 3) * 4 + k % 3;
        clothes.places[i] = bind[i]! + Math.round(offsets[k]! * scale);
      }
      const { places, bones } = skinned(clothes, { point: (bone, v) => v.applyQuaternion(q.fromArray(dst, bone * 8).normalize())
        .add(t.fromArray(dst, bone * 8 + 4).multiplyScalar(4 / 32767)) });
      const contact = [Infinity, Infinity, Infinity];
      for (let i = 0; i < bones.length; i++) {
        if (![0, 59, 62].includes(bones[i]!)) continue;
        const x = places[i * 3]!, y = places[i * 3 + 1]!, z = places[i * 3 + 2]! - chairInset;
        if (Math.abs(x) > .296 || z > .127 || z < -.451) continue;
        const bx = bind[i * 4]! * clothes.span[1] / 65535 + clothes.span[0];
        const by = bind[i * 4 + 1]! * clothes.span[1] / 65535 + clothes.span[0];
        // Cloth carried by both thighs spans the gap between them. Check the
        // underside here, and measure weight on each thigh independently.
        if (by < .72) {
          const weight = (joint: number) => {
            for (let k = i * 4; k < i * 4 + 4; k++) if ((clothes.joints[k]! & 127) === joint) return clothes.weights[k]! / 255;
            return 0;
          };
          if (Math.abs(bx) < .064 || Math.min(weight(59), weight(62)) > .12) {
            expect(y).toBeGreaterThan(.396);
            continue;
          }
        }
        const side = x > 0 ? 0 : 1;
        contact[side] = Math.min(contact[side]!, y);
        if (by > .74 && z < -.05) contact[2] = Math.min(contact[2]!, y);
      }
      for (const height of contact) {
        expect(height).toBeGreaterThanOrEqual(.442);
        expect(height).toBeLessThanOrEqual(.45);
      }
    }
  });
}

test("the right elbow stays low and near the trunk as the phone hand returns to the thigh", async () => {
  const data = await decodeDining(await readFile(new URL("./dining-julian.bin", import.meta.url)));
  const measures = { armZ: .118, legZ: .051, legR: .049, tune: .095 };
  const rest = restSkeleton("seated", measures), dst = new Int16Array(67 * 8);
  const point = (bone: number, p: Vector3) => p.applyQuaternion(new Quaternion().fromArray(dst, 8 * bone).normalize())
    .add(new Vector3().fromArray(dst, bone * 8 + 4).multiplyScalar(4 / 32767));
  const [x, y, z] = forearms.tall.elbow;
  for (let frame = 305; frame <= 328; frame++) {
    const { sample } = diningPose(data, frame, true, true);
    poseResident(dst, { id: "julian", character: "", measures, rest, legs: .385, metre: 1, time: 0,
      blink: false, talk: 0, surfaces: { floor: 0, seat: .45, top: .75 }, fittedHands: true, fittedSeat: true, sample }, true, undefined, 1);
    const shoulder = point(31, new Vector3(-.187, 1.38, -.008));
    const elbow = point(32, new Vector3(-x, y, z));
    const wrist = point(34, new Vector3(...handData(true).wrist));
    expect(elbow.z).toBeGreaterThan(sample.hips.z - .1);
    expect(elbow.y).toBeLessThan(shoulder.y - .06);
    expect(elbow.clone().sub(shoulder).angleTo(wrist.sub(elbow)) * 180 / Math.PI).toBeLessThan(110);
  }
});

test("the fork lies beside the plate until the fingers close and returns before the chair moves", async () => {
  const data = await decodeDining(await readFile(new URL("./dining-julian.bin", import.meta.url)));
  const eating = seatedWork(diningPose(data, 150, true).sample, true, "fork", 0);
  for (const rising of [false, true]) {
    const n = rising ? 133 : 136;
    for (const tick of [0, 5, 12, 16, 24]) {
      const clock = { settled: (n + tick) / (n + 24), meal: true, rising };
      const { sample, slide } = diningPose(data, chairFrame(clock), true);
      const frame = diningFork(sample, clock, true, 0);
      expect(slide).toBe(0);
      if (tick < 13) expect(frame.y).toBe(.754);
      if (tick === 0) expect(sample.wrists![1].held).toBeUndefined();
      if (tick >= 16) expect(sample.wrists![1].held?.weight).toBe(1);
      if (tick === 24) expect(frame.y).toBeCloseTo(eating.y);
    }
  }
});

test("free hands rest on the dressed thigh after a meal or setting down the phone", async () => {
  for (const [tall, frame, base] of [[false, 150, 6], [true, 150, 6], [true, 325, 30]] as const) {
    const id = tall ? "julian" : "mara";
    const data = await decodeDining(await readFile(new URL("./dining-" + id + ".bin", import.meta.url)));
    const measures = { armZ: .118, legZ: .051, legR: .049, tune: .095 };
    const rest = restSkeleton("seated", measures), dst = new Int16Array(67 * 8);
    const { sample } = diningPose(data, frame, tall, base === 30);
    sample.seatedBase = base === 6;
    poseResident(dst, { id, character: "", measures, rest, legs: .385, metre: 1, time: 0,
      blink: false, talk: 0, surfaces: { floor: 0, seat: .45, top: .75 }, fittedHands: true, fittedSeat: true, sample,
      ...(base === 6 && { prop: "fork" as const }) }, tall, undefined, 1);
    const clothes = await clothesOf(tall), q = new Quaternion(), t = new Vector3();
    const { places, bones } = skinned(clothes, { data: dst, point: (bone, v) => v.applyQuaternion(q.fromArray(dst, bone * 8).normalize())
      .add(t.fromArray(dst, bone * 8 + 4).multiplyScalar(4 / 32767)) });
    const leg = new Surface(places, clothes.index, k => bones[k]! > 58), near = new Map<number, number>();
    bones.forEach((b, k) => {
      if (b < base + 4 || b >= base + 24) return;
      const gap = leg.gap(places[k * 3]!, places[k * 3 + 1]!, places[k * 3 + 2]!);
      near.set(b - base, Math.min(near.get(b - base) ?? Infinity, gap));
    });
    expect(near.get(5)).toBeLessThan(.012);
    expect([8, 12, 16, 20].filter(tip => near.get(tip)! < .016).length).toBeGreaterThanOrEqual(3);
    expect(Math.min(...near.values())).toBeGreaterThan(-.004);
  }
});

test("Mara's trunk follows her hips through the turn in both directions", async () => {
  const data = await decodeDining(await readFile(new URL("./dining-mara.bin", import.meta.url)));
  for (let i = 40; i <= 75; i++) {
    for (const index of [i, 462 - i]) {
      const { sample } = diningPose(data, index, false);
      const neck = new Vector3(0, .3, -.013).applyQuaternion(sample.chest).add(sample.waist!);
      expect(neck.z - sample.hips.z).toBeGreaterThan(.02);
    }
  }
});
