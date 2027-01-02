import { readFile } from "node:fs/promises";
import { Euler, Quaternion, Vector3 } from "three";
import { expect, test } from "vitest";
import { restSkeleton } from "../layout/index.ts";
import { mealTarget } from "./flat-tasks.ts";
import { cityMesh } from "./city-mesh.ts";
import { portionAt, portions } from "./flat-bites.ts";
import { decodeDining, diningPose } from "./flat-dining.ts";
import { seatedWork } from "./flat-meal.ts";
import { gripMesh } from "./flat-grip-test-support.ts";
import { poseResident, type ResidentDraw } from "./flat-rig.ts";
import { armTurns, skinned } from "./flat-sit-test-support.ts";
import { restingCup, restingFork, sip } from "./flat-sip.ts";
import { cuffWrist } from "./flat-hand.ts";

const measures = { armZ: .118, legZ: .051, legR: .049, tune: .095 };
const rest = restSkeleton("seated", measures);

for (const tall of [false, true]) {
  const id = tall ? "julian" : "mara", size = tall ? 1.01 : 1;
  const clip = await decodeDining(await readFile(new URL("./dining-" + id + ".bin", import.meta.url)));
  function pose(t: number, food?: Vector3, phase = 5) {
    const sample = diningPose(clip, 150, tall).sample;
    const fork = seatedWork(sample, tall, "fork", phase, food, 1, size);
    const cup = t < 0 || t > 10 ? restingCup(t > 10) : sip(sample, tall, size, t, fork);
    const draw: ResidentDraw = { id, character: "", measures, rest, legs: .385, metre: 1, time: t,
      blink: false, talk: 0, surfaces: { floor: 0, seat: .45, top: .75 }, fittedHands: true, fittedSeat: true,
      sample, prop: "fork", frame: fork };
    const data = new Int16Array(67 * 8);
    poseResident(data, draw, tall, undefined, size);
    const q = (i: number) => new Quaternion().fromArray(data, i * 8).normalize();
    const point = (i: number, v: Vector3) => v.applyQuaternion(q(i)).add(new Vector3().fromArray(data, i * 8 + 4).multiplyScalar(4 / 32767));
    const centre = new Vector3(-cup.x, cup.y, cup.z);
    const turn = new Quaternion().setFromEuler(new Euler(cup.tilt, cup.yaw, -(cup.roll ?? 0), "YXZ")).invert();
    const local = (v: Vector3) => v.multiplyScalar(size).sub(centre).applyQuaternion(turn);
    const neck = point(2, tall ? new Vector3(0, 1.484, -.014) : new Vector3(0, 1.395, -.027));
    const face = (v: Vector3) => local(v.applyQuaternion(q(54)).add(neck));
    return { data, point, local, cup, fork, face, held: sample.wrists![1].held,
      angles: armTurns({ data, draw, point, id, tall, scale: 1, left: 0 }, -1), wrist: point(34, cuffWrist(tall, -1)) };
  }

  test(id + " drinks between bites and seeks directly to the same pose", () => {
    for (const duration of [600, 2100, 2700]) {
      const at = (elapsed: number) => portionAt({ elapsed, duration }, tall);
      const start = -at(0).drink!;
      expect(start).toBeGreaterThan(0);
      expect(at(start).removed).toBe(tall ? 5 : 3);
      expect(at(start + 10).removed).toBe(at(start).removed);
      expect(at(start + 5).drink).toBeCloseTo(5);
    }
    expect(portionAt({ elapsed: 40, duration: 120 }, tall).drink).toBeUndefined();
    const before = pose(5);
    pose(10);
    expect(pose(5).data).toEqual(before.data);
  });

  test(id + " sets down the fork, drinks at the lower lip and returns the cup", () => {
    let last = pose(-1 / 24);
    let delta = 0, nose = Infinity, lip = 0, bend = 0, flex = 0;
    for (let i = 0; i <= 241; i++) {
      const p = pose(i / 24);
      if (i <= 1 || i >= 239) expect(p.wrist.distanceTo(last.wrist)).toBeLessThan(.005);
      if (i <= 48 || i >= 192) {
        expect(p.cup.y).toBeCloseTo(.7975, 5);
        delta = Math.max(delta, p.wrist.distanceTo(last.wrist));
      }
      if (p.held?.key === "wall") {
        expect(p.fork.z).toBeCloseTo(restingFork.z);
        expect(p.fork.y).toBeCloseTo(restingFork.y);
      } else expect(p.cup.y).toBeCloseTo(.7975);
      if (i >= 113 && i <= 136) {
        const v = p.face(new Vector3(0, tall ? .074 : .078, tall ? .139 : .13));
        lip = Math.max(lip, Math.hypot(v.y - .0475, Math.hypot(v.x, v.z) - .04));
      }
      // Underside and tip of the nose in the head's bind frame.
      for (const x of [-.01, 0, .01]) for (const tip of [false, true]) {
        const v = p.face(new Vector3(x, tip ? .12 : tall ? .095 : .098, (tall ? .145 : .134) + (tip ? .016 : 0)));
        nose = Math.min(nose, Math.hypot(Math.max(0, v.y - .0475), Math.max(0, Math.hypot(v.x, v.z) - .04)));
      }
      bend = Math.max(bend, p.angles.bent);
      flex = Math.max(flex, p.angles.elbow);
      last = p;
    }
    expect(lip).toBeLessThan(.002);
    expect(nose).toBeGreaterThan(.008);
    expect(bend).toBeLessThan(44);
    expect(flex).toBeLessThan(146);
    expect(delta).toBeLessThan(.04);
  });

  test.each([false, true])(id + " clears the standing cup with the fork hand, phone=%s", async phone => {
    const skin = await gripMesh(tall, phone);
    const unit = 5 / 12, plan = .58743, side = tall ? -1 : 1;
    const target = (piece: number) => mealTarget({
      name: "dining-table", at: [0, 0, 0], heading: Math.PI / 2, scale: [.6 * plan, .63 / .76 * plan, plan],
    }, { at: [side * .6 * plan, 0, 0], turn: [-side, 0], scale: unit, mesh: cityMesh(), step: 0, ink: [] }, unit, 0, piece);
    let gap = Infinity;
    const check = (p: ReturnType<typeof pose>) => {
      const { places, bones } = skinned(skin(p.data), p);
      // The handle faces the diner. The wall is the nearest part on the fork side.
      for (let i = 0; i < bones.length; i++) {
        if (bones[i]! < 34 || bones[i]! > 53 || places[i * 3 + 1]! * size > p.cup.y + .058) continue;
        gap = Math.min(gap, p.cup.x - .04 + places[i * 3]! * size);
      }
    };
    const next = tall ? 5 : 3;
    for (let piece = 0; piece < portions; piece++) {
      for (const phase of [0, .92, 1.65]) check(pose(piece < next ? -1 : 11, target(piece), phase));
    }
    for (let i = 0; i <= 12; i++) {
      check(pose(i / 12, target(next)));
      check(pose(10 - i / 12, target(next)));
    }
    expect(gap).toBeGreaterThan(.01);
    expect(pose(2).cup.x).toBeCloseTo(restingCup(false).x, 5);
    expect(pose(8).cup.x).toBeCloseTo(restingCup(true).x, 5);
  });

  test.each([false, true])(id + " touches the cup at the palm and every finger, phone=%s", async phone => {
    const skin = await gripMesh(tall, phone);
    const p = pose(5);
    const { places, bones } = skinned(skin(p.data), p);
    const gaps = Array<number>(6).fill(Infinity);
    for (let i = 0; i < bones.length; i++) {
      const part = [35, 38, 42, 46, 50, 53].indexOf(bones[i]!);
      if (part < 0) continue;
      const v = p.local(new Vector3().fromArray(places, 3 * i));
      if (Math.abs(v.y) <= .0455) gaps[part] = Math.min(gaps[part]!, Math.hypot(v.x, v.z) - .04);
    }
    expect(gaps.every(g => Math.abs(g) < .002)).toBe(true);
  });
}
